import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Os testes *.banco.test.ts precisam do Postgres de desenvolvimento e
    // rodam à parte (pnpm test:banco). O script de `pnpm test` os exclui.
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    // Nenhum teste alcança a rede: e-mail de verdade é impossível.
    // O Better Auth grava cookie importando next/headers por dentro. Sem isto o
    // mock dos testes não alcança esse import.
    server: { deps: { inline: ["better-auth"] } },
    setupFiles: ["src/db/teste/sem-rede.ts"],
  },
});
