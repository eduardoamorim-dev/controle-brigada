// O Sair das telas de acesso (Começar, Empresa suspensa, Convite), num lugar
// só, na mesma ordem do Sair do menu da conta:
//   1. tira do aparelho a marca e os pacotes guardados para usar sem sinal;
//   2. se o aparelho não deixou apagar, PARA e devolve "ficou": a sessão ainda
//      está aberta, e a tela pergunta se a pessoa sai mesmo assim;
//   3. encerra a sessão no servidor;
//   4. só com a sessão encerrada de fato: avisa as outras abas (a janela sem
//      sinal de outra aba para de gravar em nome de quem saiu) e apaga os
//      rascunhos.
// A fila de inspeções concluídas fica no aparelho (ver `limpar-aparelho.ts`).

export type FimDoSair =
  /** A sessão encerrou; o aparelho ficou sem marca, pacote e rascunho. */
  | { saiu: true }
  /** O aparelho não deixou apagar. Nada foi encerrado. */
  | { ficou: true }
  /** A sessão pode continuar aberta: a pessoa precisa saber. */
  | { erro: string };

export type PassosDoSair = {
  /** Devolve se o aparelho ficou limpo. */
  limparAparelho: () => Promise<boolean>;
  /** Encerra a sessão; devolve o erro, se não deu. */
  encerrar: () => Promise<{ erro?: string }>;
  avisarQueAContaSaiu: () => void;
  apagarTodosOsRascunhos: () => void;
};

export async function encerrarSessao(
  passos: PassosDoSair,
  { mesmoSemApagar = false }: { mesmoSemApagar?: boolean } = {},
): Promise<FimDoSair> {
  // Na segunda vez ("Sair mesmo assim") a limpeza já foi tentada: não se
  // espera o prazo do aparelho de novo.
  if (!mesmoSemApagar && !(await passos.limparAparelho())) {
    return { ficou: true };
  }
  const { erro } = await passos.encerrar();
  if (erro) return { erro };
  passos.avisarQueAContaSaiu();
  passos.apagarTodosOsRascunhos();
  return { saiu: true };
}
