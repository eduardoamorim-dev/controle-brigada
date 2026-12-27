import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { listaParaATela } from "@/app/(app)/nao-conformidades/para-a-tela";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { listarAlertas } from "@/modulos/alertas/consulta";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { painel } from "@/modulos/painel/consulta";
import {
  concluirNaoConformidade,
  definirResponsavel,
  mudarGravidade,
  mudarPrazo,
  reabrirNaoConformidade,
  registrarAndamento,
} from "./acoes";
import {
  esperandoVoce,
  fichaDaNaoConformidade,
  listarNaoConformidades,
} from "./consulta";

vi.mock("server-only", () => ({}));
// `io` é o que a leitura da sessão espera antes de ir ao banco: fora do
// Next resolve na hora.
const revalidadas = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", () => ({
  revalidatePath: (pagina: string) => {
    revalidadas.push(pagina);
  },
  io: async () => {},
}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

/** Uma empresa com dois prédios, um extintor em cada um. */
async function empresa() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Lista",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(conta.id);
  const [matriz] = await estruturaDaEmpresa(ator);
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
    return { id, equipamentoId: ids[0] };
  };
  return {
    ator,
    cookie: conta.cookie,
    unidadeId: matriz.id,
    sede: await predio("Sede", "EXT-001"),
    anexo: await predio("Anexo", "EXT-002"),
  };
}

type Nc = {
  numero: number;
  situacao?: "aberta" | "em_atendimento" | "concluida";
  prazo?: string;
  gravidade?: "alta" | "media" | "baixa";
  responsavelId?: string;
  concluidaEm?: string;
};

