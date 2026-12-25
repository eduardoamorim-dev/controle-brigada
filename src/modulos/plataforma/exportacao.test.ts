import { describe, expect, it, vi } from "vitest";
import { linhaCsv, MARCA_UTF8, montarCsv } from "@/modulos/auditoria/csv";
import { ESQUEMAS } from "@/modulos/equipamentos/atributos";
import { ATRIBUTOS, EXPORTADAS } from "./exportacao-lista";

vi.mock("server-only", () => ({}));
const { consultaDe, filtrarJson } = await import("./exportacao");

describe("a lista fechada da exportação", () => {
  // Campo novo num formulário de equipamento não sai até ser decidido aqui.
  it("as chaves de atributos são as dos formulários", () => {
    const dosFormularios = new Set(
      Object.values(ESQUEMAS).flatMap((e) => Object.keys(e.shape)),
    );
    expect([...ATRIBUTOS].sort()).toEqual([...dosFormularios].sort());
  });

  it("de dentro de um JSON só sai chave da lista, no formato esperado", () => {
    expect(
      filtrarJson("atributos", { carga: 6, segredo: "x", agente: { a: 1 } }),
    ).toEqual({ carga: 6 });
    expect(
      filtrarJson("respostas", [
        { itemId: "a", usuarioId: "u", fotoIds: ["f", 1] },
      ]),
    ).toEqual([{ itemId: "a", fotoIds: ["f"] }]);
    expect(
      filtrarJson("itens", [
        { id: "a", extra: 1, vale: [{ campo: "c", em: ["x"], outro: 2 }] },
      ]),
    ).toEqual([{ id: "a", vale: [{ campo: "c", em: ["x"] }] }]);
    expect(filtrarJson("textos", ["a", { b: 1 }])).toEqual(["a"]);
    for (const formato of ["atributos", "respostas", "itens", "textos"]) {
      expect(filtrarJson(formato as never, "texto solto")).toBeNull();
    }
  });

  it.each(
    EXPORTADAS.map((t) => [t.tabela, t] as const),
  )("a consulta de %s filtra a empresa na tabela e em cada junção", (nome, t) => {
    const sql = consultaDe(t);
    const filtro = nome === "organizacao" ? "t.id" : "t.organizacao_id";
    expect(sql).toContain(` where ${filtro} = $1 order by `);
    const vinculos =
      sql.match(/left join public\.membro \w+ on \S+ = \$1 and /g) ?? [];
    expect(vinculos).toHaveLength(Object.keys(t.autores ?? {}).length);
    for (const juncao of vinculos) {
      expect(juncao).toContain(".organizacao_id = $1 and ");
    }
    expect(sql).not.toContain("*");
  });
});

describe("o CSV escrito aos blocos", () => {
  it("é byte a byte o mesmo de uma vez só, com a marca no começo apenas", () => {
    const linhas = [
      ["a", "b"],
      ["=1+1", 'com "aspas"'],
      ["-2", "duas\nlinhas"],
    ];
    const aosBlocos =
      MARCA_UTF8 +
      linhas.slice(0, 1).map(linhaCsv).join("") +
      linhas.slice(1).map(linhaCsv).join("");
    expect(aosBlocos).toBe(montarCsv(linhas));
    expect(aosBlocos.split(MARCA_UTF8)).toHaveLength(2);
    expect(aosBlocos).toContain(`"'=1+1"`);
    expect(aosBlocos).toContain(`"'-2"`);
  });
});
