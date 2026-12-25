// Reativa uma empresa suspensa e roda a virada do mês. Uso:
//   pnpm empresas:reativar
import { spawnSync } from "node:child_process";
import { reativarEmpresa } from "@/modulos/plataforma/suspensao";
import { executarComoDono } from "./terminal-do-dono";

// Em outro processo, como `pnpm rondas:virar-mes`: a virada usa a conexão e a
// configuração da APLICAÇÃO, que os comandos do dono não carregam.
async function virar() {
  const { status } = spawnSync(
    process.execPath,
    [
      "--env-file-if-exists=.env.local",
      "--conditions=react-server",
      "--import",
      "tsx",
      "scripts/virar-mes.ts",
    ],
    { stdio: "inherit" },
  );
  return status === 0;
}

executarComoDono((terminal, dono) => reativarEmpresa(terminal, dono, virar));
