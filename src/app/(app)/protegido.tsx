import type { ReactNode } from "react";
import { AcessoNegado } from "@/modulos/organizacoes/pode";
import { SemAcesso } from "./sem-acesso";

/**
 * Troca o AcessoNegado de uma página pela tela de "sem acesso". Precisa ser
 * no servidor: em produção o error.tsx recebe o erro sem nome nem mensagem
 * e não saberia dizer que foi falta de permissão.
 *
 * Só alcança o que o próprio componente lança, não o que os filhos dele
 * lançam depois. Por isso o `exigir()` fica no corpo do conteúdo da página.
 */
export function protegido(Conteudo: () => Promise<ReactNode>) {
  return async function ConteudoProtegido() {
    try {
      return await Conteudo();
    } catch (erro) {
      // Todo o resto segue: redirect() também funciona lançando erro.
      if (erro instanceof AcessoNegado) return <SemAcesso />;
      throw erro;
    }
  };
}
