// PROVISÓRIO, até a segunda parte da tela de Prédios (documentos, processos,
// exigências e vistorias dentro da ficha). Enquanto isso a Regularização de
// hoje continua no endereço dela, e a ficha do prédio aponta para lá já com o
// prédio escolhido. A chave é a que a página de hoje lê (`edificacaoId`).
export const enderecoDaRegularizacao = (edificacaoId?: string | null) =>
  edificacaoId
    ? `/regularizacao?edificacaoId=${encodeURIComponent(edificacaoId)}`
    : "/regularizacao";
