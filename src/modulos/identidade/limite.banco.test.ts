import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import {
  apagarTentativasParadas,
  type Contador,
  confirmarFalha,
  devolverTentativas,
  REGRAS,
  type Regra,
  reservarTentativa,
  VALIDADE_DA_RESERVA_S,
} from "./limite";

vi.mock("server-only", () => ({}));

const chaves: string[] = [];
function contador(regra: Regra): Contador {
  const chave = `teste:${randomUUID()}`;
  chaves.push(chave);
  return { chave, regra };
}

afterAll(async () => {
  for (const chave of chaves) {
    await db.execute(sql`delete from tentativa_entrada where chave = ${chave}`);
  }
});

/** Faz o tempo passar, atrasando os relógios gravados na linha. */
async function passar(c: Contador, segundos: number) {
  await db.execute(sql`
    update tentativa_entrada set
      ultima_falha = ultima_falha - make_interval(secs => ${segundos}::int),
      janela_inicio = janela_inicio - make_interval(secs => ${segundos}::int),
      bloqueado_ate = bloqueado_ate - make_interval(secs => ${segundos}::int)
    where chave = ${c.chave}`);
}

async function quantasPassam(c: Contador, pedidos: number) {
  const r = await Promise.all(
    Array.from({ length: pedidos }, () => reservarTentativa(c)),
  );
  return r.filter((x) => x.liberado).length;
}

describe("janela", () => {
  it("libera o limite por janela e recomeça na seguinte", async () => {
    const c = contador(REGRAS.cadastro);
    expect(await quantasPassam(c, 12)).toBe(5);
    await passar(c, 59 * 60);
    expect(await quantasPassam(c, 1)).toBe(0);
    await passar(c, 2 * 60);
    expect(await quantasPassam(c, 12)).toBe(5);
  });
});

describe("falhas na janela", () => {
  const regra: Regra = { tipo: "falhas-na-janela", limite: 3, janelaS: 600 };

  async function estado(c: Contador) {
    const { rows } = await db.execute<{
      falhas: number;
      em_andamento: number;
      bloqueado_ate: string | null;
    }>(sql`select falhas, em_andamento, bloqueado_ate::text
           from tentativa_entrada where chave = ${c.chave}`);
    return rows[0];
  }

  async function falhar(c: Contador) {
    const r = await reservarTentativa(c);
    if (r.liberado) await confirmarFalha(r.reservas);
    return r;
  }

  it("vagas ocupadas recusam por pouco tempo e não bloqueiam", async () => {
    const c = contador(regra);
    const todas = await Promise.all(
      Array.from({ length: 10 }, () => reservarTentativa(c)),
    );
    const passaram = todas.flatMap((r) => (r.liberado ? r.reservas : []));
    expect(passaram).toHaveLength(3);
    for (const r of todas) {
      if (!r.liberado)
        expect(r.espera).toBeLessThanOrEqual(VALIDADE_DA_RESERVA_S);
    }
    await devolverTentativas(passaram);
    expect(await estado(c)).toEqual({
      falhas: 0,
      em_andamento: 0,
      bloqueado_ate: null,
    });
    expect(await quantasPassam(c, 3)).toBe(3);
  });

  it("bloqueia só quando as falhas confirmadas chegam ao limite", async () => {
    const c = contador(regra);
    await falhar(c);
    await falhar(c);
    expect((await estado(c)).bloqueado_ate).toBeNull();
    await falhar(c);
    expect((await estado(c)).bloqueado_ate).not.toBeNull();
    const r = await reservarTentativa(c);
    expect(r.liberado ? 0 : r.espera).toBeGreaterThan(590);
    await passar(c, 601);
    expect(await quantasPassam(c, 10)).toBe(3);
  });

  it("falhas espalhadas não se acumulam entre janelas", async () => {
    const c = contador(regra);
    for (let i = 0; i < 8; i++) {
      expect((await falhar(c)).liberado).toBe(true);
      await passar(c, 400);
    }
  });

  it("reserva esquecida morre com a janela", async () => {
    const c = contador(regra);
    expect(await quantasPassam(c, 3)).toBe(3);
    expect(await quantasPassam(c, 1)).toBe(0);
    await passar(c, 601);
    expect(await quantasPassam(c, 1)).toBe(1);
  });
});

