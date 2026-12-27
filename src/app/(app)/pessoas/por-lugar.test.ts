import { describe, expect, it } from "vitest";
import {
  enderecoDePessoas,
  lerEstadoDePessoas,
  PESSOAS_SEM_FILTRO,
} from "@/modulos/organizacoes/endereco-de-pessoas";
import type { NoDaBrigada } from "@/modulos/organograma/consulta";
import { nomeDoNo, nomeDoRecorte, recorteDoNo } from "./por-lugar";

// O número que a árvore mostra num lugar só bate com a lista que abre se o
// recorte for o do lugar EXATO. Estes testes travam a tradução do nó da
// árvore para o endereço de Pessoas, que é onde isso se decide na tela.

const U = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const no = (
  tipo: NoDaBrigada["tipo"],
  outros: Partial<NoDaBrigada> = {},
): NoDaBrigada => ({
  tipo,
  nivel: tipo === "empresa" ? 0 : tipo === "unidade" ? 1 : 2,
  unidadeId: tipo === "empresa" ? null : U,
  edificacaoId: tipo === "edificacao" ? P : null,
  nome: tipo === "empresa" ? null : tipo === "unidade" ? "Matriz" : "Bloco A",
  unidadeNome: tipo === "edificacao" ? "Matriz" : null,
  arquivado: false,
  pessoas: 3,
  cargos: [],
  cargosIncompletos: false,
  ...outros,
});
const endereco = (n: NoDaBrigada, cargo: string | null = null) =>
  enderecoDePessoas({ ...PESSOAS_SEM_FILTRO, ...recorteDoNo(n, cargo) });

describe("brigada por lugar: o recorte de cada nó", () => {
  it("a empresa inteira vira só o recorte da empresa", () => {
    expect(endereco(no("empresa"))).toBe("/pessoas?aba=brigada&lugar=empresa");
  });

  it("a unidade vira o recorte exato da unidade, sem prédio", () => {
    expect(endereco(no("unidade"))).toBe(
      `/pessoas?aba=brigada&unidade=${U}&lugar=unidade`,
    );
  });

  it("o prédio leva a unidade e o prédio, com o recorte de prédio", () => {
    expect(endereco(no("edificacao"))).toBe(
      `/pessoas?aba=brigada&unidade=${U}&predio=${P}&lugar=predio`,
    );
  });

  it("o cargo do lugar entra junto com o recorte exato", () => {
    expect(endereco(no("unidade"), C)).toBe(
      `/pessoas?aba=brigada&unidade=${U}&cargo=${C}&lugar=unidade`,
    );
  });

  it("o endereço montado volta igual pelo leitor", () => {
    for (const n of [no("empresa"), no("unidade"), no("edificacao")]) {
      const lido = lerEstadoDePessoas(
        Object.fromEntries(new URL(endereco(n, C), "http://x").searchParams),
      );
      expect(lido).toMatchObject(recorteDoNo(n, C));
    }
  });
});

describe("brigada por lugar: o nome no aviso da barra", () => {
  const nos = [no("empresa"), no("unidade"), no("edificacao")];

  it("sem recorte exato não há aviso", () => {
    expect(
      nomeDoRecorte(nos, { lugar: null, unidadeId: U, edificacaoId: null }),
    ).toBeNull();
  });

  it("dá o nome do lugar exato", () => {
    expect(
      nomeDoRecorte(nos, {
        lugar: "empresa",
        unidadeId: null,
        edificacaoId: null,
      }),
    ).toBe("Empresa inteira");
    expect(
      nomeDoRecorte(nos, {
        lugar: "unidade",
        unidadeId: U,
        edificacaoId: null,
      }),
    ).toBe("Matriz");
    expect(
      nomeDoRecorte(nos, { lugar: "predio", unidadeId: U, edificacaoId: P }),
    ).toBe("Matriz › Bloco A");
  });

  it("lugar que não veio na árvore fica sem nome, mas com aviso", () => {
    expect(
      nomeDoRecorte([], { lugar: "unidade", unidadeId: U, edificacaoId: null }),
    ).toBe("este lugar");
  });

  it("o prédio diz de onde é, e lugar sem nome não fica em branco", () => {
    expect(nomeDoNo(no("edificacao"))).toBe("Matriz › Bloco A");
    expect(nomeDoNo(no("unidade", { nome: null }))).toBe("Lugar sem nome");
  });
});
