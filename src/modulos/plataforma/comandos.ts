import "server-only";
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { AcaoDaPlataforma } from "@/modulos/auditoria/catalogo";
import {
  TAMANHO_MAXIMO_DA_SENHA,
  TAMANHO_MINIMO_DA_SENHA,
} from "@/modulos/identidade/regra-da-senha";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { type Dono, emTransacao } from "./dono";
import { campo, paraOTerminal } from "./texto";

// Os comandos da área do super admin. Não há tela: rodam no servidor, num
// terminal, com a conexão do dono do banco (dono.ts). Cada um é um diálogo:
// pergunta tudo, porque argumento e variável ficariam no histórico.
//
// Senha, CPF e token nunca entram em argumento, variável, saída nem
// auditoria. A senha só existe na resposta de `perguntarEmSegredo` e no hash.

// Este arquivo não importa nada que abra a conexão da APLICAÇÃO nem que leia
// a configuração dela (@/db, @/env): os comandos rodam só com a do dono, e
// não devem depender de a aplicação estar configurada (plataforma.test.ts).

const ORIGEM = "comando no servidor";

/** Id de conta, no formato dos outros ids sorteados do sistema. */
const novoId = () => randomBytes(32).toString("base64url");

/**
 * As ações que estes comandos gravam, tiradas do catálogo da auditoria. Todas
 * sem empresa: nenhuma empresa as lê, e nenhuma tela precisa de frase para
 * elas. Nome que saia do catálogo deixa de compilar aqui.
 */
type AcaoDosComandos = Extract<
  AcaoDaPlataforma,
  | "superadmin.criado"
  | "superadmin.removido"
  | "superadmin.remocao_recusada"
  | "plataforma.empresas_listadas"
  | "plataforma.auditoria_lida"
  | "plataforma.empresa_suspensa"
  | "plataforma.empresa_reativada"
  | "plataforma.dados_exportados"
  | "plataforma.cargos_atualizados"
  | "plataforma.anunciante_cadastrado"
  | "plataforma.anunciante_alterado"
  | "plataforma.anunciante_desativado"
  | "plataforma.anunciante_reativado"
  | "plataforma.anunciante_contato_visto"
>;

type Registro = {
  acao: AcaoDosComandos;
  atorUsuarioId: string | null;
  /** Sem dizer, o alvo é uma conta. */
  alvoTipo?: "organizacao" | "anunciante";
  alvoId?: string;
  /**
   * `conta` e `por` são e-mails, e só de conta da plataforma: nunca e-mail de
   * pessoa de empresa, nunca CPF. São as chaves que a leitura mostra (0035).
   */
  dados: { conta?: string; por?: string; quantas?: number; motivo?: string };
};

/** Linha de auditoria da plataforma: sem empresa. */
export async function auditar(dono: Dono, r: Registro) {
  await dono.query(
    `insert into public.auditoria
       (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados)
     values (null, $1, $2, $3, $4, $5::jsonb)`,
    [
      r.atorUsuarioId,
      r.acao,
      r.alvoId ? (r.alvoTipo ?? "usuario") : null,
      r.alvoId ?? null,
      JSON.stringify({ origem: ORIGEM, ...r.dados }),
    ],
  );
}

const email = (digitado: string) => digitado.trim().toLowerCase();

/**
 * E-mail que serve para uma conta da plataforma. A conferência da entrada
 * (`pareceEmail`) só olha se há um "@", porque lá o endereço já existe ou
 * não; aqui ele vai NASCER, e uma conta marcada com e-mail "@" ou com espaço
 * ficaria no banco sem ninguém conseguir usar. Algo antes do "@", um domínio
 * com ponto, sem espaço, aspas nem caractere que não se imprime.
 * ".invalid" nunca é endereço de verdade, e é onde moram os endereços
 * internos das contas de CPF: nenhum deles é de uma pessoa da plataforma.
 */
