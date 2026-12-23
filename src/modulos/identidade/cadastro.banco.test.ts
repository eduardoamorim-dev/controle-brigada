import "@/db/teste/ambiente";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import { criarConta } from "./acoes";
import { auth } from "./auth";
import { contadorDoDestinatarioPorIp, contadorDoIp } from "./limite";
import { apagarLinksVencidos } from "./limpeza";
import { PISO_DO_CADASTRO_MS } from "./piso";
import { tentativaEntrada } from "./schema";
import {
  cadastrar,
  cadastrarComo,
  confirmar,
  contaDe,
  DO_TERCEIRO,
  definir,
  formulario,
  INVALIDO,
  idDe,
  linksDe,
  logar,
  nomeDe,
  novoEmail,
  novoIp,
  OUTRA,
  PAINEL,
  pedirSenha,
  prepararTestes,
  RECUSADA,
  reenviar,
  resposta,
  SENHA,
  saida,
  sessoesDe,
  TROCADA,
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

describe("cadastro", () => {
  it("responde igual para e-mail novo e já cadastrado", async () => {
    const existente = novoEmail();
    await criarContaConfirmada(existente, SENHA);
    const novo = novoEmail();

    for (const email of [novo, existente]) {
      const inicio = Date.now();
      expect(await cadastrar(email, OUTRA)).toBe("redirect:/confira-seu-email");
      expect(Date.now() - inicio).toBeGreaterThanOrEqual(
        PISO_DO_CADASTRO_MS - 5,
      );
    }

    const [aoNovo, aoExistente] = caixaDeSaida;
    expect(caixaDeSaida).toHaveLength(2);
    expect(aoNovo.para).toBe(novo);
    expect(aoNovo.texto).toContain("confirmar-email#");
    expect(aoExistente.para).toBe(existente);
    expect(aoExistente.texto).not.toContain("confirmar-email");
    expect(aoExistente.texto).toContain("/esqueci-a-senha");
    expect(await linksDe(existente)).toHaveLength(0);
    expect(JSON.stringify(caixaDeSaida)).not.toContain("Nome Digitado");
    expect(await logar(existente)).toBe(PAINEL);
  }, 60_000);

  it("guarda só o resumo do token e não abre sessão", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const [link] = await linksDe(email);
    expect(link.tokenHash).not.toContain(ultimoToken());
    expect((await contaDe(email))[0].emailVerified).toBe(false);
    expect(await sessoesDe(email)).toHaveLength(0);
  });

  // Cinco cadastros são cinco senhas: nenhum link ativa nenhuma delas.
  it("pedidos simultâneos: uma conta, e nenhuma senha passa a valer", async () => {
    const email = novoEmail();
    await Promise.all(Array.from({ length: 5 }, () => cadastrar(email)));
    await aguardarEnvios();
    expect(await contaDe(email)).toHaveLength(1);
    const links = caixaDeSaida.map((m) => tokenDe(m.texto));
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const r of await Promise.all(links.map(confirmar))) {
      expect(r).toMatchObject(VARIAS);
    }
    expect((await contaDe(email))[0].emailVerified).toBe(false);
  }, 60_000);

  it("e-mail novo e antigo calculam um hash de senha cada", async () => {
    const existente = novoEmail();
    await criarContaConfirmada(existente, SENHA);
    const hash = vi.spyOn((await auth.$context).password, "hash");
    await cadastrar(novoEmail());
    expect(hash).toHaveBeenCalledTimes(1);
    await cadastrar(existente);
    expect(hash).toHaveBeenCalledTimes(2);
  }, 60_000);
});

