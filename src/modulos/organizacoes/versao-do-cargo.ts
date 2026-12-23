import { createHash } from "node:crypto";

/** Um resumo do que o cargo é agora, para a tela saber se mudou por baixo. */
export function versaoDoCargo(cargo: {
  nome: string;
  descricao: string | null;
  permissoes: string[];
}): string {
  const texto = JSON.stringify([
    cargo.nome,
    cargo.descricao,
    [...cargo.permissoes].sort(),
  ]);
  return createHash("sha256").update(texto).digest("hex").slice(0, 16);
}
