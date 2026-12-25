import type { Acao } from "@/modulos/auditoria/catalogo";
import "server-only";
// Nascimento e fechamento das rondas. Não têm quem os peça: rodam pelo comando
// do dia 1º ou quando alguém abre a tela e a tarefa atrasou. Os dois podem
// rodar de novo sem duplicar nada.
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { equipamentoEvento } from "@/modulos/equipamentos/schema";
import { travarEquipe } from "@/modulos/organizacoes/equipe";
import { membro, organizacao } from "@/modulos/organizacoes/schema";
import {
  equipamentosDaRonda,
  estadosNaRonda,
  listaNoFim,
  type Ronda,
} from "./lista";
import {
  fazerAte,
  hojeDasRondas,
  mesDe,
  somarAoMes,
  temRondaNoMes,
} from "./regras";
import { programacao, ronda, rondaItemFechado, rondaPavimento } from "./schema";

/** Guarda a lista como estava no fim do mês e marca a ronda como fechada. */
async function fechar(
  tx: Transacao,
  r: Ronda,
  /** No mês pulado, a lista que já se montou para saber se havia o que guardar. */
  pulado?: Awaited<ReturnType<typeof listaNoFim>>,
) {
  const lista =
    pulado ??
    (await listaNoFim(tx, r, (await estadosNaRonda(tx, r.id)).estados));
  const linhas = lista.map((l) => ({
    ...l,
    organizacaoId: r.organizacaoId,
    rondaId: r.id,
  }));
  for (let i = 0; i < linhas.length; i += 1000) {
    await tx
      .insert(rondaItemFechado)
      .values(linhas.slice(i, i + 1000))
      .onConflictDoNothing();
  }
  const faltaram = linhas
    .filter((l) => l.resultado === "pendente")
    .map((l) => ({
      organizacaoId: r.organizacaoId,
      equipamentoId: l.equipamentoId,
      acao: "nao_inspecionado",
      // O evento não se corrige: se o lugar é incerto, a linha diz.
      dados: {
        mes: r.mes,
        rondaId: r.id,
        ...(l.lugarIncerto && { lugarIncerto: true }),
      },
    }));
  for (let i = 0; i < faltaram.length; i += 1000) {
    await tx.insert(equipamentoEvento).values(faltaram.slice(i, i + 1000));
  }
  const [fechada] = await tx
    .update(ronda)
    .set({ fechadaEm: new Date() })
    .where(and(eq(ronda.id, r.id), isNull(ronda.fechadaEm)))
    .returning({ id: ronda.id });
  if (!fechada) return;
  await registrar(tx, r.organizacaoId, "ronda.fechada", "ronda", r.id, {
    mes: r.mes,
    tipo: r.tipo,
    unidadeId: r.unidadeId,
    faltaram: faltaram.length,
    mesPulado: pulado !== undefined,
  });
}

/** Do sistema: quem abriu a tela só deu a partida, não decidiu nada. */
function registrar(
  tx: Transacao,
  organizacaoId: string,
  acao: Acao,
  alvoTipo: string,
  alvoId: string,
  dados: Record<string, unknown>,
) {
  return registrarAuditoria(tx, {
    organizacaoId,
    atorUsuarioId: null,
    acao,
    alvoTipo,
    alvoId,
    dados,
  });
}

/** A distribuição definida no mês anterior passa adiante, sem quem saiu. */
async function herdarDistribuicao(tx: Transacao, nova: Ronda) {
  const [anterior] = await tx
    .select({ id: ronda.id })
    .from(ronda)
    .where(
      // Pela unidade e pelo tipo: parar e planejar de novo não perde quem faz.
      and(
        eq(ronda.unidadeId, nova.unidadeId),
        eq(ronda.tipo, nova.tipo),
        lt(ronda.mes, nova.mes),
      ),
    )
    .orderBy(desc(ronda.mes))
    .limit(1);
  if (!anterior) return;
  const linhas = await tx
    .select()
    .from(rondaPavimento)
    .where(
      and(
        eq(rondaPavimento.rondaId, anterior.id),
        eq(rondaPavimento.definido, true),
      ),
    );
  if (linhas.length === 0) return;
  // Quem perdeu o alcance é filtrado ao mostrar e ao pegar; aqui sai quem
  // deixou a empresa ou está suspenso.
  const ativos = new Set(
    (
      await tx
        .select({ id: membro.id })
        .from(membro)
        .where(eq(membro.situacao, "ativo"))
    ).map((m) => m.id),
  );
  await tx
    .insert(rondaPavimento)
    .values(
      linhas.map((l) => {
        const ficam = l.membroIds.filter((id) => ativos.has(id));
        return {
          ...l,
          rondaId: nova.id,
          membroIds: ficam,
          definido: ficam.length > 0,
        };
      }),
    )
    .onConflictDoNothing();
}

