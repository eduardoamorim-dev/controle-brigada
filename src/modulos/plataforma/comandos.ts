import "server-only";
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { AcaoDaPlataforma } from "@/modulos/auditoria/catalogo";
import { pareceEmail } from "@/modulos/identidade/cpf";
import {
  TAMANHO_MAXIMO_DA_SENHA,
  TAMANHO_MINIMO_DA_SENHA,
} from "@/modulos/identidade/regra-da-senha";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { type Dono, emTransacao } from "./dono";
import { paraOTerminal } from "./texto";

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
>;

type Registro = {
  acao: AcaoDosComandos;
  atorUsuarioId: string | null;
  alvoId?: string;
  /**
   * `conta` e `por` são e-mails, e só de conta da plataforma: nunca e-mail de
   * pessoa de empresa, nunca CPF. São as chaves que a leitura mostra (0035).
   */
  dados: { conta?: string; por?: string; quantas?: number };
};

/** Linha de auditoria da plataforma: sem empresa. */
async function auditar(dono: Dono, r: Registro) {
  await dono.query(
    `insert into public.auditoria
       (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados)
     values (null, $1, $2, $3, $4, $5::jsonb)`,
    [
      r.atorUsuarioId,
      r.acao,
      r.alvoId ? "usuario" : null,
      r.alvoId ?? null,
      JSON.stringify({ origem: ORIGEM, ...r.dados }),
    ],
  );
}

const email = (digitado: string) => digitado.trim().toLowerCase();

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
  // ".invalid" nunca é endereço de verdade, e é onde moram os endereços
  // internos das contas de CPF: nenhum deles é de uma pessoa da plataforma.
  if (
    !pareceEmail(endereco) ||
    endereco.length > 254 ||
    endereco.endsWith(".invalid")
  ) {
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
    | { feito: false; frase: string; recusa?: Registro };
  const fim = await emTransacao<Fim>(dono, async () => {
    // As duas contas travadas até o fim: quem prova é super admin NESTA hora,
    // e ninguém tira a marca dele nem mexe no alvo no meio. Em ordem de id,
    // para duas remoções cruzadas não se travarem uma à outra.
    const { rows } = await dono.query<Conta>(
      `select u.id, u.email, u.super_admin,
              (select a.password from public.account a
                where a.user_id = u.id and a.provider_id = 'credential'
                limit 1) as hash
         from public."user" u
        where u.email = any($1::text[])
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
    if (!conta?.super_admin) return { feito: false, frase: NAO_E_SUPER_ADMIN };

    // Apagar a conta apaga em cascata os vínculos com empresa. Conta marcada
    // não tem vínculo (chave da 0033); se tiver, por marca posta à mão, parar.
    const { rows: vinculos } = await dono.query<{ n: number }>(
      "select count(*)::int as n from public.membro where usuario_id = $1",
      [conta.id],
    );
    if (vinculos[0].n > 0) return { feito: false, frase: TEM_VINCULO };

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
    }>("select id, nome, criado_em from public.plataforma_empresas()");
    await auditar(dono, {
      acao: "plataforma.empresas_listadas",
      atorUsuarioId: null,
      dados: { quantas: rows.length },
    });
    return rows;
  });
  for (const e of empresas) {
    terminal.dizer(
      `${e.criado_em.toISOString().slice(0, 10)}  ${e.id}  ${paraOTerminal(e.nome)}`,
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
  criado_em: Date;
  acao: string | null;
  alvo_tipo: string | null;
  alvo_id: string | null;
  ator_usuario_id: string | null;
  origem: string | null;
  conta: string | null;
  por: string | null;
};

/**
 * Mostra a auditoria da plataforma (as linhas sem empresa), mais nova
 * primeiro, pela função fechada da 0035. Tudo o que vem do banco é texto de
 * outra pessoa: passa por `paraOTerminal` antes de ir para a tela.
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
  const { rows } = await dono.query<LinhaDaTrilha>(
    `select criado_em, acao, alvo_tipo, alvo_id, ator_usuario_id, origem, conta, por
       from public.plataforma_auditoria(now() - make_interval(days => $1::int), $2::int)`,
    [dias, LINHAS_POR_VEZ],
  );
  for (const l of rows) {
    terminal.dizer(
      [
        l.criado_em.toISOString().slice(0, 19).replace("T", " "),
        paraOTerminal(l.acao, 60),
        `alvo=${paraOTerminal(l.alvo_tipo, 20)}:${paraOTerminal(l.alvo_id, 40)}`,
        `autor=${paraOTerminal(l.ator_usuario_id, 40)}`,
        `origem=${paraOTerminal(l.origem, 40)}`,
        `conta=${paraOTerminal(l.conta, 80)}`,
        `por=${paraOTerminal(l.por, 80)}`,
      ].join("  "),
    );
  }
  terminal.dizer(
    rows.length === LINHAS_POR_VEZ
      ? `${rows.length} linhas (o máximo por vez): pode haver mais antigas; peça menos dias.`
      : rows.length === 1
        ? "1 linha."
        : `${rows.length} linhas.`,
  );
  return true;
}
