import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { importacoes } from "@/modulos/identidade/imports-do-arquivo";

// A trava da empresa suspensa fica na entrada: `acessoAEmpresa`. Quem põe uma
// empresa no contexto do banco por OUTRO caminho passa ao largo dela. A lista
// abaixo é fechada: caminho novo faz este teste falhar, para quem o escreve
// decidir o que acontece numa empresa suspensa.
//
// O que conta como "pelo contexto": `comContexto(contextoDe(...))`, ou um
// objeto escrito ali com `organizacaoId: ator.organizacaoId` ou sem empresa
// nenhuma. Qualquer outra coisa conta como caminho à parte, e também o texto
// que escreve `app.organizacao_id` direto, o `import * as` do banco (o
// `x.comContexto` não se reconheceria) e um Ator montado à mão, que poria a
// empresa que quisesse por dentro de `contextoDe`. Não é prova contra quem
// queira esconder: segura o esquecimento. Passam, por exemplo:
// `await import("@/db/cliente")`, `const c = comContexto`, `<Ator>x` e trocar a
// empresa de um Ator depois (`copia.organizacaoId = x`, `Object.assign`) ou
// espalhar um Ator guardado com outro nome (`{ ...eu, organizacaoId: x }`).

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

/** Um Ator que não veio da entrada: asserção, anotação ou montado do zero. */
function atorFeitoAMao(no: ts.Node): boolean {
  const ehAtor = (t: ts.TypeNode | undefined) => t?.getText() === "Ator";
  if (ts.isAsExpression(no) || ts.isSatisfiesExpression(no)) {
    return ehAtor(no.type);
  }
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
  // Um Ator espalhado com outra empresa: `{ ...ator, organizacaoId: outro }`.
  // Reconhecido pelo NOME do que se espalha (`ator`, `contexto.ator`): olhar só
  // a chave pegaria toda linha montada com `...` para gravar no banco.
  if (
    ts.isObjectLiteralExpression(no) &&
    no.properties.some(
      (p) => ts.isSpreadAssignment(p) && /ator$/i.test(p.expression.getText()),
    ) &&
    no.properties.some((p) => p.name?.getText() === "organizacaoId")
  ) {
    return true;
  }
  // Com as permissões e sem `...` de um Ator que já existe: nasceu ali.
  return (
    ts.isObjectLiteralExpression(no) &&
    no.properties.some((p) => p.name?.getText() === "concessoes") &&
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
    if (p.name?.getText() !== "organizacaoId") return true;
    return (
      ts.isPropertyAssignment(p) &&
      p.initializer.getText() === "ator.organizacaoId"
    );
  });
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

  it.each([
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

  // Quem abre conexão PRÓPRIA não passa por `comContexto`, e a varredura de
  // cima não o vê. Também é lista fechada.
  it("quem abre conexão própria com o banco é só quem está na lista", () => {
    const abrem = DE_PRODUCAO.filter((arquivo) =>
      importacoes(readFileSync(arquivo, "utf8"), arquivo).some(
        (i) => i.de === "pg",
      ),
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