export function emailServe(endereco: string): boolean {
  return (
    endereco.length <= 254 &&
    // O domínio é feito de pedaços separados por UM ponto, nenhum vazio:
    // "a@x..test" e "a@.x.test" não servem.
    /^[^\s@"'<>\\]+@(?:[^\s@"'<>\\.]+\.)+[^\s@"'<>\\.]+$/.test(endereco) &&
    paraOTerminal(endereco, 254) === endereco &&
    !endereco.endsWith(".invalid")
  );
}

// ---------------------------------------------------------------- criar

export const JA_TEM_CONTA =
  "Já existe conta com esse e-mail. Conta que já existe não vira super admin. Nada foi criado.";

/**
 * Cria uma conta de super admin: já confirmada, com a marca e com a senha.
 * Cada pessoa tem a sua (não há limite escrito): conta dividida não diz quem
 * fez o quê.
 */
export async function criarSuperAdmin(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const nome = (await terminal.perguntar("Nome da pessoa: ")).trim();
  if (nome.length < 2 || nome.length > 80 || paraOTerminal(nome) !== nome) {
    terminal.dizer("O nome precisa ter de 2 a 80 letras. Nada foi criado.");
    return false;
  }
  const endereco = email(await terminal.perguntar("E-mail: "));
  if (!emailServe(endereco)) {
    terminal.dizer("Esse e-mail não serve. Nada foi criado.");
    return false;
  }
  const senha = await terminal.perguntarEmSegredo("Senha: ");
  if (
    senha.length < TAMANHO_MINIMO_DA_SENHA ||
    senha.length > TAMANHO_MAXIMO_DA_SENHA
  ) {
    terminal.dizer(
      `A senha precisa ter de ${TAMANHO_MINIMO_DA_SENHA} a ${TAMANHO_MAXIMO_DA_SENHA} caracteres. Nada foi criado.`,
    );
    return false;
  }
  if ((await terminal.perguntarEmSegredo("Repita a senha: ")) !== senha) {
    terminal.dizer("As senhas não conferem. Nada foi criado.");
    return false;
  }
  const confirmacao = await terminal.perguntar(
    `Isto cria uma conta que manda na plataforma. Digite ${endereco} para confirmar: `,
  );
  if (email(confirmacao) !== endereco) {
    terminal.dizer("Não confirmado. Nada foi criado.");
    return false;
  }

  // O mesmo hash da biblioteca de login, que auth.ts não troca.
  const hash = await hashPassword(senha);
  const id = novoId();
  const criada = await emTransacao(dono, async () => {
    // `on conflict`: se o e-mail já existe (inclusive criado neste instante
    // por outro), nada é inserido e nada é promovido.
    const { rowCount } = await dono.query(
      `insert into public."user"
         (id, name, email, email_verified, tipo_conta, super_admin, created_at, updated_at)
       values ($1, $2, $3, true, 'email', true, now(), now())
       on conflict (email) do nothing`,
      [id, nome, endereco],
    );
    if (rowCount !== 1) return false;
    await dono.query(
      `insert into public.account
         (id, user_id, account_id, provider_id, password, created_at, updated_at)
       values ($1, $2, $2, 'credential', $3, now(), now())`,
      [novoId(), id, hash],
    );
    await auditar(dono, {
      acao: "superadmin.criado",
      atorUsuarioId: id,
      alvoId: id,
      dados: { conta: endereco },
    });
    return true;
  });
  terminal.dizer(criada ? "Super admin criado." : JA_TEM_CONTA);
  return criada;
}

// -------------------------------------------------------------- remover

/**
 * Uma frase só para e-mail que não é de super admin e para senha errada: o
 * terminal não diz qual dos dois foi.
 */
export const NAO_PROVADO =
  "Não confirmado: e-mail de super admin ou senha não conferem. Nada foi removido.";
export const NAO_E_SUPER_ADMIN =
  "Não há super admin com esse e-mail. Nada foi removido.";
export const TEM_VINCULO =
  "Essa conta tem vínculo com empresa. Apagá-la apagaria dado de empresa: não removo. Nada foi removido.";
