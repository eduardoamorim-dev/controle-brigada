// Byte nulo e outros caracteres de controle não têm uso em nome, e-mail ou
// CPF. O Postgres recusa o nulo, e o erro apareceria só em alguns caminhos.

export function temControle(valor: unknown): boolean {
  return typeof valor === "string" && /\p{Cc}/u.test(valor);
}
