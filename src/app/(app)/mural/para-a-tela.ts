// O que sai do servidor para o navegador nas listas do Mural.
//
// A lista é um componente do navegador (`"use client"`): tudo o que a página
// lhe passa vai na resposta, mesmo o que nunca aparece. Por isso a página não
// passa o que a consulta devolve: passa só o que a lista usa, campo por campo.
// Campo novo na consulta não sai daqui sem alguém escrevê-lo aqui.
//
// O texto do aviso tem até 4.000 letras e a lista mostra só o começo: o texto
// inteiro vai só para a janela, quando a pessoa abre o aviso.

import type { avisosQueCuido, mural } from "@/modulos/mural/consulta";

type NoMural = Awaited<ReturnType<typeof mural>>;
type QueCuido = NonNullable<Awaited<ReturnType<typeof avisosQueCuido>>>;

/** Quanto do texto vai para a lista: sobra para duas linhas largas. */
export const COMECO_DO_TEXTO = 240;

const comeco = (texto: string) => {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > COMECO_DO_TEXTO
    ? `${limpo.slice(0, COMECO_DO_TEXTO).trimEnd()}…`
    : limpo;
};

/** A aba No mural como a tela a recebe. */
export function muralParaATela(lista: NoMural) {
  return {
    aba: "mural" as const,
    itens: lista.itens.map((a) => ({
      id: a.id,
      titulo: a.titulo,
      comeco: comeco(a.texto),
      prioridade: a.prioridade,
      valeDe: a.valeDe,
      valeAte: a.valeAte,
      lugar: a.lugar,
      // Só o sim ou não: a hora da leitura a lista não mostra.
      lido: Boolean(a.lidoEm),
      mudouDepoisDeLido: a.mudouDepoisDeLido,
    })),
    total: lista.total,
    temMais: lista.temMais,
  };
}

/** A aba Avisos que cuido como a tela a recebe. */
export function cuidoParaATela(lista: QueCuido) {
  return {
    aba: "cuido" as const,
    itens: lista.itens.map((a) => ({
      id: a.id,
      titulo: a.titulo,
      prioridade: a.prioridade,
      valeDe: a.valeDe,
      valeAte: a.valeAte,
      lugar: a.lugar,
      situacao: a.situacao,
      leituras: a.leituras,
      leiturasAntesDaEdicao: a.leiturasAntesDaEdicao,
    })),
    total: lista.total,
    temMais: lista.temMais,
  };
}

export type MuralNaTela = ReturnType<typeof muralParaATela>;
export type CuidoNaTela = ReturnType<typeof cuidoParaATela>;
