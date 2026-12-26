import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAlertas } from "@/modulos/alertas/consulta";
import { problemasSemDecisao } from "@/modulos/alertas/dados";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import {
  historicoDoEquipamento,
  listarEquipamentos,
} from "@/modulos/equipamentos/consulta";
import { moverEquipamentos } from "@/modulos/equipamentos/operacoes";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { equipamento, prazo } from "@/modulos/equipamentos/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarLocais } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import { destinoDepoisDeEntrar } from "@/modulos/etiquetas/destino";
import {
  listarEtiquetas,
  marcarEtiquetasImpressas,
} from "@/modulos/etiquetas/impressao";
import * as leitura from "@/modulos/etiquetas/leitura";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as consulta from "@/modulos/rondas/consulta";
import { porEmDia } from "@/modulos/rondas/consulta";
import { enviarFoto } from "@/modulos/rondas/fotos";
import {
  type PedidoDeInspecao,
  salvarInspecao,
} from "@/modulos/rondas/inspecao";
import * as justificativas from "@/modulos/rondas/justificativas";
import * as ncs from "@/modulos/rondas/ncs";
import * as pendencias from "@/modulos/rondas/pendencias";
import * as planejamento from "@/modulos/rondas/planejamento";
import { inspecao, ronda } from "@/modulos/rondas/schema";
import { painel } from "./consulta";
import { passosDeComeco } from "./passos";
import { numerosDoResumo } from "./resumo";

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

// O painel muda com o dia: o meio do mês atual, para a suíte não mudar de
// resposta nos últimos dias. Só o relógio do código; o do banco é o de verdade.
const noDia = (dia: number, mesesDepois = 0) => {
  const real = new Date(Date.UTC(ANO, MES + mesesDepois, dia, 15));
  vi.setSystemTime(real);
};
const AGORA = new Date();
const [ANO, MES] = [AGORA.getUTCFullYear(), AGORA.getUTCMonth()];
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  noDia(15);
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

async function novoPredio(ator: Ator, unidadeId: string, nome: string) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos: ["Térreo"] },
    ip,
  );
  const [terreo] = await comContexto(ator, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, id)),
  );
  return { predio: id, terreo: terreo.id };
}

/** Uma empresa com um prédio e dois extintores. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Rondas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const predio = await novoPredio(ator, matriz.id, "Sede");
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 2,
      codigo: "EXT-001",
      localId: predio.terreo,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  return { ator, unidadeId: matriz.id, ...predio, ids };
}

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

const programar = (e: { ator: Ator; unidadeId: string }) =>
  planejamento.criarProgramacoes(
    e.ator,
    {
      tipos: ["extintor"],
      unidadeId: e.unidadeId,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );

const rondaDe = async (ator: Ator) =>
  (await consulta.listarRondas(ator)).rondas[0];

/** Todas conformes, menos as que se disser. */
async function pedido(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
  ruins: string[] = [],
): Promise<PedidoDeInspecao> {
  const tela = await consulta.telaDeInspecao(ator, rondaId, equipamentoId);
  if (!tela) throw new Error("sem tela");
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
  return {
    id: randomUUID(),
    rondaId,
    equipamentoId,
    checklistVersao: tela.checklistVersao,
    comecouEm: new Date().toISOString(),
    aberta: "lista",
    respostas,
  };
}

