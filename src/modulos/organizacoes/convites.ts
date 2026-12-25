import type { Acao } from "@/modulos/auditoria/catalogo";
import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { comContexto, db, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { apagarAparelhos } from "@/modulos/identidade/aparelho";
import { ehEmailInterno } from "@/modulos/identidade/conta-cpf";
import { enviarComCota } from "@/modulos/identidade/envio-com-cota";
import {
  contadorDoDestinatario,
  contadorDoDestinatarioPorIp,
  contadorDosConvitesDaEmpresa,
  devolverTentativas,
  reservarTentativa,
} from "@/modulos/identidade/limite";
import {
  account,
  confirmacaoEmail,
  redefinicaoSenha,
  session,
  user,
} from "@/modulos/identidade/schema";
import {
  endereco,
  novoToken,
  resumoDoToken,
} from "@/modulos/identidade/token-de-link";
import { travarConta } from "@/modulos/identidade/trava-da-conta";
import { enviador } from "@/modulos/notificacoes/enviar";
import { emailDeConvite } from "@/modulos/notificacoes/mensagens";
import {
  cargoQuePossoDar,
  naEquipe,
  temMaster,
  travarEquipe,
  vinculosDe,
} from "./equipe";
import { lugarNaAuditoria } from "./lugar-do-cargo";
import { type LugarPedido, pedidoDe, resolverLugar } from "./lugares";
import { type Ator, exigir, pode } from "./pode";
import {
  esquemaDoNome,
  JA_ESTA_NA_EMPRESA,
  RegraDeNegocio,
  SEM_CARGO,
} from "./regra";
import { atribuicaoCargo, convite, membro, organizacao } from "./schema";
import { concessoesDoMembro } from "./servico";

export const VALIDADE_DO_CONVITE_S = 60 * 60 * 24 * 7;
const SEM_COTA = "Muitos convites agora. Tente de novo mais tarde.";
const NAO_ENCONTRADO = "Este convite não existe mais.";

const vencimento = () => new Date(Date.now() + VALIDADE_DO_CONVITE_S * 1000);

async function reservarEnvio(organizacaoId: string, email: string, ip: string) {
  const envio = await reservarTentativa(
    contadorDosConvitesDaEmpresa(organizacaoId),
    contadorDoDestinatarioPorIp(email, ip),
    contadorDoDestinatario(email),
  );
  if (!envio.liberado) throw new RegraDeNegocio(SEM_COTA);
  return envio.reservas;
}

function enviar(
  reservas: Awaited<ReturnType<typeof reservarEnvio>>,
  organizacaoId: string,
  email: string,
  token: string,
) {
  const url = endereco("/convite", token);
  enviarComCota(reservas, async () => {
    try {
      await enviador.enviar(emailDeConvite(email, url));
    } catch (erro) {
      await marcarQueNaoSaiu(organizacaoId, token);
      throw erro;
    }
  });
}

/** Pelo token: se já houve reenvio, o convite novo não é marcado. */
function marcarQueNaoSaiu(organizacaoId: string, token: string) {
  return comContexto({ usuarioId: "sistema", organizacaoId }, async (tx) => {
    const [marcado] = await tx
      .update(convite)
      .set({ envioFalhou: true })
      .where(eq(convite.tokenHash, resumoDoToken(token)))
      .returning({ id: convite.id });
    if (!marcado) return;
    // Foi o sistema, depois da resposta: sem ator e sem IP.
    await registrarAuditoria(tx, {
      organizacaoId,
      atorUsuarioId: null,
      acao: "convite.envio_falhou",
      alvoTipo: "convite",
      alvoId: marcado.id,
    });
  });
}

async function conviteDaEmpresa(tx: Transacao, id: string) {
  const [linha] = z.guid().safeParse(id).success
    ? await tx.select().from(convite).where(eq(convite.id, id))
    : [];
  if (!linha) throw new RegraDeNegocio(NAO_ENCONTRADO);
  return linha;
}

function auditar(
  tx: Transacao,
  ator: Ator,
  acao: Acao,
  conviteId: string,
  ip: string,
  dados?: Record<string, unknown>,
) {
  return registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: "convite",
    alvoId: conviteId,
    dados,
    ip,
  });
}

