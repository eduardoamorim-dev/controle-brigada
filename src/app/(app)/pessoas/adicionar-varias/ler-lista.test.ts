import { describe, expect, it } from "vitest";
import { escreverLista, lerLista, problemas, separar } from "./ler-lista";

const tudo = { porEmail: true, porCpf: true, naEmpresa: new Set<string>() };

describe("lerLista", () => {
  it("aceita planilha, ponto e vírgula e vírgula, sem o título", () => {
    const lidas = lerLista(
      "Nome\tCPF ou e-mail\nAna\tana@exemplo.test\n\nBia; 529.982.247-25\nCaio,caio@exemplo.test",
    );
    expect(lidas.map((l) => [l.nome, l.contato])).toEqual([
      ["Ana", "ana@exemplo.test"],
      ["Bia", "529.982.247-25"],
      ["Caio", "caio@exemplo.test"],
    ]);
  });

  it("com CPF e e-mail, fica o e-mail", () => {
    expect(lerLista("Ana; 529.982.247-25; ana@exemplo.test")[0]).toEqual({
      nome: "Ana",
      contato: "ana@exemplo.test",
      semCpf: true,
    });
  });
});

describe("problemas", () => {
  it("aponta o que impede cada linha", () => {
    const linhas = lerLista(
      "Ana; ana@exemplo.test\nBia\nCaio; 111.111.111-11\nDuda; ANA@exemplo.test",
    );
    expect(problemas(linhas, tudo)).toEqual([
      undefined,
      "Falta o CPF ou o e-mail.",
      "Confira o CPF: algum número está errado.",
      "Esta pessoa aparece duas vezes na lista.",
    ]);
  });

  it("respeita o que quem cadastra pode fazer", () => {
    const linhas = lerLista("Ana; ana@exemplo.test");
    expect(problemas(linhas, { ...tudo, porEmail: false })).toEqual([
      "Você não pode convidar por e-mail.",
    ]);
  });
});

describe("conferência", () => {
  it("quem vira repetido pela correção de outra linha continua na tela", () => {
    const linhas = lerLista("Ana; 111.111.111-11\nBia; 529.982.247-25").map(
      (l, id) => ({ ...l, id }),
    );
    // Na conferência só a Ana tinha problema; depois ela recebe o CPF da Bia.
    linhas[0].contato = "529.982.247-25";
    const erros = problemas(linhas, tudo);
    const { ruins, boas } = separar(linhas, erros, new Set([0]));
    expect(ruins.map((l) => l.nome)).toEqual(["Ana", "Bia"]);
    expect(boas).toEqual([]);
  });

  it("voltar ao texto guarda as correções e não traz quem saiu da lista", () => {
    const restantes = [
      { nome: "Caio Corrigido", contato: "caio@exemplo.test" },
      { nome: "", contato: "529.982.247-25" },
      { nome: "Duda", contato: "" },
    ];
    expect(
      lerLista(escreverLista(restantes)).map(({ nome, contato }) => ({
        nome,
        contato,
      })),
    ).toEqual(restantes);
  });
});
