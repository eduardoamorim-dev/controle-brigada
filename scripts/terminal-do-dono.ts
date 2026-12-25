// O terminal dos comandos que rodam com a conexão do DONO do banco
// (superadmin:criar, superadmin:remover, empresas:listar, auditoria:plataforma).
// Abre o terminal de sempre (sem argumentos, só em terminal de verdade), abre
// a conexão do dono, confere no banco que é ele, roda o diálogo e sai.
import type { Terminal } from "@/modulos/identidade/superadmin";
import {
  abrirDono,
  type Dono,
  RecusaDoComando,
} from "@/modulos/plataforma/dono";
import { abrirTerminal } from "./terminal";

/** Roda o diálogo e sai: 0 se fez, 1 se não. */
export function executarComoDono(
  dialogo: (terminal: Terminal, dono: Dono) => Promise<boolean>,
) {
  const { terminal, fechar } = abrirTerminal();
  // Sem await no topo: o tsx gera CommonJS aqui.
  (async () => {
    const dono = await abrirDono();
    try {
      return await dialogo(terminal, dono);
    } finally {
      await dono.end().catch(() => {});
    }
  })()
    .then((feito) => {
      fechar();
      process.exit(feito ? 0 : 1);
    })
    .catch((erro) => {
      // Recusa nossa é frase pronta, sem dado de conexão nem de conta.
      if (erro instanceof RecusaDoComando) {
        console.error(erro.message);
        process.exit(1);
      }
      // Só o tipo e o código do banco: a mensagem de um erro pode carregar o
      // endereço da conexão (com a senha do dono) ou dado de conta.
      const codigo = (erro as { code?: unknown })?.code;
      console.error(
        `Falhou (${erro instanceof Error ? erro.name : "erro"}${
          typeof codigo === "string" && /^[0-9A-Z]{5}$/.test(codigo)
            ? ` ${codigo}`
            : ""
        }).`,
      );
      process.exit(1);
    });
}
