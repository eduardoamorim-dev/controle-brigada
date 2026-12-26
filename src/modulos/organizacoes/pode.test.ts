import { describe, expect, it } from "vitest";
import {
  CARGOS_DE_FABRICA,
  CATALOGO,
  ehPermissao,
  TODAS_AS_PERMISSOES,
} from "./permissoes";
import {
  type AlcanceDaEdificacao,
  type Ator,
  type Concessao,
  exigir,
  pode,
  podeConceder,
} from "./pode";

function ator(concessoes: Concessao[]): Ator {
  return { usuarioId: "u1", organizacaoId: "o1", membroId: "m1", concessoes };
}

const naEmpresa = { unidadeId: null, edificacaoId: null };

// No sistema este par só sai de alcanceDaEdificacao(); aqui forçamos o tipo,
// inclusive para montar os tortos que o código precisa recusar.
function ed(unidadeId: string | null, edificacaoId: string) {
  return { unidadeId, edificacaoId } as AlcanceDaEdificacao;
}

describe("pode", () => {
  it("nega tudo a quem não tem concessão", () => {
    const a = ator([]);
    for (const p of TODAS_AS_PERMISSOES) expect(pode(a, p)).toBe(false);
  });

  it("concessão na empresa inteira vale em qualquer unidade e edificação", () => {
    const a = ator([{ permissao: "rondas.inspecionar", ...naEmpresa }]);
    expect(pode(a, "rondas.inspecionar", { unidadeId: "un1" })).toBe(true);
    expect(pode(a, "rondas.inspecionar", ed("un2", "ed9"))).toBe(true);
    expect(pode(a, "rondas.inspecionar", {})).toBe(true);
  });

  it("concessão em uma unidade não vale em outra", () => {
    const a = ator([
      { permissao: "rondas.inspecionar", unidadeId: "un1", edificacaoId: null },
    ]);
    expect(pode(a, "rondas.inspecionar", { unidadeId: "un1" })).toBe(true);
    expect(pode(a, "rondas.inspecionar", ed("un1", "ed1"))).toBe(true);
    expect(pode(a, "rondas.inspecionar", { unidadeId: "un2" })).toBe(false);
  });

  it("concessão em uma edificação não vale na unidade toda nem na empresa", () => {
    const a = ator([
      {
        permissao: "equipamentos.editar",
        unidadeId: "un1",
        edificacaoId: "ed1",
      },
    ]);
    expect(pode(a, "equipamentos.editar", ed("un1", "ed1"))).toBe(true);
    expect(pode(a, "equipamentos.editar", ed("un1", "ed2"))).toBe(false);
    expect(pode(a, "equipamentos.editar", { unidadeId: "un1" })).toBe(false);
    expect(pode(a, "equipamentos.editar", {})).toBe(false);
  });

  it("uma permissão não libera outra", () => {
    const a = ator([{ permissao: "equipamentos.ver", ...naEmpresa }]);
    expect(pode(a, "equipamentos.editar", {})).toBe(false);
  });

  it("sem recurso, responde se a pessoa pode em algum lugar", () => {
    const a = ator([
      { permissao: "rondas.ver", unidadeId: "un1", edificacaoId: null },
    ]);
    expect(pode(a, "rondas.ver")).toBe(true);
    expect(pode(a, "rondas.distribuir")).toBe(false);
  });

  it("exigir interrompe quando a resposta é não", () => {
    const a = ator([]);
    expect(() => exigir(a, "empresa.cargos", {})).toThrow(
      "Você não tem permissão",
    );
  });
});

describe("podeConceder", () => {
  it("ninguém concede o que não tem", () => {
    const a = ator([{ permissao: "rondas.ver", ...naEmpresa }]);
    expect(podeConceder(a, "rondas.distribuir", naEmpresa)).toBe(false);
  });

  it("quem tem em uma unidade não concede na empresa inteira nem em outra unidade", () => {
    const a = ator([
      { permissao: "rondas.ver", unidadeId: "un1", edificacaoId: null },
    ]);
    expect(podeConceder(a, "rondas.ver", naEmpresa)).toBe(false);
    expect(
      podeConceder(a, "rondas.ver", { unidadeId: "un2", edificacaoId: null }),
    ).toBe(false);
    expect(
      podeConceder(a, "rondas.ver", { unidadeId: "un1", edificacaoId: null }),
    ).toBe(true);
    expect(podeConceder(a, "rondas.ver", ed("un1", "ed1"))).toBe(true);
  });

  it("quem tem na empresa inteira concede em qualquer alcance", () => {
    const a = ator([{ permissao: "rondas.ver", ...naEmpresa }]);
    expect(podeConceder(a, "rondas.ver", naEmpresa)).toBe(true);
    expect(podeConceder(a, "rondas.ver", ed("un7", "ed7"))).toBe(true);
  });
});

