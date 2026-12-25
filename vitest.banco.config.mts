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
    // Quantos arquivos rodam ao mesmo tempo. Sem isto o vitest abre um
    // processo por processador (12 nesta máquina), e cada arquivo tem o seu
    // pool de até 10 conexões mais as do dono do banco: a bateria chegava a
    // 70 das 100 conexões do Postgres, e qualquer outro teste de banco ao
    // mesmo tempo derrubava testes com o erro 53300 (conexões demais). Número
    // fixo, para o pico não depender da máquina. Menos processos de uma vez
    // também são menos conexões novas ao mesmo tempo (ver README, queda do
    // Node no Windows).
    maxWorkers: 4,
    server: { deps: { inline: ["better-auth"] } },
    setupFiles: ["src/db/teste/sem-rede.ts"],
    // Com a máquina carregada, a limpeza de um arquivo passa dos 10 s padrão.
    hookTimeout: 60_000,
    // O prazo é contra teste travado: os limites de desempenho ficam nas
    // asserções de cada teste.
    testTimeout: 30_000,
  },
});
