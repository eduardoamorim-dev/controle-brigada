import "@/db/teste/ambiente";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { cpfAleatorio, marcarPlataforma } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import * as envios from "@/modulos/notificacoes/enviar";
import { aguardarEnvios, enviador } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import { criarConta, trocarSenha } from "./acoes";
import { auth } from "./auth";
import { emailInterno } from "./conta-cpf";
import * as limite from "./limite";
import { contadorDaNovaSenha } from "./limite";
import { apagarContasNaoConfirmadas } from "./limpeza";
import { linkParaNovaSenha, redefinirSenha } from "./redefinicao";
import {
  account,
  aparelho,
  confirmacaoEmail,
  redefinicaoSenha,
  user,
} from "./schema";
import * as sessao from "./sessao";
import { redefinirSenhaDoSuperAdmin, type Terminal } from "./superadmin";
import {
  CONFIRMADO,
  cadastrar,
  cadastrarComo,
  confirmar,
  contaDe,
  contagem,
  definir,
  formulario,
  INVALIDO,
  idDe,
  linksDe,
  logar,
  novoEmail,
  novoIp,
  OUTRA,
  PAINEL,
  pedirSenha,
  plantar,
  prepararTestes,
  RECUSADA,
  reenviar,
  resposta,
  SENHA,
  SESSAO,
  sessoesDe,
  tokenDe,
  ultima,
  ultimoToken,
  VARIAS,
} from "./teste/apoio";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

prepararTestes();

const DA_DONA = "senha-nova-da-dona-1";
const DO_INTRUSO = "senha-do-intruso-123";

async function confirmada() {
  const email = novoEmail();
  await criarContaConfirmada(email, SENHA);
  return email;
}

/** Redefine pela camada de dados, como a tela de senha nova faria. */
async function redefinir(email: string) {
  const token = tokenDe((await linkParaNovaSenha(email)) ?? "");
  const { password } = await auth.$context;
  expect(
    await redefinirSenha(token, await password.hash(DA_DONA)),
  ).not.toBeNull();
}

// Só o dono do banco põe a marca.
const virarSuperAdmin = (email: string) => marcarPlataforma({ email });

describe("senha trocada no meio", () => {
  it("entrada: a sessão de quem usou a senha antiga não sobra", async () => {
    const email = await confirmada();
    const { password } = await auth.$context;
    const conferir = password.verify;
    vi.spyOn(password, "verify").mockImplementationOnce(async (dados) => {
      const certa = await conferir(dados);
      await redefinir(email);
      return certa;
    });

    expect(await logar(email, SENHA)).toMatchObject(RECUSADA);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(requisicao.gravados.get(SESSAO) ?? "").toBe("");
  });

  async function logado() {
    const email = novoEmail();
    requisicao.cookie = (await criarContaConfirmada(email, SENHA)).cookie;
    return email;
  }
  const trocar = () =>
    resposta(() =>
      trocarSenha({}, formulario({ atual: SENHA, nova: DO_INTRUSO })),
    );

  it("troca: redefinição terminada antes de gravar não é desfeita", async () => {
    const email = await logado();
    const { password } = await auth.$context;
    const calcular = password.hash;
    vi.spyOn(password, "hash").mockImplementationOnce(async (senha) => {
      await redefinir(email);
      return calcular(senha);
    });

    expect(await trocar()).toBe("redirect:/entrar");
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(await logar(email, DO_INTRUSO)).toMatchObject(RECUSADA);
    expect(await logar(email, DA_DONA)).toBe(PAINEL);
  });

  it("troca: redefinição ao mesmo tempo prevalece", async () => {
    const email = await logado();
    const { password } = await auth.$context;
    const conferir = password.verify;
    let outra: Promise<void> | undefined;
    vi.spyOn(password, "verify").mockImplementationOnce(async (dados) => {
      outra = redefinir(email);
      return conferir(dados);
    });

    await trocar();
    await outra;
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(await logar(email, DO_INTRUSO)).toMatchObject(RECUSADA);
    expect(await logar(email, DA_DONA)).toBe(PAINEL);
  });
});

/**
 * Segura a linha da conta com FOR KEY SHARE. Um UPDATE comum passa por cima; só
 * quem pede FOR UPDATE espera. Assim o teste falha se a trava sumir.
 */
