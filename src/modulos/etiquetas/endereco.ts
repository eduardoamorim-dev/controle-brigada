// O endereço que vai dentro do QR Code. Sem banco: o proxy usa a conferência.

/** O código sorteado de cada equipamento: 16 letras, números, "-" ou "_". */
export const ehCodigoDoQr = (valor: unknown): valor is string =>
  typeof valor === "string" && /^[A-Za-z0-9_-]{16}$/.test(valor);

export const caminhoDaEtiqueta = (codigo: string) => `/q/${codigo}`;

export type Impressao =
  /** Endereço definitivo: pode colar. */
  | "liberada"
  /** Fora de produção: sai com "TESTE" escrito. */
  | "teste"
  /** Produção sem https: a etiqueta ficaria na parede com endereço errado. */
  | "bloqueada";

export function situacaoDaImpressao(
  ambiente: string,
  endereco: string,
): Impressao {
  if (ambiente !== "production") return "teste";
  const url = URL.parse(endereco);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    url?.hostname ?? "",
  );
  return url?.protocol === "https:" && !local ? "liberada" : "bloqueada";
}
