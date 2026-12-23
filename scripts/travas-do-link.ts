// O script imprime um link que confirma uma conta. Isso só pode acontecer na
// máquina de quem desenvolve: travas conferidas antes de tocar no banco.

const LOCAIS = ["localhost", "127.0.0.1", "[::1]"];
// A do docker-compose.yml, pública. Outra senha indica um banco de verdade,
// mesmo que acessado por um túnel em localhost.
const SENHA_DE_DESENVOLVIMENTO = "dev_app";
const SENHA_DO_DONO_EM_DESENVOLVIMENTO = "dev_dono";

export function motivoParaRecusar(
  ambiente: {
    NODE_ENV?: string;
    BETTER_AUTH_URL?: string;
    DATABASE_URL?: string;
  },
  argumentos: string[],
  comando = "link:confirmacao",
): string | null {
  if (ambiente.NODE_ENV === "production") {
    return "este script não roda em produção.";
  }
  const url = URL.parse(ambiente.BETTER_AUTH_URL ?? "");
  if (!url || !LOCAIS.includes(url.hostname)) {
    return "BETTER_AUTH_URL precisa apontar para localhost.";
  }
  // As mensagens nunca repetem a DATABASE_URL: ela leva a senha.
  const banco = URL.parse(ambiente.DATABASE_URL ?? "");
  if (!banco || !LOCAIS.includes(banco.hostname)) {
    return "DATABASE_URL precisa apontar para um banco local.";
  }
  // "?host=" trocaria o servidor sem mudar o que a URL aparenta.
  if (banco.password !== SENHA_DE_DESENVOLVIMENTO || banco.search) {
    return "o banco não é o de desenvolvimento.";
  }
  if (argumentos.length !== 1 || !argumentos[0].includes("@")) {
    return `informe o e-mail: pnpm ${comando} pessoa@exemplo.test`;
  }
  return null;
}

/**
 * link:convite também usa a conta do dono do banco, para achar o convite em
 * qualquer empresa. Ela passa pelas mesmas travas.
 */
export function motivoParaRecusarODono(url: string | undefined): string | null {
  const banco = URL.parse(url ?? "");
  if (!banco || !LOCAIS.includes(banco.hostname)) {
    return "DATABASE_URL_MIGRACAO precisa apontar para um banco local.";
  }
  if (banco.password !== SENHA_DO_DONO_EM_DESENVOLVIMENTO || banco.search) {
    return "o banco não é o de desenvolvimento.";
  }
  return null;
}
