"use server";

// As ações que a tela chama. Toda exportação daqui é um endereço público: cada
// uma tira a empresa da sessão, e o serviço confere a permissão.

import { revalidatePath } from "next/cache";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import * as cargos from "./cargos";
import * as convites from "./convites";
import * as pessoas from "./pessoas";
import { AcessoNegado, type Ator } from "./pode";
import { RegraDeNegocio } from "./regra";

export type EstadoDaEquipe = EstadoDoFormulario & {
  /** Senha provisória: vem só nesta resposta. Não guardar no navegador. */
  senha?: string;
  /** Do que acabou de ser criado: o cargo, ou a pessoa (membroId). */
  id?: string;
};

function texto(formulario: FormData, nome: string): string {
  const valor = formulario.get(nome);
  return typeof valor === "string" ? valor : "";
}

const textos = (formulario: FormData, nome: string) =>
  formulario.getAll(nome).filter((v): v is string => typeof v === "string");

async function agir(
  pagina: string,
  operacao: (ator: Ator, ip: string) => Promise<EstadoDaEquipe>,
  valores?: Record<string, string>,
): Promise<EstadoDaEquipe> {
  // Fora do try: o redirect de quem não está logado funciona lançando.
  const { ator } = await exigirContexto();
  const ip = await ipDaRequisicao();
  try {
    const resposta = await operacao(ator, ip);
    revalidatePath(pagina);
    return resposta;
  } catch (erro) {
    if (erro instanceof RegraDeNegocio && erro.campo) {
      return { campos: { [erro.campo]: erro.message }, valores };
    }
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return { erro: erro.message, valores };
    }
    throw erro;
  }
}

const CARGOS = "/empresa/cargos";
const PESSOAS = "/pessoas";

function dadosDoCargo(f: FormData) {
  return {
    nome: texto(f, "nome"),
    descricao: texto(f, "descricao"),
    permissoes: textos(f, "permissoes"),
  };
}

export async function criarCargo(_a: EstadoDaEquipe, f: FormData) {
  const dados = dadosDoCargo(f);
  const { nome, descricao } = dados;
  return agir(
    CARGOS,
    async (ator, ip) => {
      const { id } = await cargos.criarCargo(ator, dados, ip);
      return { aviso: "Cargo criado.", id };
    },
    { nome, descricao },
  );
}

export async function editarCargo(_a: EstadoDaEquipe, f: FormData) {
  const dados = dadosDoCargo(f);
  const { nome, descricao } = dados;
  return agir(
    CARGOS,
    async (ator, ip) => {
      const versao = texto(f, "versao");
      await cargos.editarCargo(ator, texto(f, "id"), { ...dados, versao }, ip);
      return { aviso: "Cargo salvo." };
    },
    { nome, descricao },
  );
}

export async function excluirCargo(_a: EstadoDaEquipe, f: FormData) {
  return agir(CARGOS, async (ator, ip) => {
    await cargos.excluirCargo(ator, texto(f, "id"), ip);
    return { aviso: "Cargo excluído." };
  });
}

export async function criarAcessoPorCpf(_a: EstadoDaEquipe, f: FormData) {
  const nome = texto(f, "nome");
  const cargoId = texto(f, "cargoId");
  // O CPF não volta em `valores`: o formulário o mantém sozinho.
  return agir(
    PESSOAS,
    async (ator, ip) => {
      const dados = { nome, cpf: texto(f, "cpf"), cargoId };
      const criado = await pessoas.criarAcessoPorCpf(ator, dados, ip);
      return { senha: criado.senha, id: criado.membroId, valores: { nome } };
    },
    { nome, cargoId },
  );
}

export async function gerarNovaSenha(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) =>
    pessoas.gerarNovaSenha(ator, texto(f, "membroId"), ip),
  );
}

export async function convidarPessoa(_a: EstadoDaEquipe, f: FormData) {
  const nome = texto(f, "nome");
  const email = texto(f, "email");
  const cargoId = texto(f, "cargoId");
  return agir(
    PESSOAS,
    async (ator, ip) => {
      await convites.convidar(ator, { nome, email, cargoId }, ip);
      return { aviso: `Convite criado para ${nome.trim()}.` };
    },
    { nome, email, cargoId },
  );
}

export async function reenviarConvite(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    await convites.reenviarConvite(ator, texto(f, "conviteId"), ip);
    return { aviso: "Convite reenviado." };
  });
}

export async function cancelarConvite(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    await convites.cancelarConvite(ator, texto(f, "conviteId"), ip);
    return { aviso: "Convite cancelado." };
  });
}

export async function mudarCargoDoConvite(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    const id = texto(f, "conviteId");
    const cargoId = texto(f, "cargoId");
    await convites.mudarCargoDoConvite(ator, id, cargoId, ip);
    return { aviso: "Cargo do convite salvo." };
  });
}

export async function definirCargos(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    const id = texto(f, "membroId");
    await pessoas.definirCargos(ator, id, textos(f, "cargos"), ip);
    return { aviso: "Cargos salvos." };
  });
}

/** Campo: `membroId`. */
export async function suspenderPessoa(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    await pessoas.suspenderPessoa(ator, texto(f, "membroId"), ip);
    return { aviso: "Acesso suspenso." };
  });
}

/** Campo: `membroId`. */
export async function reativarPessoa(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    await pessoas.reativarPessoa(ator, texto(f, "membroId"), ip);
    return { aviso: "Acesso reativado." };
  });
}

export async function adicionarVarias(dados: {
  cargoId?: string | null;
  linhas: pessoas.Linha[];
}): Promise<{ erro?: string; resultados?: pessoas.ResultadoDaLinha[] }> {
  const { ator } = await exigirContexto();
  const ip = await ipDaRequisicao();
  // O argumento vem do navegador: o tipo não garante nada.
  const linhas = Array.isArray(dados?.linhas)
    ? dados.linhas.map((l) => ({ ...l }))
    : [];
  const cargoId =
    typeof dados?.cargoId === "string" ? dados.cargoId : undefined;
  try {
    const resultados = await pessoas.adicionarVarias(
      ator,
      { cargoId, linhas },
      ip,
    );
    revalidatePath(PESSOAS);
    return { resultados };
  } catch (erro) {
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return { erro: erro.message };
    }
    throw erro;
  }
}