/** A resposta é a mesma, tenha o e-mail conta no sistema ou não. */
export async function convidar(
  ator: Ator,
  dados: {
    nome: string;
    email: string;
    cargoId?: string | null;
  } & LugarPedido,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.convidar", {});
  const nome = esquemaDoNome.safeParse(dados.nome);
  if (!nome.success) {
    throw new RegraDeNegocio("Informe o nome da pessoa.", "nome");
  }
  const email = dados.email.trim().toLowerCase();
  if (!z.email().max(254).safeParse(email).success || ehEmailInterno(email)) {
    throw new RegraDeNegocio("Informe um e-mail válido.", "email");
  }
  const cargoId = dados.cargoId;
  if (!cargoId) throw new RegraDeNegocio(SEM_CARGO, "cargoId");
  if (!z.guid().safeParse(cargoId).success) {
    throw new RegraDeNegocio("Este cargo não existe mais.", "cargoId");
  }
  const { organizacaoId } = ator;
  const reservas = await reservarEnvio(organizacaoId, email, ip);
  const token = novoToken();

  try {
    await naEquipe(ator, "empresa.convidar", async (tx, souMaster, ator) => {
      const onde = await resolverLugar(tx, ator, dados);
      await cargoQuePossoDar(tx, ator, souMaster, cargoId, onde);
      const jaMembro = await tx
        .select({ id: membro.id })
        .from(membro)
        .innerJoin(user, eq(user.id, membro.usuarioId))
        .where(eq(user.email, email));
      const jaConvidado = await tx.$count(convite, eq(convite.email, email));
      if (jaMembro.length > 0 || jaConvidado) {
        throw new RegraDeNegocio(JA_ESTA_NA_EMPRESA, "email");
      }
      const id = randomUUID();
      await tx.insert(convite).values({
        id,
        organizacaoId,
        email,
        nome: nome.data,
        cargoId,
        unidadeId: onde.unidadeId,
        edificacaoId: onde.edificacaoId,
        tokenHash: resumoDoToken(token),
        expiraEm: vencimento(),
        criadoPor: ator.usuarioId,
      });
      await auditar(tx, ator, "convite.enviado", id, ip, {
        cargoId,
        ...lugarNaAuditoria(onde),
      });
    });
  } catch (erro) {
    await devolverTentativas(reservas);
    throw erro;
  }
  enviar(reservas, ator.organizacaoId, email, token);
}

/** Link novo, por mais sete dias. O anterior deixa de valer. */
export async function reenviarConvite(
  ator: Ator,
  conviteId: string,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.convidar", {});
  const { email } = await naEquipe(ator, "empresa.convidar", (tx) =>
    conviteDaEmpresa(tx, conviteId),
  );
  const reservas = await reservarEnvio(ator.organizacaoId, email, ip);
  const token = novoToken();
  try {
    await naEquipe(ator, "empresa.convidar", async (tx, souMaster, ator) => {
      const atual = await conviteDaEmpresa(tx, conviteId);
      // Quem reenvia passa a responder pelo convite (ver quemConvidouAindaPode).
      if (atual.cargoId) {
        const onde = await resolverLugar(tx, ator, pedidoDe(atual));
        await cargoQuePossoDar(tx, ator, souMaster, atual.cargoId, onde);
      }
      await tx
        .update(convite)
        .set({
          tokenHash: resumoDoToken(token),
          expiraEm: vencimento(),
          criadoPor: ator.usuarioId,
          envioFalhou: false,
        })
        .where(eq(convite.id, conviteId));
      await auditar(tx, ator, "convite.reenviado", conviteId, ip);
    });
  } catch (erro) {
    await devolverTentativas(reservas);
    throw erro;
  }
  enviar(reservas, ator.organizacaoId, email, token);
}

export async function cancelarConvite(
  ator: Ator,
  conviteId: string,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.convidar", {});
  await naEquipe(ator, "empresa.convidar", async (tx) => {
    await conviteDaEmpresa(tx, conviteId);
    await tx.delete(convite).where(eq(convite.id, conviteId));
    await auditar(tx, ator, "convite.cancelado", conviteId, ip);
  });
}

