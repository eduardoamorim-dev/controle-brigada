import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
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
  ATE_INVALIDO,
  AVISO_DA_ULTIMA,
  criarSuperAdmin,
  JA_TEM_CONTA,
  LEITURAS_ESCONDIDAS,
  LINHAS_POR_VEZ,
  lerAte,
  lerAuditoriaDaPlataforma,
  listarEmpresas,
  NAO_E_SUPER_ADMIN,
  NAO_PROVADO,
  PALAVRA_DA_ULTIMA,
  removerSuperAdmin,
  TEM_VINCULO,
  TITULO_DAS_OUTRAS,
  TITULO_DO_DONO,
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
    // Os que a conferência da entrada deixava passar (ela só olha o "@").
    ["só a arroba", "@"],
    ["sem nada antes da arroba", "@exemplo.test"],
    ["sem domínio", "maria@"],
    ["domínio sem ponto", "maria@exemplo"],
    ["espaço no meio", "ma ria@exemplo.test"],
    ["caractere de escape", "ma\u001b[2Kria@exemplo.test"],
    ["aspas", 'ma"ria@exemplo.test'],
    ["duas arrobas", "a@b@exemplo.test"],
    ["dois pontos seguidos no domínio", "a@x..test"],
    ["domínio começando em ponto", "a@.x.test"],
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
    // A recusa depois de provar também fica na trilha: quem tentou, e do
    // alvo só o id (o e-mail de quem não é da plataforma não entra).
    const { id: idDoComum } = await contaDe(comum);
    const { id: idDeQuem } = await contaDe(quem);
    expect((await trilhaDe(quem)).at(-1)).toEqual({
      acao: "superadmin.remocao_recusada",
      ator_usuario_id: idDeQuem,
      alvo_id: idDoComum,
      dados: { origem: "comando no servidor", por: quem },
    });
    // Alvo que não existe: a mesma frase, e a linha sem alvo nenhum.
    const { t: semAlvo, ditos: ditosSemAlvo } = pedido(
      novoEmail(),
      quem,
      DA_PLATAFORMA,
    );
    expect(await removerSuperAdmin(semAlvo, dono)).toBe(false);
    expect(ditosSemAlvo.at(-1)).toBe(NAO_E_SUPER_ADMIN);
    expect((await trilhaDe(quem)).at(-1)).toEqual({
      acao: "superadmin.remocao_recusada",
      ator_usuario_id: idDeQuem,
      alvo_id: null,
      dados: { origem: "comando no servidor", por: quem },
    });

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
    // Recusa depois de provar: fica na trilha, com o id do alvo.
    expect((await trilhaDe(quem)).at(-1)).toMatchObject({
      acao: "superadmin.remocao_recusada",
      alvo_id: id,
      // Só o id: o e-mail é também o de uma pessoa de empresa.
    });
    // Os dados inteiros, e não "pelo menos estes": um e-mail a mais tem de
    // reprovar.
    expect((await trilhaDe(quem)).at(-1)?.dados).toEqual({
      origem: "comando no servidor",
      por: quem,
    });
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
    // Outros arquivos também listam as empresas, ao mesmo tempo e no mesmo
    // banco. Com a foto fixa (repeatable read), só aparece de novo na trilha o
    // que ESTA conexão gravar. A transação do comando vira um ponto de volta
    // dentro dela, e no fim tudo se desfaz.
    const DE_PASSO: Record<string, string> = {
      begin: "savepoint passo",
      commit: "release savepoint passo",
      rollback: "rollback to savepoint passo",
    };
    const naFoto: Dono = {
      query: (sql, valores) =>
        dono.query(DE_PASSO[sql] ?? sql, valores) as never,
    };
    const listadas = () =>
      ler<{ id: string }>(
        "select id, ator_usuario_id, alvo_id, dados from auditoria where organizacao_id is null and acao = 'plataforma.empresas_listadas'",
      );
    const { t, ditos } = terminal([]);
    let novas: unknown[] = [];
    await dono.query("begin isolation level repeatable read");
    try {
      const antes = new Set((await listadas()).map((l) => l.id));
      expect(await listarEmpresas(t, naFoto)).toBe(true);
      novas = (await listadas()).filter((l) => !antes.has(l.id));
    } finally {
      await dono.query("rollback");
    }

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

    expect(novas).toEqual([
      {
        id: expect.anything(),
        ator_usuario_id: null,
        alvo_id: null,
        dados: { origem: "comando no servidor", quantas },
      },
    ]);
  });
});

