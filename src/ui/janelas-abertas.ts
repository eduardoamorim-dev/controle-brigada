const JANELAS =
  "[role=dialog][data-state=open], [role=alertdialog][data-state=open]";

/**
 * O que está aberto E à vista. Só o seletor não basta: a página de onde a
 * pessoa saiu fica guardada, escondida (o `Activity` do React, que o Next usa
 * no voltar), e a janela que estava aberta nela continua no documento marcada
 * como aberta. Contada, ela fazia toda janela fechada largar o foco no corpo
 * da página.
 */
export const janelasAbertas = (seletor = JANELAS) =>
  [...document.querySelectorAll(seletor)].filter(
    (j) => j.getClientRects().length > 0,
  );