export async function mudarCargoDoConvite(
  ator: Ator,
  conviteId: string,
  cargoId: string | null,
  ip: string,
  /** Sem ele, fica onde está. `{}` é a empresa inteira. */
  lugar?: LugarPedido,
): Promise<void> {
  exigir(ator, "empresa.atribuir", {});
  if (!cargoId) throw new RegraDeNegocio(SEM_CARGO, "cargoId");
  if (!z.guid().safeParse(cargoId).success) {
    throw new RegraDeNegocio("Este cargo não existe mais.", "cargoId");
  }
  await naEquipe(ator, "empresa.atribuir", async (tx, souMaster, ator) => {
    const atual = await conviteDaEmpresa(tx, conviteId);
    if (atual.cargoId) {
      const antes = await resolverLugar(tx, ator, pedidoDe(atual), {
        arquivado: true,
      });
      await cargoQuePossoDar(tx, ator, souMaster, atual.cargoId, antes);
    }
    const onde = await resolverLugar(tx, ator, lugar ?? pedidoDe(atual));
    await cargoQuePossoDar(tx, ator, souMaster, cargoId, onde);
    await tx
      .update(convite)
      .set({
        cargoId,
        unidadeId: onde.unidadeId,
        edificacaoId: onde.edificacaoId,
        criadoPor: ator.usuarioId,
      })
      .where(eq(convite.id, conviteId));
    await auditar(tx, ator, "convite.cargo_mudado", conviteId, ip, {
      cargoAnterior: atual.cargoId,
      cargoId,
      ...lugarNaAuditoria(onde),
      // O lugar de antes: o mesmo cargo pode passar a valer em muito mais.
      ...(atual.unidadeId && { unidadeAnteriorId: atual.unidadeId }),
      ...(atual.edificacaoId && { edificacaoAnteriorId: atual.edificacaoId }),
    });
  });
}

/**
 * O convite não sobrevive a quem o fez: a pessoa precisa continuar ativa, ainda
 * convidando ou dando cargos, e ainda podendo dar o cargo que ele leva. Se não,
 * o link responde como qualquer outro que não vale.
 */
export async function quemConvidouAindaPode(
  tx: Transacao,
  c: typeof convite.$inferSelect,
): Promise<boolean> {
  if (!c.criadoPor) return false;
  const [autor] = await tx
    .select({ id: membro.id })
    .from(membro)
    // A empresa vai explícita: o banco também mostra os vínculos da própria
    // pessoa em outras.
    .where(
      and(
        eq(membro.organizacaoId, c.organizacaoId),
        eq(membro.usuarioId, c.criadoPor),
        eq(membro.situacao, "ativo"),
      ),
    );
  if (!autor) return false;
  const ator = {
    usuarioId: c.criadoPor,
    organizacaoId: c.organizacaoId,
    membroId: autor.id,
    concessoes: await concessoesDoMembro(tx, autor.id),
  };
  if (
    !pode(ator, "empresa.convidar", {}) &&
    !pode(ator, "empresa.atribuir", {})
  ) {
    return false;
  }
  if (!c.cargoId) return true;
  try {
    // Lugar arquivado depois do convite: `resolverLugar` recusa.
    const onde = await resolverLugar(tx, ator, pedidoDe(c));
    const souMaster = await temMaster(tx, autor.id);
    await cargoQuePossoDar(tx, ator, souMaster, c.cargoId, onde);
    return true;
  } catch (erro) {
    if (erro instanceof RegraDeNegocio) return false;
    throw erro;
  }
}

/**
 * Do lado de quem recebeu. Ela ainda não é da empresa: o banco mostra só a
 * linha do token que ela tem, e a empresa sai dessa linha, nunca do navegador.
 */
