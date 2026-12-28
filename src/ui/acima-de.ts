// Para onde o "Voltar" do cabeçalho de espera leva: um nível acima no endereço.
// Onde esse nível não é uma página, o lugar de onde a pessoa veio.
const SEM_PAGINA_ACIMA: [RegExp, string][] = [
  [/^\/equipamentos\//, "/equipamentos"],
  [/^\/rondas\/checklists\//, "/rondas?aba=checklists"],
  [/^\/configuracoes\/cargos\//, "/configuracoes?aba=cargos"],
];

export function acimaDe(caminho: string): string {
  return (
    SEM_PAGINA_ACIMA.find(([rota]) => rota.test(caminho))?.[1] ??
    (caminho.replace(/\/(inspecoes|inspecionar)\/[^/]+$|\/[^/]+$/, "") ||
      "/painel")
  );
}
