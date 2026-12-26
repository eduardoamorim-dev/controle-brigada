import "@/db/teste/ambiente";
import { randomInt, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { urlDaAplicacao, urlDoDono } from "@/db/teste/endereco";
import { lerCnpj } from "@/modulos/anuncios/regras";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { rodarComoDono } from "../../../scripts/terminal-do-dono";
import {
  CNPJ_INVALIDO,
  cadastrarAnunciante,
  DATA_INVALIDA,
  desativarAnunciante,
  EMAIL_INVALIDO,
  EMAILS_DIFERENTES,
  editarAnunciante,
  listarAnunciantes,
  MUDOU_NO_MEIO,
  NADA_GRAVADO,
  NADA_MUDOU,
  NAO_CONFERIDO,
  NAO_ENCONTRADO,
  reativarAnunciante,
  TEM_CPF,
} from "./anunciantes";
import { abrirDono, type Dono } from "./dono";

vi.mock("server-only", () => ({}));

let dono: Client;
const criados: string[] = [];
beforeAll(async () => {
  dono = await abrirDono(urlDoDono());
});
afterAll(async () => {
  // A aplicação não apaga nada disto: é o dono que limpa.
  await dono.query("delete from auditoria where alvo_id = any($1)", [criados]);
  await dono.query("delete from anunciante where id = any($1)", [criados]);
  await dono.end();
});

/** Um CNPJ válido e novo. */
function cnpj(): string {
  const base = `${randomInt(10_000_000, 99_999_999)}0001`;
  for (let d = 0; d < 100; d++) {
    const lido = lerCnpj(base + String(d).padStart(2, "0"));
    if (lido) return lido;
  }
  throw new Error("sem dígito");
}

function terminal(respostas: string[]) {
  const ditos: string[] = [];
  const t: Terminal = {
    async perguntar(pergunta) {
      ditos.push(pergunta);
      return respostas.shift() ?? "";
    },
    async perguntarEmSegredo() {
      throw new Error("aqui nada é segredo");
    },
    dizer: (recado) => ditos.push(recado),
  };
  return { t, ditos, sobraram: respostas };
}

/** Passa as consultas adiante e guarda as que escrevem. */
function vigiado(alem?: (sql: string) => Promise<void> | void) {
  const escritas: string[] = [];
  const d: Dono = {
    async query<T>(sql: string, valores?: unknown[]) {
      if (/^\s*(insert|update|delete)/i.test(sql)) escritas.push(sql);
      await alem?.(sql);
      return (dono as Dono).query<T>(sql, valores);
    },
  };
  return { d, escritas };
}

/** Dado de pessoa marcado: não pode aparecer onde não se pediu para ver. */
function pessoa() {
  const marca = randomUUID().slice(0, 8);
  return {
    marca,
    contato: `Contato ${marca}`,
    telefone: `31${randomInt(100_000_000, 999_999_999)}`,
    email: `pedidos.${marca}@exemplo.test`,
  };
}

const respostasDoCadastro = (
  p: ReturnType<typeof pessoa>,
  numero: string,
  nome = `Loja ${p.marca}`,
) => [
  numero,
  nome,
  `${nome} Ltda`,
  "https://exemplo.com.br",
  "1,10",
  "MG, 3106200",
  p.contato,
  p.telefone,
  p.email,
  p.email,
  "01/02/2026",
  nome,
];

async function cadastrar(p = pessoa()) {
  const numero = cnpj();
  const tela = terminal(respostasDoCadastro(p, numero));
  expect(await cadastrarAnunciante(tela.t, dono), tela.ditos.at(-1)).toBe(true);
  const id = tela.ditos.at(-1)?.split(": ")[1] ?? "";
  criados.push(id);
  return { id, cnpj: numero, nome: `Loja ${p.marca}`, p, ditos: tela.ditos };
}

const linha = async (id: string) =>
  (
    await dono.query(
      "select *, aceite_em::text as aceite_em from anunciante where id = $1",
      [id],
    )
  ).rows[0];

const trilha = async (id: string) =>
  (
    await dono.query(
      "select * from auditoria where alvo_id = $1 order by criado_em, acao",
      [id],
    )
  ).rows;

const motivos = async (id: string) =>
  (await trilha(id)).map((l) => [l.acao, l.dados?.motivo ?? ""]);

/** Nada de pessoa: nem na tela, nem em coluna nenhuma da trilha. */
function semPessoa(p: ReturnType<typeof pessoa>, ...onde: unknown[]) {
  const texto = JSON.stringify(onde);
  for (const v of [p.contato, p.telefone, p.email, `pedidos.${p.marca}`]) {
    expect(texto).not.toContain(v);
  }
}

describe("anunciantes:cadastrar", () => {
  it("grava o cadastro, as listas e a trilha só com códigos", async () => {
    const a = await cadastrar();
    expect(await linha(a.id)).toMatchObject({
      nome: a.nome,
      cnpj: a.cnpj,
      site: "https://exemplo.com.br/",
      contato_nome: a.p.contato,
      telefone: a.p.telefone,
      email_de_pedidos: a.p.email,
      aceite_em: "2026-02-01",
      ativo: true,
      versao: 1,
    });
    expect(await motivos(a.id)).toEqual([
      [
        "plataforma.anunciante_cadastrado",
        "categorias: extintores, epi; áreas: 3106200, MG",
      ],
    ]);
    const [l] = await trilha(a.id);
    expect(l).toMatchObject({
      organizacao_id: null,
      alvo_tipo: "anunciante",
      gravado_pelo_dono: true,
    });
    expect(a.ditos.join("\n")).toContain(`3106200 (${NAO_CONFERIDO})`);
    // O que se digitou não é repetido pelo comando.
    semPessoa(a.p, a.ditos, await trilha(a.id));
  });

  const bom = respostasDoCadastro(pessoa(), "11222333000181", "Loja Boa");
  const com = (i: number, v: string) => bom.map((r, n) => (n === i ? v : r));

  it.each([
    ["CNPJ", com(0, "11222333000182"), CNPJ_INVALIDO],
    ["nome curto", com(1, "a"), "O nome de exibição"],
    ["nome longo", com(1, "a".repeat(81)), "O nome de exibição"],
    ["nome que o terminal mudaria", com(1, "a\u001b[31mb"), "O nome de"],
    ["CPF no nome", com(1, "Maria 123.456.789-09"), TEM_CPF],
    ["CPF na razão social", com(2, "MARIA 12345678909"), TEM_CPF],
    ["razão social longa", com(2, "a".repeat(161)), "A razão social"],
    ["site sem https", com(3, "http://exemplo.com.br"), "O site"],
    ["categoria", com(4, "11"), "A lista de categorias"],
    ["área", com(5, "XX"), "A lista de áreas"],
    ["CPF no contato", com(6, "Ana 12345678909"), TEM_CPF],
    ["contato vazio", com(6, ""), "O nome do contato"],
    ["telefone", com(7, "999"), "O telefone"],
    ["e-mail", com(8, "a@b"), EMAIL_INVALIDO],
    ["e-mail interno", com(8, "a@x.invalid"), EMAIL_INVALIDO],
    ["e-mail de 5 letras", com(8, "a@b.c"), EMAIL_INVALIDO],
    ["e-mail repetido errado", com(9, "outro@exemplo.test"), EMAILS_DIFERENTES],
    ["data que não existe", com(10, "31/02/2026"), DATA_INVALIDA],
    ["confirmação", com(11, "outra"), NADA_GRAVADO],
  ])("recusa %s sem escrever nada", async (_nome, respostas, frase) => {
    const { d, escritas } = vigiado();
    // Um CNPJ que ainda não existe, menos no caso dele.
    const tela = terminal(
      respostas[0] === bom[0]
        ? [cnpj(), ...respostas.slice(1)]
        : [...respostas],
    );
    expect(await cadastrarAnunciante(tela.t, d)).toBe(false);
    expect(tela.ditos.at(-1)).toContain(frase);
    expect(escritas).toEqual([]);
  });

  it("CNPJ repetido: diz qual é e em que situação, mesmo se chegou no meio", async () => {
    const a = await cadastrar();
    const logo = terminal([a.cnpj]);
    expect(await cadastrarAnunciante(logo.t, dono)).toBe(false);
    expect(logo.ditos.at(-1)).toContain(`${a.id} (ativo)`);

    // A primeira consulta não o vê (como se chegasse enquanto se responde).
    let escondido = false;
    const p = pessoa();
    const atrasado: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (!escondido && sql.startsWith("select id, ativo")) {
          escondido = true;
          return { rows: [] as T[], rowCount: 0 };
        }
        return (dono as Dono).query<T>(sql, valores);
      },
    };
    const depois = terminal(respostasDoCadastro(p, a.cnpj));
    expect(await cadastrarAnunciante(depois.t, atrasado)).toBe(false);
    expect(depois.ditos.at(-1)).toContain(`${a.id} (ativo)`);
    expect(await trilha(a.id)).toHaveLength(1);
  });

  it("erro do banco sai só com o código, sem a linha recusada", async () => {
    const p = pessoa();
    const tela = terminal(respostasDoCadastro(p, cnpj()));
    const avisos: string[] = [];
    const { d } = vigiado((sql) => {
      if (/insert into public\.anunciante\s/.test(sql)) {
        throw Object.assign(new Error(`Failing row contains ${p.email}`), {
          code: "23514",
        });
      }
    });
    const codigo = await rodarComoDono(
      cadastrarAnunciante,
      tela.t,
      async () => ({ query: d.query, end: async () => {} }),
      (f) => avisos.push(f),
    );
    expect(codigo).toBe(1);
    expect(avisos).toEqual(["Falhou (Error 23514)."]);
    semPessoa(p, tela.ditos, avisos);
  });
});

