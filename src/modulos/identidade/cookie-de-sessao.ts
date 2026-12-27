import type { NextRequest, NextResponse } from "next/server";
import { cookieDoAparelho } from "./cookie-do-aparelho";

// Usado pelo Better Auth (auth.ts) e pelo proxy. Este arquivo não importa nem
// o banco nem o auth: o proxy precisa continuar leve.

export const PREFIXO_DOS_COOKIES = "brigada";

/**
 * Onde o cookie do aparelho é renovado. São páginas montadas a cada pedido e
 * marcadas como privadas. Fora delas há resposta que um cache pode guardar (a
 * "/", o 404 da raiz, arquivos de public/), e guardar junto o Set-Cookie
 * entregaria o cookie de uma pessoa a outra. Área logada nova entra nesta
 * lista; há um teste que compara com as pastas de src/app/(app).
 */
export const RENOVAM_O_APARELHO = [
  "/painel",
  "/empresa",
  "/configuracoes",
  "/pessoas",
  "/predios",
  "/equipamentos",
  "/rondas",
  "/nao-conformidades",
  "/alertas",
  "/relatorios",
  "/treinamentos",
  "/atas",
  "/regularizacao",
  "/brigada",
  "/mural",
  "/perfil",
  "/comecar",
  "/trocar-senha",
];

/**
 * Regrava o cookie do aparelho conhecido com os 90 dias cheios de novo: sem
 * isto ele venceria contado da entrada, mesmo com uso. É ele que evita o
 * bloqueio de quem volta a entrar toda semana. O da sessão não se renova: ela
 * acaba no prazo contado da entrada (prazo-da-sessao.ts).
 *
 * Só em página aberta por GET. Nas ações (POST) a própria ação grava o cookie,
 * e repetir o valor antigo poderia desfazer isso. Pelo mesmo motivo ficam de
 * fora as buscas em segundo plano.
 */
export function renovarCookieDoAparelho(
  requisicao: NextRequest,
  resposta: NextResponse,
  producao = process.env.NODE_ENV === "production",
): NextResponse {
  if (requisicao.method !== "GET") return resposta;
  if (!requisicao.headers.get("accept")?.includes("text/html")) return resposta;

  const { nome, opcoes } = cookieDoAparelho(producao);
  const valor = requisicao.cookies.get(nome)?.value;
  if (valor) resposta.cookies.set(nome, valor, opcoes);
  return resposta;
}