describe("alcance incoerente", () => {
  const naUnidade = ator([
    { permissao: "rondas.ver", unidadeId: "un1", edificacaoId: null },
  ]);
  const naEdificacao = ator([
    { permissao: "rondas.ver", unidadeId: "un1", edificacaoId: "ed1" },
  ]);
  const master = ator([{ permissao: "rondas.ver", ...naEmpresa }]);
  const semUnidade = ed(null, "ed1");

  it("edificação sem unidade é negada, até para quem tem a empresa toda", () => {
    for (const a of [naUnidade, naEdificacao, master]) {
      expect(pode(a, "rondas.ver", semUnidade)).toBe(false);
      expect(podeConceder(a, "rondas.ver", semUnidade)).toBe(false);
    }
  });

  it("concessão gravada sem unidade não vale nada", () => {
    const a = ator([{ permissao: "rondas.ver", ...semUnidade }]);
    expect(pode(a, "rondas.ver", { unidadeId: "un1" })).toBe(false);
    expect(pode(a, "rondas.ver", {})).toBe(false);
  });

  it("quem tem em uma edificação não concede a mesma em outra unidade", () => {
    expect(podeConceder(naEdificacao, "rondas.ver", ed("un2", "ed1"))).toBe(
      false,
    );
  });
});

describe("catálogo", () => {
  it("não repete código e cada código começa pela área", () => {
    expect(new Set(TODAS_AS_PERMISSOES).size).toBe(TODAS_AS_PERMISSOES.length);
    for (const [area, { permissoes }] of Object.entries(CATALOGO)) {
      for (const codigo of Object.keys(permissoes)) {
        expect(codigo.startsWith(`${area}.`)).toBe(true);
      }
    }
  });

  it("cargos de fábrica só usam códigos do catálogo, sem repetir", () => {
    for (const cargo of CARGOS_DE_FABRICA) {
      expect(new Set(cargo.permissoes).size).toBe(cargo.permissoes.length);
      for (const p of cargo.permissoes) expect(ehPermissao(p)).toBe(true);
    }
  });

  it("o Chefe de brigada monta a estrutura; os outros de fábrica, não", () => {
    const comEla = CARGOS_DE_FABRICA.filter((c) =>
      c.permissoes.includes("empresa.estrutura"),
    );
    expect(comEla.map((c) => c.nome)).toEqual(["Chefe de brigada"]);
  });

  it("só o master gerencia a empresa: nenhum cargo de fábrica mexe em usuário ou cargo", () => {
    for (const cargo of CARGOS_DE_FABRICA) {
      for (const p of [
        "empresa.convidar",
        "empresa.atribuir",
        "empresa.remover",
        "empresa.cargos",
        "empresa.dados",
      ] as const) {
        expect(cargo.permissoes).not.toContain(p);
      }
    }
  });

  it("o Chefe tem tudo o que é da brigada: o catálogo menos o que é do Master", () => {
    const chefe = CARGOS_DE_FABRICA.find((c) => c.nome === "Chefe de brigada");
    const doMaster = [
      "empresa.convidar",
      "empresa.atribuir",
      "empresa.remover",
      "empresa.cargos",
      "empresa.dados",
      "empresa.auditoria",
    ];
    expect([...(chefe?.permissoes ?? [])].sort()).toEqual(
      TODAS_AS_PERMISSOES.filter((p) => !doMaster.includes(p)).sort(),
    );
  });
});

describe("editar e retirar equipamentos incluem ver", () => {
  const noPredio = (permissao: Concessao["permissao"]) =>
    ator([{ permissao, unidadeId: "un1", edificacaoId: "ed1" }]);

  it("só editar no prédio concede ver no prédio, e não na empresa", () => {
    for (const p of ["equipamentos.editar", "equipamentos.excluir"] as const) {
      const a = noPredio(p);
      expect(podeConceder(a, "equipamentos.ver", ed("un1", "ed1"))).toBe(true);
      expect(podeConceder(a, "equipamentos.ver", ed("un1", "ed2"))).toBe(false);
      expect(podeConceder(a, "equipamentos.ver", naEmpresa)).toBe(false);
      expect(pode(a, "equipamentos.ver", ed("un1", "ed1"))).toBe(true);
    }
  });

  it("ver não concede editar nem retirar", () => {
    const a = noPredio("equipamentos.ver");
    for (const p of ["equipamentos.editar", "equipamentos.excluir"] as const) {
      expect(podeConceder(a, p, ed("un1", "ed1"))).toBe(false);
      expect(pode(a, p, ed("un1", "ed1"))).toBe(false);
    }
  });
});
