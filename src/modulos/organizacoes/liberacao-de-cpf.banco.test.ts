import "@/db/teste/ambiente";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarEmpresas,
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
  marcarPlataforma,
  marcarPlataformaComoAntes,
  registroDaPlataforma,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { auditoria } from "@/modulos/auditoria/schema";
import * as limite from "@/modulos/identidade/limite";
import { aparelho, session, user } from "@/modulos/identidade/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  liberarContaDeCpf,
  liberarCpfNoTerminal,
  mascararNome,
  procurarContaDeCpf,
} from "./liberacao-de-cpf";
import { criarAcessoPorCpf } from "./pessoas";
import { atribuicaoCargo, convite, membro } from "./schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "./servico";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const empresas: string[] = [];
const ip = ipAleatorio();

beforeEach(async () => {
  await aguardarEnvios();
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarEmpresas(empresas);
  await apagarUsuarios(usuarios);
});

async function empresa() {
  const dona = await criarContaConfirmada(
    emailAleatorio(),
    "uma-senha-bem-longa",
  );
  usuarios.push(dona.id);
  const nomeDaEmpresa = `Liberação ${cpfAleatorio()}`;
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa,
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(dona.id);
  if (!contexto) throw new Error("sem empresa");
  empresas.push(contexto.ator.organizacaoId);
  const cargos = await listarCargos(contexto.ator);
  const cargo = (nome: string) => {
    const achado = cargos.find((c) => c.nome === nome);
    if (!achado) throw new Error(`sem o cargo ${nome}`);
    return achado.id;
  };
  return { ator: contexto.ator, cargo, nome: nomeDaEmpresa, dona: dona.id };
}

async function porCpf(e: Awaited<ReturnType<typeof empresa>>) {
  const cpf = cpfAleatorio();
  const { membroId } = await criarAcessoPorCpf(
    e.ator,
    { nome: "Joana Prado", cpf, cargoId: e.cargo("Brigadista") },
    ip,
  );
  const [conta] = await db.select().from(user).where(eq(user.username, cpf));
  usuarios.push(conta.id);
  return { cpf, membroId, contaId: conta.id };
}

const comando = { origem: "comando no servidor" } as const;
const nenhum = { semMaster: [] };

function terminal(cpf: string, ...respostas: string[]) {
  const ditos: string[] = [];
  return {
    ditos,
    perguntar: async () => respostas.shift() ?? "",
    perguntarEmSegredo: async () => cpf,
    dizer: (recado: string) => void ditos.push(recado),
  };
}

const contaExiste = async (id: string) =>
  (await db.select().from(user).where(eq(user.id, id))).length === 1;