// A última conta de super admin. No banco dos testes há sempre outras contas
// marcadas (os outros arquivos rodam ao mesmo tempo), então o banco aqui é de
// mentira: responde a cada consulta do comando o que um banco com UMA conta
// marcada responderia, e guarda o que foi pedido.
describe("superadmin:remover, a última conta", () => {
  async function bancoComUmaSo() {
    const eu = {
      id: "id-da-unica",
      email: "unica@exemplo.test",
      super_admin: true,
      hash: await hashPassword(DA_PLATAFORMA),
    };
    const pedidos: string[] = [];
    const falso: Dono = {
      async query(sql: string) {
        const texto = sql.replace(/\s+/g, " ").trim();
        pedidos.push(texto);
        const linhas = texto.includes("for update of u")
          ? [eu]
          : texto.includes("from public.membro")
            ? [{ n: 0 }]
            : [];
        return { rows: linhas, rowCount: linhas.length };
      },
    } as Dono;
    const apagou = () => pedidos.some((p) => p.startsWith("delete from"));
    return { eu, falso, pedidos, apagou };
  }

  it("avisa que é a última e só apaga com a palavra digitada", async () => {
    const { eu, falso, pedidos, apagou } = await bancoComUmaSo();
    const { t, ditos } = terminal([
      eu.email,
      eu.email,
      eu.email,
      DA_PLATAFORMA,
      PALAVRA_DA_ULTIMA,
    ]);
    expect(await removerSuperAdmin(t, falso)).toBe(true);
    expect(ditos).toContain(AVISO_DA_ULTIMA);
    expect(ditos.at(-1)).toBe("Super admin removido. A conta foi apagada.");
    expect(apagou()).toBe(true);
    // A pergunta foi feita FORA de transação: a primeira tentativa fechou
    // (commit) antes, e a remoção foi numa segunda, com a senha conferida de
    // novo (duas leituras com trava).
    const ordem = pedidos
      .map((p) =>
        p === "begin" || p === "commit"
          ? p
          : p.includes("for update of u")
            ? "trava"
            : p.startsWith("delete from")
              ? "apaga"
              : null,
      )
      .filter(Boolean);
    expect(ordem).toEqual([
      "begin",
      "trava",
      "commit",
      "begin",
      "trava",
      "apaga",
      "commit",
    ]);
  });

  it.each([
    ["Enter", ""],
    ["sim", "sim"],
    ["a palavra em minúsculas", "remover"],
    ["o e-mail de novo", "unica@exemplo.test"],
  ])("sem a palavra exata (%s), nada é apagado", async (_nome, resposta) => {
    const { eu, falso, pedidos, apagou } = await bancoComUmaSo();
    const { t, ditos } = terminal([
      eu.email,
      eu.email,
      eu.email,
      DA_PLATAFORMA,
      resposta,
    ]);
    expect(await removerSuperAdmin(t, falso)).toBe(false);
    expect(ditos.at(-2)).toBe(AVISO_DA_ULTIMA);
    expect(ditos.at(-1)).toBe("Não confirmado. Nada foi removido.");
    expect(apagou()).toBe(false);
    expect(pedidos.filter((p) => p === "begin")).toHaveLength(1);
  });

  it("com a senha errada não há aviso nenhum: antes de provar, o comando não diz nada sobre conta nenhuma", async () => {
    const { eu, falso, apagou } = await bancoComUmaSo();
    const { t, ditos, sobraram } = terminal([
      eu.email,
      eu.email,
      eu.email,
      ERRADA,
      PALAVRA_DA_ULTIMA,
    ]);
    expect(await removerSuperAdmin(t, falso)).toBe(false);
    expect(ditos.at(-1)).toBe(NAO_PROVADO);
    expect(ditos).not.toContain(AVISO_DA_ULTIMA);
    expect(sobraram).toEqual([PALAVRA_DA_ULTIMA]);
    expect(apagou()).toBe(false);
  });

  // Duas pessoas se removendo ao mesmo tempo contavam uma à outra como "sobra
  // alguma", e a plataforma ficava sem nenhuma, sem aviso. No banco dos testes
  // há sempre outras contas marcadas, então aqui se prova a trava: a segunda
  // remoção ESPERA a primeira fechar, e o que ela lê depois não tem a conta
  // apagada.
  it("uma remoção espera a outra: a segunda só conta as contas depois que a primeira fecha", async () => {
    // Três: as duas que se removem e uma que fica, para a segunda remoção não
    // cair no aviso da última, e para se ver que a trava pega também quem não
    // está no pedido.
    const [a, b, c] = [
      await superAdmin(),
      await superAdmin(),
      await superAdmin(),
    ];
    const { id: idDeA } = await contaDe(a);
    const { id: idDeB } = await contaDe(b);
    const { id: idDeC } = await contaDe(c);
    const primeira = await abrirDono(urlDoDono());
    const segunda = await abrirDono(urlDoDono());
    let soltar = () => {};
    const porteira = new Promise<void>((r) => {
      soltar = r;
    });
    let chegou = () => {};
    const noCommit = new Promise<void>((r) => {
      chegou = r;
    });
    const parada: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (sql === "commit") {
          chegou();
          await porteira;
        }
        return (primeira as Dono).query<T>(sql, valores);
      },
    };
    const travadas: string[] = [];
    const vigiada: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        const r = await (segunda as Dono).query<T>(sql, valores);
        if (sql.includes("for update of u")) {
          travadas.push(...(r.rows as { id: string }[]).map((l) => l.id));
        }
        return r;
      },
    };
    try {
      const [{ pid }] = (
        await segunda.query<{ pid: number }>("select pg_backend_pid() as pid")
      ).rows;
      const um = removerSuperAdmin(
        terminal([a, a, a, DA_PLATAFORMA]).t,
        parada,
      );
      await noCommit;
      const dois = removerSuperAdmin(
        terminal([b, b, b, DA_PLATAFORMA]).t,
        vigiada,
      );
      // A segunda fica presa na trava enquanto a primeira não fecha.
      await vi.waitFor(
        async () => {
          const [linha] = await ler<{ wait_event_type: string | null }>(
            "select wait_event_type from pg_stat_activity where pid = $1",
            [pid],
          );
          expect(linha.wait_event_type).toBe("Lock");
        },
        { timeout: 5_000, interval: 25 },
      );
      expect(travadas).toEqual([]);
      soltar();
      expect(await um).toBe(true);
      expect(await dois).toBe(true);
      expect(travadas).toContain(idDeB);
      expect(travadas).toContain(idDeC);
      expect(travadas).not.toContain(idDeA);
    } finally {
      soltar();
      await primeira.end();
      await segunda.end();
    }
  }, 20_000);

  it("havendo outra conta marcada, não pergunta nada a mais", async () => {
    // No banco de verdade dos testes há outras: remover a si mesmo segue
    // direto, sem o aviso.
    const eu = await superAdmin();
    await superAdmin();
    const { t, ditos } = terminal([eu, eu, eu, DA_PLATAFORMA]);
    expect(await removerSuperAdmin(t, dono)).toBe(true);
    expect(ditos).not.toContain(AVISO_DA_ULTIMA);
  });
});

