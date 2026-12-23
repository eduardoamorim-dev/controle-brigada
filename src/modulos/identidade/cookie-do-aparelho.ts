// Nome e atributos do cookie do aparelho conhecido. Usado pelas ações e pelo
// proxy, por isso não importa nem o banco nem o auth.

export const DURACAO_DO_APARELHO_S = 60 * 60 * 24 * 90;

export function cookieDoAparelho(producao: boolean) {
  return {
    // __Host- obriga Secure e Path=/ e impede um subdomínio de gravar.
    nome: producao ? "__Host-brigada.aparelho" : "brigada.aparelho",
    opcoes: {
      httpOnly: true,
      secure: producao,
      sameSite: "lax",
      path: "/",
      maxAge: DURACAO_DO_APARELHO_S,
    },
  } as const;
}
