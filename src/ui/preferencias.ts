// As preferências de tela que não são o tema: a letra compacta e o menu
// lateral recolhido. Moram como o tema (alternar-tema.tsx): um atributo em
// <html>, que o CSS lê, e um cookie de um ano, que o script de layout.tsx
// aplica antes da primeira pintura. Não há tabela nem conta envolvida: a
// escolha é deste navegador.

function alternar(atributo: string, valor: string, cookie: string) {
  const raiz = document.documentElement;
  const ligado = raiz.getAttribute(atributo) === valor;
  if (ligado) raiz.removeAttribute(atributo);
  else raiz.setAttribute(atributo, valor);
  // biome-ignore lint/suspicious/noDocumentCookie: preferência de tela, sem dado sensível
  document.cookie = ligado
    ? `${cookie}=; path=/; max-age=0; SameSite=Lax`
    : `${cookie}=${valor}; path=/; max-age=31536000; SameSite=Lax`;
}

/** Letra 14, linha de tabela 36 e controle 36, no lugar de 16, 40 e 40. */
export function alternarDensidade() {
  alternar("data-densidade", "compacta", "densidade");
}

/** Menu lateral só com ícones (56 px) ou com os nomes (256 px). */
export function alternarMenuLateral() {
  alternar("data-menu", "recolhido", "menu");
}
