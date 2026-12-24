import { describe, expect, it } from "vitest";
import { proximaVez, type Vez } from "./vez-do-aviso";

/** As `key` que o aviso teria, uma por desenho da tela. */
function chaves(desenhos: [mensagem?: string, resposta?: object][]) {
  let vez: Vez = { vez: 0 };
  return desenhos.map(([mensagem, resposta]) => {
    vez = proximaVez(vez, mensagem, resposta);
    return vez.vez;
  });
}

describe("um aviso novo a cada recusa", () => {
  it("troca a cada resposta, mesmo com o mesmo texto", () => {
    const [a, b, c] = [{}, {}, {}];
    const vistas = chaves([
      ["Já existe.", a],
      ["Já existe.", b],
      ["Já existe.", c],
    ]);
    expect(new Set(vistas).size).toBe(3);
  });

  it("não troca quando a tela só é desenhada de novo", () => {
    const resposta = {};
    const vistas = chaves([
      ["Já existe.", resposta],
      ["Já existe.", resposta],
    ]);
    expect(vistas[1]).toBe(vistas[0]);
  });

  it("troca quando o texto some e volta, sem a resposta", () => {
    const [antes, , depois] = chaves([["Já existe."], [], ["Já existe."]]);
    expect(depois).not.toBe(antes);
  });
});
