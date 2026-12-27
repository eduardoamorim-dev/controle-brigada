import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { enviarParaManutencao } from "@/modulos/equipamentos/operacoes";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as consulta from "./consulta";
import { enviarFoto } from "./fotos";
import { type PedidoDeInspecao, salvarInspecao } from "./inspecao";
import * as justificativas from "./justificativas";
import * as planejamento from "./planejamento";
import { FILTROS_DA_RONDA } from "./regras";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock("@/modulos/armazenamento/armazenamento", async (original) => {
  const real =
    await original<typeof import("@/modulos/armazenamento/armazenamento")>();
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const pasta = mkdtempSync(`${tmpdir()}/fotos-`);
  return { ...real, armazenamento: () => real.emDisco(pasta) };
});

// As abas da página de uma ronda ganham número: `telaDaRonda` devolve
// `contagens`, uma por filtro. A prova é contar, para cada pessoa, pavimento e
// filtro, os itens que a própria tela entrega percorrendo as páginas.

// O meio do mês, como no teste do Painel: a ronda não muda de situação nos
// últimos dias. Só o relógio do código; o do banco é o de verdade.
const AGORA = new Date();
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(
    new Date(Date.UTC(AGORA.getUTCFullYear(), AGORA.getUTCMonth(), 15, 15)),
  );
});
afterAll(() => vi.useRealTimers());

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

async function novoPredio(
  ator: Ator,
  unidadeId: string,
  nome: string,
  pavimentos = ["Térreo"],
) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos },
    ip,
  );
  const locais = await comContexto(ator, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, id)),
  );
  const de = (pavimento: string) =>
    locais.find((l) => l.nome === pavimento)?.id ?? "";
  return { id, terreo: de("Térreo"), andar: de("1º andar") };
}

const cadastrar = async (
  ator: Ator,
  localId: string,
  codigo: string,
  tipo: "extintor" | "sinalizacao" | "alarme" = "extintor",
) =>
  (
    await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo,
        quantidade: 1,
        codigo,
        localId,
        atributos:
          tipo === "extintor"
            ? { agente: "po_abc", carga: "6" }
            : tipo === "alarme"
              ? { tipo: "fumaca" }
              : { categoria: "orientacao" },
      },
      ip,
    )
  ).ids[0];

async function pessoa(
  dono: Ator,
  permissoes: string[],
  unidadeId: string,
  edificacaoId: string,
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId,
      edificacaoId,
    });
  });
  return atorDe(conta.id);
}

/** Um JPEG mínimo. */
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0, 0xff, 0xda, 0,
  2, 0x12, 0xff, 0xd9,
]);
const tirarFoto = async (ator: Ator, equipamentoId: string) =>
  (await enviarFoto(ator, { equipamentoId, dados: JPEG, daGaleria: false })).id;

/** Todas conformes; com `comFalha`, o primeiro item crítico reprova. */
async function inspecionar(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
  comFalha = false,
) {
  const tela = await consulta.telaDeInspecao(ator, rondaId, equipamentoId);
  if (!tela) throw new Error("sem tela");
  // Item crítico reprovado vira não-conformidade sozinho.
  const critico = tela.itens.find((i) => i.critico);
  if (comFalha && !critico) throw new Error("sem item crítico");
  const ruins = comFalha && critico ? [critico.id] : [];
  const respostas: PedidoDeInspecao["respostas"] = [];
  for (const item of tela.itens) {
    respostas.push(
      ruins.includes(item.id)
        ? {
            itemId: item.id,
            resposta: "nao_conforme",
            fotoIds: [await tirarFoto(ator, equipamentoId)],
          }
        : { itemId: item.id, resposta: "conforme" },
    );
  }
  await salvarInspecao(
    ator,
    {
      id: randomUUID(),
      rondaId,
      equipamentoId,
      checklistVersao: tela.checklistVersao,
      comecouEm: new Date().toISOString(),
      aberta: "lista",
      respostas,
    },
    ip,
  );
}

async function semAcesso(ator: Ator, rondaId: string, equipamentoId: string) {
  const id = randomUUID();
  await justificativas.registrarSemAcesso(
    ator,
    {
      id,
      rondaId,
      equipamentoId,
      motivo: "porta_trancada",
      fotoIds: [await tirarFoto(ator, equipamentoId)],
    },
    ip,
  );
  return id;
}

let dono: Ator;
let daSede: Ator;
let outra: Ator;
let sede: { id: string; terreo: string; andar: string };
let anexo: { id: string; terreo: string; andar: string };
let rondaId: string;
let e: Record<string, string>;

type Opcoes = NonNullable<Parameters<typeof consulta.telaDaRonda>[2]>;

/** A tela de uma ronda aberta, ou erro. */
async function tela(ator: Ator, opcoes: Opcoes = {}) {
  const t = await consulta.telaDaRonda(ator, rondaId, opcoes);
  if (!t || !("grupos" in t)) throw new Error("sem a ronda aberta");
  return t;
}

