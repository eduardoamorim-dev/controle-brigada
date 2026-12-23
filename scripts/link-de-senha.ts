// Imprime o link de "esqueci a senha" de uma conta, para testar em
// desenvolvimento sem enviar e-mail. Uso: pnpm link:senha pessoa@exemplo.test
import { motivoParaRecusar } from "./travas-do-link";

async function principal(): Promise<number> {
  const argumentos = process.argv.slice(2);
  const motivo = motivoParaRecusar(process.env, argumentos, "link:senha");
  if (motivo) {
    console.error(`Recusado: ${motivo}`);
    return 1;
  }

  // Só agora, para uma recusa não depender do banco.
  const { linkParaNovaSenha } = await import(
    "../src/modulos/identidade/redefinicao"
  );
  const link = await linkParaNovaSenha(argumentos[0].trim().toLowerCase());
  if (!link) {
    console.error("Não há conta que se redefina por esse e-mail.");
    return 1;
  }
  console.log(link);
  return 0;
}

principal().then(
  (codigo) => process.exit(codigo),
  (erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : "erro desconhecido");
    process.exit(1);
  },
);
