import "@/db/teste/ambiente";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { apagarUsuarios, cpfAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { criarAcessoPorCpf } from "@/modulos/organizacoes/pessoas";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { contadorDaConta } from "./limite";
import { tentativaEntrada, user } from "./schema";
import {
  logar,
  novoEmail,
  novoIp,
  OUTRA,
  prepararTestes,
  SENHA,
} from "./teste/apoio";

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
const cpfs: string[] = [];

// O que `prepararTestes` não conhece: as contagens por CPF e a conta só com CPF.
afterAll(async () => {
  for (const cpf of cpfs) {
    await db
      .delete(tentativaEntrada)
      .where(eq(tentativaEntrada.chave, contadorDaConta(cpf).chave));
  }
  await apagarUsuarios(usuarios);
});

prepararTestes();

const novoCpf = () => {
  const cpf = cpfAleatorio();
  cpfs.push(cpf);
  return cpf;
};

async function contaComEmail() {
  const email = novoEmail();
  usuarios.push((await criarContaConfirmada(email, SENHA)).id);
  return email;
}

/** Conta só com CPF, criada pelo mesmo caminho da tela de Pessoas. */
async function contaSoComCpf() {
  const ip = ipAleatorio();
  const dono = (await criarContaConfirmada(novoEmail(), SENHA)).id;
  usuarios.push(dono);
  await criarOrganizacao({
    usuarioId: dono,
    nomeDaEmpresa: "Entrada",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(dono);
  if (!contexto) throw new Error("sem contexto");
  const cargo = (await listarCargos(contexto.ator)).find((c) => !c.master);
  if (!cargo) throw new Error("sem cargo");
  const cpf = novoCpf();
  await criarAcessoPorCpf(
    contexto.ator,
    { nome: "Só CPF", cpf, cargoId: cargo.id },
    ip,
  );
  const [conta] = await db.select().from(user).where(eq(user.username, cpf));
  usuarios.push(conta.id);
  return cpf;
}

/** Conta de e-mail que também entra pelo CPF. */
async function contaComEmailPeloCpf() {
  const email = await contaComEmail();
  const cpf = novoCpf();
  await db.update(user).set({ username: cpf }).where(eq(user.email, email));
  return cpf;
}

/**
 * Seis erros seguidos, de um IP só deste identificador: o que a tela recebe em
 * cada um. O que ela devolve digitado sai da conta, para os dois lados se
 * compararem. `logar` devolve texto quando a ação redireciona.
 */
async function seisErros(identificador: string) {
  novoIp();
  requisicao.gravados.clear();
  const respostas = [];
  for (let i = 0; i < 6; i++) {
    const r = await logar(identificador, OUTRA);
    // Objeto, e não redirecionamento: nada vai para o endereço.
    expect(typeof r).toBe("object");
    const { valores, ...resto } = r as { valores?: Record<string, string> };
    // Só o identificador volta ao formulário, nunca a senha.
    expect(valores).toEqual({ identificador });
    respostas.push(resto);
  }
  return { respostas, cookies: [...requisicao.gravados.keys()] };
}

describe("entrar responde igual com e sem conta", () => {
  it.each([
    ["e-mail", contaComEmail, async () => novoEmail()],
    ["CPF de conta só com CPF", contaSoComCpf, async () => novoCpf()],
    ["CPF de conta com e-mail", contaComEmailPeloCpf, async () => novoCpf()],
  ])(
    "%s: mesma frase, sem campo marcado, mesma trava",
    async (_nome, comConta, semConta) => {
      const com = await seisErros(await comConta());
      const sem = await seisErros(await semConta());
      expect(sem).toEqual(com);
      // E é a recusa de sempre, não outro erro igual nos dois.
      expect(com.respostas.slice(0, 5)).toEqual(
        Array(5).fill({
          erro: expect.stringMatching(/^E-mail, CPF ou senha incorretos/),
        }),
      );
      expect(com.respostas[5]).toEqual({
        erro: expect.stringMatching(/^Muitas tentativas/),
      });
      expect(com.cookies).toEqual([]);
    },
    60_000,
  );
});
