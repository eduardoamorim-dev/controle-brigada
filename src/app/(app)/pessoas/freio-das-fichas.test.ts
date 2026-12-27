import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// O limite de fichas (30 por minuto) e a auditoria de cada abertura só valem
// se a ficha for pedida quando a pessoa ABRE a janela, e nunca antes. Estes
// testes leem o código da pasta e travam os caminhos por onde a ficha poderia
// ser buscada sem ninguém abrir nada: a página no servidor (que o Next
// pré-busca ao ver um link), a lista (ao passar o mouse) e a memória do
// navegador (que guardaria a ficha depois de a janela fechar).
// A prova com a tela de verdade, contando os pedidos, está no relatório da
// T-134; a do contador e da auditoria no banco é do teste de banco do módulo.

const PASTA = join(process.cwd(), "src/app/(app)/pessoas");
const ler = (arquivo: string) => readFileSync(join(PASTA, arquivo), "utf8");
// Só o código conta: um comentário pode citar o nome que o teste proíbe.
const semComentarios = (texto: string) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const codigo = (arquivo: string) => semComentarios(ler(arquivo));
const arquivos = readdirSync(PASTA).filter(
  (nome) => /\.tsx?$/.test(nome) && !nome.includes(".test."),
);

describe("freio das fichas na tela de Pessoas", () => {
  it("só a janela da pessoa pede a ficha", () => {
    const quemPede = arquivos.filter((nome) =>
      /\babrirFicha\b|\bfichaDoBrigadista\b/.test(codigo(nome)),
    );
    expect(quemPede).toEqual(["janela-da-pessoa.tsx"]);
  });

  it("a página não lê a ficha no servidor a partir do endereço", () => {
    const pagina = codigo("page.tsx");
    // Do módulo do organograma a página só usa a árvore da brigada por lugar
    // (contagens, sem nome de gente). A ficha e a ação que a abre, nunca.
    const doOrganograma = [
      ...pagina.matchAll(/from "@\/modulos\/organograma\/([\w-]+)"/g),
    ].map((achado) => achado[1]);
    expect(doOrganograma).toEqual(["consulta"]);
    expect(pagina).toMatch(
      /import \{ brigadaPorLugar \} from "@\/modulos\/organograma\/consulta"/,
    );
    // A palavra aparece uma vez só, naquele import: assim não entra mais nada
    // do módulo por `import()` no meio do código nem por caminho relativo.
    expect(pagina.match(/organograma/g)).toHaveLength(1);
    expect(pagina).not.toMatch(/ficha/i);
    // A pessoa do endereço não chega à lista pelo servidor: quem a lê é o
    // navegador, depois de montar a tela.
    expect(pagina).toMatch(/pessoa:\s*null/);
  });

  it("a janela pede pela ação de servidor, dentro de um efeito", () => {
    const janela = codigo("janela-da-pessoa.tsx");
    expect(janela).toMatch(/^"use client";/);
    expect(janela).toMatch(
      /import \{[^}]*\babrirFicha\b[^}]*\} from "@\/modulos\/organograma\/acoes"/,
    );
    // Um pedido só, e só dentro do efeito de abrir: nada de pedir ao
    // desenhar, ao passar o mouse ou ao ganhar foco.
    expect(janela.match(/\babrirFicha\(/g)).toHaveLength(1);
    expect(janela).toMatch(/useEffect\(/);
    expect(janela).not.toMatch(/onMouseEnter|onPointerEnter|onFocus|onHover/);
  });

  it("a lista não busca nada ao passar o mouse nem tem link para a ficha", () => {
    const lista = codigo("lista-de-pessoas.tsx");
    expect(lista).not.toMatch(/onMouseEnter|onPointerEnter|onMouseOver/);
    expect(lista).not.toMatch(/router\.prefetch|prefetch=/);
    // O endereço antigo da ficha era uma página, que o Next pré-buscava.
    expect(lista).not.toMatch(/\/brigada\/pessoas\//);
  });

  it("a ficha não fica guardada no navegador", () => {
    for (const nome of arquivos) {
      expect(codigo(nome), nome).not.toMatch(
        /localStorage|sessionStorage|indexedDB|\bcaches\./,
      );
    }
  });

  it("a busca só vai ao endereço pelo montador do módulo", () => {
    // Um formulário que envia direto poria na barra o que a pessoa digitou,
    // inclusive um CPF. O montador tira os algarismos antes.
    const lista = codigo("lista-de-pessoas.tsx");
    expect(lista).not.toMatch(/<form\b/);
    expect(lista).not.toMatch(/method=/);
    expect(lista).not.toMatch(/URLSearchParams\(|[?&]busca=/);
    // Toda troca de endereço da lista, pelo roteador ou pelo histórico do
    // navegador, recebe o que o montador devolve, e nada escrito à mão.
    const trocas = [
      ...lista.matchAll(
        /(?:router\[\w+\]|router\.(?:push|replace)|history\.(?:pushState|replaceState))\(\s*(?:null,\s*"",\s*)?(\w+)/g,
      ),
    ].map((achado) => achado[1]);
    expect(trocas.length).toBeGreaterThanOrEqual(3);
    expect(new Set(trocas)).toEqual(new Set(["enderecoDePessoas"]));
  });
});
