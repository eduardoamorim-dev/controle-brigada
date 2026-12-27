"use server";

// As ações que a tela chama. Toda exportação daqui é um endereço público: cada
// uma tira a empresa da sessão, e o serviço confere a permissão.

import { revalidatePath } from "next/cache";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir as agirCom, type Revalidar, texto, textos } from "./agir";
import * as cargos from "./cargos";
import * as convites from "./convites";
import * as empresa from "./dados-da-empresa";
import * as pessoas from "./pessoas";
import { AcessoNegado, type Ator } from "./pode";
import { RegraDeNegocio } from "./regra";

export type EstadoDaEquipe = EstadoDoFormulario & {
  /** Senha provisória: vem só nesta resposta. Não guardar no navegador. */
  senha?: string;
  /** Do que acabou de ser criado: o cargo, ou a pessoa (membroId). */
  id?: string;
};

const agir = (
  pagina: string | readonly Revalidar[],
  operacao: (ator: Ator, ip: string) => Promise<EstadoDaEquipe>,
  valores?: Record<string, string>,
) => agirCom<EstadoDaEquipe>(pagina, operacao, valores);

// Os endereços de hoje e o de Configurações, enquanto as duas telas existirem.
const CARGOS = ["/empresa/cargos", "/configuracoes"] as const;
const DADOS = ["/empresa/dados", "/configuracoes"] as const;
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
    // Mudar as permissões muda o menu de quem tem o cargo.
    [...CARGOS, { layout: "/(app)" }],
    async (ator, ip) => {
      const versao = texto(f, "versao");
      await cargos.editarCargo(ator, texto(f, "id"), { ...dados, versao }, ip);
      return { aviso: "Cargo salvo." };
    },
    { nome, descricao },
  );
}

/** Campos: `nome` e `versao` (a que a página leu). */
export async function salvarDadosDaEmpresa(_a: EstadoDaEquipe, f: FormData) {
  const nome = texto(f, "nome");
  const resposta = await agir(
    DADOS,
    async (ator, ip) => {
      const { mudou, ...gravados } = await empresa.editarDadosDaEmpresa(
        ator,
        { nome, versao: texto(f, "versao") },
        ip,
      );
      // Em `valores` vai o nome como ficou gravado, sem os espaços a mais.
      return {
        aviso: mudou ? "Dados salvos." : "Nada mudou.",
        valores: gravados,
      };
    },
    { nome },
  );
  // O nome da empresa aparece no menu de todas as páginas.
  if (resposta.aviso) revalidatePath("/(app)", "layout");
  return resposta;
}

export async function excluirCargo(_a: EstadoDaEquipe, f: FormData) {
  return agir(CARGOS, async (ator, ip) => {
    await cargos.excluirCargo(ator, texto(f, "id"), ip);
    return { aviso: "Cargo excluído." };
  });
}

/** Os dois campos de "Onde vale": no máximo um vem preenchido. */
const lugarDoFormulario = (f: FormData) => ({
  unidadeId: texto(f, "unidadeId"),
  edificacaoId: texto(f, "edificacaoId"),
});

/**
 * `cargoId` (empresa inteira), `cargoId|unidade|id` ou `cargoId|edificacao|id`.
 * Qualquer outra forma recusa o pedido todo: texto malformado não pode virar
 * "empresa inteira", nem ao dar nem ao tirar.
 */
function cargoNoLugar(valor: string): pessoas.CargoNoLugar {
  const partes = valor.split("|");
  const [cargoId, tipo, id] = partes;
  if (partes.length === 1) return { cargoId };
  if (partes.length === 3 && id) {
    if (tipo === "unidade") return { cargoId, unidadeId: id };
    if (tipo === "edificacao") return { cargoId, edificacaoId: id };
  }
  throw new RegraDeNegocio("Escolha onde vale.", "onde");
}

export async function criarAcessoPorCpf(_a: EstadoDaEquipe, f: FormData) {
  const nome = texto(f, "nome");
  const cargoId = texto(f, "cargoId");
  // O CPF não volta em `valores`: o formulário o mantém sozinho.
  return agir(
    PESSOAS,
    async (ator, ip) => {
      const lugar = lugarDoFormulario(f);
      const dados = { nome, cpf: texto(f, "cpf"), cargoId, ...lugar };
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
      const dados = { nome, email, cargoId, ...lugarDoFormulario(f) };
      await convites.convidar(ator, dados, ip);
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
    // Sem os campos, o convite fica onde está: a tela de hoje não os manda.
    // "Empresa inteira" é o campo presente e vazio.
    const lugar =
      f.has("unidadeId") || f.has("edificacaoId")
        ? lugarDoFormulario(f)
        : undefined;
    await convites.mudarCargoDoConvite(ator, id, cargoId, ip, lugar);
    return { aviso: "Cargo do convite salvo." };
  });
}

export async function definirCargos(_a: EstadoDaEquipe, f: FormData) {
  return agir(PESSOAS, async (ator, ip) => {
    const id = texto(f, "membroId");
    // A tela nova manda `formato=mudancas` com `entram` e `saem`; a de hoje, só
    // `cargos`. Pelo campo, e não pelas listas: salvar sem mudar nada não pode
    // virar "tire todos".
    const entram = textos(f, "entram").map(cargoNoLugar);
    const saem = textos(f, "saem").map(cargoNoLugar);
    const mudanca =
      texto(f, "formato") === "mudancas"
        ? { entram, saem }
        : textos(f, "cargos");
    await pessoas.definirCargos(ator, id, mudanca, ip);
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
  unidadeId?: string | null;
  edificacaoId?: string | null;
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
      {
        cargoId,
        unidadeId: dados?.unidadeId,
        edificacaoId: dados?.edificacaoId,
        linhas,
      },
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
