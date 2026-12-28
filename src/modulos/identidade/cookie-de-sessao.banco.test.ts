import "@/db/teste/ambiente";
import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { proxy } from "@/proxy";
import { auth } from "./auth";
import { renovarCookieDoAparelho } from "./cookie-de-sessao";
import { session } from "./schema";

vi.mock("server-only", () => ({}));

const NOME = "brigada.session_token";
const usuarios: string[] = [];
afterAll(async () => {
  await apagarUsuarios(usuarios);
});

/** O cookie como o navegador o guarda depois de uma entrada de verdade. */
async function cookieDeSessao(): Promise<string> {
  const { id, cookie } = await criarContaConfirmada(
    emailAleatorio(),
    "uma-senha-bem-longa",
  );
  usuarios.push(id);
  const sessao = cookie.split("; ").find((c) => c.startsWith(`${NOME}=`));
  if (!sessao) throw new Error("sem cookie");
  return sessao;
}

function pedir(
  cookie: string,
  metodo = "GET",
  accept = "text/html",
  caminho = "/painel",
) {
  return proxy(
    new NextRequest(`http://localhost:3000${caminho}`, {
      method: metodo,
      headers: { cookie, accept },
    }),
  );
}

const sessaoDe = (cookie: string) =>
  auth.api.getSession({ headers: new Headers({ cookie }) });

describe("cookies no proxy", () => {
  const APARELHO = "brigada.aparelho=abc";
  const gravados = (cookie: string, producao: boolean) =>
    renovarCookieDoAparelho(
      new NextRequest("http://localhost:3000/painel", {
        headers: { cookie, accept: "text/html" },
      }),
      NextResponse.next(),
      producao,
    ).headers.getSetCookie();

  it("renova o cookie do aparelho por 90 dias, com o mesmo valor", () => {
    const [aparelho] = gravados(APARELHO, false);
    expect(aparelho).toMatch(/^brigada\.aparelho=abc;/);
    expect(aparelho).toContain("Max-Age=7776000");
    expect(aparelho).toContain("HttpOnly");
    expect(gravados(APARELHO, true)).toEqual([]);
    const [comPrefixo] = gravados("__Host-brigada.aparelho=c", true);
    expect(comPrefixo).toContain("Secure; HttpOnly");
  });

  it("não renova o cookie da sessão", async () => {
    const resposta = pedir(await cookieDeSessao());
    expect(resposta.headers.getSetCookie()).toHaveLength(0);
  });

  // Sete dias contados da entrada, com ou sem uso.
  it("o uso não estende a sessão", async () => {
    const cookie = await cookieDeSessao();
    const { session: antes } = (await sessaoDe(cookie)) ?? {};
    if (!antes) throw new Error("sem sessão");
    const ler = async () =>
      (await db.select().from(session).where(eq(session.id, antes.id)))[0];
    const nascida = await ler();
    const prazo = nascida.expiresAt.getTime() - nascida.createdAt.getTime();
    expect(Math.abs(prazo - 7 * 86_400_000)).toBeLessThan(60_000);

    await db.execute(sql`update session set
      created_at = now() - interval '6 days',
      expires_at = now() + interval '1 day'
      where id = ${antes.id}`);
    const recuada = await ler();
    expect(await sessaoDe(cookie)).not.toBeNull();
    expect((await ler()).expiresAt).toEqual(recuada.expiresAt);
  });

  it("não regrava em ação (POST) nem em busca em segundo plano", () => {
    expect(
      pedir(`${APARELHO}; ${NOME}=a.b`, "POST").headers.getSetCookie(),
    ).toHaveLength(0);
    expect(
      pedir(`${APARELHO}; ${NOME}=a.b`, "GET", "*/*").headers.getSetCookie(),
    ).toHaveLength(0);
  });

  it("só renova nas áreas logadas, nunca em resposta que um cache guarde", () => {
    const renovou = (caminho: string) =>
      pedir(
        `${NOME}=a.b; ${APARELHO}`,
        "GET",
        "text/html",
        caminho,
      ).headers.getSetCookie().length;
    for (const caminho of ["/", "/entrar", "/criar-conta", "/nao-existe"]) {
      expect(renovou(caminho), caminho).toBe(0);
    }
    for (const caminho of [
      "/configuracoes/cargos",
      "/comecar",
      "/trocar-senha",
    ]) {
      expect(renovou(caminho), caminho).toBe(1);
    }
  });

  it("sem cookie, a página protegida segue redirecionando", () => {
    const resposta = pedir("tema=dark");
    expect(resposta.headers.get("location")).toContain("/entrar");
    expect(resposta.headers.getSetCookie()).toHaveLength(0);
  });
});
