import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db/cliente";
import { env } from "@/env";
import { cookieDeVolta } from "@/modulos/identidade/cookie-de-volta";
import { user } from "@/modulos/identidade/schema";
import { obterSessao } from "@/modulos/identidade/sessao";
import type { Ator } from "@/modulos/organizacoes/pode";
import { ROTA_DA_SUSPENSA } from "@/modulos/organizacoes/regra";
import { acessoAEmpresa } from "@/modulos/organizacoes/servico";
import { ehCodigoDoQr } from "./endereco";
import { destinoDoEquipamento, porEmDiaSemPrender } from "./leitura";

export const ETIQUETA_NAO_ENCONTRADA = "/etiqueta-nao-encontrada";

const daVolta = () => cookieDeVolta(env.NODE_ENV === "production");

/**
 * A página final para este código. Tenta pôr o mês em dia antes, para quem só
 * inspeciona achar a ronda mesmo sem ninguém ter aberto o sistema; isso antes
 * de procurar, para custar igual quando não se acha. Nunca impede de entrar.
 */
async function paginaDaEtiqueta(ator: Ator, codigo: string) {
  const emDia = await porEmDiaSemPrender(ator);
  const pagina = await destinoDoEquipamento(ator, codigo);
  // Sem o mês em dia, "não achei" pode ser só a ronda que falta abrir: o
  // painel a abre.
  return pagina ?? (emDia ? ETIQUETA_NAO_ENCONTRADA : "/painel");
}

/**
 * Para onde a ação de entrar (ou de trocar a senha provisória) manda a pessoa.
 * Sempre uma PÁGINA: o `redirect` de uma ação busca o destino no servidor, e um
 * destino que redireciona de novo deixaria o navegador preso no endereço
 * intermediário, sem os cookies dele. Por isso nunca devolve `/q/...`.
 *
 * Recebe o id de quem acabou de entrar: neste pedido a sessão nova ainda não
 * aparece para `obterSessao()`.
 */
export async function destinoDepoisDeEntrar(usuarioId: string) {
  const [conta] = await db
    .select({ trocarSenha: user.trocarSenha })
    .from(user)
    .where(eq(user.id, usuarioId));
  // O cookie fica: a etiqueta abre depois da senha nova.
  if (conta?.trocarSenha) return "/trocar-senha";

  const { nome, opcoes } = daVolta();
  const jar = await cookies();
  const codigo = jar.get(nome)?.value;
  if (codigo === undefined) return "/painel";
  // Vale uma vez. Vazio com os mesmos atributos: o prefixo __Host- os exige.
  jar.set(nome, "", { ...opcoes, maxAge: 0 });
  if (!ehCodigoDoQr(codigo)) return "/painel";
  const acesso = await acessoAEmpresa(usuarioId);
  if (acesso.situacao === "suspensa") return ROTA_DA_SUSPENSA;
  return acesso.situacao === "ativa"
    ? paginaDaEtiqueta(acesso.contexto.ator, codigo)
    : "/painel";
}

/** Ao sair, o que estava guardado não pode valer para a próxima pessoa. */
export async function esquecerVolta() {
  const { nome, opcoes } = daVolta();
  (await cookies()).set(nome, "", { ...opcoes, maxAge: 0 });
}

/**
 * A resposta inteira de GET /q/<código>, aberta pelo navegador. A rota só chama
 * isto, e nada no sistema deve navegar para /q por dentro. Tudo o que a pessoa
 * não pode ver tem a mesma resposta.
 */
export async function responderEtiqueta(codigo: string) {
  const sessao = await obterSessao();
  if (!sessao) return ir("/entrar?aviso=etiqueta", guardar(codigo));
  // Senha provisória: troca primeiro e depois volta.
  if (sessao.user.trocarSenha) return ir("/trocar-senha", guardar(codigo));
  const acesso = await acessoAEmpresa(sessao.user.id);
  // Suspensa: a mesma tela para todo código, sem procurar equipamento nenhum.
  const para =
    acesso.situacao === "suspensa"
      ? ROTA_DA_SUSPENSA
      : acesso.situacao === "ativa"
        ? await paginaDaEtiqueta(acesso.contexto.ator, codigo)
        : ETIQUETA_NAO_ENCONTRADA;
  return ir(para, { apagar: true });
}

type Volta = { guardar?: string; apagar?: boolean };

const guardar = (codigo: string): Volta =>
  ehCodigoDoQr(codigo) ? { guardar: codigo } : {};

/** Só caminhos daqui: o `Location` é relativo. */
function ir(para: string, volta: Volta) {
  const resposta = new NextResponse(null, {
    status: 307,
    // O cookie é de uma pessoa: esta resposta não pode ficar em cache.
    headers: { Location: para, "Cache-Control": "private, no-store" },
  });
  const { nome, opcoes } = daVolta();
  if (volta.guardar) resposta.cookies.set(nome, volta.guardar, opcoes);
  if (volta.apagar) {
    resposta.cookies.set(nome, "", { ...opcoes, maxAge: 0 });
  }
  return resposta;
}
