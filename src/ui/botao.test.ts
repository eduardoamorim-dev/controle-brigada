import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Botao, BotaoEnviar } from "./botao";

const tipoDe = (html: string) => html.match(/type="(\w+)"/)?.[1];

describe("Botao", () => {
  // Um botão sem tipo dentro de um formulário o enviaria ao ser tocado.
  it("não envia o formulário, a não ser que peça", () => {
    const desenhar = (type?: "submit") =>
      // biome-ignore lint/correctness/noChildrenProp: sem JSX, e o tipo exige
      renderToStaticMarkup(createElement(Botao, { type, children: "x" }));
    expect(tipoDe(desenhar())).toBe("button");
    expect(tipoDe(desenhar("submit"))).toBe("submit");
  });

  it("o BotaoEnviar envia", () => {
    const html = renderToStaticMarkup(
      // biome-ignore lint/correctness/noChildrenProp: sem JSX, e o tipo exige
      createElement(BotaoEnviar, { children: "x" }),
    );
    expect(tipoDe(html)).toBe("submit");
  });
});
