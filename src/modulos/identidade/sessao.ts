import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  type ContextoDaEmpresa,
  carregarContextoDaEmpresa,
} from "@/modulos/organizacoes/servico";
import { auth } from "./auth";

// `cache` do React: dentro de uma mesma requisição, a sessão é lida uma
// vez só, não importa quantos componentes perguntem.

export const obterSessao = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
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
    email: sessao.user.email,
  };
});

export type ContextoAtual = ContextoDaEmpresa & { usuario: UsuarioAtual };

/**
 * A pessoa logada, já dentro da empresa dela, com o que pode fazer.
 * Toda página e toda ação da área logada começa por aqui.
 */
export const exigirContexto = cache(async (): Promise<ContextoAtual> => {
  const usuario = await exigirUsuario();
  const contexto = await carregarContextoDaEmpresa(usuario.id);
  if (!contexto) redirect("/comecar");
  return { ...contexto, usuario };
});
