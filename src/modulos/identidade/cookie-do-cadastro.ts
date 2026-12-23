// Marca o navegador em que o cadastro foi feito: só nele o link de confirmação
// já abre a sessão. Vai em todo cadastro aceito, exista a conta ou não, para
// não contar nada.

export function cookieDoCadastro(producao: boolean) {
  return {
    nome: producao ? "__Host-brigada.cadastro" : "brigada.cadastro",
    opcoes: {
      httpOnly: true,
      secure: producao,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60,
    },
  } as const;
}
