"use server";

// As ações que a tela chama. Toda exportação daqui é um endereço público: cada
// uma tira a empresa da sessão, e o serviço confere a permissão.
//
// Recusa vem em `erro`, ou em `campos` quando é de um campo só. As consultas
// (estruturaDaEmpresa, arvoreDaEdificacao, pessoasSoAqui, estruturaPronta) ficam em consulta.ts e são
// chamadas pela própria página.

import { HaEquipamentoEmUso } from "@/modulos/equipamentos/bloqueio";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { agir as agirCom, texto, textos } from "@/modulos/organizacoes/agir";
import type { Ator } from "@/modulos/organizacoes/pode";
import * as edificacoes from "./edificacoes";
import * as locais from "./locais";
import * as unidades from "./unidades";

export type EstadoDaEstrutura = EstadoDoFormulario & {
  /** Do que acabou de ser criado. */
  ids?: string[];
  /** Não arquivou: quantos equipamentos em uso há no lugar. */
  comEquipamento?: number;
  /** Ao arquivar: quantos têm cargo só ali e ficam sem acesso ao lugar. */
  pessoasSoAqui?: number;
  /** Mover edificação: nada foi gravado. Mostrar e reenviar com `confirmacao`. */
  confirmar?: edificacoes.Afetados;
};

// A tela nova (/predios) e a de antes, enquanto as duas existirem.
const PAGINA = ["/predios", "/empresa/estrutura"] as const;

function arquivado(feito: string, pessoas: number): EstadoDaEstrutura {
  const resto =
    pessoas === 0
      ? ""
      : pessoas === 1
        ? " 1 pessoa tem cargo só aqui e fica sem acesso a este lugar até ele voltar."
        : ` ${pessoas} pessoas têm cargo só aqui e ficam sem acesso a este lugar até ele voltar.`;
  return { aviso: `${feito}${resto}`, pessoasSoAqui: pessoas };
}

const agir = (
  operacao: (ator: Ator, ip: string) => Promise<EstadoDaEstrutura>,
  valores?: Record<string, string>,
) =>
  agirCom<EstadoDaEstrutura>(
    PAGINA,
    async (ator, ip) => {
      try {
        return await operacao(ator, ip);
      } catch (erro) {
        if (!(erro instanceof HaEquipamentoEmUso)) throw erro;
        return { erro: erro.message, comEquipamento: erro.quantos, valores };
      }
    },
    valores,
  );

/** Campos: `nome`. */
export async function criarUnidade(_a: EstadoDaEstrutura, f: FormData) {
  const nome = texto(f, "nome");
  return agir(
    async (ator, ip) => {
      const { id } = await unidades.criarUnidade(ator, nome, ip);
      return { aviso: "Unidade adicionada.", ids: [id] };
    },
    { nome },
  );
}

/** Campos: `id`, `nome`, `versao`. */
export async function renomearUnidade(_a: EstadoDaEstrutura, f: FormData) {
  const nome = texto(f, "nome");
  return agir(
    async (ator, ip) => {
      const dados = { nome, versao: texto(f, "versao") };
      await unidades.renomearUnidade(ator, texto(f, "id"), dados, ip);
      return { aviso: "Nome salvo." };
    },
    { nome },
  );
}

/** Campos: `id`. */
export async function arquivarUnidade(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const r = await unidades.arquivarUnidade(ator, id, true, ip);
    return arquivado(`${r.nome} arquivada.`, r.pessoasSoAqui);
  });
}

/** Campos: `id`. */
export async function reativarUnidade(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const { nome } = await unidades.arquivarUnidade(ator, id, false, ip);
    return { aviso: `${nome} reativada.` };
  });
}

/** Campos: `ids` (um por item, na ordem nova). */
export async function reordenarUnidades(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    await unidades.reordenarUnidades(ator, textos(f, "ids"), ip);
    return { aviso: "Ordem salva." };
  });
}

/** Vários nomes: um campo por nome, ou um texto com um por linha. */
const linhas = (f: FormData, campo: string) =>
  textos(f, campo).flatMap((v) => v.split(/\r?\n/));

/**
 * Campos: `unidadeId`, `nome`, `pavimentos` (um por nome, de baixo para cima;
 * "Só o térreo" manda só "Térreo"), `setores` (repetidos em cada um).
 */
export async function criarEdificacao(_a: EstadoDaEstrutura, f: FormData) {
  const nome = texto(f, "nome");
  return agir(
    async (ator, ip) => {
      const dados = {
        unidadeId: texto(f, "unidadeId"),
        nome,
        pavimentos: linhas(f, "pavimentos"),
        setores: linhas(f, "setores"),
      };
      const nova = await edificacoes.criarEdificacao(ator, dados, ip);
      const quantos =
        nova.pavimentos === 1 ? "1 pavimento" : `${nova.pavimentos} pavimentos`;
      return {
        aviso: `${nova.nome} criado com ${quantos}.`,
        ids: [nova.id],
      };
    },
    { nome },
  );
}

