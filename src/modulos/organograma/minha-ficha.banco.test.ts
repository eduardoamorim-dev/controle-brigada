import "@/db/teste/ambiente";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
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
import { abrirFicha, abrirMinhaFicha } from "./acoes";

// A ação do Perfil: a ficha de quem está logado, sem id vindo do navegador.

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

describe("abrirMinhaFicha", () => {
  it("sem sessão, manda para a entrada", async () => {
    await expect(abrirMinhaFicha()).rejects.toThrow("redirect:/entrar");
  });

  it("devolve a ficha de quem está logado, e de mais ninguém", async () => {
    const a = await empresa("Minha A");
    const b = await empresa("Minha B");
    requisicao.cookie = a.cookie;
    expect(await abrirMinhaFicha()).toMatchObject({
      ok: true,
      ficha: { pessoa: { membroId: a.ator.membroId, euMesmo: true } },
    });
    // A mesma resposta de abrir a própria ficha pelo id.
    expect(await abrirMinhaFicha()).toEqual(await abrirFicha(a.ator.membroId));
    requisicao.cookie = b.cookie;
    expect(await abrirMinhaFicha()).toMatchObject({
      ok: true,
      ficha: { pessoa: { membroId: b.ator.membroId, euMesmo: true } },
    });
    // Abrir a própria ficha não é "abriu a ficha de alguém".
    for (const ator of [a.ator, b.ator]) {
      expect(
        (await listarAuditoria(ator, {})).itens.filter(
          (i) => i.acao === "pessoa.ficha_aberta",
        ),
      ).toEqual([]);
    }
  });

  it("conta no mesmo freio das outras fichas", async () => {
    const a = await empresa("Minha C");
    requisicao.cookie = a.cookie;
    const { limite } = REGRAS.fichasDoBrigadista;
    for (let i = 0; i < limite; i++) {
      expect((await abrirMinhaFicha()).ok).toBe(true);
    }
    const recusa = {
      ok: false,
      mensagem: expect.stringMatching(
        /^Você abriu fichas demais em pouco tempo\. Tente de novo em \d+ (segundos?|minutos?)\.$/,
      ),
    };
    expect(await abrirMinhaFicha()).toEqual(recusa);
    // É o mesmo contador: a ficha pelo id também está recusada.
    expect(await abrirFicha(a.ator.membroId)).toEqual(recusa);
  }, 120_000);
});