async function esperaPelaTrava(email: string, acao: () => Promise<unknown>) {
  const id = await idDe(email);
  let terminou = false;
  let pendente: Promise<unknown> | undefined;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from "user" where id = ${id} for key share`);
    pendente = acao().finally(() => {
      terminou = true;
    });
    await new Promise((r) => setTimeout(r, 600));
    expect(terminou).toBe(false);
  });
  return pendente;
}

describe("travas da conta", () => {
  it("confirmar o e-mail espera a trava", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    expect(await esperaPelaTrava(email, () => confirmar(token))).toBe(PAINEL);
  });

  it("redefinir a senha espera a trava", async () => {
    const email = await confirmada();
    await pedirSenha(email);
    const token = ultimoToken();
    await esperaPelaTrava(email, () => definir(token));
    expect(await logar(email, OUTRA)).toBe(PAINEL);
  });
});

describe("marca do navegador que fez o cadastro", () => {
  const MARCA = "brigada.cadastro";

  it("outro navegador confirma, mas não entra", async () => {
    const email = novoEmail();
    await cadastrar(email);
    requisicao.gravados.clear();
    expect(await confirmar(ultimoToken())).toBe(CONFIRMADO);
    expect(await sessoesDe(email)).toHaveLength(0);
  });

  it("o reenvio leva a marca junto", async () => {
    const email = novoEmail();
    await cadastrar(email);
    await reenviar(email);
    expect(await confirmar(ultimoToken())).toBe(PAINEL);
  });

  it("vai em todo cadastro, exista a conta ou não", async () => {
    const email = await confirmada();
    await cadastrar(email);
    expect(requisicao.gravados.get(MARCA)).toMatch(/^[\w-]{43}$/);
  });

  it("se a sessão não abrir, manda entrar", async () => {
    const email = novoEmail();
    await cadastrar(email);
    vi.spyOn(auth.api, "abrirSessaoConfirmada").mockRejectedValueOnce(
      new Error("fora"),
    );
    expect(await confirmar(ultimoToken())).toBe(CONFIRMADO);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("sessão sem senha: nem conta não confirmada, nem super admin", async () => {
    const abrir = async (email: string) =>
      auth.api.abrirSessaoConfirmada({
        body: { usuarioId: await idDe(email) },
        headers: new Headers(),
      });
    // Controle: a mesma chamada abre a sessão de uma conta comum confirmada.
    await expect(abrir(await confirmada())).resolves.toEqual({
      token: expect.any(String),
    });

    const pendente = novoEmail();
    await cadastrar(pendente);
    const dono = await confirmada();
    await virarSuperAdmin(dono);
    for (const email of [pendente, dono]) {
      await expect(abrir(email)).rejects.toMatchObject({ status: "FORBIDDEN" });
    }
  });
});

describe("pendentes e links", () => {
  it("provedor fora do ar: o reenvio não guarda linha nem expulsa link", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const chegou = ultimoToken();
    vi.spyOn(enviador, "enviar").mockRejectedValue(new Error("fora"));
    for (let i = 0; i < 6; i++) {
      novoIp();
      await reenviar(email);
    }
    expect(await linksDe(email)).toHaveLength(1);
    expect(await confirmar(chegou)).toBe(PAINEL);
  }, 60_000);

  it("provedor fora do ar: os cadastros não passam do teto", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const chegou = ultimoToken();
    vi.spyOn(enviador, "enviar").mockRejectedValue(new Error("fora"));
    for (let i = 0; i < 8; i++) {
      novoIp();
      await cadastrar(email);
    }
    expect(await linksDe(email)).toHaveLength(5);
    // O que chegou continua valendo (e há várias senhas: não ativa nenhuma).
    expect(await confirmar(chegou)).toMatchObject(VARIAS);
  }, 60_000);

  it("link antigo, sem cadastro junto, mantém a senha da conta", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    await db
      .update(confirmacaoEmail)
      .set({ nome: null, hashSenha: null, cadastroHash: null })
      .where(eq(confirmacaoEmail.usuarioId, await idDe(email)));
    expect(await confirmar(token)).toBe(CONFIRMADO);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("conta só com CPF não recebe reenvio nem link de senha", async () => {
    const email = novoEmail();
    const interno = emailInterno();
    await cadastrar(email);
    await db
      .update(user)
      .set({
        tipoConta: "cpf",
        username: String(Date.now()).slice(-11),
        email: interno,
      })
      .where(eq(user.email, email));
    caixaDeSaida.length = 0;
    await reenviar(interno);
    await pedirSenha(interno);
    expect(caixaDeSaida).toHaveLength(0);
  });

  it("conta com link de senha valendo não é apagada", async () => {
    const email = novoEmail();
    await cadastrar(email);
    await pedirSenha(email);
    await db.execute(sql`update "user"
      set created_at = now() - interval '8 days' where email = ${email}`);
    await db
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, await idDe(email)));
    await apagarContasNaoConfirmadas();
    expect(await contaDe(email)).toHaveLength(1);
  });

  it("redefinir libera quem tinha errado a senha até travar", async () => {
    const email = await confirmada();
    for (let i = 0; i < 5; i++) await logar(email, DO_INTRUSO);
    expect(await logar(email)).toMatchObject({
      erro: expect.stringMatching(/^Muitas tentativas/),
    });
    await pedirSenha(email);
    await definir(ultimoToken());
    expect(await logar(email, OUTRA)).toBe(PAINEL);
  }, 60_000);

  it("link que não vale não conta tentativa", async () => {
    const token = "a".repeat(43);
    expect(await definir(token)).toMatchObject(INVALIDO);
    expect(await contagem(contadorDaNovaSenha(token).chave)).toBeUndefined();
  });
});

describe("casos que escapavam", () => {
  it("a senha do primeiro cadastro, só na conta, conta no reenvio", async () => {
    const email = novoEmail();
    await cadastrarComo(email, "Terceiro", DO_INTRUSO);
    await db
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, await idDe(email)));
    await cadastrarComo(email, "Dona", SENHA);
    caixaDeSaida.length = 0;
    novoIp();
    await reenviar(email);
    expect(ultima()).toContain("/nova-senha#");
  }, 60_000);

  it("conta sem linha de senha ganha uma na redefinição", async () => {
    const email = await confirmada();
    await db.delete(account).where(eq(account.userId, await idDe(email)));
    await pedirSenha(email);
    await definir(ultimoToken());
    expect(await logar(email, OUTRA)).toBe(PAINEL);
  });

  it("redefinir libera também o contador do CPF", async () => {
    const email = await confirmada();
    const cpf = cpfAleatorio();
    await db.update(user).set({ username: cpf }).where(eq(user.email, email));
    for (let i = 0; i < 5; i++) await logar(cpf, DO_INTRUSO);
    expect(await logar(cpf)).toMatchObject({
      erro: expect.stringMatching(/^Muitas tentativas/),
    });
    await pedirSenha(email);
    await definir(ultimoToken());
    expect(await logar(cpf, OUTRA)).toBe(PAINEL);
  }, 60_000);

  // Hoje toda sessão é de e-mail confirmado; a guarda vale para quando conta
  // só com CPF puder entrar. Por isso a sessão aqui é forjada.
  it("trocar a senha não escreve para endereço interno", async () => {
    const email = novoEmail();
    requisicao.cookie = (await criarContaConfirmada(email, SENHA)).cookie;
    const real = await sessao.obterSessao();
    if (!real) throw new Error("sem sessão");
    vi.spyOn(sessao, "obterSessao").mockResolvedValue({
      ...real,
      user: { ...real.user, emailVerified: false },
    });
    caixaDeSaida.length = 0;
    await resposta(() =>
      trocarSenha({}, formulario({ atual: SENHA, nova: OUTRA })),
    );
    await aguardarEnvios();
    expect(caixaDeSaida).toHaveLength(0);
  });

  it("o e-mail de confirmação avisa para só confirmar se foi você", async () => {
    await cadastrar(novoEmail());
    expect(ultima()).toContain("Só confirme se foi você");
  });

  it("sem cota, várias senhas não dizem que o link foi enviado", async () => {
    const email = novoEmail();
    await cadastrarComo(email, "Terceiro", DO_INTRUSO);
    await cadastrarComo(email, "Dona", SENHA);
    const token = ultimoToken();
    for (let i = 0; i < 3; i++) {
      expect(await confirmar(token)).toMatchObject(VARIAS);
    }
    expect(await confirmar(token)).toMatchObject({
      motivo: "muitas-tentativas",
    });
    expect(await linksDe(email)).toHaveLength(2);
  }, 60_000);

  it("a linha do segundo cadastro existe antes do envio", async () => {
    const email = novoEmail();
    await cadastrarComo(email, "Dona", SENHA);
    // Nada do segundo plano roda: o que estiver gravado veio antes da resposta.
    // (Prender só o envio não basta: o piso de 1 s daria tempo de gravar.)
    const adiadas: (() => Promise<void>)[] = [];
    vi.spyOn(envios, "enviarDepois").mockImplementation((tarefa) => {
      adiadas.push(tarefa);
    });
    novoIp();
    await resposta(() =>
      criarConta({}, formulario({ nome: "Outra", email, senha: DO_INTRUSO })),
    );
    expect(await linksDe(email)).toHaveLength(2);
    expect(adiadas).toHaveLength(1);
    for (const tarefa of adiadas) await tarefa();
  }, 60_000);

  it("redefinição logo após a conferência não deixa aparelho", async () => {
    const email = await confirmada();
    const limpar = limite.limparTentativas;
    // O primeiro passo da entrada depois de conferir a sessão.
    vi.spyOn(limite, "limparTentativas").mockImplementationOnce(
      async (contador) => {
        await redefinir(email);
        await limpar(contador);
      },
    );
    expect(await logar(email, SENHA)).toBe(PAINEL);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(
      await db
        .select()
        .from(aparelho)
        .where(eq(aparelho.usuarioId, await idDe(email))),
    ).toHaveLength(0);
  });

  it("se a senha mudou, o aparelho não é lembrado", async () => {
    const email = await confirmada();
    const { password } = await auth.$context;
    const conferir = password.verify;
    vi.spyOn(password, "verify").mockImplementationOnce(async (dados) => {
      const certa = await conferir(dados);
      await redefinir(email);
      return certa;
    });
    await logar(email, SENHA);
    expect(
      await db
        .select()
        .from(aparelho)
        .where(eq(aparelho.usuarioId, await idDe(email))),
    ).toHaveLength(0);
  });
});

describe("super admin não recupera senha por e-mail", () => {
  it("o pedido responde igual e não envia nada", async () => {
    const comum = await pedirSenha(await confirmada());
    const dono = await confirmada();
    await virarSuperAdmin(dono);
    caixaDeSaida.length = 0;
    novoIp();
    expect(await pedirSenha(dono)).toMatchObject({
      aviso: (comum as { aviso: string }).aviso,
    });
    expect(caixaDeSaida).toHaveLength(0);
  });

  it("um link já emitido deixa de valer", async () => {
    const email = await confirmada();
    await pedirSenha(email);
    const token = ultimoToken();
    await virarSuperAdmin(email);
    expect(await definir(token)).toMatchObject(INVALIDO);
    const { password } = await auth.$context;
    expect(await redefinirSenha(token, await password.hash(OUTRA))).toBeNull();
    expect(await logar(email, SENHA)).toBe(PAINEL);
  });
});

/** Um terminal que responde na ordem e guarda o que foi dito. */
function terminal(respostas: string[]) {
  const ditos: string[] = [];
  const proxima = async (pergunta: string) => {
    ditos.push(pergunta);
    return respostas.shift() ?? "";
  };
  const t: Terminal = {
    perguntar: proxima,
    perguntarEmSegredo: proxima,
    dizer: (recado) => void ditos.push(recado),
  };
  return { t, ditos };
}

describe("comando de senha do super admin", () => {
  const hashDe = async (email: string) =>
    (
      await db
        .select({ hash: account.password })
        .from(account)
        .where(eq(account.userId, await idDe(email)))
    )[0].hash;

  it.each([
    ["conta comum", false, (e: string) => [e, DA_DONA, DA_DONA, e]],
    ["senha curta", true, (e: string) => [e, "curta", "curta", e]],
    ["senhas diferentes", true, (e: string) => [e, DA_DONA, OUTRA, e]],
    ["sem confirmar", true, (e: string) => [e, DA_DONA, DA_DONA, "sim"]],
  ])("recusa: %s", async (_caso, superAdmin, respostas) => {
    const email = await confirmada();
    if (superAdmin) await virarSuperAdmin(email);
    const antes = await hashDe(email);
    const { t } = terminal(respostas(email));
    expect(await redefinirSenhaDoSuperAdmin(t)).toBe(false);
    expect(await hashDe(email)).toBe(antes);
  });

  it("troca, encerra tudo e registra sem a senha", async () => {
    const email = await confirmada();
    await pedirSenha(email);
    await virarSuperAdmin(email);
    const { usuarioId } = await plantar(email);
    const linksDeSenha = () =>
      db.$count(redefinicaoSenha, eq(redefinicaoSenha.usuarioId, usuarioId));
    expect(await linksDeSenha()).toBe(1);
    const { t, ditos } = terminal([email, DA_DONA, DA_DONA, email]);

    expect(await redefinirSenhaDoSuperAdmin(t)).toBe(true);

    expect(await linksDeSenha()).toBe(0);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(
      await db.select().from(aparelho).where(eq(aparelho.usuarioId, usuarioId)),
    ).toHaveLength(0);
    expect(ditos.join(" ")).not.toContain(DA_DONA);
    // Auditoria sem empresa não aparece para a aplicação: lê como o dono.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    try {
      const { rows } = await dono.query(
        "select acao, dados, gravado_pelo_dono from auditoria where alvo_id = $1",
        [usuarioId],
      );
      expect(rows.map((r) => r.acao)).toEqual(["superadmin.senha_redefinida"]);
      // Este comando grava pela conexão da APLICAÇÃO: o banco anota isso
      // (0036), e a linha sai na segunda lista de auditoria:plataforma. É
      // por haver linhas de verdade assim que a leitura mostra as duas
      // listas em vez de esconder o que a aplicação gravou.
      expect(rows.map((r) => r.gravado_pelo_dono)).toEqual([false]);
      expect(JSON.stringify(rows)).not.toContain(DA_DONA);
    } finally {
      await dono.end();
    }
    await aguardarEnvios();
    expect(ultima()).not.toContain(DA_DONA);
    expect(await logar(email, DA_DONA)).toBe(PAINEL);
  });
});
