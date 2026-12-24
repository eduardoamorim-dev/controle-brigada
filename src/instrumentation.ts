/** Roda uma vez quando o servidor sobe. */
export function register() {
  if (process.env.NODE_ENV !== "production") return;
  console.warn(
    "AVISO: o R2 não está configurado. As fotos vão para o disco deste servidor (FOTOS_PASTA) e se perdem em hospedagem sem disco persistente.",
  );
}