/** A ronda que uma programação pede num mês. */
function doMes(p: typeof programacao.$inferSelect, mes: string) {
  return {
    organizacaoId: p.organizacaoId,
    programacaoId: p.id,
    unidadeId: p.unidadeId,
    tipo: p.tipo,
    mes,
    fazerAte: fazerAte(mes, p.dia),
    edificacaoIds: p.edificacaoIds,
  };
}

const ativas = (tx: Transacao) =>
  tx.select().from(programacao).where(isNull(programacao.paradaEm));

/**
 * As rondas do mês que já deviam existir e têm o que inspecionar. Uma por
 * unidade, tipo e mês, seja de qual programação for.
 */
async function aNascer(tx: Transacao, mes: string) {
  const jaTem = new Set(
    (
      await tx
        .select({ unidadeId: ronda.unidadeId, tipo: ronda.tipo })
        .from(ronda)
        .where(eq(ronda.mes, mes))
    ).map((r) => `${r.unidadeId}:${r.tipo}`),
  );
  const faltam = [];
  for (const p of await ativas(tx)) {
    if (jaTem.has(`${p.unidadeId}:${p.tipo}`) || !temRondaNoMes(p, mes)) {
      continue;
    }
    const nova = doMes(p, mes);
    const lista = await equipamentosDaRonda(tx, nova as Ronda);
    if (lista.some(({ q }) => q.situacao === "em_uso")) faltam.push(nova);
  }
  return faltam;
}

async function criar(tx: Transacao, nova: ReturnType<typeof doMes>) {
  const [criada] = await tx
    .insert(ronda)
    .values(nova)
    .onConflictDoNothing()
    .returning();
  if (criada) {
    await herdarDistribuicao(tx, criada);
    await registrar(
      tx,
      criada.organizacaoId,
      "ronda.criada",
      "ronda",
      criada.id,
      { mes: criada.mes, tipo: criada.tipo, unidadeId: criada.unidadeId },
    );
  }
  return criada;
}

/** Quantos meses para trás se cria o que ninguém chegou a abrir. PROVISÓRIO. */
export const MESES_PARA_TRAS = 12;

/** O primeiro mês que ainda não se conferiu se foi pulado. */
function aConferir(p: typeof programacao.$inferSelect, mes: string) {
  return [
    p.mesInicial,
    p.conferidaAte ? somarAoMes(p.conferidaAte, 1) : p.mesInicial,
    somarAoMes(mes, -MESES_PARA_TRAS),
  ].sort()[2];
}

/** Há ronda, antes de `ate`, num mês que ainda não se conferiu? */
function temMesPendente(
  p: typeof programacao.$inferSelect,
  mes: string,
  ate: string,
) {
  for (let m = aConferir(p, mes); m < ate; m = somarAoMes(m, 1)) {
    if (temRondaNoMes(p, m)) return true;
  }
  return false;
}

/**
 * Os meses em que ninguém abriu o sistema viram rondas fechadas como estavam,
 * para o buraco aparecer. Um mês por chamada: um ano de uma empresa grande
 * leva segundos, e numa transação só seguraria a fila dela o tempo todo.
 * Verdadeiro se preencheu um e pode haver mais.
 */
async function preencherBuracos(tx: Transacao, mes: string) {
  for (const p of await ativas(tx)) {
    const [ultima] = await tx
      .select({ mes: ronda.mes })
      .from(ronda)
      .where(and(eq(ronda.unidadeId, p.unidadeId), eq(ronda.tipo, p.tipo)))
      .orderBy(desc(ronda.mes))
      .limit(1);
    const depoisDaUltima = ultima ? somarAoMes(ultima.mes, 1) : p.mesInicial;
    const inicio = [aConferir(p, mes), depoisDaUltima].sort()[1];
    for (let m = inicio; m < mes; m = somarAoMes(m, 1)) {
      if (!temRondaNoMes(p, m)) continue;
      const nova = doMes(p, m);
      const lista = await listaNoFim(tx, nova, new Map());
      if (lista.length === 0) continue;
      const criada = await criar(tx, nova);
      if (criada) {
        await fechar(tx, criada, lista);
        return true;
      }
    }
  }
  return false;
}

/** Cria as rondas do mês que faltam. Sem equipamento do tipo, não nasce. */
export async function nascer(tx: Transacao, hoje: string) {
  let criadas = 0;
  for (const nova of await aNascer(tx, mesDe(hoje))) {
    if (await criar(tx, nova)) criadas += 1;
  }
  return criadas;
}

