import "@/db/teste/ambiente";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { urlDoDono } from "@/db/teste/endereco";

vi.mock("server-only", () => ({}));

describe("conexão derrubada pelo banco", () => {
  it("em uso, falha o pedido e registra só o tipo, sem derrubar o processo", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    try {
      await expect(
        db.transaction(async (tx) => {
          const { rows } = await tx.execute(
            sql`select pg_backend_pid() as pid`,
          );
          await dono.query("select pg_terminate_backend($1)", [rows[0].pid]);
          // Sem consulta em andamento: o erro só chega pelo ouvinte.
          await new Promise((resolver) => setTimeout(resolver, 500));
          await tx.execute(sql`select 1`);
        }),
      ).rejects.toThrow();
      const linhas = registro.mock.calls.map((c) => c.join(" "));
      expect(linhas.length).toBeGreaterThan(0);
      for (const linha of linhas) {
        expect(linha).toMatch(/^\[banco\] conexão perdida \(\w+\)$/);
      }
      // O pool troca a conexão morta.
      await expect(db.execute(sql`select 1`)).resolves.toBeDefined();
    } finally {
      await dono.end();
      registro.mockRestore();
    }
  }, 30_000);
});
