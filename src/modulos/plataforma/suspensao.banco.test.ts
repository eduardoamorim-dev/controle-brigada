import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { Client } from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { comContexto } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { urlDaAplicacao, urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import * as convites from "@/modulos/organizacoes/convites";
import { CAMPOS } from "@/modulos/organizacoes/dados-da-empresa";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import { EMPRESA_SUSPENSA_NO_APARELHO } from "@/modulos/organizacoes/regra";
import { organizacao } from "@/modulos/organizacoes/schema";
import {
  acessoAEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { virarOMes } from "@/modulos/rondas/ciclo";
import { descartarSoltas } from "@/modulos/rondas/fotos";
import { recusaDaFila } from "@/modulos/rondas/pacote";
import { criarProgramacoes } from "@/modulos/rondas/planejamento";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import { foto, ronda } from "@/modulos/rondas/schema";
import { lerAuditoriaDaPlataforma, listarEmpresas } from "./comandos";
import { abrirDono, type Dono } from "./dono";
import {
  AVISO_DOS_12_MESES,
  EMPRESA_EM_USO,
  EMPRESA_NAO_ENCONTRADA,
  MOTIVO_INVALIDO,
  MUDOU_NO_MEIO,
  NADA_FEITO,
  OBSERVACAO_COM_CPF,
  OBSERVACAO_LONGA,
  RODE_A_VIRADA,
  reativarEmpresa,
  suspenderEmpresa,
} from "./suspensao";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const usuarios: string[] = [];
let dono: Client;
let app: Client;
beforeAll(async () => {
  dono = await abrirDono(urlDoDono());
  app = new Client({ connectionString: urlDaAplicacao() });
  await app.connect();
});
beforeEach(() => {
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
});
afterAll(async () => {
  await aguardarEnvios();
  await dono.end();
  await app.end();
  await apagarUsuarios(usuarios);
}, 60_000);

function terminal(respostas: string[]) {
  const ditos: string[] = [];
  return {
    ditos,
    t: {
      async perguntar(pergunta: string) {
        ditos.push(pergunta);
        return respostas.shift() ?? "";
      },
      async perguntarEmSegredo() {
        return "";
      },
      dizer: (recado: string) => void ditos.push(recado),
    },
  };
}

const linhas = async <T = Record<string, unknown>>(
  sql: string,
  v: unknown[] = [],
) => (await dono.query(sql, v)).rows as T[];

async function empresa() {
  const nome = `Suspensa ${randomUUID().slice(0, 8)}`;
  const conta = await criarContaConfirmada(
    emailAleatorio(),
    "senha-de-teste-bem-longa",
  );
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip: ipAleatorio(),
  });
  const acesso = await acessoAEmpresa(conta.id);
  if (acesso.situacao !== "ativa") throw new Error("sem empresa");
  const { ator } = acesso.contexto;
  return { nome, id: ator.organizacaoId, ator, usuarioId: conta.id };
}
type Empresa = Awaited<ReturnType<typeof empresa>>;

const situacao = async (e: Empresa) =>
  (await acessoAEmpresa(e.usuarioId)).situacao;

async function suspender(e: Empresa, obs = "") {
  const { t, ditos } = terminal([e.id, "1", obs, e.nome]);
  expect(await suspenderEmpresa(t, dono), ditos.join("\n")).toBe(true);
}
async function reativar(e: Empresa, virar = async () => true) {
  const { t, ditos } = terminal([e.id, "", e.nome]);
  const feito = await reativarEmpresa(t, dono, virar);
  return { feito, ditos };
}

const trilha = (e: Empresa) =>
  linhas<{
    organizacao_id: string | null;
    acao: string;
    ator_usuario_id: string | null;
    dados: Record<string, unknown> | null;
    ip: string | null;
    gravado_pelo_dono: boolean;
  }>(
    `select organizacao_id, acao, ator_usuario_id, dados, ip, gravado_pelo_dono
       from auditoria
      where alvo_id = $1
        and acao in ('empresa.suspensa', 'empresa.reativada',
                     'plataforma.empresa_suspensa', 'plataforma.empresa_reativada')
      order by criado_em, organizacao_id nulls last`,
    [e.id],
  );

