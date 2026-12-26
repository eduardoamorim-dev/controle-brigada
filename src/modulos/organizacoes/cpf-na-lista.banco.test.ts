import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
import { criarCargo } from "./cargos";
import { contextoDe } from "./equipe";
import { criarAcessoPorCpf, listarEquipe } from "./pessoas";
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
    nomeDaEmpresa: `Lista ${randomUUID().slice(0, 8)}`,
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

describe("CPF na lista de Pessoas", () => {
  let e: Awaited<ReturnType<typeof empresa>>;
  beforeAll(async () => {
    e = await empresa();
  });

  it("só o Master recebe, mascarado; os outros recebem null e mantêm o e-mail", async () => {
    const chefe = await comCargo(e, e.cargo("Chefe de brigada"));
    // Tudo o que dava para ver contato, menos ser Master.
    const { id } = await criarCargo(
      e.ator,
      {
        nome: "Quase tudo",
        descricao: "",
        permissoes: [
          "brigada.ver",
          "brigada.cadastrar",
          "empresa.convidar",
          "empresa.atribuir",
          "empresa.remover",
        ],
      },
      ip,
    );
    const gestor = await comCargo(e, id);

    const doMaster = await listarEquipe(e.ator);
    const porCpf = doMaster.filter((p) => p.acesso === "cpf");
    expect(porCpf).toHaveLength(2);
    for (const p of porCpf) expect(p.cpf).toMatch(/\*/);
    const meuEmail = doMaster.find((p) => p.euMesmo)?.email;
    expect(meuEmail).toContain("@");

    for (const quem of [chefe, gestor]) {
      const lista = await listarEquipe(quem);
      expect(lista).toHaveLength(doMaster.length);
      expect(lista.map((p) => p.cpf)).toEqual(lista.map(() => null));
      expect(lista.map((p) => p.email)).toContain(meuEmail);
    }
  });
});