async function cadastrar(ator: Ator, localId: string, codigo: string) {
  const { ids } = await adicionarEquipamentos(
    ator,
    {
      chave: randomUUID(),
      tipo: "extintor",
      quantidade: 1,
      codigo,
      localId,
      atributos: { agente: "po_abc", carga: "6" },
    },
    ip,
  );
  return ids[0];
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

const idDoQr = async (ator: Ator, id: string) =>
  (
    await comContexto(contextoDe(ator), (tx) =>
      tx.select().from(equipamento).where(eq(equipamento.id, id)),
    )
  )[0].qr;

/** Dois prédios: a chefia do anexo não vê a sede. */
async function cenario() {
  const e = await empresa();
  const anexo = await novoPredio(e.ator, e.unidadeId, "Anexo");
  const doAnexo = await cadastrar(e.ator, anexo.terreo, "ANX-001");
  const todas = [
    "equipamentos.ver",
    "equipamentos.editar",
    "equipamentos.etiquetas",
    "nao_conformidades.ver",
    "nao_conformidades.abrir",
    "nao_conformidades.tratar",
    "rondas.ver",
    "rondas.inspecionar",
    "rondas.aceitar_justificativa",
    "rondas.distribuir",
  ];
  const chefeDoAnexo = await pessoa(e.ator, todas, e.unidadeId, anexo.predio);
  const brigadista = await pessoa(
    e.ator,
    ["rondas.ver", "rondas.inspecionar"],
    e.unidadeId,
    e.predio,
  );
  return { ...e, anexo, doAnexo, chefeDoAnexo, brigadista };
}

describe("etiquetas", () => {
  it("imprime só o que alcança, marca e lista o que mudou de código", async () => {
    const c = await cenario();
    const tudo = await listarEtiquetas(c.ator);
    expect(tudo.impressao).toBe("teste");
    expect(tudo.total).toBe(3);
    expect(tudo.itens[0].svg).toContain("<svg");
    const dele = await listarEtiquetas(c.chefeDoAnexo, { ids: c.ids });
    expect(dele.total).toBe(0);
    expect((await listarEtiquetas(c.chefeDoAnexo)).itens).toMatchObject([
      { codigo: "ANX-001" },
    ]);

    // De outro prédio e de outra empresa: a mesma recusa.
    const outra = await empresa();
    for (const id of [c.ids[0], outra.ids[0]]) {
      await expect(
        async () =>
          await marcarEtiquetasImpressas(
            c.chefeDoAnexo,
            [{ id, codigo: "EXT-001" }],
            ip,
          ),
      ).rejects.toThrow("não está mais disponível");
    }
    await expect(
      async () => await listarEtiquetas(c.brigadista),
    ).rejects.toThrow("permissão");

    expect(
      await marcarEtiquetasImpressas(
        c.ator,
        [
          { id: c.ids[0], codigo: "EXT-001" },
          { id: c.ids[1], codigo: "EXT-002" },
        ],
        ip,
      ),
    ).toEqual({ marcadas: 2, retirados: [], codigoMudou: [] });
    // Um código que não é o do equipamento não marca nada.
    expect(
      await marcarEtiquetasImpressas(
        c.ator,
        [{ id: c.doAnexo, codigo: "FALSO-9" }],
        ip,
      ),
    ).toEqual({ marcadas: 0, retirados: [], codigoMudou: ["ANX-001"] });
    await comContexto(contextoDe(c.ator), (tx) =>
      tx
        .update(equipamento)
        .set({ etiquetaCodigo: "ANTIGO" })
        .where(eq(equipamento.id, c.ids[1])),
    );
    const demais = Array.from({ length: 202 }, () => randomUUID());
    expect(
      await listarEtiquetas(c.ator, { ids: [...demais, ...c.ids] }),
    ).toMatchObject({ passouDoTeto: true, total: 204, itens: [] });
    await expect(
      async () =>
        await marcarEtiquetasImpressas(
          c.ator,
          [{ id: c.ids[0], codigo: "com espaço" }],
          ip,
        ),
    ).rejects.toThrow("Recarregue a página");
    expect((await listarEtiquetas(c.ator)).total).toBe(1);
    expect(
      (await listarEtiquetas(c.ator, { mostrar: "codigo_antigo" })).itens,
    ).toMatchObject([{ codigo: "EXT-002", codigoImpresso: "ANTIGO" }]);
    const historico = await historicoDoEquipamento(c.ator, c.ids[0]);
    expect(historico?.eventos[0].acao).toBe("etiqueta_impressa");
  }, 60_000);

  it("a leitura responde uma coisa só para o que não é da pessoa", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    const outra = await empresa();
    const sede = await idDoQr(c.ator, c.ids[0]);
    const alheio = await idDoQr(outra.ator, outra.ids[0]);
    for (const codigo of [sede, alheio, "naoexistenaoexis", "torto"]) {
      expect(await leitura.lerNaRonda(c.chefeDoAnexo, rondaId, codigo)).toEqual(
        { resultado: "nao_encontrado" },
      );
      expect(
        await leitura.destinoDoEquipamento(c.chefeDoAnexo, codigo),
      ).toBeNull();
    }
    expect(await leitura.buscarPorCodigo(c.chefeDoAnexo, "ext-001")).toEqual({
      resultado: "nao_encontrado",
    });

    expect(await leitura.lerNaRonda(c.ator, rondaId, sede)).toMatchObject({
      resultado: "pendente",
      codigo: "EXT-001",
      verFicha: true,
    });
    expect(await leitura.buscarPorCodigo(c.ator, " ext-001 ")).toMatchObject({
      resultado: "pendente",
    });
    expect(await leitura.destinoDoEquipamento(c.ator, sede)).toBe(
      `/equipamentos/extintores/${c.ids[0]}?etiqueta=${sede}`,
    );
    // Quem só inspeciona vai direto à inspeção.
    expect(await leitura.destinoDoEquipamento(c.brigadista, sede)).toBe(
      `/rondas/${rondaId}/inspecionar/${c.ids[0]}?qr=${sede}`,
    );

    await salvarInspecao(
      c.brigadista,
      await pedido(c.brigadista, rondaId, c.ids[0]),
      ip,
    );
    expect(await leitura.lerNaRonda(c.ator, rondaId, sede)).toMatchObject({
      resultado: "ja_inspecionado",
      rondaId,
    });
    expect(await leitura.destinoDoEquipamento(c.brigadista, sede)).toBeNull();
    const soVer = await pessoa(
      c.ator,
      ["equipamentos.ver"],
      c.unidadeId,
      c.predio,
    );
    const lido = await leitura.lerNaRonda(soVer, rondaId, sede);
    expect(lido).toMatchObject({ resultado: "nao_inspeciona" });
    expect(lido).not.toHaveProperty("inspecaoId");
    expect(await leitura.situacaoNaRondaDoMes(soVer, c.ids[0])).toBeNull();
    // O pavimento passou a ser de quem inspecionou primeiro.
    const segundo = await idDoQr(c.ator, c.ids[1]);
    expect(await leitura.lerNaRonda(c.ator, rondaId, segundo)).toMatchObject({
      resultado: "de_outra_pessoa",
      pavimento: "Térreo",
    });
    expect(await leitura.temEtiquetaNaRonda(c.ator, rondaId)).toBe(false);
    await marcarEtiquetasImpressas(
      c.ator,
      [{ id: c.ids[1], codigo: "EXT-002" }],
      ip,
    );
    expect(await leitura.temEtiquetaNaRonda(c.ator, rondaId)).toBe(true);
  }, 60_000);
});

