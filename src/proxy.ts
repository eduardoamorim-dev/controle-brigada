import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import {
  PREFIXO_DOS_COOKIES,
  RENOVAM_O_APARELHO,
  renovarCookieDoAparelho,
} from "@/modulos/identidade/cookie-de-sessao";
import { cookieDeVolta } from "@/modulos/identidade/cookie-de-volta";

// Telas que abrem sem estar logado.
const PUBLICAS = [
  "/entrar",
  "/criar-conta",
  // Quem ainda não confirmou o e-mail não tem sessão.
  "/confira-seu-email",
  "/confirmar-email",
  "/esqueci-a-senha",
  "/nova-senha",
  // Quem foi convidado pode ainda não ter conta.
  "/convite",
];

/**
 * Primeira barreira, barata: sem cookie de sessão, nem chega a montar a
 * página. Não é a verificação de verdade — o cookie pode ser falso ou estar
 * vencido. Quem confere a sessão é cada página e cada ação, no servidor.
 *
 * Também empurra para frente a validade do cookie do aparelho conhecido,
 * porque as páginas não podem regravá-lo. Devolve o mesmo valor que chegou,
 * sem olhar o banco. Vale para as rotas de RENOVAM_O_APARELHO e tudo abaixo
 * delas, inclusive endereço que termina em 404 (/painel/nao-existe).
 */
export function proxy(requisicao: NextRequest) {
  const { pathname } = requisicao.nextUrl;
  if (PUBLICAS.includes(pathname) || pathname === "/")
    return NextResponse.next();

  const cookie = getSessionCookie(requisicao, {
    cookiePrefix: PREFIXO_DOS_COOKIES,
  });
  if (!cookie) {
    // Etiqueta lida sem conta aberta: guarda só o código, para voltar depois.
    // A resposta e o aviso são iguais para qualquer código.
    if (pathname.startsWith("/q/")) return entrarPelaEtiqueta(requisicao);
    return NextResponse.redirect(new URL("/entrar", requisicao.url));
  }

  const renova = RENOVAM_O_APARELHO.some(
    (rota) => pathname === rota || pathname.startsWith(`${rota}/`),
  );
  return renova
    ? renovarCookieDoAparelho(requisicao, NextResponse.next())
    : NextResponse.next();
}

function entrarPelaEtiqueta(requisicao: NextRequest) {
  const resposta = NextResponse.redirect(
    new URL("/entrar?aviso=etiqueta", requisicao.url),
  );
  resposta.headers.set("Cache-Control", "private, no-store");
  const codigo = requisicao.nextUrl.pathname.slice("/q/".length);
  if (ehCodigoDoQr(codigo)) {
    const { nome, opcoes } = cookieDeVolta(
      process.env.NODE_ENV === "production",
    );
    resposta.cookies.set(nome, codigo, opcoes);
  }
  return resposta;
}

export const config = {
  // Tudo, menos arquivos estáticos do Next e ícones.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
