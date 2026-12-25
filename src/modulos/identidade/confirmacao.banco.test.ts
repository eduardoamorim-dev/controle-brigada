import "@/db/teste/ambiente";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { cpfAleatorio, marcarPlataforma } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  caixaDeSaida,
  enviadorDeMemoria,
} from "@/modulos/notificacoes/memoria";
import { criarOrganizacao } from "@/modulos/organizacoes/servico";
import { criarConta } from "./acoes";
import { contadorDaConta, contadorDoDestinatario } from "./limite";
import { PISO_DO_CADASTRO_MS } from "./piso";
import { aparelho, confirmacaoEmail, user } from "./schema";
import { obterSessao } from "./sessao";
import {
  CONFIRMADO,
  cadastrar,
  confirmar,
  contaDe,
  contagem,
  empresas,
  envelhecer,
  formulario,
  INVALIDO,
  idDe,
  linksDe,
  logar,
  novoEmail,
  novoIp,
  OUTRA,
  PAINEL,
  plantar,
  prepararTestes,
  reenviar,
  resposta,
  SENHA,
  SESSAO,
  saida,
  sessoesDe,
  tokenDe,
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

describe("link de confirmação", () => {
  it("com menos de uma hora, confirma e abre a sessão", async () => {
    const email = novoEmail();
    await cadastrar(email);
    await envelhecer(email, 59);
    expect(await confirmar(ultimoToken())).toBe(PAINEL);
    expect(await sessoesDe(email)).toHaveLength(1);
    expect([...requisicao.gravados.keys()]).toContain("brigada.aparelho");

    const valor = requisicao.gravados.get(SESSAO);
    expect(valor).toBeTruthy();
    requisicao.cookie = `${SESSAO}=${encodeURIComponent(valor ?? "")}`;
    expect((await obterSessao())?.user.email).toBe(email);
  });

  it("com mais de uma hora, confirma e manda entrar", async () => {
    const email = novoEmail();
    await cadastrar(email);
    await envelhecer(email, 61);
    expect(await confirmar(ultimoToken())).toBe(CONFIRMADO);
    expect((await contaDe(email))[0].emailVerified).toBe(true);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(requisicao.gravados.has(SESSAO)).toBe(false);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("super admin nunca entra direto", async () => {
    const email = novoEmail();
    await cadastrar(email);
    await marcarPlataforma({ email });
    expect(await confirmar(ultimoToken())).toBe(CONFIRMADO);
    expect(await sessoesDe(email)).toHaveLength(0);
  });

  it("não troca a conta de quem já está logado", async () => {
    const outra = novoEmail();
    const { cookie } = await criarContaConfirmada(outra, SENHA);
    const email = novoEmail();
    await cadastrar(email);
    requisicao.cookie = cookie;
    expect(await confirmar(ultimoToken())).toMatchObject({
      aviso: expect.stringContaining("E-mail confirmado"),
    });
    expect((await contaDe(email))[0].emailVerified).toBe(true);
    expect(await sessoesDe(email)).toHaveLength(0);
  });

  it("de 10 confirmações simultâneas, uma passa", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    const respostas = await Promise.all(
      Array.from({ length: 10 }, () => confirmar(token)),
    );
    expect(respostas.filter((r) => r === PAINEL)).toHaveLength(1);
    expect(await sessoesDe(email)).toHaveLength(1);
  }, 60_000);

  it("vale por 24 horas, e vencido não confirma", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const [link] = await linksDe(email);
    const horas =
      (link.expiraEm.getTime() - link.criadoEm.getTime()) / 3_600_000;
    expect(horas).toBeCloseTo(24, 2);
    await db.execute(sql`update confirmacao_email
      set expira_em = now() - interval '1 second'
      where usuario_id = ${await idDe(email)}`);
    expect(await confirmar(ultimoToken())).toMatchObject(INVALIDO);
    expect((await contaDe(email))[0].emailVerified).toBe(false);
  });

  it("não vale para conta já confirmada, e nem sai outro", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.email, email));
    expect(await confirmar(token)).toMatchObject(INVALIDO);
    caixaDeSaida.length = 0;
    await reenviar(email);
    expect(caixaDeSaida).toHaveLength(0);
  });

  it("apaga sessões, aparelhos e os outros links", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    await reenviar(email);
    const velhos = await plantar(email);
    await envelhecer(email, 90);
    expect(await confirmar(token)).toBe(CONFIRMADO);
    expect(await sessoesDe(email)).toHaveLength(0);
    expect(await linksDe(email)).toHaveLength(0);
    expect(
      await db
        .select()
        .from(aparelho)
        .where(eq(aparelho.usuarioId, velhos.usuarioId)),
    ).toHaveLength(0);
  });

  it("5 entradas erradas de outro IP não travam a confirmação", async () => {
    const email = novoEmail();
    await cadastrar(email);
    novoIp();
    for (let i = 0; i < 6; i++) await logar(email, OUTRA);
    novoIp();
    expect(await confirmar(ultimoToken())).toBe(PAINEL);
    expect(await logar(email)).toBe(PAINEL);
  });

  it("zera os erros de entrada da conta", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const token = ultimoToken();
    for (let i = 0; i < 4; i++) await logar(email, OUTRA);
    const { chave } = contadorDaConta(email);
    expect(await contagem(chave)).toMatchObject({ falhas: 4 });
    await confirmar(token);
    expect(await contagem(chave)).toBeUndefined();
  });

  it("antes dele, a entrada é recusada como senha errada", async () => {
    const email = novoEmail();
    await cadastrar(email);
    const errada = (await logar(novoEmail(), OUTRA)) as { erro: string };
    for (let i = 0; i < 5; i++) {
      expect(await logar(email)).toMatchObject({ erro: errada.erro });
    }
    expect(await logar(email)).toMatchObject({
      erro: expect.stringMatching(/^Muitas tentativas/),
    });
  });

  it("uma sessão de conta não confirmada não vale", async () => {
    const email = novoEmail();
    const { id, cookie } = await criarContaConfirmada(email, SENHA);
    requisicao.cookie = cookie;
    expect(await obterSessao()).not.toBeNull();
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, id));
    expect(await obterSessao()).toBeNull();
  });
});