/** O que se digita para aceitar ficar sem nenhum super admin. */
export const PALAVRA_DA_ULTIMA = "REMOVER";
export const AVISO_DA_ULTIMA = `Esta é a ÚLTIMA conta de super admin: depois disto a plataforma fica sem nenhuma, até o dono do banco criar outra (superadmin:criar). Digite ${PALAVRA_DA_ULTIMA} para apagar mesmo assim: `;

type Conta = {
  id: string;
  email: string;
  super_admin: boolean;
  hash: string | null;
};

/**
 * Apaga uma conta de super admin. Quem remove PROVA quem é: o e-mail de super
 * admin dele e a senha, conferida contra o hash pela biblioteca de login. Uma
 * tentativa por execução. A tentativa recusada também fica na auditoria.
 *
 * Apaga a conta inteira, e não só a marca: não sobra credencial viva de quem
 * já mandou na plataforma. A auditoria guarda em texto quem foi removido e
 * por quem, sem depender de a conta existir.
 */
export async function removerSuperAdmin(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const alvo = email(
    await terminal.perguntar("E-mail do super admin a remover: "),
  );
  const confirmacao = await terminal.perguntar(
    `Isto APAGA a conta e encerra as sessões dela. Digite ${paraOTerminal(alvo)} de novo para confirmar: `,
  );
  if (email(confirmacao) !== alvo || !alvo) {
    terminal.dizer("Não confirmado. Nada foi removido.");
    return false;
  }
  const meu = email(await terminal.perguntar("Seu e-mail de super admin: "));
  const senha = await terminal.perguntarEmSegredo("Sua senha: ");
  // Um hash de verdade, de senha nenhuma, feito SEMPRE (e fora da transação):
  // quando o e-mail de quem remove não é de super admin, a senha é conferida
  // contra ele. Assim os dois caminhos fazem o mesmo trabalho, um hash e uma
  // conferência, e a demora não diz qual dos dois foi.
  const hashDeNinguem = await hashPassword(novoId());

  type Fim =
    | { feito: true }
    | { feito: false; ultima: true }
    | { feito: false; ultima?: false; frase: string; recusa?: Registro };
  // Uma tentativa inteira, numa transação. `aceitaZero`: quem remove já leu
  // o aviso de que esta é a última conta e confirmou.
  const tentar = (aceitaZero: boolean) =>
    emTransacao<Fim>(dono, async () => {
      // Travadas até o fim: as duas contas do pedido E TODAS as de super
      // admin. Quem prova é super admin NESTA hora, ninguém mexe no alvo no
      // meio, e o "sobra alguma?" não muda debaixo dos pés: sem travar as
      // outras, duas pessoas se removendo ao mesmo tempo contavam uma à outra
      // e a plataforma ficava sem nenhuma, sem aviso. Numa consulta SÓ e em
      // ordem de id: travar as duas primeiro e o resto depois deixaria duas
      // remoções presas uma na outra.
      const { rows } = await dono.query<Conta>(
        `select u.id, u.email, u.super_admin,
              (select a.password from public.account a
                where a.user_id = u.id and a.provider_id = 'credential'
                limit 1) as hash
         from public."user" u
        where u.super_admin or u.email = any($1::text[])
        order by u.id
          for update of u`,
        [[alvo, meu]],
      );
      const quem = rows.find((c) => c.email === meu);
      const conta = rows.find((c) => c.email === alvo);
      const ehAdmin = Boolean(quem?.super_admin);

      const hash = ehAdmin && quem?.hash ? quem.hash : hashDeNinguem;
      const confere = await verifyPassword({ hash, password: senha });
      if (!ehAdmin || !quem?.hash || !confere) {
        return {
          feito: false,
          frase: NAO_PROVADO,
          recusa: {
            acao: "superadmin.remocao_recusada",
            // Só o que é de conta da plataforma entra na trilha: e-mail digitado
            // que não é de super admin pode ser de qualquer pessoa.
            atorUsuarioId: ehAdmin && quem ? quem.id : null,
            alvoId: conta?.super_admin ? conta.id : undefined,
            dados: {
              ...(conta?.super_admin && { conta: conta.email }),
              ...(ehAdmin && quem && { por: quem.email }),
            },
          },
        };
      }
      // Daqui para baixo quem remove JÁ provou: a recusa também vai para a
      // trilha, com quem tentou. O e-mail do alvo só entra se for de conta da
      // plataforma; de quem não é, fica só o id, que não é dado de contato.
      if (!conta?.super_admin) {
        return {
          feito: false,
          frase: NAO_E_SUPER_ADMIN,
          recusa: {
            acao: "superadmin.remocao_recusada",
            atorUsuarioId: quem.id,
            alvoId: conta?.id,
            dados: { por: quem.email },
          },
        };
      }

      // Apagar a conta apaga em cascata os vínculos com empresa. Conta marcada
      // não tem vínculo (chave da 0033); se tiver, por marca posta à mão, parar.
      const { rows: vinculos } = await dono.query<{ n: number }>(
        "select count(*)::int as n from public.membro where usuario_id = $1",
        [conta.id],
      );
      if (vinculos[0].n > 0) {
        return {
          feito: false,
          frase: TEM_VINCULO,
          recusa: {
            acao: "superadmin.remocao_recusada",
            atorUsuarioId: quem.id,
            // Só o id: a conta é também de uma pessoa de empresa, e o e-mail
            // dela não vai para uma linha que nenhuma empresa lê nem apaga.
            alvoId: conta.id,
            dados: { por: quem.email },
          },
        };
      }

      // A última conta de super admin: nada é apagado sem a pessoa ler o aviso.
      // A pergunta é feita FORA desta transação (ninguém fica com conta travada
      // esperando alguém digitar), e a tentativa recomeça do zero, com a senha
      // conferida de novo. Só se sabe disto depois de provar: antes, o comando
      // não diz nada sobre conta nenhuma.
      // "Sobra alguma?" sai das linhas já travadas acima: depois de esperar
      // outra remoção, a conta que ela apagou não vem mais.
      if (
        !aceitaZero &&
        !rows.some((c) => c.super_admin && c.id !== conta.id)
      ) {
        return { feito: false, ultima: true };
      }

      // Sessões, senha, aparelhos conhecidos e links pendentes vão junto, pelas
      // chaves em cascata da conta.
      await dono.query(`delete from public."user" where id = $1`, [conta.id]);
      await auditar(dono, {
        acao: "superadmin.removido",
        atorUsuarioId: quem.id,
        alvoId: conta.id,
        dados: { conta: conta.email, por: quem.email },
      });
      return { feito: true };
    });

  let fim = await tentar(false);
  if (!fim.feito && fim.ultima) {
    const resposta = (await terminal.perguntar(AVISO_DA_ULTIMA)).trim();
    if (resposta !== PALAVRA_DA_ULTIMA) {
      terminal.dizer("Não confirmado. Nada foi removido.");
      return false;
    }
    fim = await tentar(true);
  }
  // Com `aceitaZero` a tentativa nunca devolve `ultima`; a linha existe para
  // o compilador saber disso daqui para baixo.
  if (!fim.feito && fim.ultima) return false;

  if (fim.feito) {
    terminal.dizer("Super admin removido. A conta foi apagada.");
    return true;
  }
  // A transação da tentativa não gravou nada; a linha da recusa vai sozinha.
  if (fim.recusa) await auditar(dono, fim.recusa);
  terminal.dizer(fim.frase);
  return false;
}

