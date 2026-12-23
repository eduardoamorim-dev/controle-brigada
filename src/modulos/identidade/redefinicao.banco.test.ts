import "@/db/teste/ambiente";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { cpfAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  caixaDeSaida,
  enviadorDeMemoria,
} from "@/modulos/notificacoes/memoria";
import { definirNovaSenha, trocarSenha, validarLinkDeSenha } from "./acoes";
import { emailInterno } from "./conta-cpf";
import { PISO_DO_CADASTRO_MS } from "./piso";
import { aparelho, redefinicaoSenha, user } from "./schema";
import {
  cadastrar,
  comEnvios,
  confirmar,
  contaDe,
  DO_TERCEIRO,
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
  resposta,
  SENHA,
  saida,
  sessoesDe,
  TROCADA,
  tokenDe,
  ultima,
  ultimoToken,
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

describe("esqueci a senha", () => {
  it("responde igual com e sem conta, com o piso", async () => {
    const com = novoEmail();
    await criarContaConfirmada(com, SENHA);
    const sem = novoEmail();
    const respostas = [];
    for (const email of [com, sem]) {
      const inicio = Date.now();
      const r = (await pedirSenha(email)) as { aviso: string };
      expect(Date.now() - inicio).toBeGreaterThanOrEqual(
        PISO_DO_CADASTRO_MS - 5,
      );
      respostas.push(r.aviso);
    }
    expect(respostas[0]).toContain("15 minutos");
    expect(respostas[1]).toBe(respostas[0]);
    expect(caixaDeSaida.map((m) => m.para)).toEqual([com]);
  });

  it("o link vale 15 minutos e validar não o gasta", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    await pedirSenha(email);
    const token = ultimoToken();
    const [link] = await db
      .select()
      .from(redefinicaoSenha)
      .where(eq(redefinicaoSenha.usuarioId, await idDe(email)));
    expect(link.tokenHash).not.toContain(token);
    const minutos =
      (link.expiraEm.getTime() - link.criadoEm.getTime()) / 60_000;
    expect(minutos).toBeCloseTo(15, 1);

    expect(await validarLinkDeSenha(token)).toEqual({});
    expect(await validarLinkDeSenha(token)).toEqual({});
    await db.execute(sql`update redefinicao_senha
      set expira_em = now() - interval '1 second'
      where usuario_id = ${await idDe(email)}`);
    expect(await validarLinkDeSenha(token)).toMatchObject(INVALIDO);
    expect(await definir(token)).toMatchObject(INVALIDO);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("recusa argumento que não é texto", async () => {
    expect(await validarLinkDeSenha({} as never)).toMatchObject(INVALIDO);
  });

  it("senha recusada pela regra não queima o link", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    await pedirSenha(email);
    const token = ultimoToken();
    for (const senha of ["curta", "x".repeat(129)]) {
      expect(await definir(token, senha)).toMatchObject({
        campos: { senha: expect.any(String) },
      });
    }
    expect(await definir(token)).toBe(TROCADA);
  });

  it("troca a senha, encerra tudo, avisa e não entra sozinho", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    await db
      .update(user)
      .set({ trocarSenha: true })
      .where(eq(user.email, email));
    await pedirSenha(email);
    const primeiro = ultimoToken();
    await pedirSenha(email);
    const segundo = ultimoToken();
    const velhos = await plantar(email);
    for (let i = 0; i < 6; i++) await logar(email, DO_TERCEIRO);
    requisicao.gravados.clear();
    caixaDeSaida.length = 0;

    expect(await definir(segundo)).toBe(TROCADA);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(requisicao.gravados.size).toBe(0);
    expect(
      await db
        .select()
        .from(aparelho)
        .where(eq(aparelho.usuarioId, velhos.usuarioId)),
    ).toHaveLength(0);
    expect((await contaDe(email))[0].trocarSenha).toBe(false);
    expect(caixaDeSaida.map((m) => m.assunto)).toEqual([
      "Sua senha do Controle de Brigada foi trocada",
    ]);
    // O outro link pedido antes também morreu.
    expect(await definir(primeiro)).toMatchObject(INVALIDO);
    // Quem se trancou errando consegue entrar.
    expect(await logar(email, OUTRA)).toBe(PAINEL);
    expect(await logar(email, SENHA)).toMatchObject(RECUSADA);
  }, 60_000);

  it("quem nunca confirmou redefine e entra", async () => {
    const email = novoEmail();
    await cadastrar(email, DO_TERCEIRO);
    const confirmacao = ultimoToken();
    await pedirSenha(email);
    expect(await definir(ultimoToken())).toBe(TROCADA);
    expect((await contaDe(email))[0].emailVerified).toBe(true);
    expect(await linksDe(email)).toHaveLength(0);
    expect(await confirmar(confirmacao)).toMatchObject(INVALIDO);
    expect(await logar(email, OUTRA)).toBe(PAINEL);
    expect(await logar(email, DO_TERCEIRO)).toMatchObject(RECUSADA);
  });

  it("conta só com CPF: silêncio, e nada a confirma", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const interno = emailInterno();
    await db
      .update(user)
      .set({ tipoConta: "cpf", username: cpfAleatorio(), email: interno })
      .where(eq(user.email, email));
    caixaDeSaida.length = 0;
    expect(await pedirSenha(interno)).toMatchObject({
      aviso: expect.any(String),
    });
    expect(caixaDeSaida).toHaveLength(0);
    expect((await contaDe(interno))[0].emailVerified).toBe(false);
  });

  it("de 10 definições simultâneas, no máximo uma vale", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    await pedirSenha(email);
    const token = ultimoToken();
    const respostas = await Promise.all(
      Array.from({ length: 10 }, () =>
        resposta(() =>
          definirNovaSenha({}, formulario({ token, senha: OUTRA })),
        ),
      ),
    );
    await aguardarEnvios();
    expect(respostas.filter((r) => r === TROCADA)).toHaveLength(1);
    // O contador é do link: 5 por vez.
    expect(
      respostas.filter(
        (r) => (r as { motivo?: string }).motivo === "muitas-tentativas",
      ).length,
    ).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it("3 e-mails a cada 15 min por origem, com teto no endereço", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    for (let i = 0; i < 5; i++) await pedirSenha(email);
    expect(caixaDeSaida).toHaveLength(3);
    for (let ip = 0; ip < 4; ip++) {
      novoIp();
      for (let i = 0; i < 3; i++) await pedirSenha(email);
    }
    expect(caixaDeSaida).toHaveLength(10);
  }, 60_000);

  it("10 pedidos por hora do mesmo IP", async () => {
    for (let i = 0; i < 10; i++) await pedirSenha(novoEmail());
    expect(await pedirSenha(novoEmail())).toMatchObject({
      motivo: "muitas-tentativas",
    });
  }, 60_000);

  it("esgotar o cadastro não trava a recuperação", async () => {
    const email = novoEmail();
    for (let i = 0; i < 4; i++) await cadastrar(email);
    caixaDeSaida.length = 0;
    await pedirSenha(email);
    expect(ultima()).toContain("/nova-senha#");
  }, 60_000);

  it("trocar a senha logado avisa e mata o link pedido antes", async () => {
    const email = novoEmail();
    const { cookie } = await criarContaConfirmada(email, SENHA);
    await pedirSenha(email);
    const token = ultimoToken();
    caixaDeSaida.length = 0;
    requisicao.cookie = cookie;
    expect(
      await comEnvios(() =>
        trocarSenha({}, formulario({ atual: SENHA, nova: OUTRA })),
      ),
    ).toBe(PAINEL);
    expect(caixaDeSaida.map((m) => m.para)).toEqual([email]);
    expect(await definir(token)).toMatchObject(INVALIDO);
  });
});

describe("log do link de senha", () => {
  it("nem token nem link, mesmo quando o envio falha", async () => {
    const email = novoEmail();
    await criarContaConfirmada(email, SENHA);
    let token = "";
    vi.spyOn(enviadorDeMemoria, "enviar").mockImplementation(async (m) => {
      token ||= tokenDe(m.texto);
      throw new Error(`falhou ${m.para} ${m.texto}`);
    });
    await pedirSenha(email);
    expect(await definir(token)).toBe(TROCADA);
    const tudo = saida.join("\n");
    expect(token).not.toBe("");
    expect(tudo).toContain("[email] Error");
    expect(tudo).not.toContain(token);
    expect(tudo).not.toContain("nova-senha#");
    expect(tudo).not.toContain(email);
  });
});