describe("as travas do banco repetem as do código", () => {
  const colunas = (troca: Record<string, unknown>) => {
    const l: Record<string, unknown> = {
      nome: "Loja",
      razao_social: "Loja Ltda",
      cnpj: cnpj(),
      email_de_pedidos: "a@exemplo.test",
      aceite_em: "2026-01-01",
      ...troca,
    };
    const nomes = Object.keys(l);
    return dono.query(
      `insert into anunciante (${nomes.join(",")})
       values (${nomes.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
      Object.values(l),
    );
  };

  it.each([
    ["cnpj com pontuação", { cnpj: "11.222.333/0001-81" }],
    ["nome curto", { nome: "a" }],
    ["nome longo", { nome: "a".repeat(81) }],
    ["razão social longa", { razao_social: "a".repeat(161) }],
    ["contato curto", { contato_nome: "a" }],
    ["site sem https", { site: "http://exemplo.com.br" }],
    ["telefone com sinal", { telefone: "(31) 3333-4444" }],
    ["ativo sem e-mail", { email_de_pedidos: null }],
    ["ativo sem aceite", { aceite_em: null }],
    // Vazio não é nulo: passaria pela trava do ativo.
    ["ativo com e-mail vazio", { email_de_pedidos: "" }],
    ["e-mail curto", { email_de_pedidos: "a@b.c" }],
  ])("%s", async (_nome, troca) => {
    await expect(colunas(troca)).rejects.toMatchObject({ code: "23514" });
  });

  it("CNPJ único, categoria e área fora da lista", async () => {
    const a = await cadastrar();
    await expect(colunas({ cnpj: a.cnpj })).rejects.toMatchObject({
      code: "23505",
    });
    for (const [sql, v] of [
      ["insert into anunciante_categoria values ($1, $2)", "outra"],
      ["insert into anunciante_area values ($1, $2)", "XX"],
      ["insert into anunciante_area values ($1, $2)", "9900000"],
    ]) {
      await expect(dono.query(sql, [a.id, v])).rejects.toMatchObject({
        code: "23514",
      });
    }
  });
});

describe("anunciantes:listar e editar", () => {
  it("listar mostra sem dado de pessoa e não grava trilha", async () => {
    const a = await cadastrar();
    const tela = terminal([]);
    // A tabela de auditoria é de todos os arquivos, que rodam ao mesmo tempo no
    // mesmo banco. Com a foto fixa (repeatable read), a contagem só muda pelo
    // que ESTA conexão gravar, com qualquer ação.
    const contar = async () =>
      (await dono.query("select count(*)::int as n from auditoria")).rows[0].n;
    await dono.query("begin isolation level repeatable read");
    try {
      const antes = await contar();
      expect(await listarAnunciantes(tela.t, dono)).toBe(true);
      expect(await contar()).toBe(antes);
    } finally {
      await dono.query("rollback");
    }
    const minha = tela.ditos.find((l) => l.startsWith(a.id));
    expect(minha).toContain(`${a.nome}  [ativo]  epi,extintores  3106200,MG`);
    semPessoa(a.p, tela.ditos);
  });

  it("sem responder 's', o contato não aparece; com 's', fica registrado antes", async () => {
    const a = await cadastrar();
    const fechado = terminal([a.id, "", "0"]);
    expect(await editarAnunciante(fechado.t, dono)).toBe(true);
    expect(fechado.ditos).toContain("E-mail de pedidos: preenchido");
    semPessoa(a.p, fechado.ditos);
    expect(await trilha(a.id)).toHaveLength(1);

    const aberto = terminal([a.id, "s", "0"]);
    expect(await editarAnunciante(aberto.t, dono)).toBe(true);
    expect(aberto.ditos).toContain(`E-mail de pedidos: ${a.p.email}`);
    expect(await motivos(a.id)).toContainEqual([
      "plataforma.anunciante_contato_visto",
      "",
    ]);
    semPessoa(a.p, await trilha(a.id));

    // Se o registro falhar, nada é mostrado.
    const falho = terminal([a.id, "s", "0"]);
    const { d } = vigiado((sql) => {
      if (sql.includes("public.auditoria")) throw new Error("caiu");
    });
    await expect(editarAnunciante(falho.t, d)).rejects.toThrow("caiu");
    semPessoa(a.p, falho.ditos);
  });

  it("cada mudança grava uma linha só com o nome do campo, e sobe a versão", async () => {
    const a = await cadastrar();
    const novo = pessoa();
    const passos: [string[], string][] = [
      [["1", `Outra ${novo.marca}`], "nome de exibição"],
      [["2", "Outra Razão Ltda"], "razão social"],
      [["3", ""], "site"],
      [["4", "2"], "categorias +teste_hidrostatico -epi -extintores"],
      [["5", "MG, SP"], "áreas +SP -3106200"],
      [["6", novo.contato], "nome do contato"],
      [["7", novo.telefone], "telefone"],
      [["8", novo.email, novo.email, "02/03/2026"], "e-mail de pedidos"],
      [["8", novo.email, novo.email, "03/03/2026"], "data do aceite"],
    ];
    let nome = a.nome;
    for (const [respostas, motivo] of passos) {
      const tela = terminal([a.id, "", ...respostas, nome]);
      expect(await editarAnunciante(tela.t, dono), motivo).toBe(true);
      if (respostas[0] === "1") nome = respostas[1];
      expect((await motivos(a.id)).map((m) => m[1])).toContain(motivo);
    }
    expect(await linha(a.id)).toMatchObject({
      nome,
      cnpj: a.cnpj,
      site: null,
      email_de_pedidos: novo.email,
      aceite_em: "2026-03-03",
      versao: 1 + passos.length,
    });
    expect(await trilha(a.id)).toHaveLength(1 + passos.length);
    semPessoa(a.p, await trilha(a.id));
    semPessoa(novo, await trilha(a.id));
  });

  it("o mesmo valor não grava nada", async () => {
    const a = await cadastrar();
    for (const respostas of [
      ["1", a.nome],
      ["4", "10,1"],
      ["5", "MG,3106200"],
      ["8", a.p.email.toUpperCase(), a.p.email, "01/02/2026"],
    ]) {
      const { d, escritas } = vigiado();
      const tela = terminal([a.id, "", ...respostas]);
      expect(await editarAnunciante(tela.t, d)).toBe(false);
      expect(tela.ditos.at(-1)).toBe(NADA_MUDOU);
      expect(escritas).toEqual([]);
    }
  });

  it("a linha que mudou no meio não é regravada", async () => {
    const a = await cadastrar();
    let mexeu = false;
    const { d } = vigiado(async (sql) => {
      if (!mexeu && sql.startsWith("begin")) {
        mexeu = true;
        await dono.query(
          "update anunciante set versao = versao + 1 where id = $1",
          [a.id],
        );
      }
    });
    const tela = terminal([a.id, "", "4", "2", a.nome]);
    expect(await editarAnunciante(tela.t, d)).toBe(false);
    expect(tela.ditos.at(-1)).toBe(MUDOU_NO_MEIO);
    expect(await trilha(a.id)).toHaveLength(1);
    const { rows } = await dono.query(
      "select categoria from anunciante_categoria where anunciante_id = $1 order by 1",
      [a.id],
    );
    expect(rows.map((r) => r.categoria)).toEqual(["epi", "extintores"]);
  });

  it("id que não existe", async () => {
    for (const id of [randomUUID(), "abc"]) {
      const tela = terminal([id]);
      expect(await editarAnunciante(tela.t, dono)).toBe(false);
      expect(tela.ditos.at(-1)).toBe(NAO_ENCONTRADO);
    }
  });
});

describe("apagar o contato, desativar e reativar", () => {
  it("apagar o contato esvazia os três, desativa e diz só os nomes", async () => {
    const a = await cadastrar();
    const tela = terminal([a.id, "", "9", a.nome]);
    expect(await editarAnunciante(tela.t, dono)).toBe(true);
    expect(await linha(a.id)).toMatchObject({
      contato_nome: null,
      telefone: null,
      email_de_pedidos: null,
      aceite_em: null,
      ativo: false,
    });
    expect(await motivos(a.id)).toEqual(
      expect.arrayContaining([
        [
          "plataforma.anunciante_alterado",
          "e-mail de pedidos apagado; nome do contato apagado; telefone apagado",
        ],
        ["plataforma.anunciante_desativado", ""],
      ]),
    );
    semPessoa(a.p, tela.ditos, await trilha(a.id));

    // Para voltar, e-mail e aceite de novo.
    const novo = pessoa();
    const volta = terminal([
      a.id,
      novo.email,
      novo.email,
      "01/12/2026",
      a.nome,
    ]);
    expect(await reativarAnunciante(volta.t, dono)).toBe(true);
    expect(await linha(a.id)).toMatchObject({
      ativo: true,
      email_de_pedidos: novo.email,
      aceite_em: "2026-12-01",
    });
    expect(await motivos(a.id)).toContainEqual([
      "plataforma.anunciante_reativado",
      "e-mail de pedidos",
    ]);
    semPessoa(novo, await trilha(a.id));
  });

  it("desativar e reativar, sem perguntar o que já há", async () => {
    const a = await cadastrar();
    expect(await reativarAnunciante(terminal([a.id]).t, dono)).toBe(false);
    expect(await desativarAnunciante(terminal([a.id, a.nome]).t, dono)).toBe(
      true,
    );
    expect((await linha(a.id)).ativo).toBe(false);
    expect(await desativarAnunciante(terminal([a.id]).t, dono)).toBe(false);
    const volta = terminal([a.id, a.nome]);
    expect(await reativarAnunciante(volta.t, dono)).toBe(true);
    expect(volta.sobraram).toEqual([]);
    expect((await motivos(a.id)).map((m) => m[0]).sort()).toEqual([
      "plataforma.anunciante_cadastrado",
      "plataforma.anunciante_desativado",
      "plataforma.anunciante_reativado",
    ]);
    semPessoa(a.p, volta.ditos, await trilha(a.id));
  });
});

const TABELAS = ["anunciante", "anunciante_categoria", "anunciante_area"];

describe("quem alcança as tabelas", () => {
  it("a aplicação recebe 42501 nos quatro verbos, nas três", async () => {
    const app = new Client({ connectionString: urlDaAplicacao() });
    await app.connect();
    try {
      for (const t of TABELAS) {
        for (const sql of [
          `select * from ${t}`,
          `insert into ${t} default values`,
          `update ${t} set ${t === "anunciante" ? "nome" : "anunciante_id"} = null`,
          `delete from ${t}`,
        ]) {
          await expect(app.query(sql), sql).rejects.toMatchObject({
            code: "42501",
          });
        }
      }
    } finally {
      await app.end();
    }
  });

  it("segunda tranca: mesmo com um GRANT, a aplicação não vê nem grava linha", async () => {
    const a = await cadastrar();
    const c = new Client({ connectionString: urlDoDono() });
    await c.connect();
    try {
      await c.query("begin");
      await c.query(`grant all on ${TABELAS.join(", ")} to brigada_app`);
      await c.query("set local role brigada_app");
      for (const t of TABELAS) {
        const { rows } = await c.query(`select count(*)::int as n from ${t}`);
        expect(rows[0].n, t).toBe(0);
        expect((await c.query(`delete from ${t}`)).rowCount, t).toBe(0);
      }
      await expect(
        c.query("insert into anunciante_area values ($1, 'SP')", [a.id]),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await c.query("rollback");
      await c.end();
    }
  });

  // Em produção o dono pode não ser superusuário.
  it("com um dono comum os comandos funcionam", async () => {
    const papel = `sonda_${randomUUID().replaceAll("-", "")}`;
    const sonda = new Client({ connectionString: urlDoDono() });
    await sonda.connect();
    try {
      await sonda.query("begin");
      await sonda.query(
        `create role ${papel} nosuperuser nobypassrls nologin in role brigada_dono`,
      );
      await sonda.query(`set local role ${papel}`);
      // Cada transação do comando vira um ponto de volta: nada é confirmado.
      const d: Dono = {
        query: (sql, valores) =>
          sonda.query(
            sql === "begin"
              ? "savepoint passo"
              : sql === "commit"
                ? "release savepoint passo"
                : sql === "rollback"
                  ? "rollback to savepoint passo"
                  : sql,
            valores,
          ) as never,
      };
      const p = pessoa();
      const nome = `Loja ${p.marca}`;
      const novo = terminal(respostasDoCadastro(p, cnpj()));
      expect(await cadastrarAnunciante(novo.t, d)).toBe(true);
      const id = novo.ditos.at(-1)?.split(": ")[1] ?? "";
      const lista = terminal([]);
      await listarAnunciantes(lista.t, d);
      expect(lista.ditos.join()).toContain(id);
      expect(
        await editarAnunciante(terminal([id, "s", "5", "SP", nome]).t, d),
      ).toBe(true);
      expect(await desativarAnunciante(terminal([id, nome]).t, d)).toBe(true);
      expect(await reativarAnunciante(terminal([id, nome]).t, d)).toBe(true);
      const { rows } = await sonda.query(
        "select count(*)::int as n from auditoria where alvo_id = $1",
        [id],
      );
      expect(rows[0].n).toBe(5);
    } finally {
      await sonda.query("rollback");
      await sonda.end();
    }
  });
});