describe("auditoria:plataforma", () => {
  /** As duas listas do que o comando disse: as do dono e as outras. */
  function listas(ditos: string[]) {
    const i = ditos.indexOf(TITULO_DO_DONO);
    const j = ditos.indexOf(TITULO_DAS_OUTRAS);
    // Antes vêm as três perguntas.
    expect(i).toBe(3);
    expect(j).toBeGreaterThan(i);
    const escondidas = ditos[j - 1] === LEITURAS_ESCONDIDAS;
    const fim = escondidas ? j - 1 : j;
    return {
      doDono: ditos.slice(i + 1, fim - 1),
      contagemDoDono: ditos[fim - 1],
      outras: ditos.slice(j + 1, -1),
      contagemDasOutras: ditos.at(-1) ?? "",
    };
  }
  const CONTAGEM =
    /^(\d+ linhas?\.|\d+ linhas \(o máximo por vez\)\. Para ver as anteriores, .*)$/;

  /** Uma leitura pelo comando, com as três respostas. */
  async function lida(dias = "", ate = "", leituras = "") {
    const { t, ditos } = terminal([dias, ate, leituras]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    return { ...listas(ditos), ditos };
  }
  /** A marca que o rodapé de uma lista deu, se ela encheu. */
  const marcaDe = (contagem: string) =>
    /"Até quando": (\S+)$/.exec(contagem)?.[1];

  it("leituras e listagens ficam fora da lista do dono, a tela diz isso, e aparecem a pedido", async () => {
    const marca = `l${randomUUID().slice(0, 8)}`;
    await dono.query(
      "insert into auditoria (organizacao_id, acao) values (null, $1)",
      [`ato.${marca}`],
    );
    // Mais leituras e listagens do que cabem numa lista.
    await dono.query(
      `insert into auditoria (organizacao_id, acao)
       select null, case g % 2 when 0 then 'plataforma.auditoria_lida'
                                    else 'plataforma.empresas_listadas' end
         from generate_series(1, $1::int) g`,
      [LINHAS_POR_VEZ + 5],
    );
    const padrao = await lida();
    expect(padrao.ditos).toContain(LEITURAS_ESCONDIDAS);
    expect(padrao.doDono.join("\n")).toContain(`ato.${marca}`);
    expect(padrao.doDono.join("\n")).not.toMatch(
      /plataforma\.(auditoria_lida|empresas_listadas)/,
    );

    const tudo = await lida("", "", "s");
    expect(tudo.ditos).not.toContain(LEITURAS_ESCONDIDAS);
    expect(tudo.doDono.join("\n")).toContain("plataforma.auditoria_lida");
    expect(tudo.doDono.join("\n")).toContain("plataforma.empresas_listadas");
    // Com elas, o ato saiu do alto; a marca do rodapé o alcança.
    expect(tudo.doDono.join("\n")).not.toContain(`ato.${marca}`);
    const marcaDoRodape = marcaDe(tudo.contagemDoDono);
    expect(marcaDoRodape).toBeDefined();
    const antes = await lida("", marcaDoRodape, "s");
    expect(antes.doDono.join("\n")).toContain(`ato.${marca}`);
  });

  it("na lista das outras nada é escondido pelo nome: quem escolhe o nome é a aplicação", async () => {
    const marca = `n${randomUUID().slice(0, 8)}`;
    await app.query(
      `insert into auditoria (organizacao_id, acao, alvo_id)
       values (null, 'plataforma.auditoria_lida', $1),
              (null, 'plataforma.empresas_listadas', $1)`,
      [marca],
    );
    const { outras } = await lida();
    expect(outras.filter((l) => l.includes(marca))).toHaveLength(2);
  });

  // O ponto que faria a continuação perder linhas em silêncio: o banco guarda
  // microssegundos, e uma data do JavaScript só milissegundos. A marca é
  // texto do banco, de ponta a ponta.
  it("linhas a um microssegundo uma da outra, e várias no mesmo instante, saem todas, uma vez cada, andando pela marca", async () => {
    const marca = `u${randomUUID().slice(0, 8)}`;
    const total = LINHAS_POR_VEZ * 2 + 50;
    await dono.query(
      `insert into auditoria (organizacao_id, acao, criado_em)
       select null, $1 || g,
              -- De três em três no mesmo instante; o resto a 1 µs.
              date_trunc('milliseconds', now() - interval '1 hour')
                + make_interval(secs => (g / 3) * 0.000001)
         from generate_series(1, $2::int) g`,
      [`${marca}.`, total],
    );
    const vistas: string[] = [];
    let ate = "";
    for (let volta = 0; volta < 30; volta++) {
      const { doDono, contagemDoDono } = await lida("", ate);
      for (const l of doDono) {
        const achada = new RegExp(`acao="${marca}\\.(\\d+)"`).exec(l);
        if (achada) vistas.push(achada[1]);
      }
      const proxima = marcaDe(contagemDoDono);
      if (!proxima) break;
      expect(proxima).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z\/[0-9a-f-]{36}$/,
      );
      ate = proxima;
    }
    expect(vistas).toHaveLength(total);
    expect(new Set(vistas).size).toBe(total);
  });

  it('um dia em "até quando" mostra até o fim dele, e os dias contam para trás a partir dele', async () => {
    const marca = `d${randomUUID().slice(0, 8)}`;
    await dono.query(
      `insert into auditoria (organizacao_id, acao, criado_em) values
         (null, $1, '2020-03-10 23:59:59.999999+00'),
         (null, $2, '2020-03-11 00:00:00+00'),
         (null, $3, '2020-03-01 12:00:00+00')`,
      [`fim.${marca}`, `seguinte.${marca}`, `longe.${marca}`],
    );
    const { doDono } = await lida("5", "2020-03-10");
    expect(doDono.join("\n")).toContain(`fim.${marca}`);
    expect(doDono.join("\n")).not.toContain(`seguinte.${marca}`);
    expect(doDono.join("\n")).not.toContain(`longe.${marca}`);
    const maisDias = await lida("30", "2020-03-10");
    expect(maisDias.doDono.join("\n")).toContain(`longe.${marca}`);
  });

  it('o "até quando" que não se entende não vira "agora": nada é lido nem gravado', async () => {
    for (const ruim of [
      "ontem",
      "2026-02-30",
      "2026-13-01",
      "2026-12-24T10:00:00Z",
      "2026-12-24T10:00:00.123Z/00000000-0000-0000-0000-000000000000",
      "2026-12-24T25:00:00.000000Z/00000000-0000-0000-0000-000000000000",
      "2026-02-30T10:00:00.000000Z/00000000-0000-0000-0000-000000000000",
      "2026-12-24'; drop",
      // Os anos das pontas, que quebravam no banco.
      "0000-01-01",
      "9999-12-31",
      "0000-01-01T10:00:00.000000Z/00000000-0000-0000-0000-000000000000",
      "9999-12-31T10:00:00.000000Z/00000000-0000-0000-0000-000000000000",
    ]) {
      const { t, ditos } = terminal(["", ruim]);
      expect(await lerAuditoriaDaPlataforma(t, dono), ruim).toBe(false);
      expect(ditos.at(-1), ruim).toBe(ATE_INVALIDO);
      // Duas perguntas e a recusa: nenhuma lista.
      expect(ditos, ruim).toHaveLength(3);
    }
  });

  it("os anos vizinhos das pontas são lidos pelo banco sem quebrar, e a pergunta diz que o dia é UTC", async () => {
    for (const bom of ["0001-01-01", "9998-12-31"]) {
      const { ditos } = await lida("9999", bom);
      expect(ditos[1], bom).toContain("(UTC)");
    }
  });

  it("a marca volta para o banco com os microssegundos que saíram dele", () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(lerAte(`2026-12-24T10:11:12.123456Z/${id}`)).toEqual({
      ate: "2026-12-24T10:11:12.123456Z",
      ateId: id,
    });
    expect(lerAte("")).toEqual({ ate: null, ateId: null });
    expect(lerAte("2026-12-31")).toEqual({
      ate: "2027-01-01T00:00:00.000Z",
      ateId: null,
    });
  });

  it("a linha que a APLICAÇÃO forja, igual à do comando, sai na lista das outras e nunca na do dono", async () => {
    const marca = `f${randomUUID().slice(0, 8)}`;
    const forjada = JSON.stringify({
      origem: "comando no servidor",
      conta: `forjada-${marca}@exemplo.test`,
      por: `alguem-${marca}@exemplo.test`,
    });
    // A aplicação tenta de tudo: dizer-se o dono, e pôr a data lá na frente
    // para ficar no alto.
    await app.query(
      `insert into auditoria (organizacao_id, acao, dados, gravado_por, gravado_pelo_dono, criado_em)
       values (null, 'superadmin.removido', $1::jsonb, current_user, true, now() + interval '5 years')`,
      [forjada],
    );
    // E a de verdade, pelo dono.
    await dono.query(
      `insert into auditoria (organizacao_id, acao, dados)
       values (null, 'superadmin.removido', $1::jsonb)`,
      [
        JSON.stringify({
          origem: "comando no servidor",
          conta: `real-${marca}@exemplo.test`,
        }),
      ],
    );
    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const { doDono, outras, contagemDoDono, contagemDasOutras } = listas(ditos);
    expect(doDono.filter((l) => l.includes(marca))).toHaveLength(1);
    expect(doDono.join("\n")).toContain(`conta="real-${marca}@exemplo.test"`);
    expect(doDono.join("\n")).not.toContain(`forjada-${marca}`);
    const dela = outras.filter((l) => l.includes(marca));
    expect(dela).toHaveLength(1);
    expect(dela[0]).toContain(`conta="forjada-${marca}@exemplo.test"`);
    // Quem gravou, dito pelo banco, em cada linha.
    const [{ aplicacao }] = (
      await app.query("select current_user::text as aplicacao")
    ).rows;
    expect(dela[0]).toContain(`gravou="${aplicacao}"`);
    expect(doDono.every((l) => !l.includes(`gravou="${aplicacao}"`))).toBe(
      true,
    );
    // Nenhuma linha no futuro, em lista nenhuma: a data dela virou a de agora.
    const ano = new Date().getUTCFullYear();
    for (const l of [...doDono, ...outras]) {
      expect(Number(l.slice(0, 4))).toBeLessThanOrEqual(ano);
    }
    expect(contagemDoDono).toMatch(CONTAGEM);
    expect(contagemDasOutras).toMatch(CONTAGEM);
  });

  it("uma enxurrada de linhas da aplicação não tira da lista do dono a linha de verdade", async () => {
    const marca = `e${randomUUID().slice(0, 8)}`;
    await dono.query(
      "insert into auditoria (organizacao_id, acao) values (null, $1)",
      [`real.${marca}`],
    );
    await app.query(
      `insert into auditoria (organizacao_id, acao, criado_em)
       select null, 'superadmin.removido', now() + interval '1 year'
         from generate_series(1, $1::int)`,
      [LINHAS_POR_VEZ + 50],
    );
    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const { doDono, outras, contagemDasOutras } = listas(ditos);
    expect(doDono.filter((l) => l.includes(`real.${marca}`))).toHaveLength(1);
    expect(outras).toHaveLength(LINHAS_POR_VEZ);
    expect(contagemDasOutras).toContain("o máximo por vez");
  });

  it("linha de antes de o banco anotar quem grava cai na lista das outras; com data futura, em nenhuma", async () => {
    const marca = `a${randomUUID().slice(0, 8)}`;
    // Só o dono consegue imitar uma linha antiga: apaga a marca depois.
    await dono.query(
      `insert into auditoria (organizacao_id, acao, criado_em)
       values (null, $1, now()), (null, $2, now())`,
      [`antiga.${marca}`, `antiga.futura.${marca}`],
    );
    await dono.query(
      `update auditoria set gravado_por = null, gravado_pelo_dono = null
        where acao in ($1, $2)`,
      [`antiga.${marca}`, `antiga.futura.${marca}`],
    );
    await dono.query(
      "update auditoria set criado_em = now() + interval '3 years' where acao = $1",
      [`antiga.futura.${marca}`],
    );
    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const { doDono, outras } = listas(ditos);
    expect(doDono.join("\n")).not.toContain(marca);
    const minhas = outras.filter((l) => l.includes(marca));
    expect(minhas).toHaveLength(1);
    expect(minhas[0]).toContain(`acao="antiga.${marca}"`);
    expect(minhas[0]).toContain("gravou=-");
  });

  it("um campo não se faz passar por outros: cada valor sai entre aspas", async () => {
    const marca = `c${randomUUID().slice(0, 8)}`;
    await app.query(
      `insert into auditoria (organizacao_id, acao, dados)
       values (null, $1, $2::jsonb)`,
      [
        `x.${marca}`,
        JSON.stringify({
          conta: `a@exemplo.test  por="chefe@exemplo.test"  gravou="brigada_dono"`,
          por: `fim\\`,
        }),
      ],
    );
    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const [linha] = ditos.filter((l) => l.includes(marca));
    // As aspas de dentro saem escapadas: o campo `conta` vai até a aspa que
    // não tem barra antes, e o `por` de verdade vem depois.
    expect(linha).toContain(
      `conta="a@exemplo.test  por=\\"chefe@exemplo.test\\"  gravou=\\"brigada_dono\\""  por="fim\\\\"  motivo=-  gravou=`,
    );
    // Lida do jeito que as aspas mandam, a linha tem um `por` só.
    const campos = [...linha.matchAll(/(\w+)=(?:"(?:[^"\\]|\\.)*"|-)/g)].map(
      (m) => m[1],
    );
    expect(campos).toEqual([
      "acao",
      "alvo",
      "autor",
      "origem",
      "conta",
      "por",
      "motivo",
      "gravou",
    ]);
  });

  it("cada leitura deixa uma linha na trilha, com quantas linhas mostrou", async () => {
    const antes = await ler<{ n: number }>(
      "select count(*)::int as n from auditoria where acao = 'plataforma.auditoria_lida'",
    );
    const { t, ditos } = terminal([""]);
    expect(await lerAuditoriaDaPlataforma(t, dono)).toBe(true);
    const { doDono, outras } = listas(ditos);
    const depois = await ler<{
      dados: Record<string, unknown>;
      organizacao_id: string | null;
      gravado_pelo_dono: boolean;
    }>(
      `select dados, organizacao_id, gravado_pelo_dono from auditoria
        where acao = 'plataforma.auditoria_lida' order by criado_em desc, id desc`,
    );
    expect(depois.length).toBeGreaterThan(antes[0].n);
    expect(
      depois.some(
        (l) =>
          l.organizacao_id === null &&
          l.gravado_pelo_dono === true &&
          l.dados.origem === "comando no servidor" &&
          l.dados.quantas === doDono.length + outras.length,
      ),
    ).toBe(true);
    // Período inválido não lê e não deixa linha: nada foi mostrado.
  });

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
    const { doDono, outras, contagemDasOutras } = listas(ditos);
    // Gravada pela aplicação: só na lista das outras.
    expect(doDono.join("\n")).not.toContain(marca);
    const linhas = outras;
    const minhas = linhas.filter((l) => l.includes(marca));
    // Uma linha só: a quebra de linha plantada não criou uma segunda.
    expect(minhas).toHaveLength(1);
    expect(minhas[0]).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} {2}acao="superadmin\.criado\?2026-01-01/,
    );
    expect(minhas[0]).toContain(`autor="autor?[31m${marca}"`);
    expect(minhas[0]).toContain(`alvo="usuario":"alvo?${marca}"`);
    expect(minhas[0]).toContain(`origem="tela? ${marca}"`);
    expect(minhas[0]).toContain(`por="x?${marca}"`);
    // Nenhum caractere de controle em nada do que saiu.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: é o que não pode sair
    expect(ditos.join("")).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202e]/);
    // Fora das colunas contadas: a chave a mais do detalhe e o IP.
    const tudo = ditos.join("\n");
    expect(tudo).not.toContain("NAO-PODE-SAIR");
    expect(tudo).not.toContain("203.0.113.9");
    // Linha de empresa não aparece.
    expect(tudo).not.toContain(`de.empresa.${marca}`);
    expect(contagemDasOutras).toMatch(CONTAGEM);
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
