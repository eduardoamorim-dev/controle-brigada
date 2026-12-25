import "server-only";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { chaveDaFila } from "@/modulos/organizacoes/chave-da-fila";
import { auditar } from "./comandos";
import { type Dono, emTransacao } from "./dono";
import { paraOTerminal } from "./texto";

// Suspender e reativar uma empresa. Como os outros comandos da plataforma:
// conexão do dono, só diálogo, sem argumento. O dono grava DENTRO da empresa
// pelo contexto dela (`app.organizacao_id`), pelas regras de isolamento que já
// existem; não há regra nova que o deixe gravar em qualquer empresa.

/** As escolhas do motivo. Fechadas: a trilha não se apaga pela aplicação. */
export const MOTIVOS = [
  "falta de pagamento",
  "abuso",
  "pedido da empresa",
  "outro",
] as const;
export const TAMANHO_DA_OBSERVACAO = 200;

export const EMPRESA_NAO_ENCONTRADA = "Nenhuma empresa com esse id.";
export const NADA_FEITO = "Não confirmado. Nada foi feito.";
export const OBSERVACAO_LONGA = `A observação vai até ${TAMANHO_DA_OBSERVACAO} letras. Nada foi feito.`;
export const OBSERVACAO_COM_CPF =
  "A observação não pode ter CPF (nem outro número de 11 dígitos). Nada foi feito.";
export const MOTIVO_INVALIDO =
  "Escolha um dos números da lista. Nada foi feito.";
export const EMPRESA_EM_USO =
  "A empresa está gravando algo agora. Tente de novo em instantes. Nada foi feito.";
export const MUDOU_NO_MEIO =
  "A situação da empresa mudou no meio do comando. Nada foi feito.";
export const AVISO_DOS_12_MESES =
  "Atenção: a suspensão passa de 12 meses. A virada do mês só recupera os últimos 12: os meses mais antigos ficam sem ronda, nem como não feita.";
export const RODE_A_VIRADA =
  "A virada do mês não rodou. Rode agora: pnpm rondas:virar-mes";

/** Uma observação que não se escreve dado de pessoa: avisado na pergunta. */
const PERGUNTA_DA_OBSERVACAO = `Observação (opcional, até ${TAMANHO_DA_OBSERVACAO} letras; não escreva nome, telefone nem outro dado de pessoa): `;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Empresa = {
  id: string;
  nome: string;
  criado_em: Date;
  suspensa_desde: Date | null;
  pessoas: number;
  ativas: number;
};

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Põe a empresa no contexto do banco, até o fim da transação. */
export const entrarNaEmpresa = (dono: Dono, id: string) =>
  dono.query("select set_config('app.organizacao_id', $1, true)", [id]);

/** Pergunta o id e mostra o que é a empresa. Null: não há o que fazer. */
export async function escolher(
  terminal: Terminal,
  dono: Dono,
): Promise<Empresa | null> {
  const id = (
    await terminal.perguntar("Id da empresa (veja em pnpm empresas:listar): ")
  )
    .trim()
    .toLowerCase();
  const empresa = UUID.test(id)
    ? await emTransacao(dono, async () => {
        await entrarNaEmpresa(dono, id);
        const { rows } = await dono.query<Empresa>(
          `select o.id, o.nome, o.criado_em, o.suspensa_desde,
                  (select count(*)::int from public.membro m
                    where m.organizacao_id = o.id) as pessoas,
                  (select count(*)::int from public.membro m
                    where m.organizacao_id = o.id and m.situacao = 'ativo') as ativas
             from public.organizacao o
            where o.id = $1`,
          [id],
        );
        return rows[0];
      })
    : undefined;
  if (!empresa) {
    terminal.dizer(EMPRESA_NAO_ENCONTRADA);
    return null;
  }
  // Nome se repete, e o Master o muda: quem decide é o id.
  terminal.dizer(`Nome: ${paraOTerminal(empresa.nome, 120)}`);
  terminal.dizer(`Id: ${empresa.id}`);
  terminal.dizer(`Criada em: ${dia(empresa.criado_em)}`);
  terminal.dizer(`Pessoas: ${empresa.pessoas} (${empresa.ativas} ativas)`);
  return empresa;
}

/** A pessoa digita o nome mostrado; espaços nas pontas não contam. */
export async function confirmou(
  terminal: Terminal,
  nome: string,
): Promise<boolean> {
  const digitado = (
    await terminal.perguntar("Para confirmar, digite o nome da empresa: ")
  ).trim();
  const certo =
    digitado !== "" &&
    (digitado === nome.trim() || digitado === paraOTerminal(nome, 120).trim());
  if (!certo) terminal.dizer(NADA_FEITO);
  return certo;
}

/**
 * CPF nunca vai para a auditoria, e a linha da plataforma não se apaga pela
 * aplicação. Pelo formato, sem conferir os dígitos: 11 dígitos, soltos ou com
 * a pontuação de CPF (ou espaços). Os caracteres que não se veem saem antes.
 */
function temCpf(texto: string): boolean {
  const limpo = texto.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return /(?<!\d)\d{3}[\s.\p{Pd}]{0,3}\d{3}[\s.\p{Pd}]{0,3}\d{3}[\s.\p{Pd}/]{0,3}\d{2}(?!\d)/u.test(
    limpo,
  );
}

