import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { alvo, importacoes } from "@/modulos/identidade/imports-do-arquivo";

// A trava da empresa suspensa fica na entrada: `acessoAEmpresa`. Quem põe uma
// empresa no contexto do banco por OUTRO caminho passa ao largo dela. A lista
// abaixo é fechada: caminho novo faz este teste falhar, para quem o escreve
// decidir o que acontece numa empresa suspensa.
//
// O que conta como "pelo contexto": `comContexto(contextoDe(...))`, ou um
// objeto escrito ali com `organizacaoId: ator.organizacaoId` ou sem empresa
// nenhuma. Qualquer outra coisa conta como caminho à parte, e também:
// o texto que escreve `app.organizacao_id` direto; o módulo do banco inteiro
// (`import * as`, reexportação, `import()` ou `require()`, inclusive com o
// endereço numa variável, que não dá para ler); `comContexto` usado sem ser
// chamado ali (apelido, passado adiante); e um Ator montado à mão ou afirmado
// por tipo (`as`, `<Ator>x`, anotação, Ator com outro nome), que poria a
// empresa que quisesse por dentro de `contextoDe`.
//
// A EMPRESA TROCADA num Ator que já existe é a forma mais grave: vazaria de uma
// empresa para outra, e o isolamento do banco obedece a quem está no contexto.
// Por isso conta toda atribuição a `.organizacaoId`, todo `Object.assign` que
// a traga, e objeto escrito na hora entregue a `naFila` ou `contextoDe`.
//
// Não é prova contra quem queira esconder: segura o esquecimento. Passam, por
// exemplo: um objeto que espalha um Ator de outro nome com a empresa trocada,
// entregue a uma função que não seja `naFila` nem `contextoDe` (há muitas
// linhas de banco com essa cara); um `contextoDe` próprio, com o mesmo nome,
// em outro arquivo; e afirmar outro tipo (`as never`, `as any`).

/** "arquivo · função": quantas vezes, e o que vale numa empresa suspensa. */
const CAMINHOS: Record<string, [number, string]> = {
  "src/modulos/organizacoes/servico.ts · criarOrganizacao": [
    1,
    "empresa nova, não há o que suspender",
  ],
  "src/modulos/organizacoes/servico.ts · acessoAEmpresa": [
    2,
    "é a própria entrada: a leitura com a empresa e o Ator que ela monta",
  ],
  "src/modulos/organizacoes/convites.ts · quemConvidouAindaPode": [
    1,
    "monta o Ator de quem convidou, só para conferir; vem depois da recusa",
  ],
  "src/modulos/organizacoes/equipe.ts · vinculosDe": [
    1,
    "só volta ao contexto de quem chamou",
  ],
  "src/modulos/organizacoes/convites.ts · marcarQueNaoSaiu": [
    1,
    "só anota que o e-mail não saiu: pode continuar",
  ],
  "src/modulos/organizacoes/convites.ts · comConvite": [
    2,
    "recusa, como link que não vale",
  ],
  "src/modulos/organizacoes/convites.ts · linkParaConvite": [
    1,
    "comando de desenvolvimento: o aceite é que recusa",
  ],
  "src/modulos/identidade/acoes.ts · ativarNoPrimeiroAcesso": [
    1,
    "é a conta da pessoa, que cai na tela de suspensa",
  ],
  "src/modulos/organizacoes/pessoas.ts · liberarCpf": [
    1,
    "outra empresa retoma um CPF que nunca entrou: o vínculo sai com a conta",
  ],
  "src/modulos/organizacoes/liberacao-de-cpf.ts · situacaoNaEmpresa": [
    1,
    "a plataforma apaga a conta, direito da pessoa",
  ],
  "src/modulos/organizacoes/liberacao-de-cpf.ts · liberarContaDeCpf": [
    1,
    "a plataforma apaga a conta, direito da pessoa",
  ],
  "src/modulos/rondas/ciclo.ts · virarOMes": [
    1,
    "a tarefa do mês pula a suspensa",
  ],
  "src/modulos/rondas/fotos.ts · descartarLote": [1, "pula a suspensa"],
  "src/modulos/plataforma/suspensao.ts · entrarNaEmpresa": [
    1,
    "o comando do dono, que é quem suspende e reativa",
  ],
};

