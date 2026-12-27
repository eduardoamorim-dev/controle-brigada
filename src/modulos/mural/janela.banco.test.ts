import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { auditoria } from "@/modulos/auditoria/schema";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { abrirAviso, marcarComoLido } from "./acoes";
import * as op from "./operacoes";
import { leituraDeAviso } from "./schema";

const revalidadas = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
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

const CAMPOS = [
  "id",
  "versao",
  "titulo",
  "texto",
  "prioridade",
  "valeDe",
  "valeAte",
  "lugar",
  "situacao",
  "publicadoPor",
  "mudouDepoisDeLido",
  "leituras",
  "leiturasAntesDaEdicao",
  "quemLeu",
  "quemLeuAntesDaEdicao",
  "pode",
];

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
  requisicao.cookie = "";
}, 60_000);

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(c.id);
  return c;
}

async function empresa() {
  const dono = await conta();
  await criarOrganizacao({
    usuarioId: dono.id,
    nomeDaEmpresa: "Janela",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(dono.id);
  if (!contexto) throw new Error("sem contexto");
  const { ator } = contexto;
  const [{ id: unidadeId }] = await estruturaDaEmpresa(ator);
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  return {
    ator,
    cookie: dono.cookie,
    unidadeId,
    sede: await predio("Sede"),
    anexo: await predio("Anexo"),
  };
}

const publicar = async (ator: Ator, edificacaoId: string) =>
  (
    await op.criarAviso(
      ator,
      {
        chave: randomUUID(),
        titulo: "Simulado",
        texto: "Sexta, 10h.",
        prioridade: "normal",
        valeDe: hoje,
        edificacaoId,
      },
      ip,
    )
  ).id;

const como = (cookie: string) => {
  requisicao.cookie = cookie;
  requisicao.ip = ip;
};

describe("abrir o aviso na janela", () => {
  let e: Awaited<ReturnType<typeof empresa>>;
  let leitor = "";
  let naSede = "";
  let noAnexo = "";
  let deOutra = "";

  beforeAll(async () => {
    e = await empresa();
    const { id: cargoId } = await criarCargo(
      e.ator,
      { nome: "Leitor", descricao: "", permissoes: ["equipamentos.ver"] },
      ip,
    );
    const pessoa = await conta();
    const { organizacaoId } = e.ator;
    await comContexto(contextoDe(e.ator), async (tx) => {
      const [m] = await tx
        .insert(membro)
        .values({ organizacaoId, usuarioId: pessoa.id })
        .returning();
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: e.unidadeId,
        edificacaoId: e.sede,
      });
    });
    leitor = pessoa.cookie;
    naSede = await publicar(e.ator, e.sede);
    noAnexo = await publicar(e.ator, e.anexo);
    const outra = await empresa();
    deOutra = await publicar(outra.ator, outra.sede);
  }, 60_000);

  const gravado = () =>
    comContexto(contextoDe(e.ator), async (tx) => [
      await tx.$count(leituraDeAviso),
      await tx.$count(auditoria),
    ]);

  it("quem cuida recebe o lugar em id e as opções do passo Editar", async () => {
    como(e.cookie);
    const aberto = await abrirAviso(naSede);
    expect(Object.keys(aberto?.aviso ?? {}).sort()).toEqual(
      [...CAMPOS, "unidadeId", "edificacaoId"].sort(),
    );
    expect(aberto?.aviso).toMatchObject({
      id: naSede,
      edificacaoId: e.sede,
      lugar: "Sede",
    });
    expect(aberto?.edicao?.hoje).toBe(hoje);
    expect(aberto?.edicao?.opcoes.empresaInteira).toBe(true);
  });

  it("quem só lê não recebe id de lugar, nomes nem opções", async () => {
    como(leitor);
    const aberto = await abrirAviso(naSede);
    expect(Object.keys(aberto?.aviso ?? {}).sort()).toEqual([...CAMPOS].sort());
    expect(aberto?.edicao).toBeNull();
    expect(aberto?.aviso).toMatchObject({
      leituras: null,
      quemLeu: null,
      pode: { editar: false, arquivar: false, marcarComoLido: true },
    });
  });

  it("torto, inexistente, de outra empresa e fora do alcance: null", async () => {
    como(leitor);
    // O endereço é público: pode chegar qualquer coisa, não só texto.
    const tortos = ["torto", null, 7, {}, [naSede]] as unknown as string[];
    for (const id of [...tortos, randomUUID(), deOutra, noAnexo]) {
      expect(await abrirAviso(id)).toBeNull();
    }
    como(e.cookie);
    expect(await abrirAviso(deOutra)).toBeNull();
  });

  it("não grava leitura nem auditoria, e não revalida", async () => {
    como(leitor);
    const antes = await gravado();
    revalidadas.length = 0;
    await abrirAviso(naSede);
    await abrirAviso(naSede);
    expect(await gravado()).toEqual(antes);
    expect(revalidadas).toEqual([]);
  });

  // Por último: esta grava uma leitura.
  it("de quem leu vão só o nome e a hora", async () => {
    como(leitor);
    const lido = await abrirAviso(naSede);
    await marcarComoLido({ id: naSede, versao: lido?.aviso.versao ?? 0 });
    como(e.cookie);
    const [quem] = (await abrirAviso(naSede))?.aviso.quemLeu ?? [];
    expect(Object.keys(quem ?? {}).sort()).toEqual(["lidoEm", "nome"]);
  });
});