// --------------------------------------------------------------- listar

/**
 * Lista as empresas: id, nome e quando foi criada, pela função fechada da
 * 0035. Cada listagem deixa uma linha na auditoria da plataforma.
 */
export async function listarEmpresas(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const empresas = await emTransacao(dono, async () => {
    const { rows } = await dono.query<{
      id: string;
      nome: string;
      criado_em: Date;
      suspensa_desde: Date | null;
    }>(
      "select id, nome, criado_em, suspensa_desde from public.plataforma_empresas()",
    );
    await auditar(dono, {
      acao: "plataforma.empresas_listadas",
      atorUsuarioId: null,
      dados: { quantas: rows.length },
    });
    return rows;
  });
  for (const e of empresas) {
    terminal.dizer(
      `${e.criado_em.toISOString().slice(0, 10)}  ${e.id}  ${paraOTerminal(e.nome)}${
        e.suspensa_desde
          ? `  [suspensa desde ${e.suspensa_desde.toISOString().slice(0, 10)}]`
          : ""
      }`,
    );
  }
  terminal.dizer(
    empresas.length === 1 ? "1 empresa." : `${empresas.length} empresas.`,
  );
  return true;
}

// ------------------------------------------------------------ auditoria

export const LINHAS_POR_VEZ = 200;