/**
 * Fecha os meses passados e abre o corrente, de uma empresa. Só dentro da fila
 * dela.
 */
export async function emDia(tx: Transacao, hoje = hojeDasRondas()) {
  const mes = mesDe(hoje);
  const vencidas = await tx
    .select()
    .from(ronda)
    .where(and(isNull(ronda.fechadaEm), lt(ronda.mes, mes)))
    .orderBy(ronda.mes);
  for (const r of vencidas) await fechar(tx, r);
  // Enquanto há mês pulado, a ronda corrente espera: criada antes, o buraco
  // deixaria de ser visto.
  if (await preencherBuracos(tx, mes)) {
    return { fechadas: vencidas.length, criadas: 0, falta: true };
  }
  // "Só uma vez" acaba quando o mês dela passa.
  const encerradas = await tx
    .update(programacao)
    .set({ paradaEm: new Date() })
    .where(
      and(
        isNull(programacao.paradaEm),
        eq(programacao.repeticao, 0),
        lt(programacao.mesInicial, mes),
      ),
    )
    .returning();
  for (const p of encerradas) {
    await registrar(
      tx,
      p.organizacaoId,
      "programacao.encerrada",
      "programacao",
      p.id,
      { mes: p.mesInicial, tipo: p.tipo, unidadeId: p.unidadeId },
    );
  }
  await tx
    .update(programacao)
    .set({ conferidaAte: somarAoMes(mes, -1) })
    .where(isNull(programacao.paradaEm));
  const criadas = await nascer(tx, hoje);
  return { fechadas: vencidas.length, criadas, falta: false };
}

/** Há o que fechar ou criar? Barato, para a tela não entrar na fila à toa. */
export async function atrasado(tx: Transacao, hoje: string) {
  const mes = mesDe(hoje);
  const [vencida] = await tx
    .select({ id: ronda.id })
    .from(ronda)
    .where(and(isNull(ronda.fechadaEm), lt(ronda.mes, mes)))
    .limit(1);
  // Programação à espera de equipamento não conta como atraso: senão toda
  // abertura da tela entraria na fila.
  if (vencida) return true;
  // Pela conta dos meses, sem montar lista: um mês a conferir, uma vez.
  for (const p of await ativas(tx)) {
    if (p.repeticao === 0 && p.mesInicial < mes) return true;
    if (temMesPendente(p, mes, mes)) return true;
  }
  return (await aNascer(tx, mes)).length > 0;
}

/**
 * Ficou para trás mais que o mês passado? Pôr em dia é então um trabalho longo,
 * uma ronda por vez.
 */
export async function atrasadoMaisDeUmMes(tx: Transacao, hoje: string) {
  const mes = mesDe(hoje);
  const passado = somarAoMes(mes, -1);
  const [antiga] = await tx
    .select({ id: ronda.id })
    .from(ronda)
    .where(and(isNull(ronda.fechadaEm), lt(ronda.mes, passado)))
    .limit(1);
  if (antiga) return true;
  return (await ativas(tx)).some((p) => temMesPendente(p, mes, passado));
}

/** O comando do dia 1º: uma empresa por vez, um passo por transação. */
export async function virarOMes(organizacaoId: string, hoje = hojeDasRondas()) {
  // `criadas` são as abertas do mês; as de meses parados, que já nascem
  // fechadas, contam à parte.
  const total = { fechadas: 0, criadas: 0, recuperadas: 0 };
  let falta = true;
  while (falta) {
    const passo = await comContexto(
      { usuarioId: "sistema", organizacaoId },
      async (tx) => {
        await travarEquipe(tx, organizacaoId);
        // Suspensa não tem ronda aberta nem fechada pela tarefa. Lido já na
        // fila: quem suspende espera a mesma fila. Ao reativar, a tarefa
        // recupera os meses (até MESES_PARA_TRAS), como "não feito".
        const [empresa] = await tx
          .select({ suspensaDesde: organizacao.suspensaDesde })
          .from(organizacao)
          .where(eq(organizacao.id, organizacaoId));
        if (empresa?.suspensaDesde) {
          return { fechadas: 0, criadas: 0, falta: false };
        }
        return emDia(tx, hoje);
      },
    );
    total.fechadas += passo.fechadas;
    total.criadas += passo.criadas;
    falta = passo.falta;
    // Cada passo que pede outro criou e fechou exatamente uma ronda parada.
    if (falta) total.recuperadas += 1;
  }
  return total;
}