describe("outra pessoa usa o mesmo e-mail", () => {
  it("o link não ativa nenhuma senha: a dona cria a dela", async () => {
    const email = novoEmail();
    await cadastrarComo(email, "Terceiro", DO_TERCEIRO);
    await cadastrarComo(email, "Dona", SENHA);
    const daDona = ultimoToken();
    caixaDeSaida.length = 0;

    expect(await confirmar(daDona)).toMatchObject(VARIAS);
    await aguardarEnvios();
    expect(ultima()).toContain("/nova-senha#");
    expect((await contaDe(email))[0].emailVerified).toBe(false);
    expect(await linksDe(email)).toHaveLength(2);

    expect(await definir(ultimoToken())).toBe(TROCADA);
    // O nome é o do cadastro mais recente, não o de quem chegou primeiro.
    expect(await nomeDe(email)).toBe("Dona");
    expect(await logar(email, DO_TERCEIRO)).toMatchObject(RECUSADA);
    expect(await logar(email, OUTRA)).toBe(PAINEL);
  }, 60_000);

  it("mesmo chegando antes e gastando a própria cota", async () => {
    const email = novoEmail();
    for (let i = 0; i < 5; i++) await cadastrar(email, DO_TERCEIRO);
    expect(caixaDeSaida).toHaveLength(3);
    await cadastrarComo(email, "Dona", SENHA);
    expect(await confirmar(ultimoToken())).toMatchObject(VARIAS);
    expect(await logar(email, DO_TERCEIRO)).toMatchObject(RECUSADA);
  }, 60_000);

  it.each([
    ["antes", true],
    ["depois", false],
  ])(
    "reenvio com o terceiro %s: vai o link de senha",
    async (_q, antes) => {
      const email = novoEmail();
      const dona = () => cadastrarComo(email, "Dona", SENHA);
      const terceiro = () => cadastrarComo(email, "Terceiro", DO_TERCEIRO);
      for (const passo of antes ? [terceiro, dona] : [dona, terceiro]) {
        await passo();
      }
      novoIp();
      caixaDeSaida.length = 0;
      await reenviar(email);
      expect(caixaDeSaida).toHaveLength(1);
      expect(ultima()).toContain("/nova-senha#");
      expect(ultima()).not.toContain("confirmar-email");
      expect(await definir(ultimoToken())).toBe(TROCADA);
      expect(await logar(email, OUTRA)).toBe(PAINEL);
      expect(await logar(email, DO_TERCEIRO)).toMatchObject(RECUSADA);
    },
    60_000,
  );

  it("a faxina de vencidos não muda o que o reenvio manda", async () => {
    const email = novoEmail();
    await cadastrarComo(email, "Terceiro", DO_TERCEIRO);
    await cadastrarComo(email, "Dona", SENHA);
    await db.execute(sql`update confirmacao_email
      set expira_em = now() - interval '1 second'
      where usuario_id = ${await idDe(email)}`);
    await apagarLinksVencidos();
    novoIp();
    caixaDeSaida.length = 0;
    await reenviar(email);
    expect(ultima()).toContain("/nova-senha#");
  }, 60_000);

  it("um cadastro sem cota de envio também conta no reenvio", async () => {
    const email = novoEmail();
    await cadastrar(email, DO_TERCEIRO);
    for (let i = 0; i < 2; i++) await cadastrar(email, DO_TERCEIRO);
    caixaDeSaida.length = 0;
    // A quarta da mesma origem já não envia nada.
    await cadastrar(email, SENHA);
    expect(caixaDeSaida).toHaveLength(0);
    novoIp();
    await reenviar(email);
    expect(ultima()).toContain("/nova-senha#");
  }, 60_000);

  it("um cadastro só: o reenvio confirma a senha dele", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const original = ultimoToken();
    await reenviar(email);
    expect(ultima()).toContain("confirmar-email#");
    expect(ultimoToken()).not.toBe(original);
    expect(await confirmar(ultimoToken())).toBe(PAINEL);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("sem cota, o cadastro é guardado se houver vaga", async () => {
    const email = novoEmail();
    for (let i = 0; i < 3; i++) await cadastrar(email, DO_TERCEIRO);
    const antes = (await linksDe(email)).length;
    caixaDeSaida.length = 0;
    await cadastrar(email, SENHA);
    expect(caixaDeSaida).toHaveLength(0);
    expect(await linksDe(email)).toHaveLength(antes + 1);
  }, 60_000);

  it("5 cópias da mesma senha não escondem um segundo cadastro", async () => {
    const email = novoEmail();
    await cadastrar(email, DO_TERCEIRO);
    for (let i = 0; i < 4; i++) {
      novoIp();
      await reenviar(email);
    }
    expect(await linksDe(email)).toHaveLength(5);
    // Gasta a cota desta origem sem criar outro cadastro.
    novoIp();
    for (let i = 0; i < 3; i++) await pedirSenha(email);
    const { chave } = contadorDoDestinatarioPorIp(email, requisicao.ip);
    await db.insert(tentativaEntrada).values({
      chave,
      falhas: 3,
      bloqueadoAte: new Date(Date.now() + 60_000),
    });
    caixaDeSaida.length = 0;
    await cadastrar(email, SENHA);
    expect(caixaDeSaida).toHaveLength(0);
    expect(await linksDe(email)).toHaveLength(5);

    novoIp();
    await reenviar(email);
    expect(ultima()).toContain("/nova-senha#");
  }, 60_000);

  it("no máximo 5 pendentes; quem não envia não expulsa", async () => {
    const email = novoEmail();
    for (let i = 1; i <= 6; i++) {
      await cadastrarComo(email, `Pessoa ${i}`, `senha-numero-${i}-longa`);
    }
    expect(await linksDe(email)).toHaveLength(5);
    const [primeiro, segundo] = caixaDeSaida.map((m) => tokenDe(m.texto));

    // Estoura a cota de uma origem: os extras não tiram o link de ninguém.
    for (let i = 0; i < 4; i++) await cadastrar(email, DO_TERCEIRO);
    const antes = (await linksDe(email)).map((l) => l.tokenHash).sort();
    await cadastrar(email, DO_TERCEIRO);
    expect((await linksDe(email)).map((l) => l.tokenHash).sort()).toEqual(
      antes,
    );
    expect(await confirmar(primeiro)).toMatchObject(INVALIDO);
    expect(segundo).not.toBe("");
  }, 60_000);
});

describe("nada no formulário muda a resposta", () => {
  async function doisCasos() {
    const existente = novoEmail();
    await criarContaConfirmada(existente, SENHA);
    return [novoEmail(), existente];
  }

  it("byte nulo no nome: erro de campo nos dois casos", async () => {
    for (const email of await doisCasos()) {
      const r = await resposta(() =>
        criarConta({}, formulario({ nome: "ab\0cd", email, senha: SENHA })),
      );
      expect(r).toMatchObject({ campos: { nome: "Informe seu nome." } });
    }
  });

  it("byte nulo na senha: mesma resposta nos dois casos", async () => {
    for (const email of await doisCasos()) {
      expect(await cadastrar(email, "senha\0bem-longa-1")).toBe(
        "redirect:/confira-seu-email",
      );
    }
  }, 60_000);

  it("qualquer falha do cadastro: piso, mesmo destino e log sem dados", async () => {
    const casos = await doisCasos();
    const contexto = await auth.$context;
    vi.spyOn(contexto.password, "hash").mockRejectedValue(
      new TypeError(`estourou ${casos.join(" ")}`),
    );
    for (const email of casos) {
      const inicio = Date.now();
      expect(await cadastrar(email)).toBe("redirect:/confira-seu-email");
      expect(Date.now() - inicio).toBeGreaterThanOrEqual(
        PISO_DO_CADASTRO_MS - 5,
      );
    }
    const tudo = saida.join("\n");
    expect(tudo).toContain("[cadastro] falhou");
    for (const email of casos) expect(tudo).not.toContain(email);
  }, 60_000);

  it("identificador com byte nulo na entrada: a frase de sempre", async () => {
    expect(await logar("ab\0cd@exemplo.test")).toMatchObject({
      erro: expect.stringMatching(/^E-mail, CPF ou senha/),
    });
    const [linha] = await db
      .select()
      .from(tentativaEntrada)
      .where(eq(tentativaEntrada.chave, contadorDoIp(requisicao.ip).chave));
    expect(linha).toMatchObject({ falhas: 1, emAndamento: 0 });
  });
});
