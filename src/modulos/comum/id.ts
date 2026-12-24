/** O formato de um uuid: é o que o Postgres aceita numa coluna de id. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Para o id que vem do endereço ou do navegador. Um texto torto que chega ao
 * banco vira erro dele (22P02), e a tela diz que o banco falhou.
 */
export const ehId = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v);