type LinhaDaTrilha = {
  id: string;
  criado_em: Date;
  /** O mesmo instante em texto (UTC), com os microssegundos do banco. */
  instante: string;
  acao: string | null;
  alvo_tipo: string | null;
  alvo_id: string | null;
  ator_usuario_id: string | null;
  origem: string | null;
  conta: string | null;
  por: string | null;
  gravado_por: string | null;
  motivo: string | null;
};

export const TITULO_DO_DONO =
  "== Gravado pelo dono do banco (os comandos do servidor) ==";
export const TITULO_DAS_OUTRAS =
  "== Gravado pela aplicação, ou de antes de o banco anotar quem grava. A aplicação consegue escrever aqui o que quiser: uma linha destas, sozinha, não prova nada. ==";
export const LEITURAS_ESCONDIDAS =
  "As leituras desta trilha e as listagens de empresas não aparecem aqui; responda s na última pergunta para vê-las.";
export const ATE_INVALIDO =
  'Não entendi o "até quando": deixe vazio, escreva um dia (AAAA-MM-DD) ou cole a marca do rodapé. Nada foi lido.';

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MARCA = new RegExp(
  `^(\\d{4}-\\d{2}-\\d{2})T(\\d{2}:\\d{2}:\\d{2}\\.\\d{6})Z/(${UUID})$`,
);

/**
 * O dia existe no calendário (2026-02-30 não existe) e cabe na conta? O ano
 * 0000 o banco não aceita, e o dia seguinte a 9999-12-31 tem cinco algarismos:
 * os dois quebrariam a consulta em vez de sair com a frase pronta.
 */
