import "@/db/teste/ambiente";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { user } from "@/modulos/identidade/schema";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import {
  adicionarVarias,
  cancelarConvite,
  convidarPessoa,
  criarAcessoPorCpf,
  criarCargo,
  definirCargos,
  editarCargo,
  excluirCargo,
  gerarNovaSenha,
  mudarCargoDoConvite,
  reenviarConvite,
} from "./acoes";
import { atribuicaoCargo, convite, membro, unidade } from "./schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "./servico";

// As ações como a tela as chama: com o cookie de uma sessão de verdade.

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const usuarios: string[] = [];

beforeEach(() => {
  requisicao.ip = ipAleatorio();
  requisicao.cookie = "";
  requisicao.gravados.clear();
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
});

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "uma-senha-bem-longa");
  usuarios.push(c.id);
  return c;
}

async function cargoDe(ator: Parameters<typeof listarCargos>[0], nome: string) {
  const achado = (await listarCargos(ator)).find((c) => c.nome === nome);
  if (!achado) throw new Error(`sem o cargo ${nome}`);
  return achado.id;
}

async function empresaLogada() {
  const dona = await conta();
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Ações",
    nomeDaUnidade: "Matriz",
    ip: requisicao.ip,
  });
  const contexto = await carregarContextoDaEmpresa(dona.id);
  if (!contexto) throw new Error("sem empresa");
  requisicao.cookie = dona.cookie;
  return { ...dona, ator: contexto.ator };
}

const form = (campos: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) {
    for (const v of [valor].flat()) f.append(nome, v);
  }
  return f;
};

async function contasDaEmpresa(ator: {
  usuarioId: string;
  organizacaoId: string;
}) {
  const linhas = await comContexto(ator, (tx) =>
    tx.select({ id: membro.usuarioId }).from(membro),
  );
  usuarios.push(...linhas.map((l) => l.id));
}