describe("rondas com etiqueta", () => {
  it("só conta como QR se o código lido é o do equipamento", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    const certo = await idDoQr(c.ator, c.ids[0]);
    const casos = [
      { equipamento: c.ids[0], codigoLido: certo },
      // O código de outro equipamento, e nenhum.
      { equipamento: c.ids[1], codigoLido: certo },
      { equipamento: c.doAnexo, codigoLido: undefined },
    ];
    for (const caso of casos) {
      await salvarInspecao(
        c.ator,
        {
          ...(await pedido(c.ator, rondaId, caso.equipamento)),
          aberta: "qr",
          codigoLido: caso.codigoLido,
        },
        ip,
      );
    }
    const gravadas = await comContexto(contextoDe(c.ator), (tx) =>
      tx.select().from(inspecao),
    );
    expect(
      casos.map(
        (caso) =>
          gravadas.find((i) => i.equipamentoId === caso.equipamento)?.aberta,
      ),
    ).toEqual(["qr", "lista", "lista"]);
  }, 60_000);

  it("etiqueta errada: uma aberta por equipamento, com foto", async () => {
    const c = await cenario();
    const avisar = async (ator: Ator) =>
      ncs.avisarEtiquetaErrada(
        ator,
        {
          equipamentoId: c.ids[0],
          fotoIds: [await tirarFoto(ator, c.ids[0])],
        },
        ip,
      );
    const primeira = await avisar(c.brigadista).catch((e) => e.message);
    expect(primeira).toContain("permissão");
    expect(await avisar(c.ator)).toMatchObject({ nova: true });
    expect(await avisar(c.ator)).toMatchObject({ nova: false });
    const lista = await consulta.listarNaoConformidades(c.ator);
    expect(lista.itens).toMatchObject([
      { titulo: "Etiqueta no equipamento errado", gravidade: "media" },
    ]);
    await expect(
      async () =>
        await ncs.avisarEtiquetaErrada(
          c.ator,
          { equipamentoId: c.ids[0], fotoIds: [] },
          ip,
        ),
    ).rejects.toThrow("Tire uma foto");

    // Não é item de checklist: a ficha, a conclusão e a reabertura valem.
    const { id } = lista.itens[0];
    const ficha = async () => {
      const f = await consulta.fichaDaNaoConformidade(c.ator, id);
      if (!f) throw new Error("sem ficha");
      return f;
    };
    await ncs.concluir(
      c.ator,
      {
        id,
        versao: (await ficha()).versao,
        conclusao: "engano",
        texto: "Estava certa",
      },
      ip,
    );
    await ncs.reabrir(
      c.ator,
      {
        id,
        versao: (await ficha()).versao,
        porque: "Continua trocada",
        prazo: hojeEmBrasilia(),
      },
      ip,
    );
    expect((await ficha()).situacao).not.toBe("concluida");
  }, 60_000);
});

/** O que a tela recebe vai ao navegador: estes ids ficam no servidor. */
function semIdsInternos(linha: object) {
  for (const chave of [
    "localId",
    "edificacaoAtualId",
    "porUsuarioId",
    "responsavelId",
  ]) {
    expect(Object.keys(linha)).not.toContain(chave);
  }
}

