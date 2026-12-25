// O terminal dos comandos do super admin: tudo é perguntado, porque argumento
// ou variável ficariam no histórico.
import { Writable } from "node:stream";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { criarLeitor } from "./leitor";

export function abrirTerminal() {
  if (process.argv.length > 2) {
    console.error("Este comando não aceita argumentos: ele pergunta tudo.");
    process.exit(1);
  }
  if (!process.stdin.isTTY) {
    console.error("Rode em um terminal, digitando as respostas.");
    process.exit(1);
  }

  // A saída passa por aqui para a senha não aparecer na tela.
  let mudo = false;
  const saida = new Writable({
    write(pedaco, _codificacao, pronto) {
      if (!mudo) process.stdout.write(pedaco);
      pronto();
    },
  });
  const leitor = criarLeitor(process.stdin, saida);

  const terminal: Terminal = {
    perguntar: (pergunta) => leitor.perguntar(pergunta),
    async perguntarEmSegredo(pergunta) {
      process.stdout.write(pergunta);
      mudo = true;
      try {
        return await leitor.perguntar("");
      } finally {
        mudo = false;
        process.stdout.write("\n");
      }
    },
    encerrado: leitor.encerrado,
    dizer: (recado) => console.log(recado),
  };

  return { terminal, fechar: leitor.fechar };
}

/** Roda o diálogo e sai: 0 se fez, 1 se não. */
export function executar(dialogo: (terminal: Terminal) => Promise<boolean>) {
  const { terminal, fechar } = abrirTerminal();
  // Sem await no topo: o tsx gera CommonJS aqui.
  dialogo(terminal)
    .then((feito) => {
      fechar();
      process.exit(feito ? 0 : 1);
    })
    .catch((erro) => {
      // Recusa nossa é texto pronto para quem digitou, sem dado de conta.
      if (erro instanceof RegraDeNegocio) {
        console.error(erro.message);
        process.exit(1);
      }
      // Só o tipo: a mensagem de um erro pode carregar dado da conta. Inclui a
      // entrada encerrada no meio (Ctrl+C, Ctrl+D).
      console.error(`Falhou (${erro instanceof Error ? erro.name : "erro"}).`);
      process.exit(1);
    });
}
