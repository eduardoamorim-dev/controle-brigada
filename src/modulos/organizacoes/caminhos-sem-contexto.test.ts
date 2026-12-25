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
// que escreve `app.organizacao_id` direto. Não é prova contra quem queira
// esconder: segura o esquecimento.

/** "arquivo · função": quantas vezes, e o que vale numa empresa suspensa. */
const CAMINHOS: Record<string, [number, string]> = {
  "src/modulos/organizacoes/servico.ts · criarOrganizacao": [
    1,
    "empresa nova, não há o que suspender",
  ],
  "src/modulos/organizacoes/servico.ts · acessoAEmpresa": [
    1,
    "é a própria entrada",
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
    "PARTE 2: recusa, como link que não vale",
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
    "PARTE 2: a tarefa do mês pula a suspensa",
  ],
  "src/modulos/rondas/fotos.ts · descartarLote": [
    1,
    "PARTE 2: pula a suspensa",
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
    "comContexto(contextoDe(ator), f)",
    "comContexto({ usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId }, f)",
    "comContexto({ usuarioId }, f)",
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
      // PARTE 2: a tarefa do mês pula a suspensa.
      "scripts/virar-mes.ts",
      // Os comandos do dono, que são quem suspende.
      "src/modulos/plataforma/dono.ts",
    ]);
  }, 30_000);
});
