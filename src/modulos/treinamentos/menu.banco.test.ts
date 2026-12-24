import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import * as consulta from "./consulta";
import * as op from "./operacoes";
import { treinamento } from "./schema";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(c.id);
  return c.id;
}

/** Matriz com Sede e Anexo. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Treinos",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(usuarioId);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  const sede = await predio("Sede");
  const anexo = await predio("Anexo");
  const tipos = await consulta.tiposDeTreinamento(ator);
  return { ator, unidadeId: matriz.id, sede, anexo, tipo: tipos[0].id };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com um cargo próprio, num prédio ou na empresa inteira. */
async function pessoa(
  e: Empresa,
  nome: string,
  permissoes: string[] = [],
  predio?: string,
): Promise<Ator> {
  const { id: cargoId } = await criarCargo(
    e.ator,
    {
      nome: `Cargo ${randomUUID().slice(0, 8)}`,
      descricao: "",
      // Cargo sem permissão nenhuma não existe: uma que não mexe aqui.
      permissoes: permissoes.length > 0 ? permissoes : ["rondas.ver"],
    },
    ip,
  );
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: predio ? e.unidadeId : null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(usuarioId);
}

const turma = (
  e: Empresa,
  participantes: Ator[],
  instrutor?: Ator,
): Parameters<typeof op.criarTreinamento>[1] => ({
  chave: randomUUID(),
  tipoId: e.tipo,
  data: hoje,
  cargaHoraria: 4,
  instrutorId: instrutor?.membroId ?? null,
  instrutorNome: null,
  unidadeId: null,
  edificacaoId: null,
  participantes: participantes.map((p) => p.membroId),
});

const tem = consulta.temTreinamentosParaVer;

describe("há o que ver em treinamentos?", () => {
  it("permissão, lista ou instrutor; e só da própria empresa", async () => {
    const e = await empresa();
    const outra = await empresa();
    const nada = await pessoa(e, "Nada");
    const aluno = await pessoa(e, "Aluno");
    const instrutor = await pessoa(e, "Instrutor");
    const vejo = await pessoa(e, "Vejo", ["brigada.ver"], e.sede);
    const cuido = await pessoa(e, "Cuido", ["brigada.treinamentos"]);
    for (const p of [e.ator, vejo, cuido]) expect(await tem(p)).toBe(true);
    for (const p of [nada, aluno, instrutor]) expect(await tem(p)).toBe(false);

    const { id } = await op.criarTreinamento(
      e.ator,
      turma(e, [aluno], instrutor),
      ip,
    );
    expect(await tem(aluno)).toBe(true);
    expect(await tem(instrutor)).toBe(true);
    expect(await tem(nada)).toBe(false);
    // Cancelado continua na lista de quem está nele: o menu acompanha.
    await op.cancelarTreinamento(e.ator, { id }, ip);
    expect(await tem(instrutor)).toBe(true);
    // O mesmo membro perguntado na outra empresa não acha nada.
    expect(
      await tem({ ...aluno, organizacaoId: outra.ator.organizacaoId }),
    ).toBe(false);
  });

  it("roda em toda página: medida com 2.000 turmas e 40.000 presenças", async () => {
    const e = await empresa();
    const nada = await pessoa(e, "Sem nada");
    const alunos: Ator[] = [];
    for (let i = 0; i < 20; i++) alunos.push(await pessoa(e, `Aluno ${i}`));
    const org = e.ator.organizacaoId;
    await comContexto(contextoDe(e.ator), async (tx) => {
      await tx.execute(sql`insert into ${treinamento}
        (organizacao_id, tipo_id, data, carga_horaria, validade_meses, chave, envio)
        select ${org}, ${e.tipo}, ${hoje}::date - (n % 900)::int, 4, 12,
          gen_random_uuid(), 'x'
          from generate_series(1, 2000) n`);
      for (const p of alunos) {
        await tx.execute(sql`insert into participacao
          (organizacao_id, treinamento_id, membro_id)
          select ${org}, id, ${p.membroId} from treinamento`);
      }
    });
    await tem(nada);
    const tempos: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t = performance.now();
      expect(await tem(nada)).toBe(false);
      tempos.push(performance.now() - t);
    }
    tempos.sort((x, y) => x - y);
    console.log(
      `[menu] quem não tem nada (o pior caso): mediana ${tempos[10].toFixed(1)} ms, maior ${tempos[19].toFixed(1)} ms`,
    );
    expect(tempos[10]).toBeLessThan(200);
  }, 120_000);
});