describe("quem não aceita novo cadastro", () => {
  it.each([
    ["já confirmada", { emailVerified: true }],
    ["com CPF", { username: cpfAleatorio() }],
    ["com senha provisória", { trocarSenha: true }],
    ["de super admin", "plataforma" as const],
    ["com empresa", null],
  ])("conta %s recebe só o aviso", async (_caso, mudanca) => {
    const email = novoEmail();
    await cadastrar(email);
    const [conta] = await contaDe(email);
    if (mudanca === "plataforma") {
      // Só o dono do banco põe a marca.
      await marcarPlataforma({ id: conta.id });
    } else if (mudanca) {
      await db.update(user).set(mudanca).where(eq(user.id, conta.id));
    } else {
      const empresa = await criarOrganizacao({
        usuarioId: conta.id,
        nomeDaEmpresa: "Empresa de teste",
        nomeDaUnidade: "Matriz",
        ip: "203.0.113.7",
      });
      if (empresa) empresas.push(empresa.organizacaoId);
      expect(empresa).toBeTruthy();
    }
    await db
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, conta.id));
    caixaDeSaida.length = 0;

    await cadastrar(email, OUTRA);
    expect(caixaDeSaida).toHaveLength(1);
    expect(caixaDeSaida[0].texto).not.toContain("confirmar-email");
    expect(await linksDe(email)).toHaveLength(0);
  });
});

describe("reenvio", () => {
  it("responde igual exista o que existir, e só envia ao pendente", async () => {
    const pendente = novoEmail();
    await cadastrar(pendente);
    const confirmado = novoEmail();
    await criarContaConfirmada(confirmado, SENHA);
    caixaDeSaida.length = 0;

    const respostas = [];
    for (const email of [pendente, confirmado, novoEmail()]) {
      const r = (await reenviar(email)) as { aviso: string };
      respostas.push(r.aviso);
    }
    expect(new Set(respostas).size).toBe(1);
    expect(caixaDeSaida.map((m) => m.para)).toEqual([pendente]);
  }, 60_000);

  it("3 e-mails por hora por origem, 10 no total do endereço", async () => {
    const email = novoEmail();
    await cadastrar(email);
    for (let i = 0; i < 5; i++) await reenviar(email);
    expect(caixaDeSaida).toHaveLength(3);
    for (let ip = 0; ip < 4; ip++) {
      novoIp();
      for (let i = 0; i < 3; i++) {
        expect(await reenviar(email)).toMatchObject({
          aviso: expect.any(String),
        });
      }
    }
    expect(caixaDeSaida).toHaveLength(10);
  }, 60_000);

  it("no máximo 10 pedidos por hora do mesmo IP", async () => {
    for (let i = 0; i < 10; i++) await reenviar(novoEmail());
    expect(await reenviar(novoEmail())).toMatchObject({
      erro: expect.stringMatching(/^Muitas tentativas/),
    });
  }, 60_000);
});

describe("log", () => {
  it("nem token nem link, mesmo quando o envio falha", async () => {
    const email = novoEmail();
    let token = "";
    vi.spyOn(enviadorDeMemoria, "enviar").mockImplementation(async (m) => {
      token = tokenDe(m.texto);
      throw new Error(`falhou ${m.para} ${m.texto}`);
    });
    expect(await cadastrar(email)).toBe("redirect:/confira-seu-email");
    await confirmar(token);
    await confirmar(token);
    const tudo = saida.join("\n");
    expect(token).not.toBe("");
    expect(tudo).toContain("[email] Error");
    expect(tudo).not.toContain(token);
    expect(tudo).not.toContain("confirmar-email");
    expect(tudo).not.toContain(email);
  });
});

describe("envio e tempo", () => {
  it("o reenvio também demora pelo menos o piso", async () => {
    const inicio = Date.now();
    await reenviar(novoEmail());
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(PISO_DO_CADASTRO_MS - 5);
  });

  it("a resposta não espera o envio", async () => {
    let soltar = () => {};
    const enviar = vi.spyOn(enviadorDeMemoria, "enviar").mockImplementation(
      () =>
        new Promise<void>((pronto) => {
          soltar = pronto;
        }),
    );
    const email = novoEmail();
    const r = await resposta(() =>
      criarConta({}, formulario({ nome: "Nome", email, senha: SENHA })),
    );
    expect(r).toBe("redirect:/confira-seu-email");
    await vi.waitFor(() => expect(enviar).toHaveBeenCalled());
    soltar();
    await aguardarEnvios();
  });

  it("falha do provedor devolve a cota", async () => {
    const email = novoEmail();
    const falha = vi
      .spyOn(enviadorDeMemoria, "enviar")
      .mockRejectedValue(new Error("fora do ar"));
    await cadastrar(email);
    for (let i = 0; i < 4; i++) await reenviar(email);
    expect(falha).toHaveBeenCalledTimes(5);
    expect(await contagem(contadorDoDestinatario(email).chave)).toMatchObject({
      falhas: 0,
    });
    falha.mockRestore();
    await reenviar(email);
    expect(caixaDeSaida).toHaveLength(1);
  }, 60_000);
});