describe("empresas:suspender e empresas:reativar", () => {
  it("suspende e reativa, com o motivo só na trilha da plataforma", async () => {
    const e = await empresa();
    const vizinha = await empresa();
    const { t, ditos } = terminal([
      `  ${e.id.toUpperCase()} `,
      "2",
      "  chamado 12  ",
      e.nome,
    ]);
    expect(await suspenderEmpresa(t, dono)).toBe(true);
    // O que se vê antes de confirmar.
    expect(ditos).toContain(`Nome: ${e.nome}`);
    expect(ditos).toContain(`Id: ${e.id}`);
    expect(ditos).toContain("Pessoas: 1 (1 ativas)");
    expect(ditos.join("\n")).toMatch(/Criada em: \d{4}-\d{2}-\d{2}/);

    expect(await situacao(e)).toBe("suspensa");
    expect(await acessoAEmpresa(e.usuarioId)).toEqual({
      situacao: "suspensa",
      empresa: { id: e.id, nome: e.nome },
      ehMaster: true,
    });
    expect(await situacao(vizinha)).toBe("ativa");
    expect(await trilha(e)).toEqual([
      {
        organizacao_id: e.id,
        acao: "empresa.suspensa",
        ator_usuario_id: null,
        dados: null,
        ip: null,
        gravado_pelo_dono: true,
      },
      {
        organizacao_id: null,
        acao: "plataforma.empresa_suspensa",
        ator_usuario_id: null,
        dados: { origem: "comando no servidor", motivo: "abuso: chamado 12" },
        ip: null,
        gravado_pelo_dono: true,
      },
    ]);

    // A listagem mostra a situação, e a trilha, o motivo.
    const lista = terminal([]);
    await listarEmpresas(lista.t, dono);
    expect(lista.ditos.find((l) => l.includes(e.id))).toMatch(
      /\[suspensa desde \d{4}-\d{2}-\d{2}\]$/,
    );
    expect(lista.ditos.find((l) => l.includes(vizinha.id))).not.toContain(
      "suspensa desde",
    );
    const leitura = terminal(["1", "", ""]);
    await lerAuditoriaDaPlataforma(leitura.t, dono);
    expect(leitura.ditos.find((l) => l.includes(e.id))).toContain(
      'motivo="abuso: chamado 12"',
    );

    expect((await reativar(e)).feito).toBe(true);
    expect(await situacao(e)).toBe("ativa");
    expect((await trilha(e)).map((l) => l.acao)).toEqual([
      "empresa.suspensa",
      "plataforma.empresa_suspensa",
      "empresa.reativada",
      "plataforma.empresa_reativada",
    ]);
    expect((await trilha(e)).at(-1)?.dados).toEqual({
      origem: "comando no servidor",
    });

    // O que a empresa vê: o ato, do suporte, sem motivo.
    const { itens } = await listarAuditoria(e.ator);
    const doSuporte = itens.filter((r) =>
      /^empresa\.(suspensa|reativada)$/.test(r.acao),
    );
    expect(doSuporte.map((r) => [r.acao, r.autor])).toEqual([
      ["empresa.reativada", { tipo: "suporte" }],
      ["empresa.suspensa", { tipo: "suporte" }],
    ]);
    expect(JSON.stringify(doSuporte)).not.toContain("chamado 12");
    // Nem pelo banco: a aplicação, dentro da empresa ou fora dela, não
    // alcança a linha que guarda o motivo.
    for (const empresaNoContexto of [e.id, ""]) {
      await app.query("select set_config('app.organizacao_id', $1, false)", [
        empresaNoContexto,
      ]);
      const { rows } = await app.query(
        "select acao from auditoria where alvo_id = $1 and acao like 'plataforma.%'",
        [e.id],
      );
      expect(rows).toEqual([]);
    }
  });

  // Outro comando passa na frente entre a leitura e a confirmação: quem
  // segura é a condição do próprio UPDATE.
  it.each([
    ["suspender", false],
    ["reativar", true],
  ])("%s o que outro já fez no meio não muda nada", async (_nome, volta) => {
    const e = await empresa();
    if (volta) await suspender(e);
    const respostas = volta ? [e.id, "", e.nome] : [e.id, "1", "", e.nome];
    const { t, ditos } = terminal(respostas);
    let noMeio: unknown;
    const perguntar = t.perguntar;
    t.perguntar = async (pergunta: string) => {
      if (pergunta.startsWith("Para confirmar")) {
        if (volta) await reativar(e);
        else await suspender(e);
        noMeio = await trilha(e);
      }
      return perguntar(pergunta);
    };
    const feito = volta
      ? await reativarEmpresa(t, dono, async () => true)
      : await suspenderEmpresa(t, dono);
    expect(feito).toBe(false);
    expect(ditos.at(-1)).toBe(MUDOU_NO_MEIO);
    expect(await trilha(e)).toEqual(noMeio);
    expect(await situacao(e)).toBe(volta ? "ativa" : "suspensa");
  });

  it("repetir não muda a data nem grava de novo, e reativar quem não está suspensa não faz nada", async () => {
    const e = await empresa();
    expect((await reativar(e)).feito).toBe(false);
    await suspender(e);
    const desde = () =>
      linhas("select suspensa_desde from organizacao where id = $1", [e.id]);
    const antes = await desde();
    const { t, ditos } = terminal([e.id, "1", "", e.nome]);
    expect(await suspenderEmpresa(t, dono)).toBe(false);
    expect(ditos.at(-1)).toMatch(/^Já está suspensa desde/);
    expect(await desde()).toEqual(antes);
    expect(await trilha(e)).toHaveLength(2);
  });

  it("sem id, motivo, observação curta e nome certos, nada é feito", async () => {
    const e = await empresa();
    for (const [respostas, frase] of [
      [["nao-e-id"], EMPRESA_NAO_ENCONTRADA],
      [[randomUUID()], EMPRESA_NAO_ENCONTRADA],
      [[e.id, "5"], MOTIVO_INVALIDO],
      [[e.id, ""], MOTIVO_INVALIDO],
      [[e.id, "1", "x".repeat(201)], OBSERVACAO_LONGA],
      [[e.id, "1", "", "outro nome"], NADA_FEITO],
      [[e.id, "1", "", ""], NADA_FEITO],
    ] as const) {
      const { t, ditos } = terminal([...respostas]);
      expect(await suspenderEmpresa(t, dono), frase).toBe(false);
      expect(ditos.at(-1)).toBe(frase);
    }
    expect(await situacao(e)).toBe("ativa");
    expect(await trilha(e)).toEqual([]);
  });

  it("CPF na observação é recusado, ao suspender e ao reativar, sem gravar nem repetir", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio().replace(/\D/g, "");
    const [a, b, c, d] = [0, 3, 6, 9].map((i) => cpf.slice(i, i + 3));
    const formas = [
      cpf,
      `${a}.${b}.${c}-${d}`,
      `${a}-${b}-${c}-${d}`,
      `${a}\u2013${b}.${c} ${d}`,
      `ligar, cpf ${a} ${b} ${c} ${d}, ontem`,
      `cpf:${a}.${b}.${c}\u2013${d}`,
      `${a}\u200b${b}${c}${d}`,
    ];
    const recusa = async (respostas: string[], suspendendo: boolean) => {
      const { t, ditos } = terminal(respostas);
      const feito = suspendendo
        ? await suspenderEmpresa(t, dono)
        : await reativarEmpresa(t, dono, async () => true);
      expect(feito).toBe(false);
      expect(ditos.at(-1)).toBe(OBSERVACAO_COM_CPF);
      // Nem o número nem um pedaço dele volta à tela.
      expect(ditos.join("\n")).not.toContain(cpf);
      expect(ditos.join("\n")).not.toContain(`${b}.${c}`);
    };
    for (const obs of formas) await recusa([e.id, "1", obs, e.nome], true);
    expect(await trilha(e)).toEqual([]);
    // Números que não têm o formato passam: chamado, 10 dígitos e CNPJ.
    await suspender(
      e,
      "chamado 12, 1234567890, 12.345.678/0001-90, 12345678000190",
    );
    for (const obs of formas) await recusa([e.id, obs, e.nome], false);
    expect(await situacao(e)).toBe("suspensa");
    expect(await trilha(e)).toHaveLength(2);
  });

  // Sem o contexto da empresa o banco altera zero linhas SEM erro.
  it("se o banco não alterar exatamente uma linha, nada se grava", async () => {
    const e = await empresa();
    const zero: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (sql.startsWith("update public.organizacao")) {
          return { rows: [] as T[], rowCount: 0 };
        }
        return (dono as Dono).query<T>(sql, valores);
      },
    };
    const { t, ditos } = terminal([e.id, "1", "", e.nome]);
    expect(await suspenderEmpresa(t, zero)).toBe(false);
    expect(ditos.at(-1)).toBe(MUDOU_NO_MEIO);
    expect(await trilha(e)).toEqual([]);
  });

  it("um dono que NÃO é superusuário suspende, pelo contexto da empresa e sem regra nova", async () => {
    const e = await empresa();
    const papel = `sonda_${randomUUID().replaceAll("-", "")}`;
    const sonda = new Client({ connectionString: urlDoDono() });
    await sonda.connect();
    // As transações do comando viram marcos dentro da da sonda, que no fim é
    // desfeita inteira: o papel não sobra.
    const DENTRO: Record<string, string> = {
      begin: "savepoint comando",
      commit: "release savepoint comando",
      rollback: "rollback to savepoint comando",
    };
    const semPoder: Dono = {
      query: <T>(sql: string, valores?: unknown[]) =>
        (sonda as Dono).query<T>(DENTRO[sql] ?? sql, valores),
    };
    try {
      await sonda.query("begin");
      await sonda.query(
        `create role ${papel} nosuperuser nobypassrls nologin in role brigada_dono`,
      );
      await sonda.query(`set local role ${papel}`);
      const { t, ditos } = terminal([e.id, "1", "", e.nome]);
      expect(await suspenderEmpresa(t, semPoder), ditos.join("\n")).toBe(true);
      expect(ditos).toContain("Pessoas: 1 (1 ativas)");
      const [linha] = (
        await sonda.query(
          "select suspensa_desde is not null as suspensa from organizacao where id = $1",
          [e.id],
        )
      ).rows;
      expect(linha).toEqual({ suspensa: true });
    } finally {
      await sonda.query("rollback");
      await sonda.end();
    }
    expect(await situacao(e)).toBe("ativa");
  });

  it("espera na fila da empresa, e desiste com recado se ela não anda", async () => {
    const e = await empresa();
    const outra = await abrirDono(urlDoDono());
    try {
      await outra.query("begin");
      await outra.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`equipe:${e.id}`],
      );
      const { t, ditos } = terminal([e.id, "1", "", e.nome]);
      expect(await suspenderEmpresa(t, dono)).toBe(false);
      expect(ditos.at(-1)).toBe(EMPRESA_EM_USO);
    } finally {
      await outra.query("rollback");
      await outra.end();
    }
    expect(await situacao(e)).toBe("ativa");
  }, 30_000);

  it("reativar roda a virada; se ela falhar, a empresa fica reativada e o comando diz o que rodar", async () => {
    const e = await empresa();
    await suspender(e);
    const virar = vi.fn(async () => {
      // Já reativada quando a virada roda: senão ela a pularia.
      expect(await situacao(e)).toBe("ativa");
      return false;
    });
    const { feito, ditos } = await reativar(e, virar);
    expect(virar).toHaveBeenCalledOnce();
    expect(feito).toBe(false);
    expect(ditos.at(-1)).toBe(RODE_A_VIRADA);
    expect(ditos).not.toContain(AVISO_DOS_12_MESES);
    expect(await situacao(e)).toBe("ativa");
  });

  it("avisa quando a suspensão passa de 12 meses", async () => {
    const e = await empresa();
    await suspender(e);
    await dono.query(
      "update organizacao set suspensa_desde = now() - interval '13 months' where id = $1",
      [e.id],
    );
    expect((await reativar(e)).ditos).toContain(AVISO_DOS_12_MESES);
  });
});

