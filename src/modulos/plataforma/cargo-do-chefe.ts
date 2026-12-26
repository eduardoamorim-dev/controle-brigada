import "server-only";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { chaveDaFila } from "@/modulos/organizacoes/chave-da-fila";
import {
  CARGOS_DE_FABRICA,
  type Permissao,
} from "@/modulos/organizacoes/permissoes";
import { auditar } from "./comandos";
import { type Dono, emTransacao } from "./dono";
import { entrarNaEmpresa } from "./suspensao";
import { paraOTerminal } from "./texto";

// Leva ao "Chefe de brigada" das empresas que já existem o que o cargo de
// fábrica tem hoje e o delas não (T-127). Empresa nova nasce certa: o cargo é copiado de
// CARGOS_DE_FABRICA ao criá-la.
//
// Só ACRESCENTA, e só em cargo que a empresa nunca editou: o que alguém montou
// à mão não é sobrescrito, só listado. Toda edição pela tela grava
// "cargo.editado" na auditoria, que a aplicação não apaga: é por ela que se sabe.

const CHEFE = "Chefe de brigada";

/**
 * O que o Chefe de uma empresa nova recebe hoje. Sai de CARGOS_DE_FABRICA, e
 * não de uma lista à parte: a empresa antiga fica igual à nova, mesmo quando o
 * cargo de fábrica ganhar mais coisa.
 */
function doChefeDeHoje(): readonly Permissao[] {
  const modelo = CARGOS_DE_FABRICA.find((c) => c.nome === CHEFE);
  // Sem o modelo, todas as empresas sairiam como "em dia".
  if (!modelo) throw new Error("Cargo de fábrica sem o Chefe de brigada.");
  return modelo.permissoes;
}

export const PALAVRA_PARA_APLICAR = "APLICAR";
export const SO_SIMULADO = "Nada foi gravado.";
export const NADA_A_FAZER = "Nenhum cargo para atualizar. Nada foi gravado.";

type Empresa = { id: string; nome: string };

type Alvo = {
  cargoId: string;
  cargo: string;
  antes: string[];
  faltam: Permissao[];
};

type Achado =
  | { situacao: "em_dia" }
  | { situacao: "sem_cargo" }
  | ({ situacao: "atualizar" } & Alvo)
  | ({ situacao: "editado" } & Alvo);

const todasAsEmpresas = async (dono: Dono) =>
  (
    await dono.query<Empresa>(
      "select id, nome from public.plataforma_empresas()",
    )
  ).rows;

/**
 * Olha uma empresa e, pedindo, atualiza. Tudo numa transação e na fila da
 * empresa: quem está editando o cargo termina antes, e a conferência é refeita
 * aqui, não se confia no que a simulação viu.
 */
async function naEmpresa(
  dono: Dono,
  empresaId: string,
  aplicar: boolean,
): Promise<Achado> {
  return emTransacao(dono, async () => {
    await dono.query("set local lock_timeout = '5s'");
    await dono.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      chaveDaFila(empresaId),
    ]);
    await entrarNaEmpresa(dono, empresaId);
    // Todo filtro por empresa é explícito: um dono superusuário passa por cima
    // do isolamento. O cargo renomeado se reconhece pelo nome de antes.
    const { rows } = await dono.query<{
      id: string;
      nome: string;
      editado: boolean;
      permissoes: string[];
    }>(
      `select c.id, c.nome,
              exists (select 1 from public.auditoria a
                       where a.organizacao_id = $1 and a.acao = 'cargo.editado'
                         and a.alvo_id = c.id::text) as editado,
              array(select p.permissao from public.cargo_permissao p
                     where p.organizacao_id = $1 and p.cargo_id = c.id
                     order by p.permissao) as permissoes
         from public.cargo c
        where c.organizacao_id = $1 and c.de_fabrica and not c.master
          and (c.nome = $2 or exists (
                select 1 from public.auditoria a
                 where a.organizacao_id = $1 and a.acao = 'cargo.editado'
                   and a.alvo_id = c.id::text
                   and a.dados->'antes'->>'nome' = $2))`,
      [empresaId, CHEFE],
    );
    const cargo = rows[0];
    if (!cargo) return { situacao: "sem_cargo" };
    const faltam = doChefeDeHoje().filter((p) => !cargo.permissoes.includes(p));
    if (faltam.length === 0) return { situacao: "em_dia" };
    const achado = {
      cargoId: cargo.id,
      cargo: cargo.nome,
      antes: cargo.permissoes,
      faltam,
    };
    if (cargo.editado) return { situacao: "editado", ...achado };
    if (aplicar) {
      await dono.query(
        `insert into public.cargo_permissao (organizacao_id, cargo_id, permissao)
         select $1, $2, unnest($3::text[])`,
        [empresaId, cargo.id, faltam],
      );
      // A linha da empresa: sem autor e sem IP, como os outros atos do suporte.
      await dono.query(
        `insert into public.auditoria
           (organizacao_id, acao, alvo_tipo, alvo_id, dados)
         values ($1, 'cargo.atualizado_pelo_suporte', 'cargo', $2, $3::jsonb)`,
        [
          empresaId,
          cargo.id,
          JSON.stringify({
            antes: { nome: cargo.nome, permissoes: cargo.permissoes },
            depois: {
              nome: cargo.nome,
              permissoes: [...cargo.permissoes, ...faltam],
            },
          }),
        ],
      );
    }
    return { situacao: "atualizar", ...achado };
  });
}

