import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { marcarPlataforma, marcarPlataformaComoAntes } from "@/db/teste/dados";
import { urlDaAplicacao, urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { emailInterno } from "@/modulos/identidade/conta-cpf";
import type { Terminal } from "@/modulos/identidade/superadmin";
import {
  empresas,
  logar,
  novoEmail,
  PAINEL,
  prepararTestes,
  RECUSADA,
  SENHA,
} from "@/modulos/identidade/teste/apoio";
import {
  criarSuperAdmin,
  JA_TEM_CONTA,
  LINHAS_POR_VEZ,
  lerAuditoriaDaPlataforma,
  listarEmpresas,
  NAO_E_SUPER_ADMIN,
  NAO_PROVADO,
  removerSuperAdmin,
  TEM_VINCULO,
} from "./comandos";
import {
  abrirDono,
  conferirDono,
  DONO_SEM_LEITURA,
  type Dono,
  NAO_E_O_DONO,
  SEM_ENDERECO,
} from "./dono";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

prepararTestes();

const DA_PLATAFORMA = "senha-da-plataforma-1";
const ERRADA = "senha-que-nao-e-essa-9";

let dono: Client;
let app: Client;
beforeAll(async () => {
  dono = await abrirDono(urlDoDono());
  app = new Client({ connectionString: urlDaAplicacao() });
  await app.connect();
});
afterAll(async () => {
  await dono.end();
  await app.end();
});

/** O terminal de mentira: responde na ordem e guarda o que foi dito. */
function terminal(respostas: string[]) {
  const ditos: string[] = [];
  const emSegredo: string[] = [];
  const t: Terminal = {
    async perguntar(pergunta) {
      ditos.push(pergunta);
      return respostas.shift() ?? "";
    },
    async perguntarEmSegredo(pergunta) {
      ditos.push(pergunta);
      emSegredo.push(pergunta);
      return respostas.shift() ?? "";
    },
    dizer: (recado) => void ditos.push(recado),
  };
  return { t, ditos, emSegredo, sobraram: respostas };
}

const ler = async <T = Record<string, unknown>>(
  sql: string,
  v: unknown[] = [],
) => (await dono.query(sql, v)).rows as T[];

const contaDe = async (email: string) =>
  (
    await ler<{ id: string; super_admin: boolean; email_verified: boolean }>(
      'select id, super_admin, email_verified from "user" where email = $1',
      [email],
    )
  )[0];

/** As linhas da plataforma que falam de um e-mail, mais velha primeiro. */
const trilhaDe = (email: string) =>
  ler<{
    acao: string;
    ator_usuario_id: string | null;
    alvo_id: string | null;
    dados: Record<string, unknown>;
  }>(
    `select acao, ator_usuario_id, alvo_id, dados from auditoria
      where organizacao_id is null
        and (dados->>'conta' = $1 or dados->>'por' = $1)
      order by criado_em, id`,
    [email],
  );

/** Cria pelo comando e devolve o e-mail. */
async function superAdmin(senha = DA_PLATAFORMA) {
  const email = novoEmail();
  const { t } = terminal(["Pessoa da Plataforma", email, senha, senha, email]);
  expect(await criarSuperAdmin(t, dono)).toBe(true);
  return email;
}

async function contaComum() {
  const email = novoEmail();
  await criarContaConfirmada(email, SENHA);
  return email;
}

describe("superadmin:criar", () => {
  it("cria a conta, que entra pela tela de todos, sem a senha aparecer em lugar nenhum", async () => {
    const email = novoEmail();
    const { t, ditos, emSegredo, sobraram } = terminal([
      "Maria da Plataforma",
      `  ${email.toUpperCase()} `,
      DA_PLATAFORMA,
      DA_PLATAFORMA,
      email,
    ]);
    expect(await criarSuperAdmin(t, dono)).toBe(true);
    expect(sobraram).toEqual([]);
    // As duas vezes em que a senha é pedida são em segredo.
    expect(emSegredo).toEqual(["Senha: ", "Repita a senha: "]);

    const conta = await contaDe(email);
    expect(conta).toMatchObject({ super_admin: true, email_verified: true });
    expect(
      await ler("select 1 from membro where usuario_id = $1", [conta.id]),
    ).toEqual([]);

    // Entra pela ação de entrada de verdade; com a senha errada ouve o mesmo
    // que um e-mail que não tem conta.
    expect(await logar(email, DA_PLATAFORMA)).toBe(PAINEL);
    const errada = (await logar(email, ERRADA)) as { erro: string };
    expect(errada).toMatchObject(RECUSADA);
    expect(await logar(novoEmail(), DA_PLATAFORMA)).toMatchObject({
      erro: errada.erro,
    });

    const trilha = await trilhaDe(email);
    expect(trilha).toEqual([
      {
        acao: "superadmin.criado",
        ator_usuario_id: conta.id,
        alvo_id: conta.id,
        dados: { origem: "comando no servidor", conta: email },
      },
    ]);
    const hash = await ler<{ password: string }>(
      "select password from account where user_id = $1",
      [conta.id],
    );
    expect(hash).toHaveLength(1);
    for (const texto of [
      ditos.join(" "),
      JSON.stringify(trilha),
      hash[0].password,
    ]) {
      expect(texto).not.toContain(DA_PLATAFORMA);
    }
  });

  it("cada pessoa a sua conta: a segunda também é criada", async () => {
    const [a, b] = [await superAdmin(), await superAdmin()];
    expect((await contaDe(a)).super_admin).toBe(true);
    expect((await contaDe(b)).super_admin).toBe(true);
  });

  it("conta que já existe não é promovida", async () => {
    const email = await contaComum();
    const { t, ditos } = terminal([
      "Fulana",
      email,
      DA_PLATAFORMA,
      DA_PLATAFORMA,
      email,
    ]);
    expect(await criarSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe(JA_TEM_CONTA);
    expect((await contaDe(email)).super_admin).toBe(false);
    // A senha dela continua a dela.
    expect(await logar(email, SENHA)).toBe(PAINEL);
    expect(await logar(email, DA_PLATAFORMA)).toMatchObject(RECUSADA);
    expect(await trilhaDe(email)).toEqual([]);
  });

  it.each([
    ["nome curto", (e: string) => ["A", e, DA_PLATAFORMA, DA_PLATAFORMA, e]],
    [
      "nome com caractere de controle",
      (e: string) => ["Ma\u001b[2Kria", e, DA_PLATAFORMA, DA_PLATAFORMA, e],
    ],
    ["senha curta", (e: string) => ["Maria", e, "curta", "curta", e]],
    [
      "senhas diferentes",
      (e: string) => ["Maria", e, DA_PLATAFORMA, ERRADA, e],
    ],
    [
      "confirmação com outro e-mail",
      (e: string) => ["Maria", e, DA_PLATAFORMA, DA_PLATAFORMA, `x${e}`],
    ],
    [
      "confirmação vazia",
      (e: string) => ["Maria", e, DA_PLATAFORMA, DA_PLATAFORMA, ""],
    ],
  ])("não cria com %s", async (_nome, respostas) => {
    const email = novoEmail();
    const { t, ditos } = terminal(respostas(email));
    expect(await criarSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toMatch(/Nada foi criado\.$/);
    expect(await contaDe(email)).toBeUndefined();
    expect(await trilhaDe(email)).toEqual([]);
  });

  it.each([
    ["sem arroba", "nao-e-email"],
    ["o endereço interno das contas de CPF", emailInterno()],
    ["vazio", ""],
  ])("não cria com e-mail que não serve: %s", async (_nome, email) => {
    const { t, ditos, emSegredo } = terminal([
      "Maria",
      email,
      DA_PLATAFORMA,
      DA_PLATAFORMA,
      email,
    ]);
    expect(await criarSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe("Esse e-mail não serve. Nada foi criado.");
    // Parou antes de pedir a senha.
    expect(emSegredo).toEqual([]);
    expect(await ler('select 1 from "user" where email = $1', [email])).toEqual(
      [],
    );
  });
});

describe("a conexão: só a do dono serve", () => {
  it("a da aplicação é recusada na conferência, antes de qualquer coisa", async () => {
    await expect(conferirDono(app)).rejects.toThrow(NAO_E_O_DONO);
    await expect(abrirDono(urlDaAplicacao())).rejects.toThrow(NAO_E_O_DONO);
  });

  it("mesmo sem a conferência, a aplicação não cria super admin: o banco recusa e nada fica", async () => {
    const email = novoEmail();
    const { t } = terminal([
      "Maria",
      email,
      DA_PLATAFORMA,
      DA_PLATAFORMA,
      email,
    ]);
    await expect(criarSuperAdmin(t, app)).rejects.toMatchObject({
      code: "42501",
    });
    expect(await contaDe(email)).toBeUndefined();
    expect(await trilhaDe(email)).toEqual([]);
    // A conexão ficou fora de transação: a seguinte funciona.
    expect((await app.query("select 1 as um")).rows).toEqual([{ um: 1 }]);
  });

  it("a aplicação não chama as leituras da plataforma", async () => {
    const { t } = terminal([""]);
    await expect(listarEmpresas(t, app)).rejects.toMatchObject({
      code: "42501",
    });
    await expect(lerAuditoriaDaPlataforma(t, app)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("sem endereço, ou sem conseguir conectar, a frase não leva o endereço nem a senha", async () => {
    await expect(abrirDono("")).rejects.toThrow(SEM_ENDERECO);
    const comSenhaErrada = urlDoDono().replace(
      /:\/\/([^:]+):[^@]+@/,
      "://$1:senha-secreta-do-dono@",
    );
    const erro = await abrirDono(comSenhaErrada).then(
      () => null,
      (e: Error) => e,
    );
    expect(erro?.message).toMatch(
      /^Não consegui conectar como dono do banco \(\w+\)\. Nada foi feito\.$/,
    );
    expect(erro?.message).not.toContain("senha-secreta-do-dono");
    expect(erro?.message).not.toContain("127.0.0.1");
  });

  it("dono que não passa por cima do isolamento e não tem as regras: para com frase clara", async () => {
    const falso = (linha: Record<string, unknown>): Dono => ({
      query: async () => ({ rows: [linha] as never[], rowCount: 1 }),
    });
    await expect(
      conferirDono(falso({ dono: true, passa: false, regras: 0 })),
    ).rejects.toThrow(DONO_SEM_LEITURA);
    await expect(
      conferirDono(falso({ dono: true, passa: false, regras: 1 })),
    ).rejects.toThrow(DONO_SEM_LEITURA);
    await expect(
      conferirDono(falso({ dono: true, passa: false, regras: 2 })),
    ).resolves.toBeUndefined();
    await expect(
      conferirDono(falso({ dono: true, passa: true, regras: 0 })),
    ).resolves.toBeUndefined();
    await expect(
      conferirDono(falso({ dono: false, passa: true, regras: 2 })),
    ).rejects.toThrow(NAO_E_O_DONO);
  });

  it("um dono que NÃO é superusuário: passa na conferência pelas regras da 0035 e lê só o que elas dizem", async () => {
    // O dono dos testes é superusuário, e superusuário passa por cima de
    // tudo. Para provar o que vale em produção, um papel sem esse poder,
    // membro do dono, criado e desfeito dentro de uma transação: não sobra.
    const nomeDaEmpresa = `Sonda ${randomUUID()}`;
    const [{ id: empresaId }] = await ler<{ id: string }>(
      "insert into organizacao (nome) values ($1) returning id",
      [nomeDaEmpresa],
    );
    empresas.push(empresaId);
    await dono.query(
      "insert into auditoria (organizacao_id, acao) values ($1, 'sonda.de_empresa')",
      [empresaId],
    );
    const papel = `sonda_${randomUUID().replaceAll("-", "")}`;
    const sonda = new Client({ connectionString: urlDoDono() });
    await sonda.connect();
    try {
      await sonda.query("begin");
      await sonda.query(
        `create role ${papel} nosuperuser nobypassrls nologin in role brigada_dono`,
      );
      await sonda.query(`set local role ${papel}`);
      const [quem] = (
        await sonda.query(
          "select current_user as papel, (select rolsuper or rolbypassrls from pg_roles where rolname = current_user) as passa",
        )
      ).rows;
      expect(quem).toEqual({ papel, passa: false });

      await expect(conferirDono(sonda)).resolves.toBeUndefined();
      const { t, ditos } = terminal([]);
      await sonda.query("savepoint antes");
      // listarEmpresas abre e fecha a própria transação; aqui dentro, a
      // leitura direta da função prova o mesmo sem soltar a sonda.
      const vistas = (
        await sonda.query("select nome from public.plataforma_empresas()")
      ).rows.map((r) => r.nome);
      expect(vistas).toContain(nomeDaEmpresa);
      // Auditoria: só as linhas sem empresa. A da empresa não aparece.
      const comEmpresa = await sonda.query(
        "select count(*)::int as n from auditoria where organizacao_id is not null",
      );
      expect(comEmpresa.rows[0].n).toBe(0);
      // O resto do isolamento continua: vínculo de empresa, zero.
      const vinculos = await sonda.query(
        "select count(*)::int as n from membro",
      );
      expect(vinculos.rows[0].n).toBe(0);
      expect(ditos).toEqual([]);
      void t;
    } finally {
      await sonda.query("rollback");
      await sonda.end();
    }
    expect(
      await ler("select 1 from pg_roles where rolname = $1", [papel]),
    ).toEqual([]);
  });
});

describe("superadmin:remover", () => {
  /** alvo, confirmação, e-mail de quem remove, senha. */
  const pedido = (alvo: string, meu: string, senha: string) =>
    terminal([alvo, alvo, meu, senha]);

  it("quem prova remove: a conta some, as sessões caem e a trilha guarda quem e por quem em texto", async () => {
    const [quem, alvo] = [await superAdmin(), await superAdmin()];
    expect(await logar(alvo, DA_PLATAFORMA)).toBe(PAINEL);
    const [idDoAlvo, idDeQuem] = [
      (await contaDe(alvo)).id,
      (await contaDe(quem)).id,
    ];
    expect(
      await ler("select 1 from session where user_id = $1", [idDoAlvo]),
    ).toHaveLength(1);

    const { t, ditos, emSegredo } = pedido(alvo, quem, DA_PLATAFORMA);
    expect(await removerSuperAdmin(t, dono)).toBe(true);
    expect(emSegredo).toEqual(["Sua senha: "]);
    expect(ditos.join(" ")).not.toContain(DA_PLATAFORMA);

    expect(await contaDe(alvo)).toBeUndefined();
    for (const tabela of ["session", "account"]) {
      expect(
        await ler(`select 1 from ${tabela} where user_id = $1`, [idDoAlvo]),
      ).toEqual([]);
    }
    // Entrar com a conta removida responde como um e-mail que nunca existiu.
    const nuncaExistiu = (await logar(novoEmail(), DA_PLATAFORMA)) as {
      erro: string;
    };
    expect(nuncaExistiu).toMatchObject(RECUSADA);
    expect(await logar(alvo, DA_PLATAFORMA)).toMatchObject({
      erro: nuncaExistiu.erro,
    });
    // Quem removeu continua.
    expect((await contaDe(quem)).super_admin).toBe(true);

    const trilha = await trilhaDe(alvo);
    expect(trilha.at(-1)).toEqual({
      acao: "superadmin.removido",
      ator_usuario_id: idDeQuem,
      alvo_id: idDoAlvo,
      dados: { origem: "comando no servidor", conta: alvo, por: quem },
    });
    expect(JSON.stringify(trilha)).not.toContain(DA_PLATAFORMA);

    // O e-mail fica livre: a mesma pessoa pode ser criada de novo.
    const { t: outro } = terminal([
      "De Volta",
      alvo,
      DA_PLATAFORMA,
      DA_PLATAFORMA,
      alvo,
    ]);
    expect(await criarSuperAdmin(outro, dono)).toBe(true);
    expect((await contaDe(alvo)).id).not.toBe(idDoAlvo);
  });

  it("remover a si mesmo vale", async () => {
    const eu = await superAdmin();
    const { t } = pedido(eu, eu, DA_PLATAFORMA);
    expect(await removerSuperAdmin(t, dono)).toBe(true);
    expect(await contaDe(eu)).toBeUndefined();
    expect((await trilhaDe(eu)).at(-1)?.dados).toEqual({
      origem: "comando no servidor",
      conta: eu,
      por: eu,
    });
  });

  it("senha errada, e-mail de conta comum, e-mail que não existe e quem perdeu a marca: a mesma frase, nada removido, e a tentativa na trilha", async () => {
    const [quem, alvo] = [await superAdmin(), await superAdmin()];
    const comum = await contaComum();
    const semMarca = await superAdmin();
    await marcarPlataforma({ email: semMarca }, false);
    const fantasma = novoEmail();

    const tentativas: [string, string][] = [
      [quem, ERRADA],
      // A senha CERTA de uma conta que não é super admin também não prova.
      [comum, SENHA],
      [fantasma, DA_PLATAFORMA],
      [semMarca, DA_PLATAFORMA],
    ];
    const frases: (string | undefined)[] = [];
    for (const [meu, senha] of tentativas) {
      const { t, ditos } = pedido(alvo, meu, senha);
      expect(await removerSuperAdmin(t, dono)).toBe(false);
      frases.push(ditos.at(-1));
      expect(ditos.join(" ")).not.toContain(senha);
    }
    expect(frases).toEqual(tentativas.map(() => NAO_PROVADO));
    expect((await contaDe(alvo)).super_admin).toBe(true);
    expect(await logar(alvo, DA_PLATAFORMA)).toBe(PAINEL);

    // Quatro tentativas, quatro linhas. "por" só quando o e-mail digitado é
    // mesmo de super admin: e-mail de pessoa comum não entra na trilha.
    const recusas = (await trilhaDe(alvo)).filter(
      (l) => l.acao === "superadmin.remocao_recusada",
    );
    const idDoAlvo = (await contaDe(alvo)).id;
    expect(recusas.map((l) => l.dados)).toEqual([
      { origem: "comando no servidor", conta: alvo, por: quem },
      { origem: "comando no servidor", conta: alvo },
      { origem: "comando no servidor", conta: alvo },
      { origem: "comando no servidor", conta: alvo },
    ]);
    expect(recusas.map((l) => l.alvo_id)).toEqual(recusas.map(() => idDoAlvo));
    expect(recusas.map((l) => l.ator_usuario_id)).toEqual([
      (await contaDe(quem)).id,
      null,
      null,
      null,
    ]);
    const tudo = JSON.stringify(
      await ler(
        "select dados, ator_usuario_id from auditoria where organizacao_id is null and alvo_id = $1",
        [idDoAlvo],
      ),
    );
    for (const proibido of [
      comum,
      fantasma,
      semMarca,
      ERRADA,
      SENHA,
      DA_PLATAFORMA,
    ]) {
      expect(tudo).not.toContain(proibido);
    }
  });

  it("depois de provar, alvo que não é super admin não é tocado, e a trilha não guarda o e-mail dele", async () => {
    const quem = await superAdmin();
    const comum = await contaComum();
    const { t, ditos } = pedido(comum, quem, DA_PLATAFORMA);
    expect(await removerSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe(NAO_E_SUPER_ADMIN);
    expect(await logar(comum, SENHA)).toBe(PAINEL);
    expect(await trilhaDe(comum)).toEqual([]);

    // Sem provar, com alvo comum: a recusa não leva o e-mail do alvo.
    const { t: semProva } = pedido(comum, quem, ERRADA);
    expect(await removerSuperAdmin(semProva, dono)).toBe(false);
    expect(await trilhaDe(comum)).toEqual([]);
    expect((await trilhaDe(quem)).at(-1)).toMatchObject({
      acao: "superadmin.remocao_recusada",
      alvo_id: null,
      dados: { origem: "comando no servidor", por: quem },
    });
  });

  it("sem confirmar o e-mail do alvo, para antes de pedir a senha e não grava nada", async () => {
    const [quem, alvo] = [await superAdmin(), await superAdmin()];
    const { t, ditos, emSegredo, sobraram } = terminal([
      alvo,
      quem,
      quem,
      DA_PLATAFORMA,
    ]);
    expect(await removerSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe("Não confirmado. Nada foi removido.");
    expect(emSegredo).toEqual([]);
    expect(sobraram).toEqual([quem, DA_PLATAFORMA]);
    expect((await contaDe(alvo)).super_admin).toBe(true);
    expect((await trilhaDe(alvo)).map((l) => l.acao)).toEqual([
      "superadmin.criado",
    ]);
  });

  it("conta marcada à mão que tem vínculo com empresa não é apagada: levaria dado de empresa junto", async () => {
    const quem = await superAdmin();
    const comVinculo = await contaComum();
    const { id } = await contaDe(comVinculo);
    const [{ id: empresaId }] = await ler<{ id: string }>(
      "insert into organizacao (nome) values ($1) returning id",
      [`Empresa ${randomUUID()}`],
    );
    empresas.push(empresaId);
    await dono.query(
      "insert into membro (organizacao_id, usuario_id) values ($1, $2)",
      [empresaId, id],
    );
    await marcarPlataformaComoAntes(id);

    const { t, ditos } = pedido(comVinculo, quem, DA_PLATAFORMA);
    expect(await removerSuperAdmin(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe(TEM_VINCULO);
    expect(await contaDe(comVinculo)).toMatchObject({ id });
    expect(
      await ler("select 1 from membro where usuario_id = $1", [id]),
    ).toHaveLength(1);
    // Tira a marca para a limpeza dos testes poder apagar a conta.
    await marcarPlataforma({ id }, false);
  });
});

describe("empresas:listar", () => {
  it("mostra id, nome e data, com o nome limpo, e deixa uma linha na trilha", async () => {
    const marca = randomUUID();
    const nomes = [`Alfa ${marca}`, `Be\u001b[2Kta\n${marca}`];
    const ids: string[] = [];
    for (const nome of nomes) {
      const [{ id }] = await ler<{ id: string }>(
        "insert into organizacao (nome) values ($1) returning id",
        [nome],
      );
      ids.push(id);
      empresas.push(id);
    }
    const antes = await ler<{ n: number }>(
      "select count(*)::int as n from auditoria where organizacao_id is null and acao = 'plataforma.empresas_listadas'",
    );
    const { t, ditos } = terminal([]);
    expect(await listarEmpresas(t, dono)).toBe(true);

    const minhas = ditos.filter((l) => l.includes(marca));
    expect(minhas).toHaveLength(2);
    expect(minhas[0]).toMatch(
      new RegExp(`^\\d{4}-\\d{2}-\\d{2}  ${ids[0]}  Alfa ${marca}$`),
    );
    expect(minhas[1]).toBe(
      `${minhas[1].slice(0, 10)}  ${ids[1]}  Be?[2Kta?${marca}`,
    );
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é o que não pode sair
    expect(ditos.join("")).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    expect(ditos.at(-1)).toMatch(/^\d+ empresas?\.$/);
    const quantas = Number(ditos.at(-1)?.split(" ")[0]);
    expect(quantas).toBe(ditos.length - 1);

    const depois = await ler<{ n: number }>(
      "select count(*)::int as n from auditoria where organizacao_id is null and acao = 'plataforma.empresas_listadas'",
    );
    expect(depois[0].n).toBe(antes[0].n + 1);
    const [ultima] = await ler(
      "select ator_usuario_id, alvo_id, dados from auditoria where organizacao_id is null and acao = 'plataforma.empresas_listadas' order by criado_em desc, id desc limit 1",
    );
    expect(ultima).toEqual({
      ator_usuario_id: null,
      alvo_id: null,
      dados: { origem: "comando no servidor", quantas },
    });
  });
});

describe("auditoria:plataforma", () => {
  it("mostra só as linhas sem empresa, só as colunas contadas, e nada do que a aplicação gravou mexe no terminal", async () => {
    // Curta: os campos são cortados no tamanho de cada um.
    const marca = `m${randomUUID().slice(0, 8)}`;
    // A APLICAÇÃO consegue gravar linha sem empresa com o texto que quiser.
    await app.query(
      `insert into auditoria (organizacao_id, ator_usuario_id, acao, alvo_tipo, alvo_id, dados, ip)
       values (null, $1, $2, 'usuario', $3, $4::jsonb, '203.0.113.9')`,
      [
        `autor\u001b[31m${marca}`,
        `superadmin.criado\n2026-01-01 00:00:00  linha.falsa ${marca}`,
        `alvo\u202e${marca}`,
        JSON.stringify({
          origem: `tela\u0007 ${marca}`,
          conta: `a\u001b]0;titulo\u0007@exemplo.test ${marca}`,
          por: `x\r${marca}`,
          segredo: `NAO-PODE-SAIR-${marca}`,
        }),
      ],
    );
    const [{ id: empresaId }] = await ler<{ id: string }>(
      "insert into organizacao (nome) values ($1) returning id",
      [`Empresa ${marca}`],
    );
    empresas.push(empresaId);
    await dono.query(
      "insert into auditoria (organizacao_id, acao, dados) values ($1, $2, $3::jsonb)",
      [empresaId, `de.empresa.${marca}`, JSON.stringify({ origem: marca })],
    );

    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const linhas = ditos.slice(1, -1);
    const minhas = linhas.filter((l) => l.includes(marca));
    // Uma linha só: a quebra de linha plantada não criou uma segunda.
    expect(minhas).toHaveLength(1);
    expect(minhas[0]).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} {2}superadmin\.criado\?2026-01-01/,
    );
    expect(minhas[0]).toContain(`autor=autor?[31m${marca}`);
    expect(minhas[0]).toContain(`alvo=usuario:alvo?${marca}`);
    expect(minhas[0]).toContain(`origem=tela? ${marca}`);
    expect(minhas[0]).toContain(`por=x?${marca}`);
    // Nenhum caractere de controle em nada do que saiu.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é o que não pode sair
    expect(ditos.join("")).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202e]/);
    // Fora das colunas contadas: a chave a mais do detalhe e o IP.
    const tudo = ditos.join("\n");
    expect(tudo).not.toContain("NAO-PODE-SAIR");
    expect(tudo).not.toContain("203.0.113.9");
    // Linha de empresa não aparece.
    expect(tudo).not.toContain(`de.empresa.${marca}`);
    expect(ditos.at(-1)).toMatch(/^\d+ linhas?( \(o máximo por vez\).*)?\.$/);
    expect(linhas.length).toBeLessThanOrEqual(LINHAS_POR_VEZ);
  });

  it.each([
    "abc",
    "0",
    "-3",
    "1.5",
    "99999",
    "30; drop",
  ])("período que não é número de dias não lê nada: %s", async (digitado) => {
    const { t, ditos } = terminal([digitado]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(false);
    expect(ditos.at(-1)).toBe("Informe um número de dias, de 1 a 9999.");
    expect(ditos).toHaveLength(2);
  });

  it("o período vale: linha mais velha que o pedido fica de fora", async () => {
    const marca = `v${randomUUID().replaceAll("-", "")}`;
    await dono.query(
      "insert into auditoria (organizacao_id, acao, criado_em) values (null, $1, now() - interval '10 days'), (null, $2, now() - interval '1 hour')",
      [`velha.${marca}`, `nova.${marca}`],
    );
    const { t, ditos } = terminal(["5"]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const minhas = ditos.filter((l) => l.includes(marca));
    expect(minhas).toHaveLength(1);
    expect(minhas[0]).toContain(`nova.${marca}`);
  });
});
