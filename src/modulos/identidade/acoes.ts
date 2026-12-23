"use server";

import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/cliente";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { auth, TAMANHO_MINIMO_DA_SENHA } from "./auth";
import { cpfValido, limparCpf, pareceEmail } from "./cpf";
import { ipDaRequisicao } from "./ip";
import {
  chaveDaConta,
  chaveDoCadastro,
  chaveDoIp,
  descreverEspera,
  LIMITE,
  limparFalhas,
  registrarFalha,
  segundosDeEspera,
} from "./limite";
import { user } from "./schema";
import { obterSessao } from "./sessao";

export type EstadoDoFormulario = {
  erro?: string;
  /** Erros por campo, pelo `name` do campo. */
  campos?: Record<string, string>;
  /** O que a pessoa digitou, para o formulário não voltar vazio. Nunca a senha. */
  valores?: Record<string, string>;
};

function texto(formulario: FormData, nome: string): string {
  const valor = formulario.get(nome);
  return typeof valor === "string" ? valor.trim() : "";
}

function senhaDe(formulario: FormData, nome: string): string {
  // Senha não passa por trim: espaço pode fazer parte dela.
  const valor = formulario.get(nome);
  return typeof valor === "string" ? valor : "";
}

function errosPorCampo(erro: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const problema of erro.issues) {
    const nome = String(problema.path[0] ?? "");
    if (nome && !campos[nome]) campos[nome] = problema.message;
  }
  return campos;
}

// A mesma frase para conta inexistente, senha errada e CPF inválido:
// a tela nunca revela se um e-mail ou CPF tem cadastro.
const ENTRADA_RECUSADA = "E-mail, CPF ou senha incorretos.";

export async function entrar(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const identificador = texto(formulario, "identificador");
  const senha = senhaDe(formulario, "senha");
  const valores = { identificador };

  if (!identificador || !senha) {
    return { erro: "Informe seu e-mail ou CPF e a senha.", valores };
  }

  const porEmail = pareceEmail(identificador);
  const cpf = limparCpf(identificador);
  const login = porEmail ? identificador.toLowerCase() : cpf;

  const ip = await ipDaRequisicao();
  const conta = chaveDaConta(login);
  const origem = chaveDoIp(ip);

  const espera = await segundosDeEspera([conta, origem]);
  if (espera > 0) {
    return {
      erro: `Muitas tentativas. Tente de novo em ${descreverEspera(espera)}.`,
      valores,
    };
  }

  // CPF com dígito errado não pode ter conta; ainda assim conta como falha
  // do IP, para não servir de teste grátis.
  if (!porEmail && !cpfValido(cpf)) {
    await registrarFalha(origem, LIMITE.ip);
    return { erro: ENTRADA_RECUSADA, valores };
  }

  try {
    const cabecalhos = await headers();
    if (porEmail) {
      await auth.api.signInEmail({
        body: { email: login, password: senha },
        headers: cabecalhos,
      });
    } else {
      await auth.api.signInUsername({
        body: { username: login, password: senha },
        headers: cabecalhos,
      });
    }
  } catch (erro) {
    if (erro instanceof APIError) {
      await Promise.all([
        registrarFalha(conta, LIMITE.conta),
        registrarFalha(origem, LIMITE.ip),
      ]);
      return { erro: ENTRADA_RECUSADA, valores };
    }
    throw erro;
  }

  await limparFalhas(conta);
  redirect("/painel");
}

const esquemaDeCadastro = z.object({
  nome: z.string().min(2, "Informe seu nome.").max(120),
  email: z.email("Informe um e-mail válido.").max(254),
  senha: z
    .string()
    .min(
      TAMANHO_MINIMO_DA_SENHA,
      `Use pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`,
    )
    .max(128, "Use no máximo 128 caracteres."),
});

export async function criarConta(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const valores = {
    nome: texto(formulario, "nome"),
    email: texto(formulario, "email"),
  };
  const lido = esquemaDeCadastro.safeParse({
    ...valores,
    senha: senhaDe(formulario, "senha"),
  });
  if (!lido.success) return { campos: errosPorCampo(lido.error), valores };

  const ip = await ipDaRequisicao();
  const origem = chaveDoCadastro(ip);
  const espera = await segundosDeEspera([origem]);
  if (espera > 0) {
    return {
      erro: `Muitos cadastros deste endereço. Tente de novo em ${descreverEspera(espera)}.`,
      valores,
    };
  }
  // Todo cadastro conta, com sucesso ou não: é um limite de volume.
  await registrarFalha(origem, LIMITE.cadastro);

  try {
    await auth.api.signUpEmail({
      body: {
        name: lido.data.nome,
        email: lido.data.email.toLowerCase(),
        password: lido.data.senha,
      },
      headers: await headers(),
    });
  } catch (erro) {
    if (erro instanceof APIError) {
      // Não dizemos "este e-mail já existe". A confirmação por e-mail, que
      // fecha de vez essa brecha, entra junto com o envio de e-mails.
      return {
        erro: "Não foi possível criar a conta com esses dados. Se você já tem cadastro, entre com seu e-mail.",
        valores,
      };
    }
    throw erro;
  }

  redirect("/comecar");
}

const esquemaDaEmpresa = z.object({
  empresa: z.string().min(2, "Informe o nome da empresa.").max(120),
  unidade: z.string().min(2, "Informe o nome da unidade.").max(120),
});

export async function criarEmpresa(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const sessao = await obterSessao();
  if (!sessao) redirect("/entrar");

  const valores = {
    empresa: texto(formulario, "empresa"),
    unidade: texto(formulario, "unidade"),
  };
  const lido = esquemaDaEmpresa.safeParse(valores);
  if (!lido.success) return { campos: errosPorCampo(lido.error), valores };

  // Quem já está em uma empresa não cria outra por aqui.
  const jaTem = await carregarContextoDaEmpresa(sessao.user.id);
  if (jaTem) redirect("/painel");

  await criarOrganizacao({
    usuarioId: sessao.user.id,
    nomeDaEmpresa: lido.data.empresa,
    nomeDaUnidade: lido.data.unidade,
    ip: await ipDaRequisicao(),
  });

  redirect("/painel");
}

const esquemaDeTroca = z
  .object({
    atual: z.string().min(1, "Informe a senha atual."),
    nova: z
      .string()
      .min(
        TAMANHO_MINIMO_DA_SENHA,
        `Use pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`,
      )
      .max(128, "Use no máximo 128 caracteres."),
  })
  .refine((d) => d.atual !== d.nova, {
    path: ["nova"],
    message: "A senha nova precisa ser diferente da provisória.",
  });

export async function trocarSenha(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const sessao = await obterSessao();
  if (!sessao) redirect("/entrar");

  const lido = esquemaDeTroca.safeParse({
    atual: senhaDe(formulario, "atual"),
    nova: senhaDe(formulario, "nova"),
  });
  if (!lido.success) return { campos: errosPorCampo(lido.error) };

  try {
    await auth.api.changePassword({
      body: {
        currentPassword: lido.data.atual,
        newPassword: lido.data.nova,
        // Quem conhecia a senha provisória perde qualquer sessão aberta.
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
  } catch (erro) {
    if (erro instanceof APIError)
      return { campos: { atual: "Senha atual incorreta." } };
    throw erro;
  }

  await db
    .update(user)
    .set({ trocarSenha: false })
    .where(eq(user.id, sessao.user.id));
  redirect("/painel");
}

export async function sair(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/entrar");
}