describe("o que a leitura responde, caso a caso", () => {
  it("manutenção, retirado, fora de ronda, outra ronda e a que fechou", async () => {
    const c = await cenario();
    const ler = async (id: string, rondaId: string) =>
      (await leitura.lerNaRonda(c.ator, rondaId, await idDoQr(c.ator, id)))
        .resultado;
    const situacao = (id: string, valor: "manutencao" | "retirado") =>
      comContexto(contextoDe(c.ator), (tx) =>
        tx
          .update(equipamento)
          .set({ situacao: valor })
          .where(eq(equipamento.id, id)),
      );
    // Sem programação: não há ronda.
    expect(await ler(c.ids[0], randomUUID())).toBe("fora_de_ronda");
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    // Uma ronda na tela que não é a do equipamento.
    expect(await ler(c.ids[0], randomUUID())).toBe("outra_ronda");
    // A do mês passado, do mesmo tipo.
    noDia(15, 1);
    try {
      expect(await ler(c.ids[0], rondaId)).toBe("ronda_fechou");
    } finally {
      noDia(15);
    }
    await situacao(c.ids[0], "manutencao");
    await situacao(c.ids[1], "retirado");
    const { id: atual } = await rondaDe(c.ator);
    expect(await ler(c.ids[0], atual)).toBe("manutencao");
    expect(await ler(c.ids[1], atual)).toBe("retirado");
  }, 90_000);

  it("justificada: esperando o chefe não é falta; aceita, não se inspeciona", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    const sede = await idDoQr(c.ator, c.ids[0]);
    await salvarInspecao(
      c.brigadista,
      await pedido(c.brigadista, rondaId, c.ids[0]),
      ip,
    );
    const justificativa = await semAcesso(c.brigadista, rondaId, c.ids[1]);
    const segundo = await idDoQr(c.ator, c.ids[1]);
    expect(
      await leitura.lerNaRonda(c.brigadista, rondaId, segundo),
    ).toMatchObject({ resultado: "pendente", justificado: true });
    // Sem nome próprio no vínculo, vale o nome da conta.
    await comContexto(contextoDe(c.ator), (tx) =>
      tx.execute(sql`update membro set nome = null
        where id = ${c.brigadista.membroId}`),
    );
    const dele = await leitura.lerNaRonda(c.ator, rondaId, segundo);
    expect(dele).toMatchObject({
      resultado: "de_outra_pessoa",
      justificado: true,
    });
    expect(dele.resultado === "de_outra_pessoa" && dele.pessoas).toEqual([
      expect.stringMatching(/\S/),
    ]);
    const p = await painel(c.brigadista);
    expect(p.comece.cartao).toBeNull();
    expect(p.seu?.rondas).toEqual([]);
    expect(p.seu?.esperando).toMatchObject([{ rondaId, quantos: 1 }]);

    await justificativas.responderJustificativa(
      c.ator,
      { id: justificativa, aceitar: true },
      ip,
    );
    expect(
      await leitura.lerNaRonda(c.brigadista, rondaId, segundo),
    ).toMatchObject({ resultado: "justificativa_aceita" });
    // Lida de dentro de outra ronda, continua resolvida.
    expect(
      await leitura.lerNaRonda(c.brigadista, randomUUID(), segundo),
    ).toMatchObject({ resultado: "justificativa_aceita", rondaId });
    expect(
      await leitura.destinoDoEquipamento(c.brigadista, segundo),
    ).toBeNull();
    expect(await leitura.destinoDoEquipamento(c.brigadista, sede)).toBeNull();
  }, 90_000);

  it("o endereço de hoje só para quem alcança o prédio de hoje", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    // No Anexo: uma falta de acesso e um item reprovado sem decisão.
    const outro = await cadastrar(c.ator, c.anexo.terreo, "ANX-002");
    await semAcesso(c.chefeDoAnexo, rondaId, c.doAnexo);
    const tela = await consulta.telaDeInspecao(c.ator, rondaId, outro);
    const comum = tela?.itens.find((i) => !i.critico)?.id ?? "";
    await salvarInspecao(
      c.ator,
      await pedido(c.ator, rondaId, outro, [comum]),
      ip,
    );
    const respostas = async (busca?: string) =>
      (await listarAlertas(c.chefeDoAnexo, { assunto: "respostas", busca }))
        .itens;
    expect((await respostas()).map((a) => a.endereco?.edificacao)).toEqual([
      "Anexo",
      "Anexo",
    ]);
    // Os dois vão para a Sede, que o chefe do Anexo não alcança.
    const movidos = await comContexto(contextoDe(c.ator), (tx) =>
      tx
        .select({ id: equipamento.id, versao: equipamento.versao })
        .from(equipamento)
        .where(inArray(equipamento.id, [c.doAnexo, outro])),
    );
    await moverEquipamentos(
      c.ator,
      { chave: randomUUID(), itens: movidos, localId: c.terreo },
      ip,
    );
    expect((await respostas()).map((a) => [a.linha, a.endereco])).toEqual([
      ["justificativa", null],
      ["problema", null],
    ]);
    expect(await respostas("sede")).toEqual([]);
    for (const linha of await respostas()) semIdsInternos(linha);
  }, 90_000);

  it("a ronda fechando só avisa quem tem o que fazer no prédio", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    noDia(0, 1); // último dia do mês
    try {
      expect((await painel(c.chefeDoAnexo)).comece.cartao).toMatchObject({
        situacao: "ronda_fechando",
        faltam: 1,
      });
      await salvarInspecao(
        c.chefeDoAnexo,
        await pedido(c.chefeDoAnexo, rondaId, c.doAnexo),
        ip,
      );
      // Ainda falta na Sede, onde o chefe do Anexo não age.
      expect((await painel(c.chefeDoAnexo)).comece.cartao?.situacao).not.toBe(
        "ronda_fechando",
      );
    } finally {
      noDia(15);
    }
  }, 90_000);

  it("recusada some de É seu quando o equipamento vai para a manutenção", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    const id = await semAcesso(c.brigadista, rondaId, c.ids[1]);
    await justificativas.responderJustificativa(
      c.ator,
      { id, aceitar: false, recado: "Pegue a chave na portaria." },
      ip,
    );
    expect((await painel(c.brigadista)).seu?.recusadas).toHaveLength(1);
    await comContexto(contextoDe(c.ator), (tx) =>
      tx
        .update(equipamento)
        .set({ situacao: "manutencao" })
        .where(eq(equipamento.id, c.ids[1])),
    );
    expect((await painel(c.brigadista)).seu?.recusadas).toEqual([]);
  }, 90_000);

  it("virou o mês sem ninguém abrir: a etiqueta leva à ronda nova", async () => {
    const c = await cenario();
    await programar(c);
    const { id: antiga } = await rondaDe(c.ator);
    const qr = await idDoQr(c.ator, c.ids[0]);
    noDia(15, 1);
    try {
      requisicao.gravados.set("brigada.volta", qr);
      const para = await destinoDepoisDeEntrar(c.brigadista.usuarioId);
      expect(para).toMatch(/^\/rondas\/.+\/inspecionar\//);
      expect(para).not.toContain(antiga);
    } finally {
      noDia(15);
      requisicao.gravados.clear();
    }
  }, 90_000);

  it("fila ocupada não impede de entrar", async () => {
    const c = await cenario();
    await programar(c);
    await rondaDe(c.ator);
    const qr = await idDoQr(c.ator, c.ids[0]);
    const entrarPelaEtiqueta = (pessoa: typeof c.ator) => {
      requisicao.gravados.set("brigada.volta", qr);
      return destinoDepoisDeEntrar(pessoa.usuarioId);
    };
    try {
      noDia(15, 1);
      let soltar = () => {};
      let travou = () => {};
      const naFrente = new Promise<void>((r) => {
        travou = r;
      });
      const ocupada = naFila(c.ator, async () => {
        travou();
        await new Promise<void>((r) => {
          soltar = r;
        });
      });
      await naFrente;
      try {
        // Cada uma responde antes dos 5 s que a fila faria esperar.
        const semPrender = async <T>(pedido: () => Promise<T>) => {
          const inicio = performance.now();
          const resposta = await pedido();
          expect(performance.now() - inicio).toBeLessThan(4_500);
          return resposta;
        };
        expect(await semPrender(() => entrarPelaEtiqueta(c.ator))).toContain(
          c.ids[0],
        );
        expect(await semPrender(() => entrarPelaEtiqueta(c.brigadista))).toBe(
          "/painel",
        );
        expect(
          await semPrender(() =>
            leitura.situacaoNaRondaDoMes(c.ator, c.ids[0]),
          ),
        ).toBeNull();
      } finally {
        soltar();
        await ocupada;
      }
    } finally {
      noDia(15);
      requisicao.gravados.clear();
    }
  }, 90_000);

  it("muitas leituras com o mês atrasado fazem uma só virada", async () => {
    const c = await cenario();
    await programar(c);
    await rondaDe(c.ator);
    noDia(15, 1);
    try {
      let soltar = () => {};
      let travou = () => {};
      const naFrente = new Promise<void>((r) => {
        travou = r;
      });
      const ocupada = naFila(c.ator, async () => {
        travou();
        await new Promise<void>((r) => {
          soltar = r;
        });
      });
      await naFrente;
      const pedidos = Array.from({ length: 8 }, () => porEmDia(c.ator));
      let naEspera = 0;
      try {
        await new Promise((resolver) => setTimeout(resolver, 1_000));
        // Quantas conexões esperam a fila DESTA empresa: os outros arquivos
        // de teste usam filas próprias ao mesmo tempo.
        const chave = `equipe:${c.ator.organizacaoId}`;
        const { rows } = await db.execute(sql`select count(*)::int as n
          from pg_locks
          where locktype = 'advisory' and not granted
            and ((classid::bigint << 32) | objid::bigint)
              = hashtextextended(${chave}, 0)`);
        naEspera = Number(rows[0].n);
      } finally {
        soltar();
        await ocupada;
      }
      await Promise.all(pedidos);
      expect(naEspera).toBe(1);
    } finally {
      noDia(15);
    }
  }, 90_000);

  it("três meses parados: não fecha dentro do login", async () => {
    const c = await cenario();
    await programar(c);
    await rondaDe(c.ator);
    const qr = await idDoQr(c.ator, c.ids[0]);
    const abertas = () =>
      comContexto(contextoDe(c.ator), (tx) =>
        tx
          .select({ mes: ronda.mes })
          .from(ronda)
          .where(isNull(ronda.fechadaEm)),
      );
    const antes = await abertas();
    expect(antes).toHaveLength(1);
    noDia(15, 4);
    try {
      requisicao.gravados.set("brigada.volta", qr);
      expect(await destinoDepoisDeEntrar(c.brigadista.usuarioId)).toBe(
        "/painel",
      );
      expect(await abertas()).toEqual(antes);
    } finally {
      noDia(15);
      requisicao.gravados.clear();
    }
  }, 90_000);

  it("há teto de avisos de etiqueta errada por pessoa", async () => {
    const c = await cenario();
    const avisar = async () =>
      ncs.avisarEtiquetaErrada(
        c.ator,
        {
          equipamentoId: c.ids[0],
          fotoIds: [await tirarFoto(c.ator, c.ids[0])],
        },
        ip,
      );
    for (let i = 0; i < 3; i++) await avisar();
    await expect(avisar()).rejects.toThrow("já foi avisado");

    // Só a fora do prazo ou a grave vira alerta.
    await comContexto(contextoDe(c.ator), (tx) =>
      tx.execute(sql`update nao_conformidade set gravidade = 'alta'`),
    );
    const { itens } = await listarAlertas(c.ator);
    for (const linha of itens) semIdsInternos(linha);
    expect(itens.find((a) => a.linha === "nc")).toMatchObject({
      temResponsavel: false,
    });
    // Um prazo vencido, para os destaques terem o que mostrar.
    await comContexto(contextoDe(c.ator), (tx) =>
      tx.execute(sql`update prazo set vence_em = '2020-01-01'
        where equipamento_id = ${c.ids[0]}`),
    );
    const { destaques } = await painel(c.ator);
    expect(destaques?.length).toBeGreaterThan(0);
    for (const linha of destaques ?? []) semIdsInternos(linha);
  }, 60_000);
});

