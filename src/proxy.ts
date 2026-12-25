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

/** Abrem antes de qualquer olhada no cookie e nunca levam cookie. */
const IGUAIS_PARA_TODOS = ["/sw.js", "/rondas/sem-sinal"];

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
  // O service worker da ronda sem sinal: um arquivo fixo, igual para todos e
  // sem dado nenhum. Passa antes de qualquer olhada no cookie, para a resposta
  // ser a mesma com e sem sessão e nunca levar cookie. Precisa abrir sem
  // sessão: é por ele que um aparelho recebe a versão que desliga e limpa o
  // que ficou guardado, mesmo depois de a pessoa ter saído. Só este endereço
  // exato.
  //
  // A página da ronda sem sinal passa do mesmo jeito, por decisão de revisão
  // de segurança: ela fica guardada no aparelho e tem de ser igual, byte a
  // byte, para qualquer pessoa. Debaixo de /rondas ela receberia o cookie do
  // aparelho de quem estivesse logado. O custo aceito: sem sessão e com rede
  // ela abre direto, como abriria sem rede. Ela não traz dado do servidor nem
  // fala com ele (pagina-sem-sessao.test.ts segura isso). Só o endereço
  // exato: /rondas/sem-sinal/qualquer-coisa continua atrás da barreira.
  if (IGUAIS_PARA_TODOS.includes(pathname)) return NextResponse.next();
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
