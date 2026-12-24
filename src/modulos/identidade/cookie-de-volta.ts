// Para onde voltar depois de entrar, quando a pessoa chegou por uma etiqueta.
// Guarda SÓ o código do QR, nunca um endereço: assim ninguém monta um link que
// leve para fora depois do login. Usado pelo proxy: sem banco e sem auth.

export function cookieDeVolta(producao: boolean) {
  return {
    nome: producao ? "__Host-brigada.volta" : "brigada.volta",
    opcoes: {
      httpOnly: true,
      secure: producao,
      sameSite: "lax",
      path: "/",
      maxAge: 15 * 60,
    },
  } as const;
}
