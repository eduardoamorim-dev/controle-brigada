// Grava os dados de uma empresa numa pasta de CSVs. Uso:
//   pnpm empresas:exportar
import { exportarEmpresa } from "@/modulos/plataforma/exportacao";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(async (terminal, dono) => {
  // Parar no meio apaga a pasta pela metade. Com o leitor aberto o Ctrl+C
  // chega por ele (`encerrado`); os sinais cobrem o resto.
  let sinal = false;
  for (const nome of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(nome, () => {
      sinal = true;
    });
  }
  return exportarEmpresa(
    terminal,
    dono,
    () => sinal || (terminal.encerrado?.() ?? false),
  );
});
