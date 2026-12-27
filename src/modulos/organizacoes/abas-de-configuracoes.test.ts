import { describe, expect, it } from "vitest";
import { abasDeConfiguracoes } from "./abas-de-configuracoes";
import type { Permissao } from "./permissoes";
import type { Ator } from "./pode";

const com = (
  permissoes: Permissao[],
  unidadeId: string | null = null,
): Ator => ({
  usuarioId: "u1",
  organizacaoId: "o1",
  membroId: "m1",
  concessoes: permissoes.map((permissao) => ({
    permissao,
    unidadeId,
    edificacaoId: null,
  })),
});

describe("abas de Configurações", () => {
  it("cada permissão na empresa abre a sua", () => {
    expect(abasDeConfiguracoes(com(["empresa.dados"])).abas).toEqual([
      "empresa",
    ]);
    expect(abasDeConfiguracoes(com(["empresa.cargos"])).abas).toEqual([
      "cargos",
    ]);
    expect(abasDeConfiguracoes(com(["empresa.auditoria"])).abas).toEqual([
      "auditoria",
    ]);
  });

  it("na ordem da tela, e a pedida que não se vê cai na primeira", () => {
    const duas = abasDeConfiguracoes(
      com(["empresa.auditoria", "empresa.cargos"]),
    );
    expect(duas.abas).toEqual(["cargos", "auditoria"]);
    expect(duas.primeira).toBe("cargos");
    expect(duas.mostrar("auditoria")).toBe("auditoria");
    expect(duas.mostrar("empresa")).toBe("cargos");
  });

  it("permissão só numa unidade não abre nada", () => {
    const local = abasDeConfiguracoes(
      com(["empresa.dados", "empresa.cargos", "empresa.auditoria"], "un1"),
    );
    expect(local.abas).toEqual([]);
    expect(local.primeira).toBeNull();
    expect(local.mostrar("empresa")).toBeNull();
  });
});
