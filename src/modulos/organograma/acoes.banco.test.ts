import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { REGRAS } from "@/modulos/identidade/limite";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { abrirFicha } from "./acoes";

// A ação como a janela da lista a chama: com o cookie de uma sessão de verdade.
// As regras da ficha estão em `ficha.banco.test.ts`; aqui, só o que a ação
// promete: repassa, e a recusa é igual para qualquer id.

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  io: async () => {},
}));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const usuarios: string[] = [];

beforeEach(async () => {
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
  requisicao.gravados.clear();
  await db.execute(
    sql`delete from tentativa_entrada where chave like 'fichas:%'`,
  );
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
});

async function empresa(nome: string) {
  const dona = await criarContaConfirmada(
    emailAleatorio(),
    "uma-senha-bem-longa",
  );
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip: ipAleatorio(),
  });
  const contexto = await carregarContextoDaEmpresa(dona.id);
  if (!contexto) throw new Error("sem empresa");
  return { cookie: dona.cookie, ator: contexto.ator };
}

const fichasAbertas = async (ator: Parameters<typeof listarAuditoria>[0]) =>
  (await listarAuditoria(ator, {})).itens.filter(
    (a) => a.acao === "pessoa.ficha_aberta",
  ).length;

describe("abrirFicha", () => {
  it("sem sessão, manda para a entrada", async () => {
    await expect(abrirFicha(randomUUID())).rejects.toThrow("redirect:/entrar");
  });

  it("devolve a ficha de quem a pessoa vê", async () => {
    const a = await empresa("Ficha A");
    requisicao.cookie = a.cookie;
    const resposta = await abrirFicha(a.ator.membroId);
    expect(resposta).toMatchObject({
      ok: true,
      ficha: { pessoa: { membroId: a.ator.membroId, euMesmo: true } },
    });
  });

  it("quem não existe, quem é de outra empresa e id torto dão a mesma resposta", async () => {
    const a = await empresa("Ficha B");
    const outra = await empresa("Ficha C");
    requisicao.cookie = a.cookie;
    const nada = { ok: true, ficha: null };
    expect(await abrirFicha(randomUUID())).toEqual(nada);
    expect(await abrirFicha(outra.ator.membroId)).toEqual(nada);
    expect(await abrirFicha("../../etc")).toEqual(nada);
    expect(await abrirFicha(undefined as never)).toEqual(nada);
    // Nada disso é "abriu a ficha de alguém".
    expect(await fichasAbertas(a.ator)).toBe(0);
    expect(await fichasAbertas(outra.ator)).toBe(0);
  });

  it("passa pelo freio: depois do limite, a recusa é a mesma frase para qualquer id", async () => {
    const a = await empresa("Ficha D");
    const outra = await empresa("Ficha E");
    requisicao.cookie = a.cookie;
    const { limite } = REGRAS.fichasDoBrigadista;
    // Toda abertura conta, a da própria ficha e a de quem não existe.
    for (let i = 0; i < limite; i++) {
      const r = await abrirFicha(i % 2 ? a.ator.membroId : randomUUID());
      expect(r.ok).toBe(true);
    }
    const recusas = [
      await abrirFicha(a.ator.membroId),
      await abrirFicha(randomUUID()),
      await abrirFicha(outra.ator.membroId),
    ];
    for (const r of recusas) {
      expect(r).toEqual({
        ok: false,
        mensagem: expect.stringMatching(
          /^Você abriu fichas demais em pouco tempo\. Tente de novo em \d+ (segundos?|minutos?)\.$/,
        ),
      });
      // Só as duas chaves: nada que diga se a ficha existe.
      expect(Object.keys(r).sort()).toEqual(["mensagem", "ok"]);
    }
    // O freio é de quem pede: a outra empresa abre a dela.
    requisicao.cookie = outra.cookie;
    expect((await abrirFicha(outra.ator.membroId)).ok).toBe(true);
  }, 120_000);
});
