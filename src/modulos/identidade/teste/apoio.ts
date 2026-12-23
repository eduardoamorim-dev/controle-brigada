import "@/db/teste/ambiente";
import { inspect } from "node:util";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, vi } from "vitest";
import { db } from "@/db/cliente";
import {
  apagarEmpresas,
  apagarUsuarios,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { requisicao } from "@/db/teste/requisicao";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import {
  confirmarEmail,
  criarConta,
  definirNovaSenha,
  entrar,
  pedirNovaSenha,
  reenviarConfirmacao,
} from "../acoes";
import {
  contadorDaConta,
  contadorDaNovaSenha,
  contadorDoCadastro,
  contadorDoDestinatario,
  contadorDoDestinatarioPorIp,
  contadorDoIp,
  contadorDoPedidoDeSenha,
  contadorDoReenvio,
  contadoresDoPedidoDeSenha,
} from "../limite";
import {
  aparelho,
  confirmacaoEmail,
  session,
  tentativaEntrada,
  user,
} from "../schema";

export const SENHA = "uma-senha-bem-longa";
export const OUTRA = "outra-senha-bem-longa";
export const DO_TERCEIRO = "senha-do-terceiro-1";
export const PAINEL = "redirect:/painel";
export const CONFIRMADO = "redirect:/entrar?aviso=email-confirmado";
export const TROCADA = "redirect:/entrar?aviso=senha-alterada";
export const SESSAO = "brigada.session_token";
export const emails: string[] = [];
export const ips: string[] = [];
export const tokens: string[] = [];
export const empresas: string[] = [];
export let saida: string[] = [];

export function novoIp() {
  requisicao.ip = ipAleatorio();
  ips.push(requisicao.ip);
}
export function novoEmail() {
  const email = emailAleatorio();
  emails.push(email);
  return email;
}

export function prepararTestes() {
  beforeEach(async () => {
    await aguardarEnvios();
    vi.restoreAllMocks();
    novoIp();
    requisicao.cookie = "";
    requisicao.gravados.clear();
    caixaDeSaida.length = 0;
    saida = [];
    for (const nivel of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, nivel).mockImplementation((...args) => {
        saida.push(args.map((a) => inspect(a, { depth: null })).join(" "));
      });
    }
  });

  afterAll(async () => {
    await aguardarEnvios();
    vi.restoreAllMocks();
    const chaves = [
      ...emails.flatMap((e) => [
        contadorDaConta(e),
        contadorDoDestinatario(e),
        ...ips.flatMap((i) => [
          contadorDoDestinatarioPorIp(e, i),
          ...contadoresDoPedidoDeSenha(e, i),
        ]),
      ]),
      ...tokens.map(contadorDaNovaSenha),
      ...ips.flatMap((ip) => [
        contadorDoIp(ip),
        contadorDoCadastro(ip),
        contadorDoReenvio(ip),
        contadorDoPedidoDeSenha(ip),
      ]),
    ].map((c) => c.chave);
    await db
      .delete(tentativaEntrada)
      .where(inArray(tentativaEntrada.chave, chaves));
    const contas = await db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.email, emails));
    await apagarEmpresas(empresas);
    await apagarUsuarios(contas.map((c) => c.id));
  });
}

export function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
}

/** O que a pessoa vê: a mensagem do formulário ou o destino. */
export async function resposta(acao: () => Promise<unknown>): Promise<unknown> {
  try {
    return await acao();
  } catch (e) {
    return (e as Error).message;
  }
}
export async function comEnvios(
  acao: () => Promise<unknown>,
): Promise<unknown> {
  const r = await resposta(acao);
  await aguardarEnvios();
  return r;
}

export const cadastrar = (
  email: string,
  senha = SENHA,
  nome = "Nome Digitado",
) => comEnvios(() => criarConta({}, formulario({ nome, email, senha })));
/** De outro lugar da internet, como outra pessoa. */
export function cadastrarComo(email: string, nome: string, senha: string) {
  novoIp();
  return cadastrar(email, senha, nome);
}
export const reenviar = (email: string) =>
  comEnvios(() => reenviarConfirmacao({}, formulario({ email })));
export const pedirSenha = (email: string) =>
  comEnvios(() => pedirNovaSenha({}, formulario({ email })));
export const confirmar = (token: string) =>
  resposta(() => confirmarEmail({}, formulario({ token })));
export const definir = (token: string, senha = OUTRA) =>
  comEnvios(() => definirNovaSenha({}, formulario({ token, senha })));
export const logar = (identificador: string, senha = SENHA) =>
  resposta(() => entrar({}, formulario({ identificador, senha })));
export const RECUSADA = {
  erro: expect.stringMatching(/^E-mail, CPF ou senha/),
};
export const INVALIDO = { motivo: "link-invalido" };
export const VARIAS = { aviso: expect.stringContaining("mais de um cadastro") };

export const tokenDe = (texto: string) =>
  texto.match(/(?:confirmar-email|nova-senha)#([\w-]+)/)?.[1] ?? "";
export const ultima = () => caixaDeSaida.at(-1)?.texto ?? "";
export function ultimoToken() {
  const token = tokenDe(ultima());
  tokens.push(token);
  return token;
}

export async function contaDe(email: string) {
  return db.select().from(user).where(eq(user.email, email));
}
export const idDe = async (email: string) => (await contaDe(email))[0].id;
export const nomeDe = async (email: string) => (await contaDe(email))[0].name;
export async function linksDe(email: string) {
  return db
    .select()
    .from(confirmacaoEmail)
    .where(eq(confirmacaoEmail.usuarioId, await idDe(email)));
}
export const sessoesDe = async (email: string) =>
  db
    .select()
    .from(session)
    .where(eq(session.userId, await idDe(email)));
export async function contagem(chave: string) {
  const [linha] = await db
    .select()
    .from(tentativaEntrada)
    .where(eq(tentativaEntrada.chave, chave));
  return linha;
}
/** Uma sessão e um aparelho antigos, para ver se são apagados. */
export async function plantar(email: string) {
  const usuarioId = await idDe(email);
  const sessao = `velha-${usuarioId}`;
  await db.insert(session).values({
    id: sessao,
    token: sessao,
    userId: usuarioId,
    expiresAt: new Date(Date.now() + 86_400_000),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const idDoAparelho = crypto.randomUUID();
  await db
    .insert(aparelho)
    .values({ id: idDoAparelho, usuarioId, tokenHash: idDoAparelho });
  return { sessao, idDoAparelho, usuarioId };
}
export const envelhecer = async (email: string, minutos: number) =>
  db.execute(sql`update confirmacao_email
    set criado_em = now() - make_interval(mins => ${minutos}::int)
    where usuario_id = ${await idDe(email)}`);