describe("ações da equipe", () => {
  it("sem sessão, manda para a entrada", async () => {
    await expect(criarCargo({}, form({ nome: "X" }))).rejects.toThrow(
      "redirect:/entrar",
    );
    await expect(adicionarVarias({ linhas: [] })).rejects.toThrow(
      "redirect:/entrar",
    );
  });

  it("devolve a senha gerada, o campo com erro e o aviso", async () => {
    const e = await empresaLogada();
    expect(
      await criarCargo(
        {},
        form({ nome: "Noturno", permissoes: ["rondas.ver"] }),
      ),
    ).toEqual({ aviso: "Cargo criado.", id: expect.any(String) });
    expect(await criarCargo({}, form({ nome: "Outro" }))).toMatchObject({
      campos: { permissoes: expect.any(String) },
      valores: { nome: "Outro" },
    });

    const cpf = cpfAleatorio();
    const cargoId = await cargoDe(e.ator, "Brigadista");
    const criado = await criarAcessoPorCpf(
      {},
      form({ nome: "João", cpf, cargoId }),
    );
    expect(criado.senha).toEqual(expect.any(String));
    expect(JSON.stringify(criado)).not.toContain(cpf);
    const [linha] = await comContexto(e.ator, (tx) =>
      tx.select().from(membro).where(eq(membro.situacao, "convidado")),
    );
    const nova = await gerarNovaSenha({}, form({ membroId: linha.id }));
    expect(nova.senha).toEqual(expect.any(String));
    expect(nova.senha).not.toBe(criado.senha);
    await contasDaEmpresa(e.ator);
  });

  it("sem a permissão, responde com o erro em vez de lançar", async () => {
    const e = await empresaLogada();
    const semCargo = await conta();
    await comContexto(e.ator, (tx) =>
      tx.insert(membro).values({
        organizacaoId: e.ator.organizacaoId,
        usuarioId: semCargo.id,
      }),
    );
    requisicao.cookie = semCargo.cookie;
    const recusa = { erro: expect.stringContaining("permissão") };
    expect(
      await criarCargo({}, form({ nome: "X1", permissoes: ["rondas.ver"] })),
    ).toMatchObject(recusa);
    expect(
      await criarAcessoPorCpf(
        {},
        form({
          nome: "João",
          cpf: cpfAleatorio(),
          cargoId: await cargoDe(e.ator, "Brigadista"),
        }),
      ),
    ).toMatchObject(recusa);
    expect(await adicionarVarias({ linhas: [] })).toMatchObject(recusa);
  });

  it("lote aguenta argumento torto vindo do navegador", async () => {
    const e = await empresaLogada();
    for (const torto of [null, "x", { linhas: "x" }]) {
      expect(await adicionarVarias(torto as never)).toEqual({
        erro: "Escolha o cargo.",
      });
    }
    const r = await adicionarVarias({
      cargoId: await cargoDe(e.ator, "Brigadista"),
      linhas: [null, 7, "x", { nome: {}, cpf: cpfAleatorio() }] as never,
    });
    expect(r.resultados?.map((x) => x.ok)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    const contas = await db.select().from(user).where(eq(user.id, e.id));
    expect(contas).toHaveLength(1);
  });
});

describe("ações de cargo e de convite", () => {
  const aviso = { aviso: expect.any(String) };

  it("edita, convida, reenvia, muda o cargo, cancela e exclui", async () => {
    const e = await empresaLogada();
    const campos = { nome: "Noite", permissoes: ["rondas.ver"] };
    const { id } = await criarCargo({}, form(campos));
    if (!id) throw new Error("sem id");
    const versao = async () =>
      (await listarCargos(e.ator)).find((c) => c.id === id)?.versao ?? "";
    expect(
      await editarCargo(
        {},
        form({ ...campos, nome: "Turno", id, versao: await versao() }),
      ),
    ).toEqual({ aviso: "Cargo salvo." });

    const email = emailAleatorio();
    expect(
      await convidarPessoa({}, form({ nome: "Ana", email, cargoId: id })),
    ).toEqual({ aviso: "Convite criado para Ana." });
    const pendentes = () =>
      comContexto(e.ator, (tx) => tx.select().from(convite));
    const [c] = await pendentes();
    // Com convite pendente, o cargo não sai.
    expect(await excluirCargo({}, form({ id }))).toMatchObject({
      erro: expect.stringContaining("convites pendentes"),
    });

    expect(await reenviarConvite({}, form({ conviteId: c.id }))).toEqual(aviso);
    const [reenviado] = await pendentes();
    expect(reenviado.tokenHash).not.toBe(c.tokenHash);

    const outro = await cargoDe(e.ator, "Brigadista");
    expect(
      await mudarCargoDoConvite({}, form({ conviteId: c.id, cargoId: outro })),
    ).toEqual(aviso);
    expect((await pendentes())[0].cargoId).toBe(outro);

    expect(await cancelarConvite({}, form({ conviteId: c.id }))).toEqual(aviso);
    expect(await pendentes()).toEqual([]);
    expect(await excluirCargo({}, form({ id }))).toEqual(aviso);
    await aguardarEnvios();
  });

  it("definirCargos troca os da empresa e preserva o de uma unidade", async () => {
    const e = await empresaLogada();
    const brigadista = await cargoDe(e.ator, "Brigadista");
    const auditor = await cargoDe(e.ator, "Auditor");
    const { id: membroId } = await criarAcessoPorCpf(
      {},
      form({ nome: "João", cpf: cpfAleatorio(), cargoId: brigadista }),
    );
    if (!membroId) throw new Error("sem id");
    const naUnidade = await comContexto(e.ator, async (tx) => {
      const [u] = await tx.select().from(unidade);
      await tx.insert(atribuicaoCargo).values({
        organizacaoId: e.ator.organizacaoId,
        membroId,
        cargoId: brigadista,
        unidadeId: u.id,
      });
      return u.id;
    });
    expect(await definirCargos({}, form({ membroId }))).toEqual({
      campos: { cargos: "Escolha o cargo." },
    });
    expect(
      await definirCargos({}, form({ membroId, cargos: [auditor] })),
    ).toEqual(aviso);
    const depois = await comContexto(e.ator, (tx) =>
      tx
        .select()
        .from(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, membroId)),
    );
    expect(depois.map((a) => [a.cargoId, a.unidadeId]).sort()).toEqual(
      [
        [auditor, null],
        [brigadista, naUnidade],
      ].sort(),
    );
    await contasDaEmpresa(e.ator);
  });
});