/** Quantos itens o filtro tem, contados página a página. */
async function contarPelasPaginas(ator: Ator, opcoes: Opcoes) {
  let total = 0;
  for (let pagina = 0; ; pagina++) {
    const t = await tela(ator, { ...opcoes, pagina });
    total += t.itens.length;
    if (!t.temMais) return total;
  }
}

beforeAll(async () => {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Abas A",
    nomeDaUnidade: "Matriz",
    ip,
  });
  dono = await atorDe(conta.id);
  const unidadeId = (await estruturaDaEmpresa(dono))[0].id;
  sede = await novoPredio(dono, unidadeId, "Sede", ["Térreo", "1º andar"]);
  anexo = await novoPredio(dono, unidadeId, "Anexo");
  e = {
    conforme: await cadastrar(dono, sede.terreo, "EXT-001"),
    comProblema: await cadastrar(dono, sede.terreo, "EXT-002"),
    esperando: await cadastrar(dono, sede.terreo, "EXT-003"),
    semAcessoAceito: await cadastrar(dono, sede.terreo, "EXT-004"),
    pendente: await cadastrar(dono, sede.terreo, "EXT-005"),
    manutencao: await cadastrar(dono, sede.terreo, "EXT-006"),
    pendenteDoAndar: await cadastrar(dono, sede.andar, "EXT-007"),
    conformeDoAndar: await cadastrar(dono, sede.andar, "EXT-008"),
    pendenteDoAnexo: await cadastrar(dono, anexo.terreo, "EXT-009"),
  };
  await planejamento.criarProgramacoes(
    dono,
    {
      tipos: ["extintor"],
      unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  rondaId = (await consulta.listarRondas(dono)).rondas[0].id;

  await inspecionar(dono, rondaId, e.conforme);
  await inspecionar(dono, rondaId, e.comProblema, true);
  await inspecionar(dono, rondaId, e.conformeDoAndar);
  // Sem acesso: um esperando resposta, outro aceito.
  await semAcesso(dono, rondaId, e.esperando);
  const aceita = await semAcesso(dono, rondaId, e.semAcessoAceito);
  await justificativas.responderJustificativa(
    dono,
    { id: aceita, aceitar: true },
    ip,
  );
  await enviarParaManutencao(dono, e.manutencao, { versao: 1 }, ip);

  daSede = await pessoa(dono, ["rondas.ver"], unidadeId, sede.id);
  const conta2 = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta2.id);
  await criarOrganizacao({
    usuarioId: conta2.id,
    nomeDaEmpresa: "Abas B",
    nomeDaUnidade: "Matriz",
    ip,
  });
  outra = await atorDe(conta2.id);
}, 240_000);

describe("telaDaRonda, a contagem por aba", () => {
  it("o cenário tem um equipamento em cada situação", async () => {
    const t = await tela(dono, { filtro: "tudo" });
    const estado = (id: string) => {
      const i = t.itens.find((x) => x.id === id);
      return i?.manutencao ? "manutencao" : i?.estado;
    };
    expect(
      Object.fromEntries(Object.keys(e).map((k) => [k, estado(e[k])])),
    ).toEqual({
      conforme: "conforme",
      comProblema: "nao_conforme",
      esperando: "esperando",
      semAcessoAceito: "sem_acesso",
      pendente: "pendente",
      manutencao: "manutencao",
      pendenteDoAndar: "pendente",
      conformeDoAndar: "conforme",
      pendenteDoAnexo: "pendente",
    });
  });

  it("os números do Master, com todos os pavimentos", async () => {
    expect((await tela(dono)).contagens).toEqual({
      // Quem espera resposta ainda falta; e está também em "sem acesso".
      falta: 4,
      // O com problema e o sem acesso aceito também são "feitos".
      feitos: 4,
      sem_acesso: 2,
      com_problema: 1,
      manutencao: 1,
    });
    // Só as cinco abas do endereço.
    expect(Object.keys((await tela(dono)).contagens).sort()).toEqual(
      [...FILTROS_DA_RONDA].sort(),
    );
  });

  it("cada número é o que a própria tela entrega naquele filtro, para cada pessoa e pavimento", async () => {
    const pavimentos: [string, Opcoes][] = [
      ["todos", {}],
      ["meus (nenhum: vêm todos)", { meus: true }],
      ["Térreo da Sede", { pavimentoId: sede.terreo }],
      ["1º andar da Sede", { pavimentoId: sede.andar }],
      ["Térreo do Anexo", { pavimentoId: anexo.terreo }],
      ["pavimento que não existe", { pavimentoId: randomUUID() }],
    ];
    let conferidos = 0;
    let comGente = 0;
    for (const [quem, ator] of [
      ["o Master", dono],
      ["quem vê só a Sede", daSede],
    ] as const) {
      for (const [onde, opcoes] of pavimentos) {
        const { contagens } = await tela(ator, opcoes);
        for (const filtro of FILTROS_DA_RONDA) {
          expect([quem, onde, filtro, contagens[filtro]]).toEqual([
            quem,
            onde,
            filtro,
            await contarPelasPaginas(ator, { ...opcoes, filtro }),
          ]);
          conferidos++;
          if (contagens[filtro] > 0) comGente++;
        }
      }
    }
    expect(conferidos).toBe(60);
    // Não foi tudo zero contra zero.
    expect(comGente).toBeGreaterThan(20);
  });

  it("quem vê só a Sede não conta o que é do Anexo", async () => {
    expect((await tela(daSede)).contagens).toEqual({
      falta: 3,
      feitos: 4,
      sem_acesso: 2,
      com_problema: 1,
      manutencao: 1,
    });
    expect(
      (await tela(daSede, { pavimentoId: anexo.terreo })).contagens,
    ).toEqual({
      falta: 0,
      feitos: 0,
      sem_acesso: 0,
      com_problema: 0,
      manutencao: 0,
    });
    expect(
      (await tela(dono, { pavimentoId: anexo.terreo })).contagens.falta,
    ).toBe(1);
  });

  it("não depende do filtro pedido nem da página", async () => {
    const base = (await tela(dono)).contagens;
    for (const filtro of [...FILTROS_DA_RONDA, "tudo", "torto"]) {
      expect((await tela(dono, { filtro })).contagens).toEqual(base);
    }
    expect((await tela(dono, { pagina: 7 })).contagens).toEqual(base);
  });

  it("o resto da tela não mudou de forma: itens e temMais como antes", async () => {
    const t = await tela(dono, { filtro: "com_problema" });
    expect(t.itens.map((i) => i.id)).toEqual([e.comProblema]);
    expect(t.temMais).toBe(false);
  });

  it("quem não vê a ronda continua sem nada", async () => {
    expect(await consulta.telaDaRonda(outra, rondaId)).toBeNull();
    expect(await consulta.telaDaRonda(dono, randomUUID())).toBeNull();
    expect(await consulta.telaDaRonda(dono, "torto")).toBeNull();
  });
});

