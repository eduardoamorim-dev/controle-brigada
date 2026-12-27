import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { REGRAS } from "@/modulos/identidade/limite";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { abrirFicha } from "./acoes";
import * as ficha from "./ficha";

// A ação como a janela da lista a chama: com o cookie de uma sessão de verdade.
// As regras da ficha estão em `ficha.banco.test.ts`; aqui, só o que a ação
// promete: repassa, e a recusa é igual para qualquer id.

vi.mock("server-only", () => ({}));
// A ficha de verdade, com um espião por cima: um teste a faz falhar.
vi.mock("./ficha", async (original) => {
  const real = await original<typeof import("./ficha")>();
  return { ...real, fichaDoBrigadista: vi.fn(real.fichaDoBrigadista) };
});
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
  // Não há contador de ficha a limpar: cada caso cria a conta dele e só abre
  // fichas com ela, e o contador é por pessoa. E nunca se apaga o dos outros:
  // os arquivos de banco rodam ao mesmo tempo.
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

  it("só a recusa do freio vira resposta: outro erro continua sendo erro", async () => {
    const a = await empresa("Ficha F");
    requisicao.cookie = a.cookie;
    const espiao = vi.mocked(ficha.fichaDoBrigadista);
    // Outra regra de negócio, com outro campo: não é o freio.
    espiao.mockRejectedValueOnce(new RegraDeNegocio("Outra recusa.", "nome"));
    await expect(abrirFicha(a.ator.membroId)).rejects.toThrow("Outra recusa.");
    // Regra sem campo nenhum.
    espiao.mockRejectedValueOnce(new RegraDeNegocio("Sem campo."));
    await expect(abrirFicha(a.ator.membroId)).rejects.toThrow("Sem campo.");
    // Erro qualquer.
    espiao.mockRejectedValueOnce(new Error("quebrou"));
    await expect(abrirFicha(a.ator.membroId)).rejects.toThrow("quebrou");
    // E a ficha de verdade volta a abrir.
    expect((await abrirFicha(a.ator.membroId)).ok).toBe(true);
  });
});