async function observacao(terminal: Terminal): Promise<string | null> {
  const digitado = (await terminal.perguntar(PERGUNTA_DA_OBSERVACAO)).trim();
  if (temCpf(digitado)) {
    // Sem repetir o que foi digitado.
    terminal.dizer(OBSERVACAO_COM_CPF);
    return null;
  }
  const texto = paraOTerminal(digitado, TAMANHO_DA_OBSERVACAO + 1);
  if (texto.length <= TAMANHO_DA_OBSERVACAO) return texto;
  terminal.dizer(OBSERVACAO_LONGA);
  return null;
}

/**
 * Muda a situação e grava as duas trilhas, tudo ou nada. Na fila da empresa:
 * quem está no meio de uma mudança termina antes, e quem vem depois já a lê
 * suspensa.
 */
async function mudar(
  terminal: Terminal,
  dono: Dono,
  empresa: Empresa,
  suspender: boolean,
  motivo: string,
): Promise<boolean> {
  try {
    await emTransacao(dono, async () => {
      await dono.query("set local lock_timeout = '5s'");
      await dono.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [chaveDaFila(empresa.id)],
      );
      await entrarNaEmpresa(dono, empresa.id);
      const { rowCount } = await dono.query(
        suspender
          ? `update public.organizacao set suspensa_desde = now()
              where id = $1 and suspensa_desde is null`
          : `update public.organizacao set suspensa_desde = null
              where id = $1 and suspensa_desde is not null`,
        [empresa.id],
      );
      // Fora do contexto, ou já mudada: o banco altera ZERO linhas SEM erro.
      // Sem exatamente uma, nada se grava.
      if (rowCount !== 1) throw new Error(MUDOU_NO_MEIO);
      // A linha da empresa: sem autor, sem IP e SEM motivo.
      await dono.query(
        `insert into public.auditoria
           (organizacao_id, acao, alvo_tipo, alvo_id)
         values ($1, $2, 'organizacao', $3)`,
        [
          empresa.id,
          suspender ? "empresa.suspensa" : "empresa.reativada",
          empresa.id,
        ],
      );
      await entrarNaEmpresa(dono, "");
      await auditar(dono, {
        acao: suspender
          ? "plataforma.empresa_suspensa"
          : "plataforma.empresa_reativada",
        atorUsuarioId: null,
        alvoTipo: "organizacao",
        alvoId: empresa.id,
        // Reativar sem observação não grava motivo vazio.
        dados: motivo ? { motivo } : {},
      });
    });
    return true;
  } catch (erro) {
    if ((erro as { code?: string }).code === "55P03") {
      terminal.dizer(EMPRESA_EM_USO);
      return false;
    }
    if ((erro as Error).message === MUDOU_NO_MEIO) {
      terminal.dizer(MUDOU_NO_MEIO);
      return false;
    }
    throw erro;
  }
}

export async function suspenderEmpresa(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const empresa = await escolher(terminal, dono);
  if (!empresa) return false;
  if (empresa.suspensa_desde) {
    // Repetir não muda a data nem grava de novo.
    terminal.dizer(
      `Já está suspensa desde ${dia(empresa.suspensa_desde)}. Nada foi feito.`,
    );
    return false;
  }
  terminal.dizer(MOTIVOS.map((m, i) => `${i + 1}) ${m}`).join("  "));
  const escolha = (await terminal.perguntar("Motivo (número): ")).trim();
  const motivo = /^[1-9]$/.test(escolha)
    ? MOTIVOS[Number(escolha) - 1]
    : undefined;
  if (!motivo) {
    terminal.dizer(MOTIVO_INVALIDO);
    return false;
  }
  const obs = await observacao(terminal);
  if (obs === null) return false;
  if (!(await confirmou(terminal, empresa.nome))) return false;
  const feito = await mudar(
    terminal,
    dono,
    empresa,
    true,
    obs ? `${motivo}: ${obs}` : motivo,
  );
  if (feito)
    terminal.dizer("Empresa suspensa. Ninguém dela entra até reativar.");
  return feito;
}

/**
 * Reativa e roda a virada do mês em seguida: os meses parados ganham ronda
 * agora, e não na tela de quem entrar primeiro. `virar` vem de fora porque a
 * virada usa a conexão da APLICAÇÃO, que este módulo não abre.
 */
export async function reativarEmpresa(
  terminal: Terminal,
  dono: Dono,
  virar: () => Promise<boolean>,
): Promise<boolean> {
  const empresa = await escolher(terminal, dono);
  if (!empresa) return false;
  if (!empresa.suspensa_desde) {
    terminal.dizer("Não está suspensa. Nada foi feito.");
    return false;
  }
  terminal.dizer(`Suspensa desde: ${dia(empresa.suspensa_desde)}`);
  const haUmAno = new Date();
  haUmAno.setUTCFullYear(haUmAno.getUTCFullYear() - 1);
  if (empresa.suspensa_desde < haUmAno) terminal.dizer(AVISO_DOS_12_MESES);
  const obs = await observacao(terminal);
  if (obs === null) return false;
  if (!(await confirmou(terminal, empresa.nome))) return false;
  if (!(await mudar(terminal, dono, empresa, false, obs))) return false;
  terminal.dizer("Empresa reativada.");
  // A reativação já vale: a virada que falha não a desfaz, só avisa.
  const virou = await virar().catch(() => false);
  if (!virou) terminal.dizer(RODE_A_VIRADA);
  return virou;
}
