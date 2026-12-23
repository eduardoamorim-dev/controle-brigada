// Onde fica o banco dos testes. Cada execução de `pnpm test:banco` cria o seu
// (banco-temporario.ts) e passa o nome por BANCO_DE_TESTE; o banco de
// desenvolvimento não é tocado. Sem a variável, o nome aponta para um banco que
// não existe, e o teste falha em vez de mexer no de alguém.

const SERVIDOR = "127.0.0.1:5434";

function nome(): string {
  return process.env.BANCO_DE_TESTE || "brigada_sem_banco_de_teste";
}

/** O usuário da aplicação, sujeito ao isolamento por empresa. */
export function urlDaAplicacao(): string {
  return `postgres://brigada_app:dev_app@${SERVIDOR}/${nome()}`;
}

/** O dono, para preparar e limpar dados de teste. */
export function urlDoDono(banco: string = nome()): string {
  return `postgres://brigada_dono:dev_dono@${SERVIDOR}/${banco}`;
}
