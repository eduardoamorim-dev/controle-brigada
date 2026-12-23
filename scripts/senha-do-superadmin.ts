// Redefine a senha do super admin, no servidor (vale em produção). Uso:
//   pnpm superadmin:senha
// Tudo é perguntado: senha em argumento ou variável ficaria no histórico.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import {
  redefinirSenhaDoSuperAdmin,
  type Terminal,
} from "@/modulos/identidade/superadmin";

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
const leitor = createInterface({
  input: process.stdin,
  output: saida,
  terminal: true,
  historySize: 0,
});

const terminal: Terminal = {
  perguntar: (pergunta) => leitor.question(pergunta),
  async perguntarEmSegredo(pergunta) {
    process.stdout.write(pergunta);
    mudo = true;
    try {
      return await leitor.question("");
    } finally {
      mudo = false;
      process.stdout.write("\n");
    }
  },
  dizer: (recado) => console.log(recado),
};

// Sem await no topo: o tsx gera CommonJS aqui.
redefinirSenhaDoSuperAdmin(terminal)
  .then((trocada) => {
    leitor.close();
    process.exit(trocada ? 0 : 1);
  })
  .catch((erro) => {
    // Só o tipo: a mensagem de um erro pode carregar dado da conta.
    console.error(`Falhou (${erro instanceof Error ? erro.name : "erro"}).`);
    process.exit(1);
  });
