import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { user } from "@/modulos/identidade/schema";
import { podeConceder } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  cargo,
  cargoPermissao,
  edificacao,
  membro,
  organizacao,
  permissaoAvulsa,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  alcanceDaEdificacao,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { comContexto, db } from "./cliente";
import { apagarUsuarios, emailAleatorio } from "./teste/dados";

vi.mock("server-only", () => ({}));

// Duas empresas, A e B. A mesma pessoa (dona de A) também é membro de B.
const dona = randomUUID();
const outra = randomUUID();
let a: { usuarioId: string; organizacaoId: string };
let b: { usuarioId: string; organizacaoId: string };
let daA: Awaited<ReturnType<typeof pecas>>;
let daB: typeof daA;

async function pecas(contexto: typeof a) {
  return comContexto(contexto, async (tx) => {
    const organizacaoId = contexto.organizacaoId;
    const [u] = await tx.select().from(unidade);
    const [u2] = await tx
      .insert(unidade)
      .values({ organizacaoId, nome: "Filial" })
      .returning();
    const [e2] = await tx
      .insert(edificacao)
      .values({ organizacaoId, unidadeId: u2.id, nome: "Galpão" })
      .returning();
    const [c] = await tx.select().from(cargo).limit(1);
    const [m] = await tx.select().from(membro).limit(1);
    return {
      unidade: u.id,
      outraUnidade: u2.id,
      edificacaoDaOutra: e2.id,
      cargo: c.id,
      membro: m.id,
    };
  });
}

beforeAll(async () => {
  for (const id of [dona, outra]) {
    await db
      .insert(user)
      .values({ id, name: "Teste", email: emailAleatorio() });
  }
  const criar = async (usuarioId: string, nome: string) => {
    const criada = await criarOrganizacao({
      usuarioId,
      nomeDaEmpresa: nome,
      nomeDaUnidade: "Matriz",
      ip: "127.0.0.1",
    });
    if (!criada) throw new Error("não criou");
    return { usuarioId, organizacaoId: criada.organizacaoId };
  };
  a = await criar(dona, "A");
  b = await criar(outra, "B");
  await comContexto(b, (tx) =>
    tx
      .insert(membro)
      .values({ organizacaoId: b.organizacaoId, usuarioId: dona }),
  );
  daA = await pecas(a);
  daB = await pecas(b);
});

afterAll(async () => {
  await apagarUsuarios([dona, outra]);
});