describe("reserva que nunca foi liquidada", () => {
  const regra: Regra = { tipo: "falhas-na-janela", limite: 3, janelaS: 600 };

  it("vence, e a espera prometida é suficiente", async () => {
    const c = contador(regra);
    expect(await quantasPassam(c, 3)).toBe(3);
    const r = await reservarTentativa(c);
    const espera = r.liberado ? 0 : r.espera;
    expect(espera).toBeGreaterThan(VALIDADE_DA_RESERVA_S - 5);
    await passar(c, espera);
    expect(await quantasPassam(c, 10)).toBe(3);
  });

  it("as falhas confirmadas não vencem junto", async () => {
    const c = contador(regra);
    const r = await reservarTentativa(c);
    if (r.liberado) await confirmarFalha(r.reservas);
    expect(await quantasPassam(c, 2)).toBe(2);
    await passar(c, VALIDADE_DA_RESERVA_S + 1);
    expect(await quantasPassam(c, 10)).toBe(2);
  });
});

describe("liquidada depois que a janela virou", () => {
  const regra: Regra = { tipo: "falhas-na-janela", limite: 3, janelaS: 600 };

  async function linha(c: Contador) {
    const { rows } = await db.execute(sql`select falhas, em_andamento
      from tentativa_entrada where chave = ${c.chave}`);
    return rows[0];
  }

  it.each([
    ["confirmarFalha", confirmarFalha],
    ["devolverTentativas", devolverTentativas],
  ])("%s não mexe na janela nova", async (_nome, liquidar) => {
    for (const r of [regra, REGRAS.cadastro]) {
      const c = contador(r);
      const antiga = await reservarTentativa(c);
      if (!antiga.liberado) throw new Error("devia passar");
      await passar(c, 3601);
      expect(await quantasPassam(c, 1)).toBe(1);
      const antes = await linha(c);
      await liquidar(antiga.reservas);
      expect(await linha(c)).toEqual(antes);
    }
  });
});

describe("limpeza das contagens paradas", () => {
  it("apaga só o que está parado há mais de um dia e sem bloqueio", async () => {
    const velha = contador(REGRAS.cadastro);
    const recente = contador(REGRAS.cadastro);
    const bloqueada = contador(REGRAS.cadastro);
    for (const c of [velha, recente, bloqueada]) await reservarTentativa(c);
    await passar(velha, 25 * 3600);
    await passar(recente, 23 * 3600);
    await db.execute(sql`update tentativa_entrada
      set ultima_falha = now() - interval '2 days',
          bloqueado_ate = now() + interval '1 hour'
      where chave = ${bloqueada.chave}`);

    expect(await apagarTentativasParadas()).toBeGreaterThanOrEqual(1);
    const { rows } = await db.execute<{ chave: string }>(sql`
      select chave from tentativa_entrada where chave in
      (${velha.chave}, ${recente.chave}, ${bloqueada.chave})`);
    expect(rows.map((r) => r.chave).sort()).toEqual(
      [recente.chave, bloqueada.chave].sort(),
    );
  });
});

describe("limite de uma tentativa", () => {
  it.each<Regra>([
    { tipo: "crescente", limite: 1, esquecerS: 3600 },
    { tipo: "janela", limite: 1, janelaS: 600 },
  ])("$tipo: a segunda já encontra o bloqueio", async (regra) => {
    const c = contador(regra);
    expect((await reservarTentativa(c)).liberado).toBe(true);
    const r = await reservarTentativa(c);
    expect(r.liberado ? 0 : r.espera).toBeGreaterThan(20);
  });
});

describe("crescente", () => {
  it("dobra a espera a cada tentativa além do limite", async () => {
    const c = contador(REGRAS.conta);
    expect(await quantasPassam(c, 12)).toBe(5);
    for (const espera of [30, 60, 120]) {
      const r = await reservarTentativa(c);
      expect(r.liberado ? 0 : r.espera).toBeGreaterThan(espera - 5);
      expect(r.liberado ? 0 : r.espera).toBeLessThanOrEqual(espera);
      await passar(c, espera + 1);
      expect((await reservarTentativa(c)).liberado).toBe(true);
    }
  });
});

describe("vários contadores", () => {
  it("se um está bloqueado, o outro não é contado", async () => {
    const bloqueado = contador(REGRAS.conta);
    const livre = contador(REGRAS.cadastro);
    await quantasPassam(bloqueado, 5);
    for (let i = 0; i < 30; i++) {
      expect((await reservarTentativa(livre, bloqueado)).liberado).toBe(false);
    }
    expect(await quantasPassam(livre, 12)).toBe(5);
  });
});
