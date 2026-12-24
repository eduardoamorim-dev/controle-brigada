import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testes contra o Postgres (pnpm db:subir antes). Cada execução usa um banco
// temporário: ver src/db/teste/banco-temporario.ts. O resto é igual ao
// vitest.config.mts.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.banco.test.ts"],
    globalSetup: ["src/db/teste/banco-temporario.ts"],
    server: { deps: { inline: ["better-auth"] } },
    setupFiles: ["src/db/teste/sem-rede.ts"],
    // Com a máquina carregada, a limpeza de um arquivo passa dos 10 s padrão.
    hookTimeout: 60_000,
    // O prazo é contra teste travado: os limites de desempenho ficam nas
    // asserções de cada teste.
    testTimeout: 30_000,
  },
});