function comConvite<T>(
  token: string,
  operacao: (tx: Transacao, c: typeof convite.$inferSelect) => Promise<T>,
  /** Quem só lê não entra na fila da empresa. */
  { naFila = true } = {},
): Promise<T | null> {
  const hash = resumoDoToken(token);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.convite', ${hash}, true),
                 set_config('app.organizacao_id', '', true),
                 set_config('app.usuario_id', '', true)`,
    );
    const vale = and(
      eq(convite.tokenHash, hash),
      gt(convite.expiraEm, sql`now()`),
    );
    const [visto] = await tx.select().from(convite).where(vale);
    if (!visto) return null;
    await tx.execute(
      sql`select set_config('app.organizacao_id', ${visto.organizacaoId}, true)`,
    );
    if (naFila) await travarEquipe(tx, visto.organizacaoId);
    // De novo, já na fila: pode ter sido aceito ou cancelado.
    const [atual] = await tx.select().from(convite).where(vale);
    if (!atual) return null;
    // Empresa suspensa: o link não vale, para quem só olha e para quem aceita,
    // com a mesma resposta de qualquer link que não vale.
    const [empresa] = await tx
      .select({ suspensaDesde: organizacao.suspensaDesde })
      .from(organizacao)
      .where(eq(organizacao.id, atual.organizacaoId));
    if (!empresa || empresa.suspensaDesde) return null;
    if (!(await quemConvidouAindaPode(tx, atual))) return null;
    return operacao(tx, atual);
  });
}

// O sistema ainda mostra uma empresa só por conta: aceitar uma segunda
// deixaria a pessoa sem como chegar nela.
function algumAtivoFora(
  vinculos: Awaited<ReturnType<typeof vinculosDe>>,
  organizacaoId: string,
) {
  return vinculos.some(
    (v) => v.organizacaoId !== organizacaoId && v.situacao === "ativo",
  );
}

async function estaEmOutra(
  tx: Transacao,
  usuarioId: string,
  organizacaoId: string,
) {
  const contexto = { usuarioId, organizacaoId };
  const vinculos = await vinculosDe(tx, usuarioId, contexto);
  return algumAtivoFora(vinculos, organizacaoId);
}

/** `logadoComo`: para avisar antes se essa conta já está em outra empresa. */
export function lerConvite(token: string, logadoComo?: string) {
  return comConvite(
    token,
    async (tx, c) => {
      const [empresa] = await tx
        .select({ nome: organizacao.nome })
        .from(organizacao)
        .where(eq(organizacao.id, c.organizacaoId));
      const [conta] = await tx
        .select()
        .from(user)
        .where(eq(user.email, c.email));
      const emOutraEmpresa =
        logadoComo !== undefined &&
        conta?.id === logadoComo &&
        (await estaEmOutra(tx, logadoComo, c.organizacaoId));
      return {
        emOutraEmpresa,
        empresa: empresa.nome,
        email: c.email,
        nome: c.nome,
        /** Já há conta confirmada: a pessoa entra com a senha dela. */
        temConta: Boolean(
          conta && (conta.emailVerified || conta.username || conta.superAdmin),
        ),
      };
    },
    { naFila: false },
  );
}

export type Aceite =
  | { resultado: "aceito"; usuarioId: string }
  | { resultado: "entrar" | "outra-conta" | "sem-senha" | "outra-empresa" };

/**
 * Aceita o convite. Quem está logado precisa estar na conta do e-mail
 * convidado. Sem conta (ou com cadastro nunca confirmado), o token prova a
 * posse do e-mail e a senha escolhida agora passa a valer. Null se o link não
 * vale mais.
 */
export function aceitarConvite(dados: {
  token: string;
  logadoComo?: string;
  nome?: string;
  hashDaSenha?: string;
  ip: string;
}): Promise<Aceite | null> {
  const { logadoComo, hashDaSenha, ip } = dados;
  return comConvite(dados.token, async (tx, c): Promise<Aceite | null> => {
    const [achada] = await tx
      .select()
      .from(user)
      .where(eq(user.email, c.email));
    const conta = achada ? await travarConta(tx, achada.id) : undefined;

    if (logadoComo) {
      if (conta?.id !== logadoComo) return { resultado: "outra-conta" };
    } else {
      if (conta?.emailVerified || conta?.username || conta?.superAdmin) {
        return { resultado: "entrar" };
      }
      if (!hashDaSenha) return { resultado: "sem-senha" };
    }

    // A conta da plataforma não entra em empresa nenhuma: responde como link
    // que não vale, igual a qualquer outra recusa. Só chega aqui logada como
    // ela mesma; sem login, a resposta acima é a de toda conta confirmada.
    if (conta?.superAdmin) return null;

    const usuarioId = conta?.id ?? randomUUID();
    const contexto = { usuarioId, organizacaoId: c.organizacaoId };
    const vinculos = await vinculosDe(tx, usuarioId, contexto);
    // Suspenso nesta empresa não aceita convite dela: responde como link que
    // não vale. O convite de outra empresa ele aceita normalmente.
    const daqui = vinculos.find((v) => v.organizacaoId === c.organizacaoId);
    if (daqui?.situacao === "suspenso") return null;
    if (algumAtivoFora(vinculos, c.organizacaoId)) {
      return { resultado: "outra-empresa" };
    }

    if (!logadoComo && hashDaSenha) {
      await gravarConta(tx, {
        usuarioId,
        existe: Boolean(conta),
        email: c.email,
        nome: dados.nome || c.nome,
        hashDaSenha,
      });
    }

    let membroId = daqui?.id;
    if (!membroId) {
      const [novo] = await tx
        .insert(membro)
        .values({ organizacaoId: c.organizacaoId, usuarioId })
        .returning({ id: membro.id });
      membroId = novo.id;
      if (c.cargoId) {
        await tx.insert(atribuicaoCargo).values({
          organizacaoId: c.organizacaoId,
          membroId,
          cargoId: c.cargoId,
          unidadeId: c.unidadeId,
          edificacaoId: c.edificacaoId,
        });
      }
    }
    await tx.delete(convite).where(eq(convite.id, c.id));
    await registrarAuditoria(tx, {
      organizacaoId: c.organizacaoId,
      atorUsuarioId: usuarioId,
      acao: "convite.aceito",
      alvoTipo: "membro",
      alvoId: membroId,
      dados: {
        conviteId: c.id,
        cargoId: c.cargoId,
        ...lugarNaAuditoria(c),
        convidadoPor: c.criadoPor,
      },
      ip,
    });
    return { resultado: "aceito", usuarioId };
  });
}

/** Cria a conta, ou assume o cadastro nunca confirmado deste e-mail. */
async function gravarConta(
  tx: Transacao,
  d: {
    usuarioId: string;
    existe: boolean;
    email: string;
    nome: string;
    hashDaSenha: string;
  },
) {
  const { usuarioId, nome, hashDaSenha } = d;
  if (d.existe) {
    await tx
      .update(user)
      .set({ name: nome, emailVerified: true, updatedAt: new Date() })
      .where(eq(user.id, usuarioId));
    // Nada de quem fez o cadastro sobrevive.
    await tx.delete(session).where(eq(session.userId, usuarioId));
    await tx.delete(account).where(eq(account.userId, usuarioId));
    await tx
      .delete(confirmacaoEmail)
      .where(eq(confirmacaoEmail.usuarioId, usuarioId));
    await tx
      .delete(redefinicaoSenha)
      .where(eq(redefinicaoSenha.usuarioId, usuarioId));
    await apagarAparelhos(usuarioId, tx);
  } else {
    await tx.insert(user).values({
      id: usuarioId,
      name: nome,
      email: d.email,
      emailVerified: true,
    });
  }
  await tx.insert(account).values({
    id: randomUUID(),
    userId: usuarioId,
    accountId: usuarioId,
    providerId: "credential",
    password: hashDaSenha,
  });
}

/**
 * Só para scripts/link-de-convite.ts, em desenvolvimento: troca o token de um
 * convite pendente, sem enviar nada. O link anterior deixa de valer.
 */
export function linkParaConvite(
  organizacaoId: string,
  conviteId: string,
): Promise<string | null> {
  const token = novoToken();
  return comContexto({ usuarioId: "script", organizacaoId }, async (tx) => {
    const trocados = await tx
      .update(convite)
      .set({ tokenHash: resumoDoToken(token), expiraEm: vencimento() })
      .where(eq(convite.id, conviteId))
      .returning({ id: convite.id });
    return trocados.length ? endereco("/convite", token) : null;
  });
}
