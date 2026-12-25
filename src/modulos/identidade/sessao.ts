import "server-only";
import { eq } from "drizzle-orm";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/cliente";
import { env } from "@/env";
import { ROTA_DA_SUSPENSA } from "@/modulos/organizacoes/regra";
import {
  acessoAEmpresa,
  type ContextoDaEmpresa,
} from "@/modulos/organizacoes/servico";
import { lerTokens, renovarUsoDoAparelho } from "./aparelho";
import { auth } from "./auth";
import { cookieDoAparelho } from "./cookie-do-aparelho";
import { passouDoPrazo } from "./prazo-da-sessao";
import { session } from "./schema";

// `cache` do React: dentro de uma mesma requisição, a sessão é lida uma
// vez só, não importa quantos componentes perguntem.

/** Se falhar, a página abre do mesmo jeito: é só o prazo do aparelho. */
async function marcarUsoDoAparelho(usuarioId: string): Promise<void> {
  try {
    const { nome } = cookieDoAparelho(env.NODE_ENV === "production");
    const tokens = lerTokens((await cookies()).get(nome)?.value);
    await renovarUsoDoAparelho(usuarioId, tokens);
  } catch (erro) {
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[aparelho] não foi possível renovar (${tipo})`);
  }
}

export const obterSessao = cache(async () => {
  // Com cacheComponents e partialPrefetching o Next roda cada página uma
  // segunda vez, numa pré-renderização que também tem os cookies. Sem esta
  // linha, a passada que ninguém vê ia ao banco como a de verdade: dobrava as
  // consultas, GRAVAVA (sessão vencida, uso do aparelho, auditoria de quem
  // abriu a ficha) e deixava dado da empresa guardado na pré-busca do
  // navegador. `io()` só se resolve no pedido de verdade e em ação; em toda
  // pré-renderização para aqui, antes da primeira ida ao banco. Tem de ser a
  // PRIMEIRA linha: tudo o que a área logada lê vem depois da sessão.
  await io();
  const sessao = await auth.api.getSession({ headers: await headers() });
  // E-mail não confirmado não vale como identidade, mesmo que exista uma
  // sessão antiga. Aqui, para todas as telas e ações concordarem.
  // A conta de CPF não tem e-mail: quem a identifica é o CPF e a senha.
  if (!sessao) return null;
  if (!sessao.user.emailVerified && sessao.user.tipoConta !== "cpf") {
    return null;
  }

  // Prazo máximo, mesmo com uso: a sessão sai do banco.
  const { createdAt, id } = sessao.session;
  if (passouDoPrazo(createdAt, Boolean(sessao.user.superAdmin))) {
    await db.delete(session).where(eq(session.id, id));
    return null;
  }

  await marcarUsoDoAparelho(sessao.user.id);
  return sessao;
});

export type UsuarioAtual = {
  id: string;
  nome: string;
  email: string;
};

/** A pessoa logada. Quem não está logado vai para a tela de entrada. */
export const exigirUsuario = cache(async (): Promise<UsuarioAtual> => {
  const sessao = await obterSessao();
  if (!sessao) redirect("/entrar");
  // Senha provisória: nada do sistema abre antes da troca.
  if (sessao.user.trocarSenha) redirect("/trocar-senha");
  return {
    id: sessao.user.id,
    nome: sessao.user.name,
    // O endereço interno da conta de CPF não é coisa para mostrar.
    email: sessao.user.tipoConta === "cpf" ? "" : sessao.user.email,
  };
});

export type ContextoAtual = ContextoDaEmpresa & { usuario: UsuarioAtual };

/**
 * A pessoa logada, já dentro da empresa dela, com o que pode fazer.
 * Toda página e toda ação da área logada começa por aqui.
 */
export const exigirContexto = cache(async (): Promise<ContextoAtual> => {
  const usuario = await exigirUsuario();
  const acesso = await acessoAEmpresa(usuario.id);
  if (acesso.situacao === "suspensa") redirect(ROTA_DA_SUSPENSA);
  if (acesso.situacao === "sem_empresa") redirect("/comecar");
  return { ...acesso.contexto, usuario };
});
