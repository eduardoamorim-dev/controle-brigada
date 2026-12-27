import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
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
import { comContexto, db, type Transacao } from "@/db/cliente";
import {
  apagarUsuarios,
  auditoriaComData,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { atasDaPessoa, fichaDaAta } from "@/modulos/atas/consulta";
import * as atas from "@/modulos/atas/operacoes";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { contadorDasFichas, REGRAS } from "@/modulos/identidade/limite";
import { tentativaEntrada } from "@/modulos/identidade/schema";
import { fichaDoAviso, importantesPorLerDe } from "@/modulos/mural/consulta";
import * as mural from "@/modulos/mural/operacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { convidar } from "@/modulos/organizacoes/convites";
import { listarPessoas } from "@/modulos/organizacoes/lista-de-pessoas";
import {
  criarAcessoPorCpf,
  emailDaPessoa,
  listarEquipe,
} from "@/modulos/organizacoes/pessoas";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  atribuicaoCargo,
  cargo,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import * as rondas from "@/modulos/rondas/consulta";
import { salvarInspecao } from "@/modulos/rondas/inspecao";
import { criarProgramacoes } from "@/modulos/rondas/planejamento";
import {
  fichaDoTreinamento,
  turmasDaPessoa,
} from "@/modulos/treinamentos/consulta";
import * as treinos from "@/modulos/treinamentos/operacoes";
import { cargosDaPessoa } from "./consulta";
import { fichaDoBrigadista, ITENS_POR_BLOCO, mesesDeRonda } from "./ficha";

vi.mock("server-only", () => ({}));
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => {
  const real =
    await original<typeof import("@/modulos/armazenamento/armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});

/** Liga para um bloco dar erro DE BANCO no meio da ficha. */
const quebra = vi.hoisted(() => ({ atas: false, auditoria: false }));
vi.mock("@/modulos/atas/consulta", async (original) => {
  const real = await original<typeof import("@/modulos/atas/consulta")>();
  const { sql } = await import("drizzle-orm");
  const atasDaPessoa: typeof real.atasDaPessoa = async (tx, ...resto) => {
    if (quebra.atas) await tx.execute(sql`select 1 / 0`);
    return real.atasDaPessoa(tx, ...resto);
  };
  return { ...real, atasDaPessoa };
});

vi.mock("@/modulos/auditoria/registrar", async (original) => {
  const real = await original<typeof import("@/modulos/auditoria/registrar")>();
  const { sql } = await import("drizzle-orm");
  const registrarUmaVezPorDia: typeof real.registrarUmaVezPorDia = async (
    tx,
    r,
  ) => {
    if (quebra.auditoria) await tx.execute(sql`select 1 / 0`);
    return real.registrarUmaVezPorDia(tx, r);
  };
  return { ...real, registrarUmaVezPorDia };
});

/** As chaves do freio de quem este arquivo fez abrir ficha. */
const chavesDoFreio = new Set<string>();

/** A ficha, com o ip do teste. Toda abertura do arquivo passa por aqui. */
const abrir = (quem: Ator, membroId: string, hoje?: string) => {
  chavesDoFreio.add(contadorDasFichas(quem).chave);
  return fichaDoBrigadista(quem, membroId, ip, hoje);
};

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();
const ontem = somarDias(hoje, -1);

afterAll(async () => {
  await aguardarEnvios();
  const criadas: string[] = [];
  for (const id of usuarios) {
    const contexto = await carregarContextoDaEmpresa(id);
    if (!contexto) continue;
    const linhas = await comContexto(contexto.ator, (tx) =>
      tx.select({ id: membro.usuarioId }).from(membro),
    );
    criadas.push(...linhas.map((l) => l.id));
  }
  await apagarUsuarios([...new Set([...usuarios, ...criadas])]);
}, 120_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

/** Matriz com Sede e Anexo, um extintor em cada, e a ronda do mês. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Ficha",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const predio = async (nome: string, codigo: string) => {
    const { id } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
      ip,
    );
    const [terreo] = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, id)),
    );
    const { ids } = await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo,
        localId: terreo.id,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
    return { id, equipamento: ids[0] };
  };
  const sede = await predio("Sede", "SEDE-1");
  const anexo = await predio("Anexo", "ANEXO-1");
  await criarProgramacoes(
    ator,
    {
      tipos: ["extintor"],
      unidadeId: matriz.id,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  return { ator, unidadeId: matriz.id, sede, anexo };
}
type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Um cargo próprio a mais para a pessoa, num prédio ou na empresa inteira. */
async function darCargo(
  e: Empresa,
  membroId: string,
  permissoes: string[],
  predio?: string,
) {
  const { id: cargoId } = await criarCargo(
    e.ator,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  await comContexto(e.ator, (tx) =>
    tx.insert(atribuicaoCargo).values({
      organizacaoId: e.ator.organizacaoId,
      membroId,
      cargoId,
      unidadeId: predio ? e.unidadeId : null,
      edificacaoId: predio ?? null,
    }),
  );
}

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(
  e: Empresa,
  nome: string,
  permissoes: string[],
  predio?: string,
) {
  const conta = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(conta.id);
  const [m] = await comContexto(e.ator, (tx) =>
    tx
      .insert(membro)
      .values({
        organizacaoId: e.ator.organizacaoId,
        usuarioId: conta.id,
        nome,
      })
      .returning(),
  );
  await darCargo(e, m.id, permissoes, predio);
  return atorDe(conta.id);
}

/** A mesma pessoa com as concessões de outras: junta cargos em lugares. */
const com = (ator: Ator, ...outros: Ator[]): Ator => ({
  ...ator,
  concessoes: [ator, ...outros].flatMap((o) => o.concessoes),
});

async function inspecionar(quem: Ator, equipamentoId: string) {
  const [ronda] = (await rondas.listarRondas(quem)).rondas;
  const tela = await rondas.telaDeInspecao(quem, ronda.id, equipamentoId);
  if (!tela) throw new Error("sem tela");
  const id = randomUUID();
  await salvarInspecao(
    quem,
    {
      id,
      rondaId: ronda.id,
      equipamentoId,
      checklistVersao: tela.checklistVersao,
      comecouEm: new Date().toISOString(),
      aberta: "lista",
      observacao: "",
      respostas: tela.itens.map((i) => ({
        itemId: i.id,
        resposta: "conforme" as const,
      })),
    },
    ip,
  );
  return id;
}

type Ficha = NonNullable<Awaited<ReturnType<typeof fichaDoBrigadista>>>;
type Cheio<B> = Exclude<B, null | { falhou: true }>;

/** O bloco, que tem de ter vindo: não nulo e sem falha. */
function bloco<N extends Exclude<keyof Ficha, "pessoa">>(
  f: Ficha | null,
  nome: N,
): Cheio<Ficha[N]> {
  const b = f?.[nome];
  if (!b || "falhou" in b) throw new Error(`sem o bloco ${nome}`);
  return b as Cheio<Ficha[N]>;
}

const RONDA = ["equipamentos.ver", "rondas.ver", "rondas.inspecionar"];

let e: Empresa;
/** A pessoa da ficha: cargo na Sede e no Anexo. */
let paula: Ator;
/** Só da Sede. */
let sara: Ator;
let chefeDaSede: Ator;
let chefeDoAnexo: Ator;
const turma = { sede: "", anexo: "", geral: "" };
const ata = { sede: "", anexo: "", rascunho: "" };
const aviso = { sede: "", anexo: "", normal: "", lido: "" };

const ver = (quem: Ator, de: Ator = paula) => abrir(quem, de.membroId);

beforeAll(async () => {
  e = await empresa();
  paula = await pessoa(e, "Paula", RONDA, e.sede.id);
  await darCargo(e, paula.membroId, RONDA, e.anexo.id);
  paula = await atorDe(paula.usuarioId);
  sara = await pessoa(e, "Sara", ["equipamentos.ver"], e.sede.id);
  chefeDaSede = await pessoa(
    e,
    "Chefe da Sede",
    ["brigada.ver", "rondas.ver"],
    e.sede.id,
  );
  chefeDoAnexo = await pessoa(
    e,
    "Chefe do Anexo",
    ["brigada.ver", "rondas.ver"],
    e.anexo.id,
  );
  const naSede = { unidadeId: e.unidadeId, edificacaoId: e.sede.id };
  const noAnexo = { unidadeId: e.unidadeId, edificacaoId: e.anexo.id };

  // Rondas: a Paula inspeciona um extintor em cada prédio.
  await inspecionar(paula, e.sede.equipamento);
  await inspecionar(paula, e.anexo.equipamento);

  // Treinamentos: Sede (fechada, presente), Anexo (aberta) e empresa inteira
  // (fechada, ausente).
  const tipo = (
    await treinos.criarTipo(e.ator, { nome: "Brigada", validadeMeses: 12 }, ip)
  ).id;
  const criarTurma = async (onde: object) =>
    (
      await treinos.criarTreinamento(
        e.ator,
        {
          chave: randomUUID(),
          tipoId: tipo,
          data: ontem,
          cargaHoraria: 4,
          instrutorNome: "Bombeiro",
          participantes: [paula.membroId, sara.membroId],
          ...onde,
        },
        ip,
      )
    ).id;
  turma.sede = await criarTurma(naSede);
  await treinos.marcarPresenca(
    e.ator,
    {
      id: turma.sede,
      membroIds: [paula.membroId, sara.membroId],
      presenca: "presente",
    },
    ip,
  );
  await treinos.fecharTreinamento(e.ator, { id: turma.sede }, ip);
  turma.anexo = await criarTurma(noAnexo);
  turma.geral = await criarTurma({});
  await treinos.marcarPresenca(
    e.ator,
    { id: turma.geral, membroIds: [paula.membroId], presenca: "ausente" },
    ip,
  );
  await treinos.fecharTreinamento(e.ator, { id: turma.geral }, ip);

  // Atas: Sede (publicada e assinada pela Paula), Anexo (publicada, sem a
  // assinatura dela) e um rascunho na Sede.
  const criarAta = async (titulo: string, onde: object, publicar = true) => {
    const { id } = await atas.criarAta(
      e.ator,
      {
        chave: randomUUID(),
        data: ontem,
        titulo,
        texto: "TEXTO-DA-ATA",
        participantes: [paula.membroId, e.ator.membroId],
        deliberacoes: [],
        ...onde,
      },
      ip,
    );
    if (publicar) await atas.publicarAta(e.ator, { id, versao: 1 }, ip);
    return id;
  };
  ata.sede = await criarAta("Ata da Sede", naSede);
  await atas.assinarAta(paula, { id: ata.sede, versaoDoTexto: 1 }, ip);
  ata.anexo = await criarAta("Ata do Anexo", noAnexo);
  // Outra pessoa assina a do Anexo: a assinatura dela não é a da Paula.
  await atas.assinarAta(e.ator, { id: ata.anexo, versaoDoTexto: 1 }, ip);
  ata.rascunho = await criarAta("Rascunho da Sede", naSede, false);

  // Mural: importantes na Sede e no Anexo, um normal, e um importante lido.
  const criarAviso = async (titulo: string, prioridade: string, onde: object) =>
    (
      await mural.criarAviso(
        e.ator,
        {
          chave: randomUUID(),
          titulo,
          texto: "TEXTO-DO-AVISO",
          prioridade,
          valeDe: hoje,
          ...onde,
        },
        ip,
      )
    ).id;
  aviso.sede = await criarAviso("Importante da Sede", "importante", naSede);
  aviso.anexo = await criarAviso("Importante do Anexo", "importante", noAnexo);
  aviso.normal = await criarAviso("Normal da Sede", "normal", naSede);
  aviso.lido = await criarAviso("Já lido", "importante", naSede);
  await mural.marcarComoLido(paula, { id: aviso.lido, versao: 1 }, ip);
}, 240_000);

describe("quem abre a ficha", () => {
  it("quem não vê a pessoa, id que não existe e de outra empresa respondem igual", async () => {
    // A Sara é só da Sede: o chefe do Anexo não a vê, e ela some das páginas.
    expect(await ver(chefeDoAnexo, sara)).toBeNull();
    const daSede = await listarPessoas(chefeDoAnexo, {
      lugar: "predio",
      edificacaoId: e.sede.id,
    });
    expect(daSede.itens).toEqual([]);
    expect(await abrir(chefeDoAnexo, randomUUID())).toBeNull();
    expect(await abrir(chefeDoAnexo, "torto")).toBeNull();
    expect(await abrir(chefeDoAnexo, "")).toBeNull();
    const b = await empresa();
    expect(await ver(b.ator)).toBeNull();
    expect(await abrir(e.ator, b.ator.membroId)).toBeNull();
    // O id em maiúsculas é o mesmo id.
    expect(
      (await abrir(e.ator, paula.membroId.toUpperCase()))?.pessoa.nome,
    ).toBe("Paula");
  });

  it("sem brigada.ver ninguém abre a ficha de outra pessoa, nem cuidando do módulo", async () => {
    for (const permissao of [
      "brigada.treinamentos",
      "brigada.atas",
      "brigada.mural",
      "rondas.ver",
      "empresa.atribuir",
      "relatorios.gerar",
    ]) {
      const quem = await pessoa(e, `Só ${permissao}`, [permissao]);
      expect(await ver(quem), permissao).toBeNull();
    }
  });

  it("na lista de Pessoas, temFicha diz exatamente quando a ficha abre", async () => {
    // A lista abre também para quem só dá cargo, sem ver a brigada.
    const soAtribui = await pessoa(e, "Só atribui", ["empresa.atribuir"]);
    // Vê a brigada na Sede e dá cargo no Anexo: a lista traz quem é só do
    // Anexo, e a ficha dessa pessoa não abre.
    const misto = com(
      chefeDaSede,
      await pessoa(e, "Atribui no Anexo", ["empresa.atribuir"], e.anexo.id),
    );
    // Alguém sem cargo nenhum: só quem vê a brigada na empresa inteira abre.
    const conta = await criarContaConfirmada(
      emailAleatorio(),
      "senha-bem-longa",
    );
    usuarios.push(conta.id);
    await comContexto(e.ator, (tx) =>
      tx.insert(membro).values({
        organizacaoId: e.ator.organizacaoId,
        usuarioId: conta.id,
        nome: "Sem cargo",
      }),
    );
    // E um convite, que nunca tem ficha.
    const [umCargo] = await comContexto(e.ator, (tx) =>
      tx.select().from(cargo).where(eq(cargo.master, false)).limit(1),
    );
    await convidar(
      e.ator,
      { nome: "Convidada", email: emailAleatorio(), cargoId: umCargo.id },
      ip,
    );
    const daEmpresa = await listarEquipe(e.ator);
    expect(
      daEmpresa
        .filter((l) => l.tipo === "convite" || l.nome === "Sem cargo")
        .map((l) => [l.nome, l.tipo, l.temFicha])
        .sort(),
    ).toEqual([
      ["Convidada", "convite", false],
      ["Sem cargo", "membro", true],
    ]);
    expect(
      (await listarEquipe(misto))
        .filter((l) => l.nome === "Chefe do Anexo")
        .map((l) => l.temFicha),
    ).toEqual([false]);
    let abertas = 0;
    for (const quem of [e.ator, chefeDaSede, chefeDoAnexo, soAtribui, misto]) {
      const lista = await listarEquipe(quem);
      expect(lista.length).toBeGreaterThan(3);
      for (const linha of lista) {
        const abre =
          linha.tipo === "membro" && (await abrir(quem, linha.id)) !== null;
        expect([linha.nome, linha.temFicha]).toEqual([linha.nome, abre]);
        abertas += Number(abre);
      }
    }
    expect(abertas).toBeGreaterThan(5);
    // Quem só dá cargo vê a lista inteira e só abre a própria ficha.
    expect(
      (await listarEquipe(soAtribui))
        .filter((l) => l.temFicha)
        .map((l) => l.nome),
    ).toEqual(["Só atribui"]);
    // Toda linha do recorte por prédio abre a ficha.
    let doPredio = 0;
    for (const quem of [chefeDaSede, chefeDoAnexo]) {
      for (const predio of [e.sede.id, e.anexo.id]) {
        const r = await listarPessoas(quem, {
          lugar: "predio",
          edificacaoId: predio,
        });
        for (const i of r.itens.filter((p) => p.tipo === "membro")) {
          expect(await abrir(quem, i.id)).not.toBeNull();
          doPredio += 1;
        }
      }
    }
    expect(doPredio).toBeGreaterThan(0);
  });

  it("a própria pessoa abre a dela, com o que já é dela", async () => {
    const f = await ver(paula);
    expect(f?.pessoa).toEqual({
      membroId: paula.membroId,
      nome: "Paula",
      situacao: "ativa",
      euMesmo: true,
      email: null,
    });
    expect(
      bloco(f, "cargos")
        .itens.map((c) => c.lugar)
        .sort(),
    ).toEqual(["Matriz > Anexo", "Matriz > Sede"]);
    expect(bloco(f, "turmas").total).toBe(3);
    // O rascunho ela não vê na tela de atas, nem aqui.
    expect(bloco(f, "atas").itens.map((a) => [a.titulo, a.assinou])).toEqual(
      expect.arrayContaining([
        ["Ata da Sede", "atual"],
        ["Ata do Anexo", "nao"],
      ]),
    );
    expect(bloco(f, "atas").total).toBe(2);
    expect(await fichaDaAta(paula, ata.rascunho)).toBeNull();
    expect(bloco(f, "inspecoes").total).toBe(2);
    expect(
      bloco(f, "avisos")
        .itens.map((a) => a.titulo)
        .sort(),
    ).toEqual(["Importante da Sede", "Importante do Anexo"]);
    // Quem não vê a brigada não abre a de mais ninguém.
    expect(await ver(paula, sara)).toBeNull();
  });
});

describe("cada bloco segue a tela do módulo de origem", () => {
  it("cabeçalho: e-mail só para quem o vê em Pessoas; CPF nunca", async () => {
    const dona = await ver(e.ator);
    expect(dona?.pessoa.email).toMatch("@");
    expect((await ver(chefeDaSede))?.pessoa.email).toBeNull();
    expect(JSON.stringify(dona)).not.toMatch(/cpf|username/i);
    // Quem entra por CPF tem um endereço interno, que não é contato.
    const { membroId } = await criarAcessoPorCpf(
      e.ator,
      {
        nome: "Por CPF",
        cpf: cpfAleatorio(),
        cargoId: (await listarCargos(e.ator)).find(
          (c) => c.nome === "Brigadista",
        )?.id,
      },
      ip,
    );
    const porCpf = await abrir(e.ator, membroId);
    // E, até entrar pela primeira vez, aparece marcada, como na Brigada por
    // lugar.
    expect(porCpf?.pessoa).toMatchObject({
      nome: "Por CPF",
      email: null,
      situacao: "convidada",
    });
    // Suspensa aparece marcada.
    const suspensa = await pessoa(
      e,
      "Suspensa",
      ["equipamentos.ver"],
      e.sede.id,
    );
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso" })
        .where(eq(membro.id, suspensa.membroId)),
    );
    expect((await ver(e.ator, suspensa))?.pessoa.situacao).toBe("suspensa");
  });

  it("cargos: só os que valem onde quem pede vê a brigada", async () => {
    const lugares = async (quem: Ator) =>
      bloco(await ver(quem), "cargos")
        .itens.map((c) => c.lugar)
        .sort();
    expect(await lugares(e.ator)).toEqual(["Matriz > Anexo", "Matriz > Sede"]);
    expect(await lugares(chefeDaSede)).toEqual(["Matriz > Sede"]);
    expect(await lugares(chefeDoAnexo)).toEqual(["Matriz > Anexo"]);
    expect(bloco(await ver(chefeDaSede), "cargos").total).toBe(1);
  });

  it("certificados: os da pessoa, e a turma só vira atalho para quem a abre", async () => {
    const doChefe = bloco(await ver(chefeDaSede), "certificados");
    expect(doChefe.itens).toMatchObject([
      { tipo: "Brigada", data: ontem, situacao: "em_dia" },
    ]);
    expect(doChefe.itens[0].treinamentoId).toBe(turma.sede);
    // O chefe do Anexo vê a validade, como em "Situação das pessoas", mas não
    // abre a turma da Sede.
    const doAnexo = bloco(await ver(chefeDoAnexo), "certificados");
    expect(doAnexo.itens).toMatchObject([
      { tipo: "Brigada", treinamentoId: null },
    ]);
    expect(await fichaDoTreinamento(chefeDoAnexo, turma.sede)).toBeNull();
    expect(JSON.stringify(doAnexo)).not.toContain(paula.membroId);
  });

  it("turmas: só as que quem pede lê pelo lugar, e a conta é só delas", async () => {
    const ids = async (quem: Ator) => {
      const b = bloco(await ver(quem), "turmas");
      expect(b.total).toBe(b.itens.length);
      return b.itens.map((t) => t.id).sort();
    };
    expect(await ids(e.ator)).toEqual(Object.values(turma).sort());
    // Na Sede: só a da Sede. A da empresa inteira e a do Anexo, a tela de
    // treinamentos não abre para ele.
    expect(await ids(chefeDaSede)).toEqual([turma.sede]);
    for (const id of [turma.anexo, turma.geral]) {
      expect(await fichaDoTreinamento(chefeDaSede, id)).toBeNull();
    }
    expect(await ids(chefeDoAnexo)).toEqual([turma.anexo]);
    const daSede = bloco(await ver(chefeDaSede), "turmas").itens[0];
    expect(daSede).toMatchObject({
      tipo: "Brigada",
      situacao: "fechado",
      presenca: "presente",
      lugar: "Matriz > Sede",
    });
    // Quem conduz a turma do Anexo vê a lista enquanto ela está aberta.
    const instrutor = await pessoa(e, "Instrutor", ["brigada.ver"], e.sede.id);
    await treinos.editarTreinamento(
      e.ator,
      {
        id: turma.anexo,
        versao: 1,
        tipoId: bloco(await ver(e.ator), "certificados").itens[0].tipoId,
        data: ontem,
        cargaHoraria: 4,
        instrutorId: instrutor.membroId,
        unidadeId: e.unidadeId,
        edificacaoId: e.anexo.id,
      },
      ip,
    );
    expect(await ids(instrutor)).toEqual([turma.anexo, turma.sede].sort());
    expect(
      (await fichaDoTreinamento(instrutor, turma.anexo))?.participantes.map(
        (p) => p.nome,
      ),
    ).toContain("Paula");
    // Fechada a turma, quem só a conduziu deixa de ver a lista, lá e aqui.
    await treinos.fecharTreinamento(e.ator, { id: turma.anexo }, ip);
    expect(
      (await fichaDoTreinamento(instrutor, turma.anexo))?.participantes.map(
        (p) => p.nome,
      ),
    ).not.toContain("Paula");
    expect(await ids(instrutor)).toEqual([turma.sede]);
  });

  it("atas: só as que quem pede vê; se assinou, só para quem cuida da ata", async () => {
    const lidas = async (quem: Ator) => {
      const b = bloco(await ver(quem), "atas");
      expect(b.total).toBe(b.itens.length);
      return b.itens.map((a) => `${a.titulo}: ${a.assinou}`).sort();
    };
    expect(await lidas(e.ator)).toEqual([
      "Ata da Sede: atual",
      "Ata do Anexo: nao",
      "Rascunho da Sede: null",
    ]);
    // Vê a brigada na Sede e não cuida das atas: a ata da Sede, sem dizer se
    // assinou, como na tela da ata; o rascunho e a do Anexo, não.
    expect(await lidas(chefeDaSede)).toEqual(["Ata da Sede: null"]);
    const naTela = await fichaDaAta(chefeDaSede, ata.sede);
    expect(naTela?.pode.verAssinaturas).toBe(false);
    expect(
      naTela?.participantes.find((p) => p.nome === "Paula")?.assinou,
    ).toBeNull();
    for (const id of [ata.anexo, ata.rascunho]) {
      expect(await fichaDaAta(chefeDaSede, id)).toBeNull();
    }
    // Cuida das atas da Sede: vê a assinatura e o rascunho de lá.
    const cuida = await pessoa(
      e,
      "Cuida das atas",
      ["brigada.ver", "brigada.atas"],
      e.sede.id,
    );
    expect(await lidas(cuida)).toEqual([
      "Ata da Sede: atual",
      // Rascunho não se assina: nem quem cuida recebe "não assinou".
      "Rascunho da Sede: null",
    ]);
    // Sem o texto da ata.
    expect(JSON.stringify(await ver(e.ator))).not.toContain("TEXTO-DA-ATA");
    // Quem participa da ata do Anexo a vê por participar, e vê a Paula nela.
    const participa = await pessoa(e, "Participa", ["brigada.ver"], e.sede.id);
    await atas.mudarParticipantes(
      e.ator,
      { id: ata.anexo, entram: [participa.membroId], saem: [] },
      ip,
    );
    expect(await lidas(participa)).toEqual([
      "Ata da Sede: null",
      "Ata do Anexo: null",
    ]);
    expect(
      (await fichaDaAta(participa, ata.anexo))?.participantes.map(
        (p) => p.nome,
      ),
    ).toContain("Paula");
  });

  it("inspeções: só onde quem pede vê as rondas e vê a brigada", async () => {
    const meses = mesesDeRonda(hoje);
    expect(meses).toHaveLength(3);
    const dona = bloco(await ver(e.ator), "inspecoes");
    expect([dona.total, dona.itens.length]).toEqual([2, 2]);
    expect(dona.porMes).toEqual([
      { mes: meses[0], total: 2 },
      { mes: meses[1], total: 0 },
      { mes: meses[2], total: 0 },
    ]);
    const doChefe = bloco(await ver(chefeDaSede), "inspecoes");
    expect(doChefe.total).toBe(1);
    expect(doChefe.itens).toMatchObject([
      { codigo: "SEDE-1", lugar: "Matriz > Sede", naoConformes: 0 },
    ]);
    // Vê a brigada e não vê as rondas: o bloco não vem.
    const semRondas = await pessoa(e, "Sem rondas", ["brigada.ver"], e.sede.id);
    expect((await ver(semRondas))?.inspecoes).toBeNull();
    // Vê as rondas na Sede e a brigada só no Anexo: nenhum prédio tem os
    // dois, e a tela da ronda não mostra a ele quem fez.
    const veRondas = await pessoa(e, "Rondas", ["rondas.ver"], e.sede.id);
    const cruzado = bloco(await ver(com(chefeDoAnexo, veRondas)), "inspecoes");
    expect(cruzado.total).toBe(1);
    expect(cruzado.itens.map((i) => i.codigo)).toEqual(["ANEXO-1"]);
    const soBrigadaNoAnexo = await pessoa(
      e,
      "Brigada no Anexo",
      ["brigada.ver"],
      e.anexo.id,
    );
    const semOsDois = bloco(
      await ver(com(soBrigadaNoAnexo, veRondas)),
      "inspecoes",
    );
    expect([semOsDois.total, semOsDois.itens]).toEqual([0, []]);
    // A inspeção de outra pessoa não entra na conta desta. Quem fez não muda
    // pelo papel do aplicativo: troca-se como dono do banco, e volta.
    const feitaPor = async (usuarioId: string) => {
      const dono = new Client({ connectionString: urlDoDono() });
      await dono.connect();
      try {
        await dono.query(
          "update inspecao set ator_usuario_id = $1 where edificacao_id = $2",
          [usuarioId, e.anexo.id],
        );
      } finally {
        await dono.end();
      }
    };
    await feitaPor(sara.usuarioId);
    try {
      expect(bloco(await ver(e.ator), "inspecoes").total).toBe(1);
    } finally {
      await feitaPor(paula.usuarioId);
    }
    // Fora dos três meses, não entra, nem na conta nem na lista.
    const depois = bloco(
      await abrir(e.ator, paula.membroId, somarDias(hoje, 120)),
      "inspecoes",
    );
    expect([depois.total, depois.itens]).toEqual([0, []]);
    // A inspeção substituída não conta: fica só a que vale.
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into inspecao
        (id, organizacao_id, ronda_id, equipamento_id, edificacao_id,
         pavimento_id, checklist_versao, respostas, nao_conformes,
         ator_usuario_id, comecou_em, aberta, resumo, substituida_por,
         motivo_da_substituicao)
        select gen_random_uuid(), i.organizacao_id, i.ronda_id, i.equipamento_id,
               i.edificacao_id, i.pavimento_id, i.checklist_versao, i.respostas,
               0, i.ator_usuario_id, i.comecou_em, 'lista', 'antiga', i.id,
               'refeita'
          from inspecao i
         where i.edificacao_id = ${e.sede.id}`),
    );
    const comAntiga = bloco(await ver(e.ator), "inspecoes");
    expect([comAntiga.total, comAntiga.itens.length]).toEqual([2, 2]);
  });

  it("avisos por ler: só os de que quem pede cuida e em que vê a brigada", async () => {
    const titulos = async (quem: Ator) => {
      const f = await ver(quem);
      if (f?.avisos === null) return null;
      const b = bloco(f, "avisos");
      expect(b.total).toBe(b.itens.length);
      return b.itens.map((a) => a.titulo).sort();
    };
    // O normal e o já lido não entram.
    expect(await titulos(e.ator)).toEqual([
      "Importante da Sede",
      "Importante do Anexo",
    ]);
    // Vê a brigada e não cuida do mural: nenhum. A tela do aviso não lhe
    // mostra quem leu.
    expect(await titulos(chefeDaSede)).toEqual([]);
    expect((await fichaDoAviso(chefeDaSede, aviso.sede))?.quemLeu).toBeNull();
    // Cuida do mural da Sede e vê a brigada lá: só o da Sede.
    const cuida = await pessoa(
      e,
      "Cuida do mural",
      ["brigada.ver", "brigada.mural"],
      e.sede.id,
    );
    expect(await titulos(cuida)).toEqual(["Importante da Sede"]);
    // Cuida do mural da empresa inteira e vê a brigada só no Anexo: na tela do
    // aviso da Sede não vê quem leu; aqui, só o do Anexo.
    const muralGeral = await pessoa(e, "Mural geral", ["brigada.mural"]);
    const cruzado = com(chefeDoAnexo, muralGeral);
    expect(await titulos(cruzado)).toEqual(["Importante do Anexo"]);
    expect((await fichaDoAviso(cruzado, aviso.sede))?.quemLeu).toBeNull();
    expect((await fichaDoAviso(cruzado, aviso.anexo))?.quemLeu).toEqual([]);
    // Sem o texto do aviso.
    expect(JSON.stringify(await ver(e.ator))).not.toContain("TEXTO-DO-AVISO");
    // Depois de ler, sai.
    await mural.marcarComoLido(paula, { id: aviso.anexo, versao: 1 }, ip);
    expect(await titulos(e.ator)).toEqual(["Importante da Sede"]);
  });
});

// O freio das fichas é por pessoa e por minuto, e os testes abrem muitas com
// a mesma: cada um começa com os contadores zerados. O teste do freio enche o
// dele dentro do próprio teste. Só os contadores das pessoas deste arquivo: os
// arquivos de banco rodam ao mesmo tempo, e apagar todos zerava, no meio da
// contagem, o freio que outro arquivo estava testando.
beforeEach(async () => {
  if (chavesDoFreio.size === 0) return;
  await db
    .delete(tentativaEntrada)
    .where(inArray(tentativaEntrada.chave, [...chavesDoFreio]));
});

describe("o freio das fichas", () => {
  const { limite } = REGRAS.fichasDoBrigadista;
  const tentar = (quem: Ator, membroId: string) =>
    abrir(quem, membroId).then(
      (f) => (f ? "abriu" : "nada"),
      (erro: unknown) =>
        erro instanceof RegraDeNegocio
          ? `${erro.campo}: ${erro.message}`
          : `outro erro: ${(erro as Error).message}`,
    );
  const RECUSA =
    /^muitas_fichas: Você abriu fichas demais em pouco tempo\. Tente de novo em \d+ (segundos?|minutos?)\.$/;

  it("muitas de uma vez: passam as do limite, as outras ouvem a frase, e não sobra nada pela metade", async () => {
    const a = await empresa();
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], a.sede.id);
    // Em levas de sete, e não as 42 de uma vez: cada chamada junta pede uma
    // conexão, e com a bateria inteira rodando o servidor não tem dez
    // sobrando. A quinta leva atravessa o limite com as sete juntas.
    const respostas: string[] = [];
    for (let leva = 0; leva < 6; leva++) {
      respostas.push(
        ...(await Promise.all(
          Array.from({ length: 7 }, () => tentar(a.ator, ana.membroId)),
        )),
      );
    }
    expect(limite + 12).toBe(42);
    expect(respostas.filter((r) => r === "abriu")).toHaveLength(limite);
    const recusas = respostas.filter((r) => r !== "abriu");
    expect(recusas).toHaveLength(12);
    for (const r of recusas) expect(r).toMatch(RECUSA);
    // A recusada não leu nem gravou: uma linha de auditoria, a das que abriram.
    expect(
      await comContexto(a.ator, (tx) =>
        tx.$count(auditoria, eq(auditoria.acao, "pessoa.ficha_aberta")),
      ),
    ).toBe(1);
    // Segue recusando depois, na mesma janela.
    expect(await tentar(a.ator, ana.membroId)).toMatch(RECUSA);
  });

  it("é de quem pede: a colega abre; e conta a própria, a que não abre e a que não existe", async () => {
    const a = await empresa();
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], a.sede.id);
    const chefe = await pessoa(a, "Chefe", ["brigada.ver"], a.sede.id);
    for (let i = 0; i < limite - 3; i++) {
      expect(await tentar(a.ator, ana.membroId)).toBe("abriu");
    }
    // A própria ficha, id que não existe e id de outra empresa: três vagas.
    expect(await tentar(a.ator, a.ator.membroId)).toBe("abriu");
    expect(await tentar(a.ator, randomUUID())).toBe("nada");
    expect(await tentar(a.ator, e.ator.membroId)).toBe("nada");
    expect(await tentar(a.ator, ana.membroId)).toMatch(RECUSA);
    // Quem não existe também ouve a recusa: o freio vem antes de olhar.
    expect(await tentar(a.ator, randomUUID())).toMatch(RECUSA);
    // Id torto não é leitura: não conta e não é recusado.
    expect(await tentar(a.ator, "nao-e-id")).toBe("nada");
    // A colega e a mesma pessoa em outra empresa têm o contador delas.
    expect(await tentar(chefe, ana.membroId)).toBe("abriu");
    expect(await tentar(ana, ana.membroId)).toBe("abriu");
  });
});

describe("a abertura fica na auditoria", () => {
  const aberturas = (de: Empresa) =>
    comContexto(de.ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "pessoa.ficha_aberta"))
        .orderBy(auditoria.criadoEm),
    );

  it("uma linha por quem abriu, pessoa e dia, só com o id; a própria e a que não abre, não", async () => {
    const a = await empresa();
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], a.sede.id);
    const bia = await pessoa(a, "Bia", ["equipamentos.ver"], a.sede.id);
    const chefe = await pessoa(a, "Chefe", ["brigada.ver"], a.sede.id);
    const doAnexo = await pessoa(a, "Do Anexo", ["brigada.ver"], a.anexo.id);
    expect(await aberturas(a)).toEqual([]);
    // A mesma ficha três vezes no dia: uma linha.
    for (let i = 0; i < 3; i++) {
      expect((await abrir(chefe, ana.membroId))?.pessoa.nome).toBe("Ana");
    }
    const [linha, ...mais] = await aberturas(a);
    expect(mais).toEqual([]);
    expect(linha).toMatchObject({
      organizacaoId: a.ator.organizacaoId,
      atorUsuarioId: chefe.usuarioId,
      alvoTipo: "membro",
      alvoId: ana.membroId,
      dados: null,
      ip,
    });
    // Outra pessoa e outro olhador: uma linha cada. Outra ação de hoje do
    // mesmo olhador sobre a mesma pessoa não conta como abertura.
    await comContexto(a.ator, (tx) =>
      tx.insert(auditoria).values({
        organizacaoId: a.ator.organizacaoId,
        atorUsuarioId: a.ator.usuarioId,
        acao: "pessoa.reativada",
        alvoTipo: "membro",
        alvoId: ana.membroId,
      }),
    );
    await abrir(chefe, bia.membroId);
    await abrir(a.ator, ana.membroId);
    await abrir(a.ator, ana.membroId);
    expect(
      (await aberturas(a)).map((l) => [l.atorUsuarioId, l.alvoId]),
    ).toEqual([
      [chefe.usuarioId, ana.membroId],
      [chefe.usuarioId, bia.membroId],
      [a.ator.usuarioId, ana.membroId],
    ]);
    // A própria ficha, a que não abre e o id que não existe não gravam.
    await abrir(ana, ana.membroId);
    await abrir(chefe, chefe.membroId);
    expect(await abrir(doAnexo, ana.membroId)).toBeNull();
    expect(await abrir(ana, bia.membroId)).toBeNull();
    expect(await abrir(chefe, randomUUID())).toBeNull();
    expect(await aberturas(a)).toHaveLength(3);
    // A de ontem não vale por hoje.
    const b = await empresa();
    const caio = await pessoa(b, "Caio", ["equipamentos.ver"], b.sede.id);
    await auditoriaComData({
      organizacaoId: b.ator.organizacaoId,
      atorUsuarioId: b.ator.usuarioId,
      acao: "pessoa.ficha_aberta",
      alvoTipo: "membro",
      alvoId: caio.membroId,
      deslocamento: "-36 hours",
    });
    await abrir(b.ator, caio.membroId);
    await abrir(b.ator, caio.membroId);
    expect(await aberturas(b)).toHaveLength(2);
    // Na trilha, sai com o nome da pessoa.
    const { itens } = await listarAuditoria(b.ator, {});
    expect(
      itens.find((i) => i.acao === "pessoa.ficha_aberta")?.campos,
    ).toMatchObject({ pessoa: "Caio" });
    // Outra empresa não ganhou linha com isso.
    expect(await aberturas(a)).toHaveLength(3);
  });

  it("aberturas ao mesmo tempo gravam uma linha só", async () => {
    const a = await empresa();
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], a.sede.id);
    const bia = await pessoa(a, "Bia", ["equipamentos.ver"], a.sede.id);
    const chefe = await pessoa(a, "Chefe", ["brigada.ver"], a.sede.id);
    // A mesma visita lida várias vezes, e dois olhadores e duas pessoas juntos.
    const fichas = await Promise.all([
      ...Array.from({ length: 20 }, () => abrir(a.ator, ana.membroId)),
      ...Array.from({ length: 4 }, () => abrir(chefe, ana.membroId)),
      ...Array.from({ length: 4 }, () => abrir(a.ator, bia.membroId)),
    ]);
    expect(fichas.map((f) => f?.pessoa.nome).sort()).toEqual([
      ...Array(24).fill("Ana"),
      ...Array(4).fill("Bia"),
    ]);
    expect(
      (await aberturas(a)).map((l) => `${l.atorUsuarioId} ${l.alvoId}`).sort(),
    ).toEqual(
      [
        `${a.ator.usuarioId} ${ana.membroId}`,
        `${chefe.usuarioId} ${ana.membroId}`,
        `${a.ator.usuarioId} ${bia.membroId}`,
      ].sort(),
    );
  });

  it("o cargo diz se o lugar dele está arquivado", async () => {
    const a = await empresa();
    // Um prédio sem equipamento: o que tem, a empresa não deixa arquivar.
    const galpao = await criarEdificacao(
      a.ator,
      { unidadeId: a.unidadeId, nome: "Galpão", pavimentos: ["Térreo"] },
      ip,
    );
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], galpao.id);
    await darCargo(a, ana.membroId, ["rondas.ver"], a.sede.id);
    const marcas = async () =>
      bloco(await abrir(a.ator, ana.membroId), "cargos")
        .itens.map((c) => [c.lugar, c.lugarArquivado])
        .sort();
    expect((await marcas()).map(([, arquivado]) => arquivado)).toEqual([
      false,
      false,
    ]);
    await arquivarEdificacao(a.ator, galpao.id, true, ip);
    expect(await marcas()).toEqual([
      [expect.stringContaining("Galpão"), true],
      [expect.stringContaining("Sede"), false],
    ]);
  });

  it("se a gravação falha, a ficha sai assim mesmo", async () => {
    const a = await empresa();
    const ana = await pessoa(a, "Ana", ["equipamentos.ver"], a.sede.id);
    quebra.auditoria = true;
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const f = await abrir(a.ator, ana.membroId);
      expect(f?.pessoa.nome).toBe("Ana");
      expect(bloco(f, "cargos").total).toBe(1);
      expect(JSON.stringify(erros.mock.calls)).toContain("auditoria");
    } finally {
      quebra.auditoria = false;
      erros.mockRestore();
    }
    expect(await aberturas(a)).toEqual([]);
    await abrir(a.ator, ana.membroId);
    expect(await aberturas(a)).toHaveLength(1);
  });

  it("as leituras da ficha não aceitam id solto: só pessoa já conferida", () => {
    // Só tipos: nunca é chamada. Cada linha tem de ser recusada pelo
    // compilador; se uma passar a compilar, o typecheck acusa.
    const _naoCompila = async (tx: Transacao, id: string) => {
      // @ts-expect-error id solto no lugar de pessoa conferida
      await atasDaPessoa(tx, e.ator, id, 20);
      // @ts-expect-error id solto no lugar de pessoa conferida
      await turmasDaPessoa(tx, e.ator, id, 20);
      // @ts-expect-error id solto no lugar de pessoa conferida
      await importantesPorLerDe(tx, e.ator, id);
      // @ts-expect-error id solto no lugar de pessoa conferida
      await cargosDaPessoa(tx, e.ator, id);
      // @ts-expect-error id solto no lugar de pessoa conferida
      await emailDaPessoa(tx, e.ator, id);
      // @ts-expect-error id solto no lugar de pessoa conferida
      await rondas.inspecoesDaPessoa(tx, e.ator, id, [], 20);
      // @ts-expect-error objeto com os mesmos campos, sem a marca
      await cargosDaPessoa(tx, e.ator, { id, usuarioId: id });
    };
    expect(_naoCompila).toBeTypeOf("function");
  });
});

describe("um bloco que falha", () => {
  it("vem marcado, e os outros continuam, inclusive os lidos depois dele", async () => {
    quebra.atas = true;
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const f = await ver(e.ator);
      expect(f?.atas).toEqual({ falhou: true });
      expect(bloco(f, "cargos").total).toBe(2);
      expect(bloco(f, "turmas").total).toBe(3);
      // Estes dois são lidos depois das atas, na mesma transação.
      expect(bloco(f, "inspecoes").total).toBe(2);
      expect(bloco(f, "avisos").total).toBeGreaterThan(0);
      expect(bloco(f, "cargos").itens[0].lugar).toMatch("Matriz");
      // O registro do erro leva o nome do bloco e nada da pessoa.
      expect(erros).toHaveBeenCalledTimes(1);
      const registro = JSON.stringify(erros.mock.calls[0]);
      expect(registro).toContain("atas");
      expect(registro).not.toContain(paula.membroId);
      expect(registro).not.toContain("Paula");
    } finally {
      quebra.atas = false;
      erros.mockRestore();
    }
    expect(bloco(await ver(e.ator), "atas").total).toBe(3);
  });
});

describe("massa", () => {
  it("500 turmas, 500 atas, 400 avisos e 30.000 inspeções na empresa: 20 por bloco, com o total", async () => {
    const m = await empresa();
    const org = m.ator.organizacaoId;
    const p = await pessoa(m, "Muita coisa", RONDA, m.sede.id);
    const feita = await inspecionar(p, m.sede.equipamento);
    const tipo = (
      await treinos.criarTipo(m.ator, { nome: "Massa", validadeMeses: 12 }, ip)
    ).id;
    await comContexto(m.ator, async (tx) => {
      // 500 turmas com ela, mais 2.000 sem ela.
      await tx.execute(sql`insert into treinamento
        (organizacao_id, tipo_id, data, carga_horaria, chave, envio, situacao,
         unidade_id, edificacao_id, validade_meses)
        select ${org}, ${tipo}, ${hoje}::date - n, 4, gen_random_uuid(), 'x',
               'fechado', ${m.unidadeId}, ${m.sede.id}, 12
          from generate_series(1, 2500) n`);
      await tx.execute(sql`insert into participacao
        (organizacao_id, treinamento_id, membro_id, presenca)
        select ${org}, t.id, ${p.membroId}, 'presente'
          from treinamento t
         where t.data >= ${hoje}::date - 500`);
      // Mais 20.000 presenças de outra pessoa, para a conta não ser só dela.
      await tx.execute(sql`insert into participacao
        (organizacao_id, treinamento_id, membro_id, presenca)
        select ${org}, t.id, ${m.ator.membroId}, 'presente' from treinamento t`);
      // 500 atas com ela, mais 2.000 sem ela.
      await tx.execute(sql`insert into ata
        (organizacao_id, numero, data, titulo, texto, situacao, versao_do_texto,
         criado_por, chave, envio, unidade_id, edificacao_id)
        select ${org}, n, ${hoje}::date - n, 'Ata ' || n, 'texto', 'publicada',
               1, ${m.ator.usuarioId}, gen_random_uuid(), 'x',
               ${m.unidadeId}, ${m.sede.id}
          from generate_series(1, 2500) n`);
      await tx.execute(sql`insert into ata_participante
        (organizacao_id, ata_id, membro_id)
        select ${org}, a.id, ${p.membroId} from ata a where a.numero <= 500`);
      // 400 avisos importantes vigentes na Sede.
      await tx.execute(sql`insert into aviso
        (organizacao_id, titulo, texto, prioridade, vale_de, unidade_id,
         edificacao_id, publicado_por, chave, envio)
        select ${org}, 'Aviso ' || n, 'texto', 'importante', ${hoje}::date,
               ${m.unidadeId}, ${m.sede.id}, ${m.ator.usuarioId},
               gen_random_uuid(), 'x'
          from generate_series(1, 400) n`);
      // 30.000 inspeções de outra pessoa nas rondas do mês: é o que a leitura
      // por quem fez tem de atravessar, sem índice.
      await tx.execute(sql`insert into inspecao
        (id, organizacao_id, ronda_id, equipamento_id, edificacao_id,
         pavimento_id, checklist_versao, respostas, nao_conformes,
         ator_usuario_id, comecou_em, aberta, resumo, substituida_por,
         motivo_da_substituicao)
        select gen_random_uuid(), i.organizacao_id, i.ronda_id, i.equipamento_id,
               i.edificacao_id, i.pavimento_id, i.checklist_versao, i.respostas,
               0, ${m.ator.usuarioId}, i.comecou_em, 'lista', 'massa', i.id,
               'massa'
          from inspecao i, generate_series(1, 30000)
         where i.id = ${feita}`);
    });
    // As estatísticas da carga, pelo DONO das tabelas: pedido pelo papel do
    // app, o `analyze` é recusado com um aviso e não faz nada, e o plano das
    // leituras ficava ao acaso da limpeza automática do banco. Só as tabelas
    // carregadas aqui: o banco da rodada é de todos os arquivos de teste.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    try {
      await dono.query(
        "analyze treinamento, participacao, ata, ata_participante, aviso, inspecao",
      );
      const { rows } = await dono.query(
        `select count(*)::int as n from pg_stat_user_tables
          where relname in ('treinamento', 'participacao', 'ata',
                            'ata_participante', 'aviso', 'inspecao')
            and last_analyze is not null`,
      );
      // Se um dia o analyze voltar a não valer, o teste diz, em vez de medir
      // com plano ao acaso.
      expect(rows[0].n).toBe(6);
    } finally {
      await dono.end();
    }
    // O que se mede é o custo da leitura, não a folga da máquina: com a bateria
    // inteira rodando, uma leitura sozinha pode esperar a vez. Fica a mais
    // rápida de cinco, e a recusa diz todos os tempos.
    const medir = async (quem: Ator, rotulo: string) => {
      let f = await abrir(quem, p.membroId);
      const tempos: number[] = [];
      for (let i = 0; i < 5; i++) {
        const inicio = performance.now();
        f = await abrir(quem, p.membroId);
        tempos.push(Math.round(performance.now() - inicio));
      }
      // Direto na saída, e não por console.log: o vitest cala o console dos
      // testes que passam quando quem roda é um agente, e estes tempos são
      // para ficar à vista em toda rodada.
      process.stdout.write(`[ficha] ${rotulo}: ${tempos.join(", ")} ms\n`);
      expect(
        Math.min(...tempos),
        `${rotulo}: tempos em ms ${tempos.join(", ")}`,
      ).toBeLessThan(1_000);
      return f;
    };
    const f = await medir(m.ator, "quem vê tudo, pessoa com 500 de cada");
    for (const [nome, total] of [
      ["turmas", 500],
      ["atas", 500],
      ["avisos", 400],
    ] as const) {
      const b = bloco(f, nome);
      expect([nome, b.total, b.itens.length]).toEqual([
        nome,
        total,
        ITENS_POR_BLOCO,
      ]);
    }
    expect(bloco(f, "inspecoes").total).toBe(1);
    expect(bloco(f, "certificados").total).toBe(1);
    // As mais novas primeiro.
    expect(bloco(f, "turmas").itens[0].data).toBe(somarDias(hoje, -1));
    expect(bloco(f, "atas").itens[0].titulo).toBe("Ata 1");
    // Quem vê só o prédio paga o mesmo.
    const chefe = await pessoa(
      m,
      "Chefe",
      ["brigada.ver", "rondas.ver", "brigada.mural"],
      m.sede.id,
    );
    const doChefe = await medir(chefe, "quem vê só o prédio");
    expect(bloco(doChefe, "turmas").total).toBe(500);
    expect(bloco(doChefe, "atas").total).toBe(500);
    expect(bloco(doChefe, "avisos").total).toBe(400);
  }, 240_000);
});
