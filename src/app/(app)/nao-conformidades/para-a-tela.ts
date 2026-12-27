// O que sai do servidor para o navegador nesta tela.
//
// A lista e a janela são componentes do navegador (`"use client"`): tudo o que
// a página lhes passa vai na resposta, mesmo o que nunca aparece. Por isso a
// página não passa o que a consulta devolve: passa só o que a tela usa, campo
// por campo. Campo novo na consulta não sai daqui sem alguém escrevê-lo aqui.
//
// O que fica de fora de propósito: o id do responsável de cada linha (com as
// opções do filtro, daria o nome a quem não vê nomes naquele prédio), o id de
// quem abriu, o id da empresa e os dados crus de cada andamento.

import type {
  fichaDaNaoConformidade,
  listarNaoConformidades,
} from "@/modulos/rondas/consulta";

type Lista = Awaited<ReturnType<typeof listarNaoConformidades>>;
type Ficha = NonNullable<Awaited<ReturnType<typeof fichaDaNaoConformidade>>>;

/** A lista como a tela a recebe. */
export function listaParaATela(lista: Lista) {
  return {
    itens: lista.itens.map((n) => ({
      id: n.id,
      numero: n.numero,
      titulo: n.titulo,
      gravidade: n.gravidade,
      situacao: n.situacao,
      prazo: n.prazo,
      atrasada: n.atrasada,
      codigo: n.codigo,
      tipo: n.tipo,
      // O nome só vem onde a pessoa vê nomes; sem ele, a tela diz "Definido".
      temResponsavel: n.temResponsavel,
      responsavel: n.responsavel,
      endereco: n.endereco,
    })),
    temMais: lista.temMais,
    numeros: lista.numeros,
    abas: lista.abas,
    veNomes: lista.veNomes,
    total: lista.total,
    opcoes: lista.opcoes,
  };
}

/** Os ids das fotos guardados nos dados de um andamento, e mais nada deles. */
const fotosDe = (dados: unknown): string[] => {
  const ids = (dados as { fotoIds?: unknown } | null)?.fotoIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];
};

/** A não-conformidade como a janela a recebe. */
export function fichaParaATela(ficha: Ficha) {
  // O id do responsável só vai para quem pode trocá-lo e o vê na lista de
  // pessoas (quem trata e vê nomes): o diálogo o usa para vir marcado. Para os
  // outros basta saber que há um.
  const marcado =
    ficha.podeTratar &&
    ficha.responsaveis.some((r) => r.id === ficha.responsavelId)
      ? ficha.responsavelId
      : null;
  return {
    id: ficha.id,
    numero: ficha.numero,
    titulo: ficha.titulo,
    gravidade: ficha.gravidade,
    situacao: ficha.situacao,
    prazo: ficha.prazo,
    observacao: ficha.observacao,
    versao: ficha.versao,
    deRonda: ficha.rondaId !== null,
    temResponsavel: ficha.responsavelId !== null,
    responsavelMarcado: marcado,
    responsavel: ficha.responsavel,
    equipamento: {
      id: ficha.equipamento.id,
      codigo: ficha.equipamento.codigo,
      retirado: ficha.equipamento.retirado,
      endereco: ficha.equipamento.endereco,
    },
    andamentos: ficha.andamentos.map((a) => ({
      id: a.id,
      acao: a.acao,
      texto: a.texto,
      em: a.em,
      autor: a.autor,
      fotoIds: fotosDe(a.dados),
    })),
    fotoIds: ficha.fotos.map((f) => f.id),
    podeTratar: ficha.podeTratar,
    podeContar: ficha.podeContar,
    podeReabrir: ficha.podeReabrir,
    responsaveis: ficha.responsaveis,
  };
}

export type ListaNaTela = ReturnType<typeof listaParaATela>;
export type FichaNaTela = ReturnType<typeof fichaParaATela>;