async function semear(
  ator: Ator,
  onde: { id: string; equipamentoId: string },
  lista: Nc[],
) {
  await comContexto(ator, async (tx) => {
    for (const n of lista) {
      const situacao = n.situacao ?? "aberta";
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade,
          aberta_por, situacao, prazo, responsavel_id, concluida_em)
        values (${ator.organizacaoId}, ${n.numero}, ${onde.equipamentoId},
          ${onde.id}, ${`Problema ${n.numero}`}, ${n.gravidade ?? "media"},
          ${ator.usuarioId}, ${situacao}, ${n.prazo ?? null},
          ${n.responsavelId ?? null},
          ${situacao === "concluida" ? (n.concluidaEm ?? "2026-01-01") : null})`);
    }
  });
}

type Cargo = { permissoes: string[]; edificacaoId: string };

async function soDaSede(e: Awaited<ReturnType<typeof empresa>>) {
  return pessoaCom(e, [
    { permissoes: ["nao_conformidades.ver"], edificacaoId: e.sede.id },
  ]);
}

/** Alguém da empresa com um cargo em cada prédio pedido. */
async function pessoaCom(
  e: Awaited<ReturnType<typeof empresa>>,
  cargos: Cargo[],
) {
  const criados: { cargoId: string; edificacaoId: string }[] = [];
  for (const { permissoes, edificacaoId } of cargos) {
    const { id: cargoId } = await criarCargo(
      e.ator,
      {
        nome: `Cargo ${randomUUID().slice(0, 8)}`,
        descricao: "",
        permissoes,
      },
      ip,
    );
    criados.push({ cargoId, edificacaoId });
  }
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx.insert(atribuicaoCargo).values(
      criados.map((c) => ({
        organizacaoId,
        membroId: m.id,
        unidadeId: e.unidadeId,
        ...c,
      })),
    );
  });
  return { ator: await atorDe(conta.id), cookie: conta.cookie };
}

const numeros = (r: { itens: { numero: number }[] }) =>
  r.itens.map((i) => i.numero);

describe("lista de não-conformidades agrupada", () => {
  it("separa por situação e conta só o que a pessoa alcança", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [
      { numero: 1, situacao: "em_atendimento", prazo: "2020-01-01" },
      { numero: 2, prazo: "2099-01-01" },
      { numero: 3, gravidade: "alta" },
      { numero: 4, prazo: "2020-01-01", gravidade: "baixa" },
      { numero: 5, situacao: "concluida" },
    ]);
    await semear(e.ator, e.anexo, [
      { numero: 6 },
      { numero: 7, situacao: "concluida" },
    ]);

    // A ordem de sempre não mudou: atrasadas primeiro, e as sem prazo depois
    // das que têm um.
    expect(numeros(await listarNaoConformidades(e.ator))).toEqual([
      1, 4, 2, 3, 6,
    ]);
    const agrupada = await listarNaoConformidades(e.ator, {
      porSituacao: true,
    });
    expect(numeros(agrupada)).toEqual([4, 3, 2, 6, 1]);
    expect(agrupada.grupos).toEqual({
      aberta: 4,
      em_atendimento: 1,
      concluida: 0,
    });
    expect(agrupada.total).toBe(5);
    expect(agrupada.numeros).toMatchObject({
      abertas: 4,
      emAtendimento: 1,
      vencidas: 2,
      concluidas: 2,
    });

    const concluidas = await listarNaoConformidades(e.ator, {
      situacao: "concluida",
    });
    expect(concluidas.total).toBe(2);
    // O total e os grupos são do filtro; os números do alto, não.
    const daBusca = await listarNaoConformidades(e.ator, { busca: "ext-002" });
    expect(daBusca.total).toBe(1);
    expect(daBusca.numeros).toEqual(agrupada.numeros);

    const { ator: zelador } = await soDaSede(e);
    const dele = await listarNaoConformidades(zelador, { porSituacao: true });
    expect(dele.total).toBe(4);
    expect(dele.numeros).toMatchObject({ abertas: 3, concluidas: 1 });
    for (const filtros of [
      { busca: "ext-002" },
      { edificacaoId: e.anexo.id },
    ]) {
      const r = await listarNaoConformidades(zelador, filtros);
      expect([r.total, r.itens.length]).toEqual([0, 0]);
    }
  });

  it("a grave sem prazo só perde para as vencidas", async () => {
    const e = await empresa();
    const hoje = hojeEmBrasilia();
    // O prazo vazio só existe em dado antigo ou importado: vai direto no banco.
    await semear(e.ator, e.sede, [
      { numero: 1, gravidade: "baixa" },
      { numero: 2, gravidade: "media" },
      { numero: 3, prazo: "2099-01-01", gravidade: "alta" },
      { numero: 4, prazo: hoje, gravidade: "baixa" },
      { numero: 5, gravidade: "alta" },
      { numero: 6, prazo: "2020-01-01", gravidade: "baixa" },
      { numero: 7, prazo: "2019-01-01", gravidade: "baixa" },
      { numero: 8, prazo: "2099-01-01", gravidade: "media" },
      { numero: 9, gravidade: "alta" },
      { numero: 10, prazo: "2099-01-01", gravidade: "alta" },
      { numero: 11, situacao: "em_atendimento", prazo: "2099-01-01" },
      { numero: 12, situacao: "em_atendimento", gravidade: "alta" },
    ]);
    const r = await listarNaoConformidades(e.ator, { porSituacao: true });
    expect(numeros(r)).toEqual([7, 6, 5, 9, 4, 3, 10, 8, 2, 1, 12, 11]);
  });

  it("nas concluídas, a mais recente primeiro e a data em cada uma", async () => {
    const e = await empresa();
    const feita = (numero: number, concluidaEm: string, prazo: string) => ({
      numero,
      situacao: "concluida" as const,
      concluidaEm,
      prazo,
    });
    await semear(e.ator, e.sede, [
      feita(1, "2026-03-01T12:00:00Z", "2020-01-01"),
      feita(2, "2026-05-01T12:00:00Z", "2099-01-01"),
      feita(3, "2026-04-01T12:00:00Z", "2021-01-01"),
      { numero: 4 },
    ]);
    const r = await listarNaoConformidades(e.ator, {
      situacao: "concluida",
      porSituacao: true,
    });
    expect(numeros(r)).toEqual([2, 3, 1]);
    expect(r.itens[0].concluidaEm).toEqual(new Date("2026-05-01T12:00:00Z"));
    const abertas = await listarNaoConformidades(e.ator);
    expect(abertas.itens.map((i) => i.concluidaEm)).toEqual([null]);
  });

  it("id torto no filtro é ignorado, e não vira falha do banco", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [{ numero: 1 }]);
    // 36 caracteres que o banco não lê como id.
    const torto = "-".repeat(36);
    const lugar = { unidadeId: torto, edificacaoId: torto };

    const r = await listarNaoConformidades(e.ator, {
      ...lugar,
      responsavelId: torto,
    });
    expect(numeros(r)).toEqual([1]);
    expect((await listarAlertas(e.ator, lugar)).total).toBeGreaterThan(0);
    expect((await painel(e.ator, lugar)).atencao?.ncs).toMatchObject({
      abertas: 1,
    });
    expect(await esperandoVoce(e.ator, torto)).toEqual({
      justificativas: [],
      falhas: [],
    });
  });

  it("na lista que vai à tela, o id do responsável não sai", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [
      { numero: 1, responsavelId: e.ator.membroId },
      { numero: 2 },
    ]);
    await semear(e.ator, e.anexo, [{ numero: 3 }]);
    const { ator: zelador } = await soDaSede(e);

    // O que vem do navegador pode vir torto.
    const lida = await listarNaoConformidades(zelador, {
      busca: "problema\u0000",
      porSituacao: true,
      pagina: Number.NaN,
    });
    // A leitura do servidor traz o id; quem o tira é a tela, antes de mandar.
    const r = listaParaATela(lida);
    expect(numeros(r)).toEqual([1, 2]);
    expect(r.itens.map((i) => i.temResponsavel)).toEqual([true, false]);
    expect(r.itens.some((i) => "responsavelId" in i)).toBe(false);
    expect((await listarNaoConformidades(zelador)).total).toBe(2);
  });
});

describe("a tela de não-conformidades no molde novo", () => {
  async function semeada() {
    const e = await empresa();
    const eu = e.ator.membroId;
    await semear(e.ator, e.sede, [
      {
        numero: 1,
        situacao: "em_atendimento",
        prazo: "2020-01-01",
        responsavelId: eu,
      },
      { numero: 2, prazo: "2099-01-01" },
      { numero: 3, gravidade: "alta" },
      { numero: 4, prazo: "2020-01-01", gravidade: "baixa" },
      {
        numero: 5,
        situacao: "concluida",
        prazo: "2020-01-01",
        responsavelId: eu,
      },
    ]);
    await semear(e.ator, e.anexo, [
      { numero: 6 },
      { numero: 7, situacao: "concluida" },
    ]);
    return e;
  }
  const abas = (aberta: number, em_atendimento: number, concluida: number) => ({
    aberta,
    em_atendimento,
    concluida,
  });

  it("cada aba conta com os outros filtros, e não muda ao trocar de aba", async () => {
    const e = await semeada();
    const { id: vaziaId } = await criarUnidade(e.ator, "Filial", ip);
    for (const [filtros, esperado] of [
      [{}, abas(4, 1, 2)],
      [{ tipo: "extintor" }, abas(4, 1, 2)],
      [{ tipo: "hidrante" }, abas(0, 0, 0)],
      [{ unidadeId: e.unidadeId }, abas(4, 1, 2)],
      [{ unidadeId: vaziaId }, abas(0, 0, 0)],
      [{ gravidade: "alta" }, abas(1, 0, 0)],
      [{ busca: "ext-002" }, abas(1, 0, 1)],
      [{ edificacaoId: e.sede.id }, abas(3, 1, 1)],
      [{ vencidas: true }, abas(1, 1, 1)],
      [{ semResponsavel: true }, abas(4, 0, 1)],
      [{ minhas: true }, abas(0, 1, 1)],
      [{ responsavelId: e.ator.membroId }, abas(0, 1, 1)],
    ] as const) {
      const onde = JSON.stringify(filtros);
      for (const situacao of [
        undefined,
        "aberta",
        "em_atendimento",
        "concluida",
      ] as const) {
        const r = await listarNaoConformidades(e.ator, {
          ...filtros,
          situacao,
        });
        expect(r.abas, `${onde} ${situacao}`).toEqual(esperado);
        // O número da aba é o que a lista mostra ao abri-la.
        expect(r.total, `${onde} ${situacao}`).toBe(
          situacao
            ? esperado[situacao]
            : esperado.aberta + esperado.em_atendimento,
        );
        expect(r.itens.length, `${onde} ${situacao}`).toBe(r.total);
      }
    }
    // Quem só alcança a Sede não conta o Anexo, nem perguntando por ele.
    const { ator: zelador } = await soDaSede(e);
    expect((await listarNaoConformidades(zelador)).abas).toEqual(abas(3, 1, 1));
    for (const filtros of [
      { busca: "ext-002" },
      { edificacaoId: e.anexo.id },
    ]) {
      expect((await listarNaoConformidades(zelador, filtros)).abas).toEqual(
        abas(0, 0, 0),
      );
    }
  });

  it("veNomes só para quem vê nomes onde vê não-conformidades", async () => {
    const e = await empresa();
    // Sem nada aberto nem responsável definido: o sinal não depende disso.
    expect((await listarNaoConformidades(e.ator)).veNomes).toBe(true);
    const { ator: semNomes } = await soDaSede(e);
    expect((await listarNaoConformidades(semNomes)).veNomes).toBe(false);
    const ver = {
      permissoes: ["nao_conformidades.ver"],
      edificacaoId: e.sede.id,
    };
    for (const [edificacaoId, esperado] of [
      [e.sede.id, true],
      // Vê nomes num prédio em que não vê não-conformidades.
      [e.anexo.id, false],
    ] as const) {
      const { ator } = await pessoaCom(e, [
        ver,
        { permissoes: ["brigada.ver"], edificacaoId },
      ]);
      expect((await listarNaoConformidades(ator)).veNomes).toBe(esperado);
    }
  });

  it("o filtro por responsável não conta de quem é onde não se vê nomes", async () => {
    const e = await empresa();
    const eu = e.ator.membroId;
    await semear(e.ator, e.sede, [{ numero: 1, responsavelId: eu }]);
    await semear(e.ator, e.anexo, [{ numero: 2, responsavelId: eu }]);
    // Vê não-conformidades nos dois prédios e nomes só na Sede.
    const ver = ["nao_conformidades.ver"];
    const { ator } = await pessoaCom(e, [
      { permissoes: [...ver, "brigada.ver"], edificacaoId: e.sede.id },
      { permissoes: ver, edificacaoId: e.anexo.id },
    ]);
    const dele = await listarNaoConformidades(ator, { responsavelId: eu });
    expect(numeros(dele)).toEqual([1]);
    expect(dele.abas).toEqual(abas(1, 0, 0));
    const noAnexo = await listarNaoConformidades(ator, {
      responsavelId: eu,
      edificacaoId: e.anexo.id,
    });
    expect([noAnexo.total, noAnexo.itens.length]).toEqual([0, 0]);
    expect(noAnexo.abas).toEqual(abas(0, 0, 0));
    // Sem o filtro, as duas; e quem vê nomes nos dois acha as duas.
    expect((await listarNaoConformidades(ator)).total).toBe(2);
    expect(
      (await listarNaoConformidades(e.ator, { responsavelId: eu })).total,
    ).toBe(2);

    // Filtrar por si mesmo é o "comigo": vale onde a pessoa nem vê nomes.
    const semNomes = await pessoaCom(e, [
      { permissoes: ver, edificacaoId: e.anexo.id },
    ]);
    await semear(e.ator, e.anexo, [
      { numero: 3, responsavelId: semNomes.ator.membroId },
    ]);
    for (const responsavelId of [
      semNomes.ator.membroId,
      semNomes.ator.membroId.toUpperCase(),
    ]) {
      expect(
        numeros(await listarNaoConformidades(semNomes.ator, { responsavelId })),
      ).toEqual([3]);
    }
    expect(
      (await listarNaoConformidades(semNomes.ator, { responsavelId: eu }))
        .total,
    ).toBe(0);
  });

  it("a ficha abre concluída e de equipamento retirado, e só no alcance", async () => {
    const e = await semeada();
    const idDe = async (numero: number) => {
      const r = await listarNaoConformidades(e.ator, {
        situacao: "concluida",
      });
      const achada = r.itens.find((i) => i.numero === numero);
      if (!achada) throw new Error(`sem a nº ${numero}`);
      return achada.id;
    };
    const daSede = await idDe(5);
    const doAnexo = await idDe(7);
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`update equipamento set situacao = 'retirado'
        where id = ${e.sede.equipamentoId}`),
    );
    expect(await fichaDaNaoConformidade(e.ator, daSede)).toMatchObject({
      situacao: "concluida",
      versao: expect.any(Number),
      equipamento: { retirado: true },
      podeTratar: true,
      podeContar: true,
      podeReabrir: true,
      responsaveis: expect.any(Array),
    });
    const { ator: zelador } = await soDaSede(e);
    expect(await fichaDaNaoConformidade(zelador, daSede)).not.toBeNull();
    expect(await fichaDaNaoConformidade(zelador, doAnexo)).toBeNull();
  });

  it("as seis ações atualizam a lista e a ronda", async () => {
    const e = await empresa();
    await semear(e.ator, e.sede, [{ numero: 1 }]);
    const [{ id }] = (await listarNaoConformidades(e.ator)).itens;
    const alvo = async () => {
      const ficha = await fichaDaNaoConformidade(e.ator, id);
      if (!ficha) throw new Error("sem a ficha");
      return { id, versao: ficha.versao };
    };
    const acoes = {
      definirResponsavel: async () =>
        definirResponsavel({
          ...(await alvo()),
          responsavelId: e.ator.membroId,
          prazo: "2099-01-01",
        }),
      registrarAndamento: async () =>
        registrarAndamento({ ...(await alvo()), texto: "Peça pedida" }),
      mudarGravidade: async () =>
        mudarGravidade({
          ...(await alvo()),
          gravidade: "alta",
          porque: "Rota de fuga",
        }),
      mudarPrazo: async () =>
        mudarPrazo({
          ...(await alvo()),
          prazo: "2099-02-01",
          porque: "Peça atrasou",
        }),
      concluirNaoConformidade: async () =>
        concluirNaoConformidade({
          ...(await alvo()),
          // Aberta por engano: conclui sem foto.
          conclusao: "engano",
          texto: "Era outro extintor",
        }),
      reabrirNaoConformidade: async () =>
        reabrirNaoConformidade({
          ...(await alvo()),
          porque: "Continua igual",
          prazo: "2099-03-01",
        }),
    };
    requisicao.cookie = e.cookie;
    for (const [nome, agirAgora] of Object.entries(acoes)) {
      revalidadas.length = 0;
      const resposta = await agirAgora();
      expect([nome, resposta.erro]).toEqual([nome, undefined]);
      expect([nome, revalidadas]).toEqual([
        nome,
        ["/nao-conformidades", "/rondas"],
      ]);
    }
    requisicao.cookie = "";
  });
});