/** Um prédio com um extintor e a ronda dele programada para todo mês. */
async function comProgramacao(e: Empresa) {
  const ip = ipAleatorio();
  const [matriz] = await estruturaDaEmpresa(e.ator);
  const predio = await criarEdificacao(
    e.ator,
    { unidadeId: matriz.id, nome: "Sede", pavimentos: ["Térreo"] },
    ip,
  );
  const [terreo] = await comContexto(contextoDe(e.ator), (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, predio.id)),
  );
  const { ids } = await adicionarEquipamentos(
    e.ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 1,
      codigo: "EXT-001",
      localId: terreo.id,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  await criarProgramacoes(
    e.ator,
    {
      tipos: ["extintor"],
      unidadeId: matriz.id,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  return { predio, ids };
}

describe("a empresa suspensa", () => {
  it("quem já estava dentro não grava: a fila da empresa relê a situação", async () => {
    const e = await empresa();
    await suspender(e);
    const feito = vi.fn();
    const erro = await naFila(e.ator, async () => feito()).catch((x) => x);
    expect(feito).not.toHaveBeenCalled();
    // Com o código que PARA a fila do aparelho, em vez de recusar o item.
    // O formulário mostra a frase neutra; o aparelho, a que fala do que está
    // guardado nele. As palavras estão aqui: trocar as duas não passa.
    expect(erro.message).toBe("O acesso da empresa está suspenso.");
    expect(recusaDaFila(erro)).toEqual({
      recusa: "empresa_suspensa",
      erro: EMPRESA_SUSPENSA_NO_APARELHO,
    });
    expect(EMPRESA_SUSPENSA_NO_APARELHO).toContain("neste aparelho");
    await reativar(e);
    await naFila(e.ator, async () => feito());
    expect(feito).toHaveBeenCalledOnce();
  });

  it("o convite dela não vale, nem para olhar nem para aceitar, e volta a valer ao reativar", async () => {
    const e = await empresa();
    const email = emailAleatorio();
    const cargoId = (await listarCargos(e.ator)).find(
      (c) => c.nome === "Brigadista",
    )?.id;
    await convites.convidar(
      e.ator,
      { nome: "Pessoa", email, cargoId },
      requisicao.ip,
    );
    await aguardarEnvios();
    const token = caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1];
    if (!token) throw new Error("sem token");
    await suspender(e);
    expect(await convites.lerConvite(token)).toBeNull();
    expect(
      await convites.aceitarConvite({
        token,
        hashDaSenha: "x",
        ip: requisicao.ip,
      }),
    ).toBeNull();
    await reativar(e);
    expect(await convites.lerConvite(token)).not.toBeNull();
  });

  it("a virada conta à parte as rondas dos meses parados", async () => {
    const e = await empresa();
    await comProgramacao(e);
    // Pelo mês das RONDAS (Brasília), e não o UTC: perto da virada do mês os
    // dois diferem, e a conta saía com um mês a mais.
    const daquiATres = `${somarAoMes(mesDe(hojeDasRondas()), 3)}-15`;
    // Três meses sem ninguém: a de agora fica para trás, dois são pulados.
    expect(await virarOMes(e.id, daquiATres)).toEqual({
      fechadas: 1,
      criadas: 1,
      recuperadas: 2,
    });
    const rondas = await comContexto(contextoDe(e.ator), (tx) =>
      tx.select().from(ronda),
    );
    expect(rondas).toHaveLength(4);
    expect(rondas.filter((r) => r.fechadaEm === null)).toHaveLength(1);
  });

  it("a tarefa do mês e a limpeza de fotos a pulam", async () => {
    const e = await empresa();
    const { predio, ids } = await comProgramacao(e);
    await comContexto(contextoDe(e.ator), (tx) =>
      tx.insert(foto).values({
        organizacaoId: e.id,
        equipamentoId: ids[0],
        edificacaoId: predio.id,
        enviadaPor: e.usuarioId,
        mime: "image/jpeg",
        bytes: 1,
        criadoEm: new Date("2020-01-01"),
      }),
    );
    const rondas = () =>
      comContexto(contextoDe(e.ator), (tx) => tx.select().from(ronda));
    const antes = (await rondas()).length;
    await suspender(e);
    // Um mês à frente: ativa, a tarefa abriria a ronda dele.
    const depois = new Date();
    depois.setUTCMonth(depois.getUTCMonth() + 2);
    const mes = depois.toISOString().slice(0, 10);
    expect(await virarOMes(e.id, mes)).toEqual({
      fechadas: 0,
      criadas: 0,
      recuperadas: 0,
    });
    expect(await descartarSoltas(e.id)).toBe(0);
    expect((await rondas()).length).toBe(antes);
    await reativar(e);
    expect((await virarOMes(e.id, mes)).criadas).toBeGreaterThan(0);
    expect(await descartarSoltas(e.id)).toBe(1);
  });
});

describe("os direitos da aplicação na empresa", () => {
  // Campo novo na tela sem o GRANT dele quebraria a gravação em produção.
  it("a aplicação atualiza exatamente os campos que a tela de dados edita", async () => {
    const colunas = await linhas<{ coluna: string }>(
      `select a.attname as coluna from pg_attribute a
        where a.attrelid = 'public.organizacao'::regclass
          and a.attnum > 0 and not a.attisdropped
          and has_column_privilege('brigada_app', a.attrelid, a.attnum, 'UPDATE')`,
    );
    expect(colunas.map((c) => c.coluna).sort()).toEqual(
      CAMPOS.map((c) => organizacao[c].name).sort(),
    );
  });

  it.each([
    ["gravar a suspensão", "update organizacao set suspensa_desde = null"],
    ["apagar a empresa", "delete from organizacao"],
    ["esvaziar a tabela", "truncate organizacao cascade"],
  ])("a aplicação não pode %s", async (_nome, sql) => {
    await expect(app.query(sql)).rejects.toMatchObject({ code: "42501" });
  });
});
