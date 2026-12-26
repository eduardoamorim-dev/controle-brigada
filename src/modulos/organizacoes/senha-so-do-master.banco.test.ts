import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { contextoDe } from "./equipe";
import {
  adicionarVarias,
  criarAcessoPorCpf,
  definirCargos,
  gerarNovaSenha,
  listarEquipe,
} from "./pessoas";
import { membro } from "./schema";
import { acessoAEmpresa, criarOrganizacao, listarCargos } from "./servico";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const usuarios: string[] = [];
afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

const ip = ipAleatorio();

async function empresa() {
  const conta = await criarContaConfirmada(
    emailAleatorio(),
    "senha-de-teste-bem-longa",
  );
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: `Senha ${randomUUID().slice(0, 8)}`,
    nomeDaUnidade: "Matriz",
    ip,
  });
  const acesso = await acessoAEmpresa(conta.id);
  if (acesso.situacao !== "ativa") throw new Error("sem empresa");
  const { ator } = acesso.contexto;
  const cargos = await listarCargos(ator);
  return {
    ator,
    cargo: (nome: string) => cargos.find((c) => c.nome === nome)?.id ?? "",
  };
}

/** Uma pessoa por CPF, já ativa, com o cargo dado. */
async function comCargo(
  e: Awaited<ReturnType<typeof empresa>>,
  cargoId: string,
) {
  const { membroId } = await criarAcessoPorCpf(
    e.ator,
    {
      nome: `Pessoa ${randomUUID().slice(0, 6)}`,
      cpf: cpfAleatorio(),
      cargoId,
    },
    ip,
  );
  const [m] = await comContexto(contextoDe(e.ator), async (tx) => {
    await tx
      .update(membro)
      .set({ situacao: "ativo" })
      .where(eq(membro.id, membroId));
    return tx.select().from(membro).where(eq(membro.id, membroId));
  });
  usuarios.push(m.usuarioId);
  const acesso = await acessoAEmpresa(m.usuarioId);
  if (acesso.situacao !== "ativa") throw new Error("pessoa sem acesso");
  return acesso.contexto.ator;
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** A conta e a senha guardada de um membro. */
const contaDe = async (e: Empresa, membroId: string) =>
  comContexto(contextoDe(e.ator), async (tx) => {
    const { rows } = await tx.execute<{
      hash: string;
      ate: string;
      usuario: string;
    }>(
      sql`select a.password as hash, u.senha_provisoria_ate as ate, u.id as usuario
            from membro m
            join "user" u on u.id = m.usuario_id
            join account a on a.user_id = u.id
           where m.id = ${membroId}`,
    );
    usuarios.push(rows[0].usuario);
    return rows[0];
  });

const linha = async (quem: Empresa["ator"], id: string) => {
  const achada = (await listarEquipe(quem)).find((p) => p.id === id);
  if (!achada) throw new Error("fora da lista");
  return achada;
};

const cadastrar = (e: Empresa, ator: Empresa["ator"], cpf = cpfAleatorio()) =>
  criarAcessoPorCpf(
    ator,
    {
      nome: `Nova ${randomUUID().slice(0, 6)}`,
      cpf,
      cargoId: e.cargo("Brigadista"),
    },
    ip,
  );

describe("senha de quem entra por CPF é só do Master", () => {
  let e: Empresa;
  let chefe: Empresa["ator"];
  beforeAll(async () => {
    e = await empresa();
    chefe = await comCargo(e, e.cargo("Chefe de brigada"));
  });

  it("o Chefe cadastra sem ver a senha, um e em lote", async () => {
    const um = await cadastrar(e, chefe);
    expect(Object.keys(um)).toEqual(["membroId"]);
    await contaDe(e, um.membroId);
    const lote = await adicionarVarias(
      chefe,
      {
        linhas: [
          { nome: "Lote Um", cpf: cpfAleatorio() },
          { nome: "Lote Dois", cpf: cpfAleatorio() },
        ],
        cargoId: e.cargo("Brigadista"),
      },
      ip,
    );
    expect(lote).toEqual([
      { linha: 0, ok: true },
      { linha: 1, ok: true },
    ]);
    for (const p of await listarEquipe(e.ator)) {
      if (p.nome.startsWith("Lote")) await contaDe(e, p.id);
    }
  });

  it("o Master vê que falta a senha, gera, e a situação muda", async () => {
    const { membroId } = await cadastrar(e, chefe);
    const antes = await contaDe(e, membroId);
    expect(await linha(e.ator, membroId)).toMatchObject({
      situacao: "aguardando-senha",
      podeGerarSenha: true,
    });
    expect(await linha(chefe, membroId)).toMatchObject({
      situacao: "aguardando-senha",
      podeGerarSenha: false,
    });
    await expect(gerarNovaSenha(chefe, membroId, ip)).rejects.toMatchObject({
      name: "AcessoNegado",
    });
    expect((await contaDe(e, membroId)).hash).toBe(antes.hash);

    expect((await gerarNovaSenha(e.ator, membroId, ip)).senha).toBeTruthy();
    expect((await contaDe(e, membroId)).hash).not.toBe(antes.hash);
    expect(await linha(e.ator, membroId)).toMatchObject({
      situacao: "primeiro-acesso",
    });
  });

  it("para o Master, como sempre: a senha volta e ninguém fica esperando", async () => {
    const r = await cadastrar(e, e.ator);
    expect(r.senha).toBeTruthy();
    await contaDe(e, r.membroId);
    expect(await linha(e.ator, r.membroId)).toMatchObject({
      situacao: "primeiro-acesso",
      podeGerarSenha: true,
    });
    const lote = await adicionarVarias(
      e.ator,
      {
        linhas: [{ nome: "Do Master", cpf: cpfAleatorio() }],
        cargoId: e.cargo("Brigadista"),
      },
      ip,
    );
    expect(lote[0].senha).toBeTruthy();
    for (const p of await listarEquipe(e.ator)) {
      if (p.nome === "Do Master") await contaDe(e, p.id);
      if (p.euMesmo) expect(p.podeGerarSenha).toBe(false);
    }
  });

  it("vencida sem ninguém ter recebido, o Master ainda gera; o CPF só se solta depois de vencer", async () => {
    const cpf = cpfAleatorio();
    const { membroId } = await cadastrar(e, chefe, cpf);
    const { usuario, ate } = await contaDe(e, membroId);
    // Nasce com o prazo de sempre: nem sem prazo (prenderia o CPF), nem vencida.
    expect(new Date(ate).getTime()).toBeGreaterThan(Date.now());
    const outra = await empresa();
    await expect(cadastrar(outra, outra.ator, cpf)).rejects.toThrow(
      "Convide a pessoa por e-mail",
    );
    await comContexto(contextoDe(e.ator), (tx) =>
      tx.execute(
        sql`update "user" set senha_provisoria_ate = now() - interval '1 day' where id = ${usuario}`,
      ),
    );
    expect(await linha(e.ator, membroId)).toMatchObject({
      situacao: "aguardando-senha",
      podeGerarSenha: true,
    });
    await gerarNovaSenha(e.ator, membroId, ip);
    const depois = await contaDe(e, membroId);
    expect(new Date(depois.ate).getTime()).toBeGreaterThan(Date.now());
  });

  it("o botão é só para conta por CPF, e nunca para a própria pessoa", async () => {
    const f = await empresa();
    const outro = await comCargo(f, f.cargo("Brigadista"));
    await definirCargos(f.ator, outro.membroId, [f.cargo("Master")], ip);
    const acesso = await acessoAEmpresa(outro.usuarioId);
    if (acesso.situacao !== "ativa") throw new Error("sem acesso");
    const lista = await listarEquipe(acesso.contexto.ator);
    expect(lista).toHaveLength(2);
    // Eu, por CPF, e o Master por e-mail: nenhum dos dois.
    expect(lista.map((p) => [p.acesso, p.euMesmo, p.podeGerarSenha])).toEqual(
      expect.arrayContaining([
        ["cpf", true, false],
        ["email", false, false],
      ]),
    );
  });
});
