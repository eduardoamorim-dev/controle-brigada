import { Theme } from "@radix-ui/themes";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as desenhar } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Selecao } from "./selecao";

// O que o servidor manda, antes de a página carregar no navegador. A caixa
// do seletor tem de vir com o texto da opção escolhida: vazia, ela só se
// enchia depois, e quem abria a tela via o texto aparecer com atraso.

// O seletor do Radix Themes só se desenha dentro de um `Theme`, como na
// aplicação (o `Theme` fica no layout de cima).
const renderToStaticMarkup = (peca: ReactElement) =>
  desenhar(h(Theme, null, peca));

/** O HTML do botão do seletor, do jeito que sai do servidor. */
function caixa(html: string): string {
  const botao = html.match(/<button[^>]*rt-SelectTrigger[\s\S]*?<\/button>/);
  if (!botao) throw new Error("o seletor não desenhou o botão");
  return botao[0];
}
/** Só o texto à vista na caixa (sem as etiquetas nem o desenho da seta). */
const textoDaCaixa = (html: string) =>
  caixa(html)
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, "");

const opcao = (valor: string, texto: string) =>
  h("option", { key: valor, value: valor }, texto);
const frutas = [opcao("b", "Banana"), opcao("m", "Manga")];

/** Opções vindas de um componente, como os filtros de Pessoas. */
function Frutas() {
  return h(
    "optgroup",
    { label: "Doces" },
    opcao("", "Todas as frutas"),
    ...frutas,
  );
}

describe("o seletor já vem do servidor com o texto da opção escolhida", () => {
  it("com o valor dado pela tela", () => {
    const html = renderToStaticMarkup(
      h(Selecao, { rotulo: "Fruta", value: "m", onChange: () => {} }, frutas),
    );
    expect(textoDaCaixa(html)).toBe("Manga");
  });

  it("em formulário, com valor inicial: o texto na caixa e o valor no campo enviado", () => {
    const html = renderToStaticMarkup(
      h(Selecao, { rotulo: "Fruta", name: "fruta", defaultValue: "m" }, frutas),
    );
    expect(textoDaCaixa(html)).toBe("Manga");
    expect(html).toContain('<input type="hidden" name="fruta" value="m"/>');
  });

  it("sem valor nenhum, vale a primeira opção", () => {
    const html = renderToStaticMarkup(
      h(Selecao, { rotulo: "Fruta", name: "fruta" }, frutas),
    );
    expect(textoDaCaixa(html)).toBe("Banana");
    expect(html).toContain('name="fruta" value="b"');
  });

  it("com o texto de espera (opção de valor vazio)", () => {
    const html = renderToStaticMarkup(
      h(
        Selecao,
        { rotulo: "Fruta", value: "", onChange: () => {} },
        opcao("", "Escolha…"),
        ...frutas,
      ),
    );
    expect(textoDaCaixa(html)).toBe("Escolha…");
  });

  it("desabilitado", () => {
    const html = renderToStaticMarkup(
      h(
        Selecao,
        { rotulo: "Fruta", value: "b", disabled: true, onChange: () => {} },
        frutas,
      ),
    );
    expect(textoDaCaixa(html)).toBe("Banana");
    expect(caixa(html)).toMatch(/<button[^>]* disabled=""/);
  });

  it("valor que não está entre as opções: diz que a opção não está disponível", () => {
    const html = renderToStaticMarkup(
      h(Selecao, { rotulo: "Fruta", value: "zzz", onChange: () => {} }, frutas),
    );
    expect(textoDaCaixa(html)).toBe("Opção indisponível");
  });

  it("sem rótulo à vista, o nome para quem não vê continua na caixa", () => {
    const html = renderToStaticMarkup(
      h(
        Selecao,
        { rotulo: "Fruta", semRotulo: true, value: "m", onChange: () => {} },
        frutas,
      ),
    );
    expect(caixa(html)).toContain('aria-label="Fruta"');
    expect(textoDaCaixa(html)).toBe("Manga");
  });
});

describe("opções vindas de um componente: a caixa espera com um <select> comum", () => {
  const html = (valor: string) =>
    caixa(
      renderToStaticMarkup(
        h(
          Selecao,
          { rotulo: "Fruta", value: valor, onChange: () => {} },
          h(Frutas),
        ),
      ),
    );
  /** As opções que o servidor marcou como escolhidas no `<select>` de espera. */
  const marcadas = (texto: string) =>
    [...texto.matchAll(/<option[^>]* selected=""[^>]*>([^<]*)</g)].map(
      (m) => m[1],
    );

  it("a opção escolhida vem marcada, e é ela que o navegador mostra", () => {
    expect(marcadas(html("m"))).toEqual(["Manga"]);
    expect(marcadas(html(""))).toEqual(["Todas as frutas"]);
  });

  it("o <select> de espera não recebe foco, não é lido e não vai no formulário", () => {
    const espera = html("m").match(/<select[^>]*>/)?.[0] ?? "";
    expect(espera).toContain('inert=""');
    expect(espera).toContain('aria-hidden="true"');
    expect(espera).toContain('tabindex="-1"');
    expect(espera).not.toContain("name=");
  });

  it('valor fora das opções: nenhuma marcada, e a primeira é a opção em branco (não mostra "Todas")', () => {
    const fora = html("zzz");
    expect(marcadas(fora)).toEqual([]);
    expect(fora).toMatch(/<select[^>]*><option value="__nenhuma__"><\/option>/);
  });
});
