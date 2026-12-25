import { createInterface } from "node:readline/promises";

/**
 * Perguntas no terminal. Se a entrada acabar no meio, a pergunta falha: sem
 * isto ela ficaria pendente e o processo sairia com código 0.
 */
export function criarLeitor(
  entrada: NodeJS.ReadableStream,
  saida: NodeJS.WritableStream,
) {
  const leitor = createInterface({
    input: entrada,
    output: saida,
    terminal: true,
    historySize: 0,
  });
  let encerrado = false;
  const fim = new Promise<never>((_, recusar) => {
    leitor.once("close", () => {
      encerrado = true;
      const erro = new Error("entrada encerrada");
      erro.name = "EntradaEncerrada";
      recusar(erro);
    });
  });
  // Fechar depois da última resposta não é erro.
  fim.catch(() => {});
  return {
    perguntar: (pergunta: string) =>
      Promise.race([leitor.question(pergunta), fim]),
    // Fora de uma pergunta, o Ctrl+C só fecha o leitor, sem parar o processo.
    encerrado: () => encerrado,
    fechar: () => leitor.close(),
  };
}
