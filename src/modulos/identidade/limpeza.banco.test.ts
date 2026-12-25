import "@/db/teste/ambiente";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db, type Transacao } from "@/db/cliente";
import {
  apagarEmpresas,
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  marcarPlataforma,
} from "@/db/teste/dados";
import { criarOrganizacao } from "@/modulos/organizacoes/servico";
import { apagarContasNaoConfirmadas, apagarLinksVencidos } from "./limpeza";
import { confirmacaoEmail, redefinicaoSenha, user } from "./schema";

vi.mock("server-only", () => ({}));

// As duas faxinas apagam linhas de qualquer pessoa. O banco é compartilhado com
// quem está desenvolvendo, então cada teste roda numa transação desfeita.
class Desfazer extends Error {}
async function semGravar(teste: (tx: Transacao) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      await teste(tx);
      throw new Desfazer();
    }),
  ).rejects.toThrow(Desfazer);
}

const usuarios: string[] = [];
const empresas: string[] = [];
afterAll(async () => {
  await apagarEmpresas(empresas);
  await apagarUsuarios(usuarios);
});

async function conta(
  dias: number,
  extra: Partial<typeof user.$inferInsert> = {},
) {
  const id = `limpeza-${crypto.randomUUID()}`;
  usuarios.push(id);
  await db.insert(user).values({
    id,
    name: "Teste",
    email: emailAleatorio(),
    emailVerified: false,
    createdAt: sql`now() - make_interval(days => ${dias}::int)`,
    updatedAt: new Date(),
    ...extra,
  });
  return id;
}

const link = (usuarioId: string, horas: number) =>
  db.insert(confirmacaoEmail).values({
    tokenHash: crypto.randomUUID(),
    usuarioId,
    expiraEm: sql`now() + make_interval(hours => ${horas}::int)`,
  });

describe("limpeza de contas nunca confirmadas", () => {
  it("apaga só a antiga, sem nada preso e sem link valendo", async () => {
    const abandonada = await conta(8);
    await link(abandonada, -1);
    const nova = await conta(6);
    const confirmada = await conta(8, { emailVerified: true });
    const comCpf = await conta(8, { username: cpfAleatorio() });
    const provisoria = await conta(8, { trocarSenha: true });
    const superAdmin = await conta(8);
    await marcarPlataforma({ id: superAdmin });
    const comLink = await conta(8);
    await link(comLink, 1);
    const dona = await conta(8);
    const empresa = await criarOrganizacao({
      usuarioId: dona,
      nomeDaEmpresa: "Empresa de teste",
      nomeDaUnidade: "Matriz",
      ip: "203.0.113.7",
    });
    if (empresa) empresas.push(empresa.organizacaoId);
    expect(empresa).toBeTruthy();

    const todas = [
      abandonada,
      nova,
      confirmada,
      comCpf,
      provisoria,
      comLink,
      superAdmin,
      dona,
    ];
    await semGravar(async (tx) => {
      expect(await apagarContasNaoConfirmadas(tx)).toBeGreaterThanOrEqual(1);
      const restantes = await tx
        .select({ id: user.id })
        .from(user)
        .where(inArray(user.id, todas));
      expect(restantes.map((c) => c.id).sort()).toEqual(
        todas.filter((id) => id !== abandonada).sort(),
      );
    });
  });

  it("apaga também os links de senha vencidos", async () => {
    const id = await conta(1);
    const linkDeSenha = (horas: number) => ({
      tokenHash: crypto.randomUUID(),
      usuarioId: id,
      expiraEm: sql`now() + make_interval(hours => ${horas}::int)`,
    });
    await db.insert(redefinicaoSenha).values([linkDeSenha(-1), linkDeSenha(1)]);
    await semGravar(async (tx) => {
      await apagarLinksVencidos(tx);
      const restantes = await tx
        .select()
        .from(redefinicaoSenha)
        .where(eq(redefinicaoSenha.usuarioId, id));
      expect(restantes).toHaveLength(1);
    });
  });

  it("apaga o vencido de conta confirmada e guarda o de cadastro", async () => {
    const confirmada = await conta(1, { emailVerified: true });
    const pendente = await conta(1);
    for (const id of [confirmada, pendente]) {
      await link(id, -1);
      await link(id, 1);
    }
    await semGravar(async (tx) => {
      expect(await apagarLinksVencidos(tx)).toBeGreaterThanOrEqual(1);
      const restantes = async (id: string) =>
        (
          await tx
            .select()
            .from(confirmacaoEmail)
            .where(eq(confirmacaoEmail.usuarioId, id))
        ).length;
      expect(await restantes(confirmada)).toBe(1);
      expect(await restantes(pendente)).toBe(2);
    });
  });
});