describe("liberar CPF", () => {
  it("apaga conta, sessões, aparelhos e vínculo, e o CPF volta a valer", async () => {
    const a = await empresa();
    const b = await empresa();
    const alvo = await porCpf(a);
    await db.insert(session).values({
      id: alvo.contaId,
      userId: alvo.contaId,
      token: alvo.contaId,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db
      .insert(aparelho)
      .values({ usuarioId: alvo.contaId, tokenHash: alvo.contaId });

    const t = terminal(alvo.cpf, "LIBERAR");
    expect(await liberarCpfNoTerminal(t)).toBe(true);
    const saida = t.ditos.join("\n");
    expect(saida).toContain("J**** P****");
    expect(saida).toContain(a.nome);
    expect(saida).not.toContain(alvo.cpf);
    expect(saida).not.toContain("Joana");

    expect(await contaExiste(alvo.contaId)).toBe(false);
    for (const [tabela, coluna] of [
      [session, session.userId],
      [aparelho, aparelho.usuarioId],
    ] as const) {
      expect(
        await db.select().from(tabela).where(eq(coluna, alvo.contaId)),
      ).toHaveLength(0);
    }
    await comContexto(a.ator, async (tx) => {
      expect(
        await tx.select().from(membro).where(eq(membro.id, alvo.membroId)),
      ).toHaveLength(0);
      const [registro] = await tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "pessoa.conta_apagada"));
      expect(registro).toMatchObject({
        alvoId: alvo.membroId,
        atorUsuarioId: null,
        ip: null,
        dados: null,
      });
    });
    const naOutra = await comContexto(b.ator, (tx) =>
      tx.select().from(auditoria),
    );
    expect(JSON.stringify(naOutra)).not.toContain(alvo.membroId);

    await expect(
      criarAcessoPorCpf(
        b.ator,
        { nome: "Outra", cpf: alvo.cpf, cargoId: b.cargo("Brigadista") },
        ip,
      ),
    ).resolves.toMatchObject({ senha: expect.any(String) });
    const [nova] = await db
      .select()
      .from(user)
      .where(eq(user.username, alvo.cpf));
    usuarios.push(nova.id);
  });

  it("em duas empresas, cada uma registra só o que é dela", async () => {
    const a = await empresa();
    const b = await empresa();
    const alvo = await porCpf(a);
    const naB = await comContexto(b.ator, async (tx) => {
      const [m] = await tx
        .insert(membro)
        .values({
          organizacaoId: b.ator.organizacaoId,
          usuarioId: alvo.contaId,
          situacao: "suspenso",
          situacaoAnterior: "ativo",
        })
        .returning();
      return m.id;
    });
    expect(
      (await procurarContaDeCpf(alvo.cpf, comando))?.empresas,
    ).toHaveLength(2);
    expect(await liberarContaDeCpf(alvo.contaId, comando, nenhum)).toBe(
      "liberada",
    );

    for (const [e, daqui, doOutro, outra] of [
      [a, alvo.membroId, naB, b],
      [b, naB, alvo.membroId, a],
    ] as const) {
      const registros = await comContexto(e.ator, (tx) =>
        tx.select().from(auditoria),
      );
      expect(
        registros
          .filter((r) => r.acao === "pessoa.conta_apagada")
          .map((r) => r.alvoId),
      ).toEqual([daqui]);
      expect(JSON.stringify(registros)).not.toContain(doOutro);
      expect(JSON.stringify(registros)).not.toContain(outra.ator.organizacaoId);
    }
  });

  it("sem a confirmação nada muda", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    expect(await liberarCpfNoTerminal(terminal(alvo.cpf, "sim"))).toBe(false);
    expect(await contaExiste(alvo.contaId)).toBe(true);
  });

  it("nunca conta de e-mail nem de super admin", async () => {
    const a = await empresa();
    const comEmail = cpfAleatorio();
    await db
      .update(user)
      .set({ username: comEmail })
      .where(eq(user.id, a.dona));
    expect(await procurarContaDeCpf(comEmail, comando)).toBeNull();
    expect(await liberarContaDeCpf(a.dona, comando, nenhum)).toBe(
      "nao-encontrada",
    );

    const alvo = await porCpf(a);
    // Conta marcada COM vínculo: o banco hoje recusa (migração 0033). O
    // resto de antes é montado pelo dono do banco.
    await marcarPlataformaComoAntes(alvo.contaId);
    expect(await procurarContaDeCpf(alvo.cpf, comando)).toBeNull();
    expect(await liberarContaDeCpf(alvo.contaId, comando, nenhum)).toBe(
      "nao-encontrada",
    );
    expect(await contaExiste(a.dona)).toBe(true);
    expect(await contaExiste(alvo.contaId)).toBe(true);
  });

  it("pela tela, só o super admin", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    // Quem pede é uma conta SEM empresa: a da plataforma não tem vínculo.
    const deFora = await criarContaConfirmada(
      emailAleatorio(),
      "uma-senha-bem-longa",
    );
    usuarios.push(deFora.id);
    const quem = {
      origem: "tela do super admin",
      superAdminId: deFora.id,
      ip,
    } as const;
    expect(await procurarContaDeCpf(alvo.cpf, quem)).toBeNull();
    expect(await liberarContaDeCpf(alvo.contaId, quem, nenhum)).toBe(
      "sem-permissao",
    );
    await marcarPlataforma({ id: deFora.id });
    expect(await liberarContaDeCpf(alvo.contaId, quem, nenhum)).toBe(
      "liberada",
    );
  });

  it("avisa que a equipe fica sem Master e só libera com o segundo aceite", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    const { organizacaoId, membroId } = a.ator;
    // A conta de CPF vira o único Master ativo, com a dona ainda na equipe.
    await comContexto(a.ator, async (tx) => {
      await tx
        .update(membro)
        .set({ situacao: "ativo" })
        .where(eq(membro.id, alvo.membroId));
      await tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: alvo.membroId,
        cargoId: a.cargo("Master"),
      });
      await tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, membroId));
    });
    expect((await procurarContaDeCpf(alvo.cpf, comando))?.empresas).toEqual([
      { organizacaoId, nome: a.nome, ficaSemMaster: true, outrasPessoas: 1 },
    ]);
    expect(await liberarContaDeCpf(alvo.contaId, comando, nenhum)).toBe(
      "falta-aceitar",
    );
    const semSegundo = terminal(alvo.cpf, "LIBERAR", "LIBERAR");
    expect(await liberarCpfNoTerminal(semSegundo)).toBe(false);
    expect(semSegundo.ditos.join(" ")).toContain(
      `a empresa ${a.nome} vai ficar sem Master. Além desta conta, há 1 pessoa(s)`,
    );
    expect(await contaExiste(alvo.contaId)).toBe(true);

    const t = terminal(alvo.cpf, "LIBERAR", "SEM MASTER");
    expect(await liberarCpfNoTerminal(t)).toBe(true);
    expect(await contaExiste(alvo.contaId)).toBe(false);
    const [plataforma] = await registroDaPlataforma(alvo.contaId);
    expect(plataforma).toMatchObject({ empresasSemMaster: [organizacaoId] });
  });

  it("cancela os convites que a conta fez", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    await comContexto(a.ator, (tx) =>
      tx.insert(convite).values({
        organizacaoId: a.ator.organizacaoId,
        email: emailAleatorio(),
        nome: "Pendente",
        tokenHash: alvo.contaId,
        expiraEm: new Date(Date.now() + 60_000),
        criadoPor: alvo.contaId,
      }),
    );
    expect(await liberarContaDeCpf(alvo.contaId, comando, nenhum)).toBe(
      "liberada",
    );
    expect(
      await comContexto(a.ator, (tx) => tx.select().from(convite)),
    ).toEqual([]);
  });

  it("falha ao zerar as tentativas não vira erro depois de apagar", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    vi.spyOn(limite, "limparTentativas").mockRejectedValueOnce(new Error("x"));
    const aviso = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await liberarContaDeCpf(alvo.contaId, comando, nenhum)).toBe(
      "liberada",
    );
    expect(aviso).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it("avisa quando a empresa vai ficar sem ninguém", async () => {
    const a = await empresa();
    const alvo = await porCpf(a);
    await comContexto(a.ator, (tx) =>
      tx.delete(membro).where(eq(membro.id, a.ator.membroId)),
    );
    const t = terminal(alvo.cpf, "não");
    expect(await liberarCpfNoTerminal(t)).toBe(false);
    expect(t.ditos.join(" ")).toContain(
      `a empresa ${a.nome} vai ficar sem ninguém. Os dados dela continuam guardados`,
    );
  });

  it("mascara o nome", () => {
    expect(mascararNome("  Maria da  Silva ")).toBe("M**** d* S****");
  });
});
