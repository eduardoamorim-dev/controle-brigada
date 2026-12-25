import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resumirGuardadas } from "../../(app)/rondas/sem-sinal/guarda";
import { Conteudo } from "./conteudo";
import {
  CONTATO_DO_SUPORTE,
  textoDaSuspensao,
  textoDasGuardadas,
} from "./texto";

// A resposta "suspensa" ainda não é produzida: aqui ela é forçada.
const falso = vi.hoisted(() => ({ acesso: vi.fn() }));
vi.mock("@/modulos/identidade/sessao", () => ({
  exigirUsuario: async () => ({ id: "u1", nome: "Pessoa", email: "" }),
}));
vi.mock("@/modulos/organizacoes/servico", () => ({
  acessoAEmpresa: falso.acesso,
}));
vi.mock("@/modulos/rondas/pacote", () => ({
  chaveLocalDe: (a: { organizacaoId: string; usuarioId: string }) =>
    `${a.organizacaoId}:${a.usuarioId}`,
}));
vi.mock("./guardadas", () => ({
  Guardadas: (p: { chaveLocal: string }) =>
    createElement("output", null, p.chaveLocal),
}));
vi.mock("next/navigation", () => ({
  redirect: (para: string) => {
    throw new Error(`desvio:${para}`);
  },
}));
vi.mock("../cabecalho", () => ({
  Cabecalho: (p: { titulo: string; texto?: ReactNode }) =>
    createElement("div", null, createElement("h1", null, p.titulo), p.texto),
}));
vi.mock("../comecar/sair", () => ({
  BotaoSair: () => createElement("button", { type: "button" }, "Sair"),
}));

const suspensa = (ehMaster: boolean) => ({
  situacao: "suspensa",
  empresa: { id: "o1", nome: "Empresa Teste" },
  ehMaster,
});
const desenhar = async () => renderToStaticMarkup(await Conteudo());

beforeEach(() => falso.acesso.mockReset());

describe("a tela de empresa suspensa", () => {
  it("diz o nome, que nada foi apagado, com quem falar, e tem Sair", async () => {
    falso.acesso.mockResolvedValue(suspensa(false));
    const html = await desenhar();
    expect(html).toContain("O acesso de Empresa Teste está suspenso.");
    expect(html).toContain("Nada foi apagado.");
    expect(html).toContain("quem administra a conta da sua empresa");
    expect(html).not.toContain("suporte");
    expect(html).toContain(">Sair</button>");
    expect(falso.acesso).toHaveBeenCalledWith("u1");
    // Só o que é desta conta nesta empresa.
    expect(html).toContain("<output>o1:u1</output>");
  });

  it("para o Master, manda ao suporte, e não a quem administra", async () => {
    falso.acesso.mockResolvedValue(suspensa(true));
    const html = await desenhar();
    expect(html).toContain(CONTATO_DO_SUPORTE);
    expect(html).not.toContain("quem administra");
  });

  it("o texto não tem lugar para o motivo", () => {
    expect(textoDaSuspensao({ empresa: "X", ehMaster: false })).toBe(
      "O acesso de X está suspenso. Nada foi apagado. Fale com quem administra a conta da sua empresa.",
    );
  });

  it("quem não está suspenso sai dela", async () => {
    falso.acesso.mockResolvedValue({ situacao: "ativa", contexto: {} });
    await expect(Conteudo()).rejects.toThrow("desvio:/painel");
    falso.acesso.mockResolvedValue({ situacao: "sem_empresa" });
    await expect(Conteudo()).rejects.toThrow("desvio:/comecar");
  });
});

describe("o que está guardado no aparelho", () => {
  it("diz quantas e até quando, no singular e no plural", () => {
    expect(textoDasGuardadas(1, "01/01, 02:00")).toBe(
      "Há 1 inspeção guardada neste aparelho. Ela vale até 01/01, 02:00.",
    );
    expect(textoDasGuardadas(3, "01/01, 02:00")).toBe(
      "Há 3 inspeções guardadas neste aparelho. Elas valem até 01/01, 02:00.",
    );
    expect(textoDasGuardadas(2)).toBe(
      "Há 2 inspeções guardadas neste aparelho.",
    );
  });

  it("conta só as que ainda têm respostas, com a data da que vence antes", () => {
    const pedido = {} as never;
    expect(
      resumirGuardadas([
        { pedido, filaAte: "2026-12-31T03:00:00.000Z" },
        { pedido, filaAte: "2026-12-28T03:00:00.000Z" },
        { pedido: null, filaAte: "2026-12-20T03:00:00.000Z" },
      ]),
    ).toEqual({ quantas: 2, ate: "2026-12-28T03:00:00.000Z" });
    expect(resumirGuardadas([])).toEqual({ quantas: 0, ate: undefined });
  });
});
