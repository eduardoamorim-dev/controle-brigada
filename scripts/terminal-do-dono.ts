// O terminal dos comandos que rodam com a conexão do DONO do banco
// (superadmin:criar, superadmin:remover, empresas:listar, empresas:suspender,
// empresas:reativar, empresas:exportar, auditoria:plataforma,
// anunciantes:cadastrar, anunciantes:listar, anunciantes:editar,
// anunciantes:desativar, anunciantes:reativar, cargos:atualizar-chefe).
// Abre o terminal de sempre (sem argumentos, só em terminal de verdade), abre
// a conexão do dono, confere no banco que é ele, roda o diálogo e sai.
import type { Terminal } from "@/modulos/identidade/superadmin";
import {
  abrirDono,
  type Dono,
  RecusaDoComando,
} from "@/modulos/plataforma/dono";
import { abrirTerminal } from "./terminal";

type Dialogo = (terminal: Terminal, dono: Dono) => Promise<boolean>;

/**
 * Abre o dono, roda o diálogo, fecha o dono e devolve o código de saída: 0 se
 * fez, 1 se recusou, não fez ou falhou. Quem chama o comando por um roteiro
 * (ou por outro comando) decide por esse número, então recusa nenhuma sai
 * com 0. Separado de `executarComoDono` para ter teste: aqui ninguém encerra
 * o processo.
 */
export async function rodarComoDono(
  dialogo: Dialogo,
  terminal: Terminal,
  abrir: () => Promise<Dono & { end(): Promise<void> }> = abrirDono,
  avisar: (frase: string) => void = console.error,
): Promise<0 | 1> {
  try {
    const dono = await abrir();
    try {
      return (await dialogo(terminal, dono)) ? 0 : 1;
    } finally {
      await dono.end().catch(() => {});
    }
  } catch (erro) {
    // Recusa nossa é frase pronta, sem dado de conexão nem de conta.
    if (erro instanceof RecusaDoComando) {
      avisar(erro.message);
      return 1;
    }
    // Só o tipo e o código do banco: a mensagem de um erro pode carregar o
    // endereço da conexão (com a senha do dono) ou dado de conta.
    const codigo = (erro as { code?: unknown })?.code;
    avisar(
      `Falhou (${erro instanceof Error ? erro.name : "erro"}${
        typeof codigo === "string" && /^[0-9A-Z]{5}$/.test(codigo)
          ? ` ${codigo}`
          : ""
      }).`,
    );
    return 1;
  }
}

/** Roda o diálogo num terminal de verdade e sai: 0 se fez, 1 se não. */
export function executarComoDono(dialogo: Dialogo) {
  const { terminal, fechar } = abrirTerminal();
  // Sem await no topo: o tsx gera CommonJS aqui.
  rodarComoDono(dialogo, terminal).then((codigo) => {
    fechar();
    process.exit(codigo);
  });
}