/** Campos: `id`, `nome`, `versao`. */
export async function renomearEdificacao(_a: EstadoDaEstrutura, f: FormData) {
  const nome = texto(f, "nome");
  return agir(
    async (ator, ip) => {
      const dados = { nome, versao: texto(f, "versao") };
      await edificacoes.renomearEdificacao(ator, texto(f, "id"), dados, ip);
      return { aviso: "Nome salvo." };
    },
    { nome },
  );
}

/**
 * Campos: `id`, `unidadeId` (destino), `versao`, `confirmacao` (a que veio em
 * `confirmar`, quando mover muda o que alguém alcança).
 */
export async function moverEdificacao(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const dados = {
      unidadeId: texto(f, "unidadeId"),
      versao: texto(f, "versao"),
      confirmacao: texto(f, "confirmacao"),
    };
    const id = texto(f, "id");
    const r = await edificacoes.moverEdificacao(ator, id, dados, ip);
    if (r.confirmar) return { confirmar: r.confirmar };
    return { aviso: `${r.nome} agora está em ${r.unidade}.` };
  });
}

/** Campos: `id`. */
export async function arquivarEdificacao(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const r = await edificacoes.arquivarEdificacao(ator, id, true, ip);
    return arquivado(`${r.nome} arquivado.`, r.pessoasSoAqui);
  });
}

/** Campos: `id`. */
export async function reativarEdificacao(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const { nome } = await edificacoes.arquivarEdificacao(ator, id, false, ip);
    return { aviso: `${nome} reativado.` };
  });
}

/** Campos: `unidadeId`, `ids`. */
export async function reordenarEdificacoes(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const dados = { unidadeId: texto(f, "unidadeId"), ids: textos(f, "ids") };
    await edificacoes.reordenarEdificacoes(ator, dados, ip);
    return { aviso: "Ordem salva." };
  });
}

const lugarDoLocal = (f: FormData) => ({
  edificacaoId: texto(f, "edificacaoId"),
  paiId: texto(f, "paiId") || null,
});

/**
 * Um ou muitos. Campos: `edificacaoId`, `paiId` (vazio: direto na edificação),
 * `tipo`, `nomes`, `setores` (só em "Criar vários andares").
 */
export async function criarLocais(_a: EstadoDaEstrutura, f: FormData) {
  const tipo = texto(f, "tipo");
  const nomes = linhas(f, "nomes");
  return agir(
    async (ator, ip) => {
      const dados = {
        ...lugarDoLocal(f),
        tipo,
        nomes,
        setores: linhas(f, "setores"),
      };
      const { ids, onde } = await locais.criarLocais(ator, dados, ip);
      const quantos =
        ids.length === 1
          ? "1 local adicionado"
          : `${ids.length} locais adicionados`;
      return { aviso: `${quantos}${onde ? ` em ${onde}` : ""}.`, ids };
    },
    { tipo, nomes: nomes.join("\n") },
  );
}

/** Campos: `id`, `nome`, `tipo`, `versao`. */
export async function editarLocal(_a: EstadoDaEstrutura, f: FormData) {
  const nome = texto(f, "nome");
  const tipo = texto(f, "tipo");
  return agir(
    async (ator, ip) => {
      const dados = { nome, tipo, versao: texto(f, "versao") };
      await locais.editarLocal(ator, texto(f, "id"), dados, ip);
      return { aviso: "Local salvo." };
    },
    { nome, tipo },
  );
}

/** Campos: `id`, `paiId` (vazio: direto na edificação), `versao`. */
export async function moverLocal(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const dados = {
      paiId: texto(f, "paiId") || null,
      versao: texto(f, "versao"),
    };
    const r = await locais.moverLocal(ator, texto(f, "id"), dados, ip);
    return {
      aviso: r.onde
        ? `${r.nome} movido para ${r.onde}.`
        : `${r.nome} agora está direto na edificação.`,
    };
  });
}

/** Campos: `id`. */
export async function arquivarLocal(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const { nome } = await locais.arquivarLocal(ator, id, true, ip);
    return { aviso: `${nome} arquivado.` };
  });
}

/** Campos: `id`. */
export async function reativarLocal(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const id = texto(f, "id");
    const { nome } = await locais.arquivarLocal(ator, id, false, ip);
    return { aviso: `${nome} reativado.` };
  });
}

/** Campos: `edificacaoId`, `paiId`, `ids`. */
export async function reordenarLocais(_a: EstadoDaEstrutura, f: FormData) {
  return agir(async (ator, ip) => {
    const dados = { ...lugarDoLocal(f), ids: textos(f, "ids") };
    await locais.reordenarLocais(ator, dados, ip);
    return { aviso: "Ordem salva." };
  });
}
