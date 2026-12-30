import { describe, expect, it } from "vitest";
import { encerrarSessao, type PassosDoSair } from "./encerrar-sessao";

/** Passos de mentira que anotam a ordem em que foram chamados. */
function passos(
  mudar: { limpou?: boolean; erro?: string } = {},
): PassosDoSair & { ordem: string[] } {
  const ordem: string[] = [];
  return {
    ordem,
    limparAparelho: async () => {
      ordem.push("limpar");
      return mudar.limpou ?? true;
    },
    encerrar: async () => {
      ordem.push("encerrar");
      return mudar.erro ? { erro: mudar.erro } : {};
    },
    avisarQueAContaSaiu: () => void ordem.push("avisar"),
    apagarTodosOsRascunhos: () => void ordem.push("rascunhos"),
  };
}

describe("o Sair das telas de acesso", () => {
  it("limpa o aparelho, encerra, e só então avisa as abas e apaga rascunhos", async () => {
    const p = passos();
    await expect(encerrarSessao(p)).resolves.toEqual({ saiu: true });
    expect(p.ordem).toEqual(["limpar", "encerrar", "avisar", "rascunhos"]);
  });

  it("aparelho que não deixou apagar: para antes de encerrar e pergunta", async () => {
    const p = passos({ limpou: false });
    await expect(encerrarSessao(p)).resolves.toEqual({ ficou: true });
    expect(p.ordem).toEqual(["limpar"]);
  });

  it("sair mesmo assim: encerra sem tentar limpar de novo, e avisa", async () => {
    const p = passos({ limpou: false });
    await expect(encerrarSessao(p, { mesmoSemApagar: true })).resolves.toEqual({
      saiu: true,
    });
    expect(p.ordem).toEqual(["encerrar", "avisar", "rascunhos"]);
  });

  it("a sessão não encerrou: ninguém é avisado e os rascunhos ficam", async () => {
    const p = passos({ erro: "Sem conexão." });
    await expect(encerrarSessao(p)).resolves.toEqual({ erro: "Sem conexão." });
    expect(p.ordem).toEqual(["limpar", "encerrar"]);
  });
});
