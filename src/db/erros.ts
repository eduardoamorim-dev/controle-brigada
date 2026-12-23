// Erro de banco sem os dados da consulta.
//
// O Drizzle põe os parâmetros na mensagem ("params: 52998224725") e o
// Postgres põe valores no `detail` ("Key (username)=(…) already exists").
// Qualquer um deles levaria CPF, token ou hash de senha para o log.

type Detalhes = { code?: unknown; constraint?: unknown };

export class ErroDeBanco extends Error {
  readonly code: string;
  readonly constraint?: string;

  constructor({ code, constraint }: Detalhes) {
    const codigo = typeof code === "string" ? code : "desconhecido";
    const restricao = typeof constraint === "string" ? constraint : undefined;
    super(
      `Falha no banco (código ${codigo}${restricao ? `, restrição ${restricao}` : ""})`,
    );
    this.name = "ErroDeBanco";
    this.code = codigo;
    this.constraint = restricao;
  }
}

type Consulta = {
  queryWithCache: (...args: unknown[]) => Promise<unknown>;
};

/**
 * Troca, na origem, todo erro de consulta do Drizzle por um ErroDeBanco. Vale
 * para `db`, para as transações e para o adaptador do Better Auth.
 *
 * Mexe em um método interno do Drizzle. Se uma atualização o mudar, isto
 * lança na subida, e erros.banco.test.ts falha se algo voltar a vazar.
 */
export function limparErrosDeConsulta(consulta: object): void {
  let prototipo = Object.getPrototypeOf(consulta);
  while (prototipo && !Object.hasOwn(prototipo, "queryWithCache")) {
    prototipo = Object.getPrototypeOf(prototipo);
  }
  if (!prototipo) {
    throw new Error("Drizzle mudou: não achei onde limpar os erros de banco.");
  }
  const alvo = prototipo as Consulta & { erroLimpo?: boolean };
  if (alvo.erroLimpo) return;

  const original = alvo.queryWithCache;
  alvo.queryWithCache = async function (this: unknown, ...args: unknown[]) {
    try {
      return await original.apply(this, args);
    } catch (erro) {
      // O erro do pg vem em `cause`; dele só saem código e restrição.
      const causa = (erro as { cause?: Detalhes }).cause;
      throw new ErroDeBanco(causa ?? (erro as Detalhes));
    }
  };
  alvo.erroLimpo = true;
}