/** O nome da função com nome mais próxima em volta do nó. */
function dentroDe(no: ts.Node): string {
  for (let n: ts.Node | undefined = no; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) && n.name) return n.name.text;
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer &&
      (ts.isArrowFunction(n.initializer) ||
        ts.isFunctionExpression(n.initializer))
    ) {
      return n.name.text;
    }
  }
  return "(solto)";
}

/** O texto de uma chave ou de um índice; undefined quando é uma conta. */
function textoDe(no: ts.Node): string | undefined {
  if (ts.isComputedPropertyName(no) || ts.isParenthesizedExpression(no)) {
    return textoDe(no.expression);
  }
  return ts.isIdentifier(no) || ts.isStringLiteralLike(no)
    ? no.text
    : undefined;
}

/**
 * A propriedade escreve, ou pode escrever, esta chave. `a`, `"a"` e `["a"]`
 * são a mesma; `[x]` não se sabe qual é, e conta como se fosse.
 */
function podeSerChave(p: ts.ObjectLiteralElementLike, nome: string): boolean {
  if (!p.name) return false;
  // `[campo]` usa o VALOR de `campo`: o nome da variável não diz nada.
  if (
    ts.isComputedPropertyName(p.name) &&
    !ts.isStringLiteralLike(p.name.expression)
  ) {
    return true;
  }
  const texto = textoDe(p.name);
  return texto === undefined || texto === nome;
}

/** Embrulhos que continuam sendo o mesmo tipo por dentro. */
const EMBRULHOS = ["Readonly", "Partial", "Required", "NonNullable"];