describe("isolamento entre empresas", () => {
  it("dentro da empresa A não aparece vínculo nem nome de outra", async () => {
    await comContexto(a, async (tx) => {
      const membros = await tx.select().from(membro);
      const empresas = await tx.select().from(organizacao);
      expect(membros.map((m) => m.organizacaoId)).toEqual([a.organizacaoId]);
      expect(empresas.map((o) => o.id)).toEqual([a.organizacaoId]);
    });
  });

  it("sem empresa no contexto, a pessoa vê os próprios vínculos", async () => {
    await comContexto({ usuarioId: dona }, async (tx) => {
      expect(await tx.select().from(membro)).toHaveLength(2);
      expect(await tx.select().from(organizacao)).toHaveLength(2);
      expect(await tx.select().from(unidade)).toHaveLength(0);
    });
  });

  it("A não lê nem altera dado de B", async () => {
    await comContexto(a, async (tx) => {
      expect(
        await tx.select().from(unidade).where(eq(unidade.id, daB.unidade)),
      ).toHaveLength(0);
      const alteradas = await tx
        .update(cargo)
        .set({ nome: "invadido" })
        .where(eq(cargo.id, daB.cargo))
        .returning();
      expect(alteradas).toHaveLength(0);
    });
  });

  // Confere o motivo: qualquer outro erro faria o teste passar à toa.
  const recusa = (
    restricao: string,
    operacao: Parameters<typeof comContexto>[1],
    codigo = "23503",
  ) =>
    expect(comContexto(a, operacao)).rejects.toMatchObject({
      code: codigo,
      constraint: restricao,
    });

  it("o banco recusa referência a registro de outra empresa", async () => {
    const organizacaoId = a.organizacaoId;
    await recusa("edificacao_unidade_fk", (tx) =>
      tx
        .insert(edificacao)
        .values({ organizacaoId, unidadeId: daB.unidade, nome: "x" }),
    );
    await recusa("cargo_permissao_cargo_fk", (tx) =>
      tx
        .insert(cargoPermissao)
        .values({ organizacaoId, cargoId: daB.cargo, permissao: "x.y" }),
    );
    const atribuicoes = [
      ["atribuicao_cargo_cargo_fk", { cargoId: daB.cargo }],
      ["atribuicao_cargo_membro_fk", { membroId: daB.membro }],
      ["atribuicao_cargo_unidade_fk", { unidadeId: daB.unidade }],
    ] as const;
    for (const [restricao, troca] of atribuicoes) {
      await recusa(restricao, (tx) =>
        tx.insert(atribuicaoCargo).values({
          organizacaoId,
          membroId: daA.membro,
          cargoId: daA.cargo,
          ...troca,
        }),
      );
    }
    const avulsas = [
      ["permissao_avulsa_membro_fk", { membroId: daB.membro }],
      ["permissao_avulsa_unidade_fk", { unidadeId: daB.unidade }],
    ] as const;
    for (const [restricao, troca] of avulsas) {
      await recusa(restricao, (tx) =>
        tx.insert(permissaoAvulsa).values({
          organizacaoId,
          membroId: daA.membro,
          permissao: "rondas.ver",
          ...troca,
        }),
      );
    }
  });

  it("o banco recusa edificação fora da unidade ou sem unidade", async () => {
    const organizacaoId = a.organizacaoId;
    const foraDaUnidade = {
      unidadeId: daA.unidade,
      edificacaoId: daA.edificacaoDaOutra,
    };
    const semUnidade = {
      unidadeId: null,
      edificacaoId: daA.edificacaoDaOutra,
    };
    const deOutraEmpresa = {
      unidadeId: daA.unidade,
      edificacaoId: daB.edificacaoDaOutra,
    };
    const casos = [
      { alcance: deOutraEmpresa, sufixo: "edificacao_fk", codigo: "23503" },
      { alcance: foraDaUnidade, sufixo: "edificacao_fk", codigo: "23503" },
      { alcance: semUnidade, sufixo: "alcance_ck", codigo: "23514" },
    ];
    for (const { alcance, sufixo, codigo } of casos) {
      await recusa(
        `permissao_avulsa_${sufixo}`,
        (tx) =>
          tx.insert(permissaoAvulsa).values({
            organizacaoId,
            membroId: daA.membro,
            permissao: "rondas.ver",
            ...alcance,
          }),
        codigo,
      );
      await recusa(
        `atribuicao_cargo_${sufixo}`,
        (tx) =>
          tx.insert(atribuicaoCargo).values({
            organizacaoId,
            membroId: daA.membro,
            cargoId: daA.cargo,
            ...alcance,
          }),
        codigo,
      );
    }
  });

  it("organizacao: cada pessoa vê só as empresas que são dela", async () => {
    const ids = async (contexto: Parameters<typeof comContexto>[0]) =>
      (await comContexto(contexto, (tx) => tx.select().from(organizacao))).map(
        (o) => o.id,
      );
    // `outra` só é membro de B.
    expect(await ids({ usuarioId: outra })).toEqual([b.organizacaoId]);
    expect(await ids({ usuarioId: randomUUID() })).toEqual([]);
    expect(await db.select().from(organizacao)).toEqual([]);
    // Dentro de B, quem também é de A não enxerga A, nem pedindo pelo id.
    const deA = await comContexto(
      { usuarioId: dona, organizacaoId: b.organizacaoId },
      (tx) =>
        tx
          .select()
          .from(organizacao)
          .where(eq(organizacao.id, a.organizacaoId)),
    );
    expect(deA).toEqual([]);
  });

  it("quem concede usa a unidade verdadeira da edificação", async () => {
    const ator = {
      ...a,
      membroId: daA.membro,
      concessoes: [
        {
          permissao: "rondas.ver" as const,
          unidadeId: daA.unidade,
          edificacaoId: null,
        },
      ],
    };
    const alcance = await alcanceDaEdificacao(ator, daA.edificacaoDaOutra);
    expect(alcance?.unidadeId).toBe(daA.outraUnidade);
    expect(alcance && podeConceder(ator, "rondas.ver", alcance)).toBe(false);
    expect(await alcanceDaEdificacao(ator, daB.edificacaoDaOutra)).toBeNull();
    expect(await alcanceDaEdificacao(ator, randomUUID())).toBeNull();
    expect(await alcanceDaEdificacao(ator, "não é um id")).toBeNull();
  });

  it("aceita o alcance coerente dentro da própria empresa", async () => {
    await comContexto(a, (tx) =>
      tx.insert(permissaoAvulsa).values({
        organizacaoId: a.organizacaoId,
        membroId: daA.membro,
        permissao: "rondas.ver",
        unidadeId: daA.outraUnidade,
        edificacaoId: daA.edificacaoDaOutra,
      }),
    );
  });
});
