import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { perfilDe } from "@/modulos/identidade/perfil";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { contaDaSessao, pacoteDoPavimento } from "@/modulos/rondas/acoes";
import { destinoDepoisDeEntrar, responderEtiqueta } from "../etiquetas/destino";
import { contextoDe } from "./equipe";
import { EMPRESA_SUSPENSA_NO_APARELHO, ROTA_DA_SUSPENSA } from "./regra";
import { membro } from "./schema";
import { acessoAEmpresa, criarOrganizacao } from "./servico";

// As três respostas. "suspensa" ainda não sai do banco (chega com a próxima
// migração): aqui ela é imposta, para provar o que cada chamador faz com ela.
const imposta = vi.hoisted(() => ({ suspensa: false }));

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);
vi.mock("./servico", async (original) => {
  const real = await original<typeof import("./servico")>();
  return {
    ...real,
    acessoAEmpresa: async (usuarioId: string) => {
      const acesso = await real.acessoAEmpresa(usuarioId);
      return imposta.suspensa && acesso.situacao === "ativa"
        ? {
            situacao: "suspensa" as const,
            empresa: acesso.contexto.organizacao,
            ehMaster: acesso.contexto.ehMaster,
          }
        : acesso;
    },
  };
});

const SENHA = "senha-de-teste-bem-longa";
const usuarios: string[] = [];

beforeEach(() => {
  imposta.suspensa = false;
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
  requisicao.gravados.clear();
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function conta() {
  const email = emailAleatorio();
  const criada = await criarContaConfirmada(email, SENHA);
  usuarios.push(criada.id);
  return { ...criada, email };
}

async function dona() {
  const c = await conta();
  await criarOrganizacao({
    usuarioId: c.id,
    nomeDaEmpresa: "Acesso",
    nomeDaUnidade: "Matriz",
    ip: ipAleatorio(),
  });
  return c;
}

/** Uma dona com a sessão aberta, valendo nos pedidos seguintes. */
async function logada() {
  const c = await dona();
  requisicao.cookie = c.cookie;
  return c;
}

const paraOnde = (acao: Promise<unknown>) =>
  acao.then(
    () => "não redirecionou",
    (e: Error) => e.message.replace("redirect:", ""),
  );

describe("o que a pessoa alcança", () => {
  it("quem está numa empresa recebe 'ativa' com o contexto; quem não está, 'sem_empresa'", async () => {
    const c = await dona();
    const acesso = await acessoAEmpresa(c.id);
    expect(acesso.situacao).toBe("ativa");
    if (acesso.situacao !== "ativa") return;
    expect(acesso.contexto.organizacao.nome).toBe("Acesso");
    expect(acesso.contexto.ehMaster).toBe(true);
    expect(acesso.contexto.ator.usuarioId).toBe(c.id);

    const solta = await conta();
    expect(await acessoAEmpresa(solta.id)).toEqual({
      situacao: "sem_empresa",
    });
    expect(await acessoAEmpresa(randomUUID())).toEqual({
      situacao: "sem_empresa",
    });

    // Suspensa a PESSOA, na empresa dela: sem empresa, como sempre.
    await comContexto(contextoDe(acesso.contexto.ator), (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso", situacaoAnterior: "ativo" })
        .where(eq(membro.id, acesso.contexto.ator.membroId)),
    );
    expect(await acessoAEmpresa(c.id)).toEqual({ situacao: "sem_empresa" });
  });

  it("empresa ativa: tudo como antes", async () => {
    const c = await logada();
    expect((await exigirContexto()).organizacao.nome).toBe("Acesso");
    expect((await perfilDe(c.id))?.empresa?.nome).toBe("Acesso");
    expect(
      await pacoteDoPavimento(randomUUID(), randomUUID()),
    ).not.toHaveProperty("recusa", "empresa_suspensa");
  });

  it("sem empresa: cada entrada faz o que sempre fez", async () => {
    const c = await conta();
    requisicao.cookie = c.cookie;
    expect(await paraOnde(exigirContexto())).toBe("/comecar");
    const resposta = await responderEtiqueta("naoexistenaoexis");
    expect(resposta.headers.get("Location")).toBe("/etiqueta-nao-encontrada");
    requisicao.gravados.set("brigada.volta", "naoexistenaoexis");
    expect(await destinoDepoisDeEntrar(c.id)).toBe("/painel");
    expect(await pacoteDoPavimento(randomUUID(), randomUUID())).toMatchObject({
      recusa: "sem_permissao",
    });
    expect((await perfilDe(c.id))?.empresa).toBeNull();
  });

  it("empresa suspensa: cada entrada leva à tela dela, sem nada da empresa", async () => {
    const c = await logada();
    imposta.suspensa = true;
    expect(await paraOnde(exigirContexto())).toBe(ROTA_DA_SUSPENSA);
    // A mesma resposta para qualquer código, sem procurar nada.
    for (const codigo of ["naoexistenaoexis", "outrocodigoqualq"]) {
      const resposta = await responderEtiqueta(codigo);
      expect(resposta.headers.get("Location")).toBe(ROTA_DA_SUSPENSA);
    }
    requisicao.gravados.set("brigada.volta", "naoexistenaoexis");
    expect(await destinoDepoisDeEntrar(c.id)).toBe(ROTA_DA_SUSPENSA);
    expect(await pacoteDoPavimento(randomUUID(), randomUUID())).toEqual({
      recusa: "empresa_suspensa",
      erro: EMPRESA_SUSPENSA_NO_APARELHO,
    });
    expect((await perfilDe(c.id))?.empresa).toBeNull();
  });
});

// A aba parada numa página antiga pergunta "ainda é a minha conta que está
// aberta?". A resposta é só o texto opaco do aparelho, ou o código da recusa.
describe("de quem é a sessão de agora", () => {
  it("devolve só a chave opaca: a mesma a cada pergunta, e outra para outra conta", async () => {
    const a = await logada();
    const daA = await contaDaSessao();
    expect(Object.keys(daA)).toEqual(["chave"]);
    const chaveDaA = "chave" in daA ? daA.chave : "";
    expect(chaveDaA).toHaveLength(32);
    // Opaca: nada da pessoa aparece nela.
    expect(chaveDaA).not.toContain(a.id);
    expect(await contaDaSessao()).toEqual(daA);

    // Outra conta entra no mesmo aparelho: a chave é outra.
    const b = await logada();
    const daB = await contaDaSessao();
    expect(Object.keys(daB)).toEqual(["chave"]);
    expect(daB).not.toEqual(daA);
    expect("chave" in daB && daB.chave).not.toContain(b.id);

    // E a primeira, de volta, recebe a mesma de antes.
    requisicao.cookie = a.cookie;
    expect(await contaDaSessao()).toEqual(daA);
  });

  it("sem sessão, sem empresa ou com a empresa suspensa: só o código, sem redirecionar e sem chave", async () => {
    expect(await contaDaSessao()).toEqual({ recusa: "sessao_vencida" });

    const semEmpresa = await conta();
    requisicao.cookie = semEmpresa.cookie;
    expect(await contaDaSessao()).toEqual({ recusa: "sem_permissao" });

    await logada();
    imposta.suspensa = true;
    expect(await contaDaSessao()).toEqual({ recusa: "empresa_suspensa" });
  });
});