// Com mais de uma página: a contagem é do filtro inteiro, não da página que
// se vê. Empresa própria, para não mexer nos números do bloco de cima.
describe("telaDaRonda, a contagem com mais de uma página", () => {
  const FALTAM = consulta.POR_PAGINA + 3;
  let chefe: Ator;
  let aRonda: string;

  async function pagina(n: number, filtro = "falta") {
    const t = await consulta.telaDaRonda(chefe, aRonda, { filtro, pagina: n });
    if (!t || !("grupos" in t)) throw new Error("sem a ronda aberta");
    return t;
  }

  beforeAll(async () => {
    const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
    usuarios.push(conta.id);
    await criarOrganizacao({
      usuarioId: conta.id,
      nomeDaEmpresa: "Abas C",
      nomeDaUnidade: "Matriz",
      ip,
    });
    chefe = await atorDe(conta.id);
    const unidadeId = (await estruturaDaEmpresa(chefe))[0].id;
    const predio = await novoPredio(chefe, unidadeId, "Sede");
    const ids: string[] = [];
    for (let n = 1; n <= FALTAM + 2; n++) {
      ids.push(
        await cadastrar(
          chefe,
          predio.terreo,
          `EXT-${String(n).padStart(3, "0")}`,
        ),
      );
    }
    await planejamento.criarProgramacoes(
      chefe,
      {
        tipos: ["extintor"],
        unidadeId,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    aRonda = (await consulta.listarRondas(chefe)).rondas[0].id;
    // Dois feitos; o resto falta, e não cabe numa página.
    await inspecionar(chefe, aRonda, ids[0]);
    await inspecionar(chefe, aRonda, ids[1]);
  }, 240_000);

  it("conta o filtro inteiro, igual em todas as páginas", async () => {
    expect(FALTAM).toBeGreaterThan(consulta.POR_PAGINA);
    const esperado = {
      falta: FALTAM,
      feitos: 2,
      sem_acesso: 0,
      com_problema: 0,
      manutencao: 0,
    };
    const primeira = await pagina(0);
    const segunda = await pagina(1);
    const alem = await pagina(2);
    // A primeira página está cheia e há mais; a segunda traz o resto.
    expect(primeira.itens).toHaveLength(consulta.POR_PAGINA);
    expect(primeira.temMais).toBe(true);
    expect(segunda.itens).toHaveLength(3);
    expect(segunda.temMais).toBe(false);
    expect(alem.itens).toHaveLength(0);
    // E o número é o do filtro, não o da página, em qualquer uma delas.
    expect(primeira.contagens).toEqual(esperado);
    expect(segunda.contagens).toEqual(esperado);
    expect(alem.contagens).toEqual(esperado);
    // Vendo outra aba, a de "falta" continua com o número inteiro.
    expect((await pagina(0, "feitos")).contagens).toEqual(esperado);
    expect(primeira.itens.length + segunda.itens.length).toBe(
      primeira.contagens.falta,
    );
  });
});