describe("painel e alertas", () => {
  it("cada número abre uma lista do mesmo tamanho, no alcance de cada um", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    // Um vencido, um vencendo (no mesmo equipamento) e o resto sem data.
    await comContexto(contextoDe(c.ator), async (tx) => {
      await tx
        .update(prazo)
        .set({ venceEm: "2020-01-01" })
        .where(
          sql`${prazo.equipamentoId} = ${c.ids[0]} and ${prazo.tipo} = 'recarga'`,
        );
      await tx
        .update(prazo)
        .set({ venceEm: somarDias(hojeEmBrasilia(), 5) })
        .where(
          sql`${prazo.equipamentoId} = ${c.ids[0]} and ${prazo.tipo} = 'teste_hidrostatico'`,
        );
    });
    await salvarInspecao(
      c.ator,
      await pedido(c.ator, rondaId, c.ids[0], ["lacre"]),
      ip,
    );
    await semAcesso(c.brigadista, rondaId, c.ids[1]);

    for (const ator of [c.ator, c.chefeDoAnexo]) {
      const p = await painel(ator);
      expect(p.tipo).toBe("cuida");
      const lista = async (filtros: Parameters<typeof listarAlertas>[1]) =>
        (await listarAlertas(ator, filtros)).total;
      const de = { assunto: "prazos" };
      expect(p.atencao?.prazos).toEqual({
        vencidos: await lista({ ...de, quando: "passou" }),
        vencendo: await lista({ ...de, quando: "proximos" }),
        semData: await lista({ ...de, quando: "sem_data" }),
      });
      expect(
        (p.atencao?.espera.justificativas ?? 0) +
          (p.atencao?.espera.problemas ?? 0),
      ).toBe(await lista({ assunto: "respostas" }));
      // O mesmo número da lista de equipamentos.
      const { contagens } = await listarEquipamentos(ator, "extintor");
      expect(p.atencao?.prazos.vencidos).toBe(contagens.vencido);
      const nc = await consulta.listarNaoConformidades(ator);
      expect(p.atencao?.ncs).toEqual({
        foraDoPrazo: nc.numeros.vencidas,
        semResponsavel: nc.numeros.semResponsavel,
        abertas: nc.numeros.abertas + nc.numeros.emAtendimento,
      });
    }
    const dono = await painel(c.ator);
    for (const [resposta, quantos] of [
      ["justificativa", dono.atencao?.espera.justificativas],
      ["problema", dono.atencao?.espera.problemas],
    ] as const) {
      const lista = await listarAlertas(c.ator, {
        assunto: "respostas",
        resposta,
      });
      expect(lista.total).toBe(quantos);
    }
    expect(dono.atencao?.prazos).toMatchObject({ vencidos: 1, vencendo: 1 });
    expect(dono.atencao?.espera.justificativas).toBe(1);
    const anexo = await painel(c.chefeDoAnexo);
    expect(anexo.atencao?.prazos).toMatchObject({ vencidos: 0, vencendo: 0 });
    expect(anexo.atencao?.espera).toEqual({
      justificativas: 0,
      problemas: 0,
    });

    // Outra empresa não aparece em nada.
    const outra = await empresa();
    expect((await painel(outra.ator)).atencao?.prazos.vencidos).toBe(0);
    expect(
      (await painel(outra.ator, { unidadeId: c.unidadeId })).rondas,
    ).toEqual([]);
  }, 90_000);

  it("os problemas sem decisão são os mesmos das rondas", async () => {
    const c = await cenario();
    await programar(c);
    const { id: rondaId } = await rondaDe(c.ator);
    // Lacre é crítico e vira NC sozinho; os outros esperam decisão.
    const tela = await consulta.telaDeInspecao(c.ator, rondaId, c.ids[0]);
    const comuns = (tela?.itens ?? []).filter((i) => !i.critico).slice(0, 2);
    await salvarInspecao(
      c.ator,
      await pedido(
        c.ator,
        rondaId,
        c.ids[0],
        comuns.map((i) => i.id),
      ),
      ip,
    );
    const daRonda = async () =>
      (await consulta.esperandoVoce(c.ator, rondaId)).falhas
        .map((f) => f.itemId)
        .sort();
    const daEmpresa = async () =>
      (
        await comContexto(contextoDe(c.ator), (tx) =>
          problemasSemDecisao(tx, c.ator, {}, [rondaId]),
        )
      )
        .map((f) => f.itemId)
        .sort();
    expect(await daEmpresa()).toHaveLength(2);
    expect(await daEmpresa()).toEqual(await daRonda());

    const [primeira, segunda] = (await consulta.esperandoVoce(c.ator, rondaId))
      .falhas;
    await pendencias.dispensarFalha(c.ator, primeira, ip);
    expect(await daEmpresa()).toEqual([segunda.itemId]);
    expect(await daEmpresa()).toEqual(await daRonda());
    await pendencias.abrirDaInspecao(c.ator, segunda, ip);
    expect(await daEmpresa()).toEqual([]);
    expect(await daRonda()).toEqual([]);
  }, 60_000);

  it("o brigadista vê o dele e os pavimentos livres", async () => {
    const c = await cenario();
    await programar(c);
    const antes = await painel(c.brigadista);
    expect(antes.tipo).toBe("faz");
    expect(antes.comece.cartao).toMatchObject({
      situacao: "pavimentos_livres",
      pavimento: "Térreo",
      faltam: 2,
    });
    const { id: rondaId } = await rondaDe(c.ator);
    await salvarInspecao(
      c.brigadista,
      await pedido(c.brigadista, rondaId, c.ids[0]),
      ip,
    );
    const depois = await painel(c.brigadista);
    expect(depois.comece.cartao).toMatchObject({
      situacao: "meus_pavimentos",
      faltam: 1,
    });
    expect(depois.seu?.rondas).toEqual([]);
    expect(depois.livres).toEqual([]);
    expect(depois.atencao?.prazos).toEqual({
      vencidos: 0,
      vencendo: 0,
      semData: 0,
    });
  }, 60_000);

  it("o resumo conta o que a pessoa resolve, e nada para quem só consulta", async () => {
    const c = await cenario();
    await comContexto(contextoDe(c.ator), (tx) =>
      tx.update(prazo).set({ venceEm: "2020-01-01" }),
    );
    expect((await numerosDoResumo(c.ator)).prazosVencidos).toBe(3);
    expect((await numerosDoResumo(c.chefeDoAnexo)).prazosVencidos).toBe(1);
    const auditor = await pessoa(
      c.ator,
      ["equipamentos.ver", "rondas.ver"],
      c.unidadeId,
      c.predio,
    );
    expect(Object.values(await numerosDoResumo(auditor))).toEqual(
      Array(7).fill(0),
    );
  }, 60_000);

  it("no último dia a ronda que fecha vem primeiro; depois, o mês anterior", async () => {
    const c = await cenario();
    await programar(c);
    // Dia 0 do mês seguinte é o último deste.
    noDia(0, 1);
    try {
      const p = await painel(c.ator);
      expect(p.comece.cartao).toMatchObject({
        situacao: "ronda_fechando",
        dias: 0,
        faltam: 3,
      });
      noDia(5, 1);
      expect((await painel(c.ator)).mesAnterior).toMatchObject({
        faltaram: 3,
      });
    } finally {
      noDia(15);
    }
  }, 60_000);

  it("os passos valem pela empresa inteira", async () => {
    const c = await cenario();
    const antes = await passosDeComeco(c.brigadista);
    expect(antes).toEqual({
      estrutura: true,
      equipamentos: true,
      brigada: true,
      ronda: false,
      emUso: false,
    });
    const outra = await empresa();
    expect(await passosDeComeco(outra.ator)).toMatchObject({
      brigada: false,
    });
  }, 60_000);
});