/** O tipo é `Ator`, sozinho ou junto de outro. `Pick<Ator, ...>` não é. */
function ehAtor(t: ts.TypeNode | undefined): boolean {
  if (!t) return false;
  if (ts.isParenthesizedTypeNode(t)) return ehAtor(t.type);
  if (ts.isUnionTypeNode(t) || ts.isIntersectionTypeNode(t)) {
    return t.types.some(ehAtor);
  }
  if (ts.isImportTypeNode(t)) return t.qualifier?.getText() === "Ator";
  // `ContextoDaEmpresa["ator"]`
  if (ts.isIndexedAccessTypeNode(t)) {
    return /^["']ator["']$/.test(t.indexType.getText());
  }
  if (!ts.isTypeReferenceNode(t)) return false;
  const nome = t.typeName.getText().split(".").at(-1) ?? "";
  if (EMBRULHOS.includes(nome)) return Boolean(t.typeArguments?.some(ehAtor));
  return nome === "Ator";
}

/** Um Ator que não veio da entrada: asserção, anotação ou montado do zero. */
function atorFeitoAMao(no: ts.Node): boolean {
  if (
    ts.isAsExpression(no) ||
    ts.isSatisfiesExpression(no) ||
    // `<Ator>x`, a outra escrita de `x as Ator` (só existe em arquivo .ts).
    ts.isTypeAssertionExpression(no)
  ) {
    return ehAtor(no.type);
  }
  // Ator com outro nome: a conferência pelo nome não o veria depois.
  if (ts.isImportSpecifier(no)) return no.propertyName?.getText() === "Ator";
  if (ts.isTypeAliasDeclaration(no)) return ehAtor(no.type);
  if (ts.isVariableDeclaration(no)) {
    return (
      ehAtor(no.type) &&
      no.initializer !== undefined &&
      ts.isObjectLiteralExpression(no.initializer)
    );
  }
  if (ts.isCallExpression(no) && no.expression.getText() === "contextoDe") {
    return no.arguments.some(ts.isObjectLiteralExpression);
  }
  // Um Ator espalhado com outra empresa: `{ ...ator, organizacaoId: outro }`,
  // ou com outro objeto inteiro junto (`{ ...ator, ...pedido }`), que pode
  // trazer a empresa sem que ela apareça escrita.
  // Reconhecido pelo NOME do que se espalha (`ator`, `contexto.ator`): olhar só
  // a chave pegaria toda linha montada com `...` para gravar no banco.
  if (ts.isObjectLiteralExpression(no)) {
    const espalhados = no.properties.filter(ts.isSpreadAssignment);
    const temAtor = espalhados.some((p) =>
      /ator$/i.test(p.expression.getText()),
    );
    const escreveAEmpresa = no.properties.some((p) =>
      podeSerChave(p, "organizacaoId"),
    );
    if (temAtor && (espalhados.length > 1 || escreveAEmpresa)) return true;
  }
  // Com as permissões e sem `...` de um Ator que já existe: nasceu ali.
  return (
    ts.isObjectLiteralExpression(no) &&
    no.properties.some((p) => p.name && textoDe(p.name) === "concessoes") &&
    !no.properties.some(ts.isSpreadAssignment)
  );
}

function peloContexto(arg: ts.Expression | undefined): boolean {
  if (!arg) return false;
  if (ts.isCallExpression(arg)) {
    return arg.expression.getText() === "contextoDe";
  }
  if (!ts.isObjectLiteralExpression(arg)) return false;
  return arg.properties.every((p) => {
    // `...x` pode trazer uma empresa escondida.
    if (ts.isSpreadAssignment(p)) return false;
    if (!podeSerChave(p, "organizacaoId")) return true;
    return (
      ts.isPropertyAssignment(p) &&
      p.initializer.getText() === "ator.organizacaoId"
    );
  });
}

/** `a.organizacaoId`, `a["organizacaoId"]`, e `ator[x]`, que pode ser. */
function ehOrganizacaoId(no: ts.Node): boolean {
  if (ts.isPropertyAccessExpression(no)) {
    return no.name.text === "organizacaoId";
  }
  if (!ts.isElementAccessExpression(no)) return false;
  const indice = no.argumentExpression;
  if (ts.isStringLiteralLike(indice)) return indice.text === "organizacaoId";
  // Índice que é uma conta: só num Ator, senão toda lista do código contaria.
  return /ator$/i.test(no.expression.getText());
}

/** Objeto feito ali mesmo: escrito na hora ou juntado por `Object.assign`. */
const feitoNaHora = (no: ts.Node) =>
  ts.isObjectLiteralExpression(no) ||
  (ts.isCallExpression(no) && no.expression.getText() === "Object.assign");

/** Há no arquivo uma variável deste nome que nasce de um objeto feito na hora. */
function guardadoFeitoNaHora(nome: ts.Identifier): boolean {
  const procurar = (no: ts.Node): boolean =>
    (ts.isVariableDeclaration(no) &&
      no.name.getText() === nome.text &&
      no.initializer !== undefined &&
      feitoNaHora(no.initializer)) ||
    Boolean(ts.forEachChild(no, (filho) => procurar(filho) || undefined));
  return procurar(nome.getSourceFile());
}

/** Pôr outra empresa num objeto que já existe, ou numa cópia dele. */
function empresaTrocada(no: ts.Node): boolean {
  // `a.organizacaoId = x`, e também `??=`, `||=` e os outros.
  if (ts.isBinaryExpression(no)) {
    const sinal = no.operatorToken.kind;
    return (
      sinal >= ts.SyntaxKind.FirstAssignment &&
      sinal <= ts.SyntaxKind.LastAssignment &&
      ehOrganizacaoId(no.left)
    );
  }
  if (!ts.isCallExpression(no)) return false;
  const chamado = no.expression.getText();
  if (chamado === "Object.assign") {
    const [alvoDele] = no.arguments;
    return (
      // Por cima de um Ator, venha o que vier.
      /ator$/i.test(alvoDele?.getText() ?? "") ||
      no.arguments.some(
        (a) =>
          ts.isObjectLiteralExpression(a) &&
          a.properties.some((p) => podeSerChave(p, "organizacaoId")),
      )
    );
  }
  // O Ator destas duas vem pronto: objeto feito na hora, ou juntado ali, é
  // outro Ator, mesmo que passe antes por uma variável.
  const [primeiro] = no.arguments;
  if (!primeiro || (chamado !== "naFila" && chamado !== "contextoDe")) {
    return false;
  }
  if (ts.isIdentifier(primeiro)) return guardadoFeitoNaHora(primeiro);
  // Em `contextoDe` o objeto escrito na hora já é de `atorFeitoAMao`.
  return chamado === "contextoDe" && ts.isObjectLiteralExpression(primeiro)
    ? false
    : feitoNaHora(primeiro);
}

/** `import()` ou `require()` que traz o banco, ou não se sabe o quê. */
function trazOBancoEmExecucao(no: ts.Node, arquivo: string): boolean {
  if (!ts.isCallExpression(no)) return false;
  const ehImport = no.expression.kind === ts.SyntaxKind.ImportKeyword;
  if (!ehImport && !/(^|\.)require$/.test(no.expression.getText())) {
    return false;
  }
  const [de] = no.arguments;
  if (!de || !ts.isStringLiteralLike(de)) return true;
  return alvo(arquivo, de.text).replace(/\.tsx?$/, "") === "@/db/cliente";
}

/**
 * `comContexto` escrito sem ser chamado ali: guardado em outro nome, passado
 * adiante, tirado de um objeto. A conferência pelo nome da chamada o perderia.
 */
function usadoSemChamar(no: ts.Node): boolean {
  if (!ts.isIdentifier(no) || no.text !== "comContexto") return false;
  const pai = no.parent;
  if (ts.isCallExpression(pai) && pai.expression === no) return false;
  // O import comum é o normal; o renomeado é marcado à parte.
  if (ts.isImportSpecifier(pai)) return false;
  // `export ... from` também é marcado à parte.
  if (ts.isExportSpecifier(pai)) return !pai.parent.parent.moduleSpecifier;
  // Só o tipo: não roda.
  return !ts.isTypeQueryNode(pai);
}

/** Os caminhos à parte de um arquivo, um item por ocorrência. */
function caminhosDe(arquivo: string, texto: string): string[] {
  const fonte = ts.createSourceFile(
    arquivo,
    texto,
    ts.ScriptTarget.Latest,
    true,
  );
  const achados: string[] = [];
  const marcar = (no: ts.Node) => achados.push(`${arquivo} · ${dentroDe(no)}`);
  const andar = (no: ts.Node) => {
    if (
      ts.isCallExpression(no) &&
      no.expression.getText() === "comContexto" &&
      !peloContexto(no.arguments[0])
    ) {
      marcar(no);
    }
    // Com outro nome, a conferência acima não o veria.
    if (
      ts.isImportSpecifier(no) &&
      no.propertyName?.getText() === "comContexto"
    ) {
      marcar(no);
    }
    // O módulo do banco inteiro, importado ou reexportado.
    if (
      (ts.isImportDeclaration(no) &&
        no.importClause?.namedBindings &&
        ts.isNamespaceImport(no.importClause.namedBindings) &&
        /db\/cliente/.test(no.moduleSpecifier.getText())) ||
      (ts.isExportDeclaration(no) &&
        no.moduleSpecifier &&
        /db\/cliente/.test(no.moduleSpecifier.getText()))
    ) {
      marcar(no);
    }
    if (atorFeitoAMao(no)) marcar(no);
    if (empresaTrocada(no)) marcar(no);
    if (trazOBancoEmExecucao(no, arquivo)) marcar(no);
    if (usadoSemChamar(no)) marcar(no);
    if (
      (ts.isStringLiteralLike(no) ||
        ts.isTemplateHead(no) ||
        ts.isTemplateMiddle(no) ||
        ts.isTemplateTail(no)) &&
      no.text.includes("app.organizacao_id")
    ) {
      marcar(no);
    }
    ts.forEachChild(no, andar);
  };
  andar(fonte);
  return achados;
}

/** Abre conexão sua: `pg`, ou o `drizzle(endereço)`, que não o importa. */
function abreConexao(texto: string, arquivo: string): boolean {
  return importacoes(texto, arquivo).some(
    (i) => i.de === "pg" || i.de.startsWith("drizzle-orm/node-postgres"),
  );
}

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = `${pasta}/${nome}`;
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

const DE_PRODUCAO = [...arquivos("src"), ...arquivos("scripts")].filter(
  (a) =>
    !a.startsWith("src/db/teste/") &&
    // É onde `comContexto` é definido.
    a !== "src/db/cliente.ts",
);

describe("os caminhos que põem uma empresa sem passar pelo contexto", () => {
  it("são exatamente os da lista, cada um com o que vale numa empresa suspensa", () => {
    const contados: Record<string, number> = {};
    for (const arquivo of DE_PRODUCAO) {
      for (const c of caminhosDe(arquivo, readFileSync(arquivo, "utf8"))) {
        contados[c] = (contados[c] ?? 0) + 1;
      }
    }
    expect(contados).toEqual(
      Object.fromEntries(
        Object.entries(CAMINHOS).map(([c, [n]]) => [c, n] as const),
      ),
    );
    // Lê e interpreta o projeto todo, junto com o resto da suíte.
  }, 30_000);

  // Sem isto, "igual à lista" poderia ser a varredura vendo pouco.
  it.each([
    [
      "empresa vinda de fora",
      "comContexto({ usuarioId: 'x', organizacaoId }, f)",
    ],
    ["de um objeto qualquer", "comContexto(contexto, f)"],
    [
      "empresa de outro lugar",
      "comContexto({ usuarioId: u, organizacaoId: c.organizacaoId }, f)",
    ],
    ["espalhando um objeto", "comContexto({ usuarioId: u, ...resto }, f)"],
    [
      "direto no banco",
      // O "$" e a chave separados: é texto de código, e não interpolação.
      [
        "tx.execute(sql`select set_config('app.organizacao_id', $",
        "{x}, true)`)",
      ].join(""),
    ],
    ["com outro nome", "import { comContexto as abrir } from '@/db/cliente'"],
  ])("pega o caminho novo: %s", (_nome, codigo) => {
    expect(
      caminhosDe(
        "src/x.ts",
        `function novo() { ${codigo} }`.replace(
          /^function novo\(\) \{ (import .*) \}$/,
          "$1",
        ),
      ),
    ).toHaveLength(1);
  });

  it.each([
    ["o banco inteiro", "import * as banco from '@/db/cliente'"],
    ["reexportando o banco", "export { comContexto } from '@/db/cliente'"],
    ["Ator por asserção", "function f() { g(x as Ator) }"],
    ["Ator anotado", "function f() { const a: Ator = { organizacaoId } }"],
    ["Ator montado", "function f() { g({ usuarioId, concessoes: [] }) }"],
    ["outra empresa num Ator", "naFila({ ...ator, organizacaoId: x }, f)"],
    ["o mesmo, guardado", "const a = { ...ator, organizacaoId }"],
    ["contexto de um montado", "function f() { contextoDe({ usuarioId }) }"],
  ])("pega o que se faz por fora: %s", (_nome, codigo) => {
    expect(caminhosDe("src/x.ts", codigo).length).toBeGreaterThan(0);
  });

  // As três formas que a primeira versão deixava passar.
  it.each([
    [
      "import() do banco",
      "const b = await import('@/db/cliente'); await b.comContexto(c, f)",
    ],
    ["import() relativo", "await import('./db/cliente')"],
    ["require do banco", "require('@/db/cliente').db"],
    ["import() que não se lê", "await import(modulo)"],
    ["apelido", "const c = comContexto; await c(contexto, f)"],
    ["passado adiante", "usar(comContexto, contexto)"],
    ["guardado num objeto", "const banco = { abrir: comContexto }"],
    ["chamado por call", "comContexto.call(null, contexto, f)"],
    ["reexportado depois de importar", "export { comContexto }"],
    ["<Ator>x", "g(<Ator>x)"],
    ["as Ator ou nada", "g(x as Ator | null)"],
    ["as Readonly<Ator>", "g(x as Readonly<Ator>)"],
    ["as import().Ator", "g(x as import('./pode').Ator)"],
    ["o ator de um contexto", "g(x as ContextoDaEmpresa['ator'])"],
    ["Ator importado com outro nome", "import { type Ator as A } from './p'"],
    ["outro nome para o tipo", "type Quem = Ator"],
  ])("pega também: %s", (_nome, codigo) => {
    expect(caminhosDe("src/x.ts", codigo).length).toBeGreaterThan(0);
  });

  it.each([
    "await import('@/modulos/organizacoes/convites')",
    "import { comContexto } from '@/db/cliente'",
    "type Abrir = typeof comContexto",
    "const quem: Pick<Ator, 'membroId'> = { membroId }",
    "g(x as Pick<Ator, 'membroId'>)",
    "comContexto(contextoDe(ator), f)",
    "comContexto({ usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId }, f)",
    "comContexto({ usuarioId }, f)",
    "g({ ...atual, concessoes: await lidas() })",
    "g({ ...dados, organizacaoId: ator.organizacaoId })",
    "g({ ...ator, concessoes })",
  ])("não marca o que vem do contexto: %s", (codigo) => {
    expect(caminhosDe("src/x.ts", `function f() { ${codigo} }`)).toEqual([]);
  });

  // Pelo texto, e não só pelos imports: pega também `import * as` e quem
  // reexporta.
  const usaOQueEsconde = (texto: string) =>
    /\bcarregarContextoDaEmpresa\b/.test(texto);

  it("ninguém fora dos testes usa o contexto que esconde a suspensa", () => {
    const usam = DE_PRODUCAO.filter((arquivo) =>
      usaOQueEsconde(readFileSync(arquivo, "utf8")),
    );
    // Só o arquivo que a define.
    expect(usam).toEqual(["src/modulos/organizacoes/servico.ts"]);
  });

  it.each([
    "import { carregarContextoDaEmpresa } from './servico'",
    "import * as s from './servico'; s.carregarContextoDaEmpresa(id)",
    "export { carregarContextoDaEmpresa as contexto } from './servico'",
  ])("a conferência acima pega: %s", (codigo) => {
    expect(usaOQueEsconde(codigo)).toBe(true);
  });

  // A empresa trocada num Ator que já existe: vazaria entre empresas.
  it.each([
    ["atribuída", "a.organizacaoId = x; await naFila(a, f)"],
    ["atribuída por colchetes", "a['organizacaoId'] = x"],
    ["atribuída só se faltar", "a.organizacaoId ??= x"],
    [
      "Object.assign",
      "naFila(Object.assign({}, ator, { organizacaoId: x }), f)",
    ],
    ["Object.assign no próprio", "Object.assign(eu, { organizacaoId: x })"],
    ["Object.assign com variável", "contextoDe(Object.assign({}, eu, troca))"],
    ["espalhando outro nome", "naFila({ ...eu, organizacaoId: x }, f)"],
    ["no contexto", "contextoDe({ ...eu, organizacaoId: x })"],
    [
      "guardado antes",
      "const b = { ...eu, organizacaoId: x }; await naFila(b, f)",
    ],
    ["guardado, no contexto", "const b = { ...eu, ...troca }; contextoDe(b)"],
    ["Object.assign por cima", "Object.assign(ator, troca)"],
    ["misturado com o pedido", "lerX({ ...ator, ...pedido })"],
    ["o pedido antes", "lerX({ ...pedido, ...contexto.ator })"],
    [
      "chave entre colchetes",
      "comContexto({ usuarioId, ['organizacaoId']: q }, f)",
    ],
    ["chave entre aspas", "comContexto({ usuarioId, 'organizacaoId': q }, f)"],
    ["chave que é uma conta", "comContexto({ usuarioId, [campo]: q }, f)"],
    ["colchetes sobre um Ator", "lerX({ ...ator, ['organizacaoId']: q })"],
    ["aspas num Object.assign", "Object.assign(eu, { 'organizacaoId': q })"],
    ["índice calculado num Ator", "ator[campo] = q"],
  ])("pega a empresa trocada: %s", (_nome, codigo) => {
    expect(
      caminhosDe("src/x.ts", `function f() { ${codigo} }`).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    "naFila(ator, f)",
    "comContexto(contextoDe(ator), f)",
    "const { ator } = await exigirContexto(); naFila(ator, f)",
    "const ator = contexto.ator; contextoDe(ator)",
    "g({ ...ator, nome })",
    "g({ ...ator, ['nome']: nome })",
    "g({ [campo]: valor }); lista[i] = x",
    "g({ ...linha, ...valores })",
    // Criar a empresa nova monta o contexto dela, sem Ator: não é troca (está
    // na lista, contado pela chamada de `comContexto`).
    "tx.insert(cargo).values({ ...novo, organizacaoId })",
    "const x = a.organizacaoId; if (a.organizacaoId === x) g()",
    "Object.assign(alvo, { nome })",
  ])("não toma por troca: %s", (codigo) => {
    expect(caminhosDe("src/x.ts", `function f() { ${codigo} }`)).toEqual([]);
  });

  it.each([
    "import { drizzle } from 'drizzle-orm/node-postgres'",
    "const { drizzle } = await import('drizzle-orm/node-postgres')",
    "import { Client } from 'pg'",
  ])("é conexão própria: %s", (codigo) => {
    expect(abreConexao(codigo, "src/x.ts")).toBe(true);
  });

  // Quem abre conexão PRÓPRIA não passa por `comContexto`, e a varredura de
  // cima não o vê. Também é lista fechada.
  it("quem abre conexão própria com o banco é só quem está na lista", () => {
    const abrem = DE_PRODUCAO.filter((arquivo) =>
      abreConexao(readFileSync(arquivo, "utf8"), arquivo),
    ).sort();
    expect(abrem).toEqual([
      // Desenvolvimento: acha o convite, e o aceite é que recusa.
      "scripts/achar-convite.ts",
      // A tarefa do mês pula a suspensa.
      "scripts/virar-mes.ts",
      // Os comandos do dono, que são quem suspende.
      "src/modulos/plataforma/dono.ts",
    ]);
  }, 30_000);
});
