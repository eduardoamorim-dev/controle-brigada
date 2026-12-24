import { describe, expect, it } from "vitest";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { filtrarArvore, linhasVisiveis, trilha } from "./arvore-de-locais";

const no = (nome: string, filhos: NoLocal[] = []): NoLocal => ({
  id: nome,
  nome,
  tipo: "setor",
  arquivado: false,
  versao: "1",
  filhos,
});
const predio = [
  no("Térreo", [no("Corredor", [no("Almoxarifado")])]),
  no("1º andar"),
];
const nomes = (abertos: Set<string> | null) =>
  linhasVisiveis(predio, abertos).map((l) => `${l.nivel} ${l.no.nome}`);

describe("árvore de locais", () => {
  it("não desenha o que está fechado", () => {
    expect(nomes(new Set())).toEqual(["1 Térreo", "1 1º andar"]);
    expect(nomes(new Set(["Térreo"]))).toEqual([
      "1 Térreo",
      "2 Corredor",
      "1 1º andar",
    ]);
  });

  it("busca sem acento e mantém os de cima", () => {
    const achados = filtrarArvore(predio, "almox");
    expect(linhasVisiveis(achados, null).map((l) => l.no.nome)).toEqual([
      "Térreo",
      "Corredor",
      "Almoxarifado",
    ]);
    expect(filtrarArvore(predio, "terreo")).toHaveLength(1);
  });

  it("dá o caminho até o local", () => {
    expect(trilha(predio, "Almoxarifado").map((n) => n.nome)).toEqual([
      "Térreo",
      "Corredor",
      "Almoxarifado",
    ]);
    expect(trilha(predio, "outro")).toEqual([]);
  });
});