/**
 * Simula sempre; só grava com a palavra digitada. Devolve false quando alguma
 * empresa falhou. `listar` existe para o teste olhar só as empresas dele.
 */
export async function atualizarChefe(
  terminal: Terminal,
  dono: Dono,
  listar: (dono: Dono) => Promise<Empresa[]> = todasAsEmpresas,
): Promise<boolean> {
  const empresas = await listar(dono);
  let falhas = 0;
  /** Uma empresa que falha não derruba as outras: é dita, e se roda de novo. */
  const tentar = async (e: Empresa, aplicar: boolean) => {
    try {
      return await naEmpresa(dono, e.id, aplicar);
    } catch (erro) {
      falhas += 1;
      const codigo = (erro as { code?: string }).code ?? "sem código";
      terminal.dizer(
        `FALHOU ${e.id}  ${paraOTerminal(e.nome)} (${codigo}): nada gravado nela.`,
      );
      return null;
    }
  };
  const linha = (e: Empresa, cargo: string, faltam: Permissao[]) =>
    `${e.id}  ${paraOTerminal(e.nome)}  cargo ${paraOTerminal(cargo, 80)}: ${faltam.join(", ")}`;

  const para: Empresa[] = [];
  const editados: string[] = [];
  let emDia = 0;
  let semCargo = 0;
  terminal.dizer("Simulação.");
  for (const e of empresas) {
    const r = await tentar(e, false);
    if (!r) continue;
    if (r.situacao === "em_dia") emDia += 1;
    else if (r.situacao === "sem_cargo") semCargo += 1;
    else if (r.situacao === "editado") {
      editados.push(linha(e, r.cargo, r.faltam));
    } else {
      para.push(e);
      terminal.dizer(`Acrescentar  ${linha(e, r.cargo, r.faltam)}`);
    }
  }
  if (editados.length > 0) {
    terminal.dizer(
      "Cargos editados pela empresa: NÃO serão mexidos. O Master marca no cargo, se quiser:",
    );
    for (const e of editados) terminal.dizer(`Editado  ${e}`);
  }
  terminal.dizer(
    `${para.length} para atualizar, ${editados.length} editados, ${emDia} em dia, ${semCargo} sem o cargo de fábrica.`,
  );
  if (para.length === 0) {
    terminal.dizer(NADA_A_FAZER);
    return falhas === 0;
  }
  const resposta = await terminal.perguntar(
    `Quem tem o cargo ganha as permissões na hora. Para gravar, digite ${PALAVRA_PARA_APLICAR} (Enter só simula): `,
  );
  if (resposta.trim() !== PALAVRA_PARA_APLICAR) {
    terminal.dizer(SO_SIMULADO);
    return falhas === 0;
  }
  let feitas = 0;
  for (const e of para) {
    const r = await tentar(e, true);
    if (r?.situacao === "atualizar") feitas += 1;
    else if (r) terminal.dizer(`Mudou no meio, ficou de fora: ${e.id}`);
  }
  await auditar(dono, {
    acao: "plataforma.cargos_atualizados",
    atorUsuarioId: null,
    dados: { quantas: feitas },
  });
  terminal.dizer(`${feitas} atualizadas.`);
  return falhas === 0;
}
