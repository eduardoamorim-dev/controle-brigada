// O que o Better Auth pode escrever no log: nível, tipo do erro e código.
// Nada da mensagem, que pode repetir os dados do pedido.

// Só identificadores curtos passam, como "ErroDeBanco" ou "23505".
function identificador(valor: unknown): string | null {
  return typeof valor === "string" && /^[A-Za-z0-9_]{1,60}$/.test(valor)
    ? valor
    : null;
}

export function registrarLog(
  nivel: "debug" | "info" | "warn" | "error",
  _mensagem: string,
  ...detalhes: unknown[]
): void {
  const erro = detalhes.find((d) => d instanceof Error) as
    | (Error & { code?: unknown; body?: { code?: unknown } })
    | undefined;
  const tipo = identificador(erro?.name) ?? "sem tipo";
  const codigo =
    identificador(erro?.body?.code) ??
    identificador(erro?.code) ??
    "sem código";
  console[nivel](`[auth] ${nivel}: ${tipo} (${codigo})`);
}
