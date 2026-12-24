// Os equipamentos escolhidos na lista, na ficha ou no cadastro chegam à tela de
// impressão pelo aparelho: duzentos ids não cabem bem no endereço.

const CHAVE = "brigada:etiquetas";

export const ENDERECO_DOS_ESCOLHIDOS = "/equipamentos/etiquetas?escolhidos=1";

export function guardarEscolhidos(ids: string[]) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(ids));
  } catch {}
}

export function lerEscolhidos(): string[] {
  try {
    const lido = JSON.parse(sessionStorage.getItem(CHAVE) ?? "[]");
    return Array.isArray(lido) ? lido.filter((i) => typeof i === "string") : [];
  } catch {
    return [];
  }
}