describe("volume", () => {
  it("painel e alertas de uma empresa com 5 mil equipamentos", async () => {
    const e = await empresa();
    await criarLocais(
      e.ator,
      {
        edificacaoId: e.predio,
        paiId: null,
        tipo: "pavimento",
        nomes: Array.from({ length: 9 }, (_, n) => `${n + 1}º andar`),
      },
      ip,
    );
    const andares = await comContexto(e.ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, e.predio)),
    );
    for (let i = 0; i < 100; i++) {
      await adicionarEquipamentos(
        e.ator,
        {
          chave: randomUUID(),
          tipo: "extintor",
          quantidade: 50,
          codigo: `V${String(i).padStart(3, "0")}-001`,
          localId: andares[i % andares.length].id,
          atributos: { agente: "po_abc", carga: "6" },
        },
        ip,
      );
    }
    for (let n = 0; n < 99; n++) {
      const anexo = await novoPredio(e.ator, e.unidadeId, `Anexo ${n}`);
      await cadastrar(e.ator, anexo.terreo, `A${n}-001`);
    }
    await programar(e);
    const { id: rondaId } = await rondaDe(e.ator);
    await comContexto(contextoDe(e.ator), async (tx) => {
      // Metade inspecionada, uma em cada dez com um item reprovado.
      await tx.execute(sql`insert into inspecao (id, organizacao_id, ronda_id,
          equipamento_id, edificacao_id, pavimento_id, checklist_versao,
          respostas, nao_conformes, ator_usuario_id, comecou_em, aberta, resumo)
        select gen_random_uuid(), organizacao_id, ${rondaId}::uuid, id,
          edificacao_id, local_id, 1,
          case when n % 10 = 0
            then '[{"itemId":"lacre","resposta":"nao_conforme"}]'::jsonb
            else '[]'::jsonb end,
          case when n % 10 = 0 then 1 else 0 end,
          ${e.ator.usuarioId}, now(), 'lista', 'x'
          from (select *, row_number() over (order by id) as n
                  from equipamento) q
         where n <= 2500`);
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade, prazo,
          aberta_por)
        select organizacao_id, n, id, edificacao_id, 'Lacre rompido',
          case when n % 3 = 0 then 'alta' else 'media' end,
          current_date - (n % 7)::int, ${e.ator.usuarioId}
          from (select *, row_number() over (order by id) as n
                  from equipamento) q
         where n <= 800`);
    });
    const medir = async (nome: string, f: () => Promise<unknown>) => {
      const antes = performance.now();
      await f();
      const ms = Math.round(performance.now() - antes);
      console.log(`[volume] ${nome}: ${ms} ms`);
      expect(ms).toBeLessThan(6000);
    };
    await medir("painel", () => painel(e.ator));
    await medir("alertas", () => listarAlertas(e.ator));
    await medir("alertas com busca", () =>
      listarAlertas(e.ator, { busca: "andar" }),
    );
    await medir("etiquetas", () => listarEtiquetas(e.ator));
  }, 240_000);
});