function diaExiste(dia: string): boolean {
  if (dia.startsWith("0000") || dia.startsWith("9999")) return false;
  const data = new Date(`${dia}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(dia);
}

/**
 * De onde a leitura começa a andar para trás: nada (agora), um dia inteiro
 * ("2026-12-24": tudo até o fim dele, em UTC) ou a marca do rodapé (o instante
 * e o id da última linha mostrada). `null` quando não é nenhum dos três: o
 * que não se entende não vira "agora".
 */
export function lerAte(
  digitado: string,
): { ate: string | null; ateId: string | null } | null {
  if (digitado === "") return { ate: null, ateId: null };
  const marca = MARCA.exec(digitado);
  if (marca) {
    const [, dia, hora, id] = marca;
    // Tem de existir: o banco quebraria com um 30 de fevereiro ou uma hora 25.
    if (!diaExiste(dia) || Number.isNaN(Date.parse(`${dia}T${hora}Z`))) {
      return null;
    }
    return { ate: `${dia}T${hora}Z`, ateId: id };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(digitado) && diaExiste(digitado)) {
    const seguinte = new Date(`${digitado}T00:00:00Z`);
    seguinte.setUTCDate(seguinte.getUTCDate() + 1);
    // Sem id: "antes da meia-noite do dia seguinte".
    return { ate: seguinte.toISOString(), ateId: null };
  }
  return null;
}

/**
 * Mostra a auditoria da plataforma (as linhas sem empresa), mais nova
 * primeiro, pela função fechada da 0037, em duas listas: o que o DONO do
 * banco gravou, e o resto. Quem diz qual é qual é o banco (um gatilho anota
 * quem gravou cada linha), e cada lista tem o seu limite: linhas da
 * aplicação, por muitas que sejam, não tiram do alto as do dono.
 *
 * As próprias leituras e as listagens de empresas ficam fora da lista do dono,
 * a não ser que se peça: senão, com o tempo, tiravam da tela os atos de
 * verdade. Para ver além das 200 linhas, o rodapé de cada lista dá uma marca,
 * que se cola em "Até quando". Os dias contam para trás a partir do "até".
 *
 * Tudo o que vem do banco é texto de outra pessoa: cada campo sai limpo e
 * entre aspas (`campo`). Cada leitura deixa uma linha na trilha.
 */
export async function lerAuditoriaDaPlataforma(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const digitado = (
    await terminal.perguntar("De quantos dias para trás? (Enter = 30): ")
  ).trim();
  const dias = digitado === "" ? 30 : Number(digitado);
  if (!/^\d{0,4}$/.test(digitado) || !Number.isInteger(dias) || dias < 1) {
    terminal.dizer("Informe um número de dias, de 1 a 9999.");
    return false;
  }
  const corte = lerAte(
    (
      await terminal.perguntar(
        "Até quando? (Enter = agora; um dia AAAA-MM-DD (UTC); ou a marca do rodapé): ",
      )
    ).trim(),
  );
  if (!corte) {
    terminal.dizer(ATE_INVALIDO);
    return false;
  }
  const comLeituras =
    (
      await terminal.perguntar(
        "Mostrar também as leituras desta trilha e as listagens de empresas? (s/N): ",
      )
    )
      .trim()
      .toLowerCase() === "s";

  const ler = async (doDono: boolean) =>
    (
      await dono.query<LinhaDaTrilha>(
        `select id, criado_em,
                to_char(criado_em at time zone 'UTC',
                        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as instante,
                acao, alvo_tipo, alvo_id, ator_usuario_id,
                origem, conta, por, gravado_por, motivo
           from public.plataforma_auditoria(
                  coalesce($2::timestamptz, now()) - make_interval(days => $1::int),
                  $2::timestamptz, $3::uuid, $4::int, $5::boolean, $6::boolean)`,
        [dias, corte.ate, corte.ateId, LINHAS_POR_VEZ, doDono, comLeituras],
      )
    ).rows;
  const { doDono, outras } = await emTransacao(dono, async () => {
    const lidas = { doDono: await ler(true), outras: await ler(false) };
    // Gravada depois de ler: esta leitura aparece na próxima, não nesta.
    await auditar(dono, {
      acao: "plataforma.auditoria_lida",
      atorUsuarioId: null,
      dados: { quantas: lidas.doDono.length + lidas.outras.length },
    });
    return lidas;
  });

  const mostrar = (titulo: string, linhas: LinhaDaTrilha[]) => {
    terminal.dizer(titulo);
    for (const l of linhas) {
      terminal.dizer(
        [
          l.criado_em.toISOString().slice(0, 19).replace("T", " "),
          `acao=${campo(l.acao, 60)}`,
          `alvo=${campo(l.alvo_tipo, 20)}:${campo(l.alvo_id, 40)}`,
          `autor=${campo(l.ator_usuario_id, 40)}`,
          `origem=${campo(l.origem, 40)}`,
          `conta=${campo(l.conta, 80)}`,
          `por=${campo(l.por, 80)}`,
          `motivo=${campo(l.motivo, 240)}`,
          `gravou=${campo(l.gravado_por, 40)}`,
        ].join("  "),
      );
    }
    const ultima = linhas.at(-1);
    terminal.dizer(
      linhas.length === LINHAS_POR_VEZ && ultima
        ? `${linhas.length} linhas (o máximo por vez). Para ver as anteriores, rode de novo e cole em "Até quando": ${ultima.instante}/${ultima.id}`
        : linhas.length === 1
          ? "1 linha."
          : `${linhas.length} linhas.`,
    );
  };
  mostrar(TITULO_DO_DONO, doDono);
  if (!comLeituras) terminal.dizer(LEITURAS_ESCONDIDAS);
  mostrar(TITULO_DAS_OUTRAS, outras);
  return true;
}
