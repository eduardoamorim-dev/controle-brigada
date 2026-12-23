import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

// Telas que abrem sem estar logado.
const PUBLICAS = ["/entrar", "/criar-conta"];

/**
 * Primeira barreira, barata: sem cookie de sessão, nem chega a montar a
 * página. Não é a verificação de verdade — o cookie pode ser falso ou estar
 * vencido. Quem confere a sessão é cada página e cada ação, no servidor.
 */
export function proxy(requisicao: NextRequest) {
  const { pathname } = requisicao.nextUrl;
  if (PUBLICAS.includes(pathname) || pathname === "/")
    return NextResponse.next();

  const cookie = getSessionCookie(requisicao, { cookiePrefix: "brigada" });
  if (!cookie) return NextResponse.redirect(new URL("/entrar", requisicao.url));

  return NextResponse.next();
}

export const config = {
  // Tudo, menos arquivos estáticos do Next e ícones.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
