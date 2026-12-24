import "server-only";
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
} from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import {
  chaveDoCodigo,
  DO_TIPO,
  ehCodigo,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { equipamento } from "@/modulos/equipamentos/schema";
import { user } from "@/modulos/identidade/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao, membro } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import {
  noAlcance,
  nomesDosUsuarios,
  pavimentos,
} from "@/modulos/rondas/comum";
import { porEmDia } from "@/modulos/rondas/consulta";
import { estadosNaRonda, naRonda } from "@/modulos/rondas/lista";
import {
  hojeDasRondas,
  mesDe,
  rondaAberta,
  somarAoMes,
  temRondaNoMes,
} from "@/modulos/rondas/regras";
import { programacao, ronda, rondaPavimento } from "@/modulos/rondas/schema";
import { ehCodigoDoQr } from "./endereco";

// O que um código lido, ou digitado, é para esta pessoa. A tela não decide
// nada: ela mostra a linha que vier. Não muda nada do equipamento, mas pode
// gravar: antes de responder tenta pôr o mês em dia (porEmDiaSemPrender).

/** Quanto uma leitura, ou o entrar, espera o fechamento do mês. */
const ESPERA_DO_MES = 2_000;

/**
 * Falta mais de um mês? Aí o fechamento é longo (uma ronda por vez) e fica para
 * o painel e a lista de rondas.
 */
async function atrasoLongo(ator: Ator) {
  const mes = mesDe(hojeDasRondas());
  const passado = somarAoMes(mes, -1);
  return comContexto(contextoDe(ator), async (tx) => {
    const [antiga] = await tx
      .select({ id: ronda.id })
      .from(ronda)
      .where(and(isNull(ronda.fechadaEm), lt(ronda.mes, passado)))
      .limit(1);
    if (antiga) return true;
    const ativas = await tx
      .select()
      .from(programacao)
      .where(isNull(programacao.paradaEm));
    return ativas.some((p) => {
      let m = p.conferidaAte ? somarAoMes(p.conferidaAte, 1) : p.mesInicial;
      for (m = m > p.mesInicial ? m : p.mesInicial; m < passado; ) {
        if (temRondaNoMes(p, m)) return true;
        m = somarAoMes(m, 1);
      }
      return false;
    });
  });
}

/**
 * Põe o mês em dia sem segurar quem está esperando: falha, fila ocupada ou
 * demora não impedem a resposta. Devolve false quando não terminou.
 */
export async function porEmDiaSemPrender(ator: Ator): Promise<boolean> {
  let relogio: NodeJS.Timeout | undefined;
  try {
    if (await atrasoLongo(ator)) return false;
    // O que passar do prazo continua sozinho: cada passo é uma transação.
    const feito = porEmDia(ator).then(
      () => true,
      (erro) => anotarFalha(erro),
    );
    const prazo = new Promise<boolean>((resolver) => {
      relogio = setTimeout(resolver, ESPERA_DO_MES, false);
    });
    return await Promise.race([feito, prazo]);
  } catch (erro) {
    return anotarFalha(erro);
  } finally {
    clearTimeout(relogio);
  }
}

/** Só o tipo do erro: a mensagem pode trazer dado do banco. */
function anotarFalha(erro: unknown) {
  const tipo = erro instanceof Error ? erro.name : typeof erro;
  console.error(`[etiqueta] o mês não foi posto em dia (${tipo})`);
  return false;
}

const ehId = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

type Achado = {
  equipamentoId: string;
  codigo: string;
  tipo: Tipo;
  /** Só então a tela oferece "Ver ficha". */
  verFicha: boolean;
};

export type Leitura =
  /** Não existe, é de outra empresa ou está fora do alcance. */
  | { resultado: "nao_encontrado" }
  | (Achado &
      (
        | {
            resultado: "pendente";
            rondaId: string;
            /** Há justificativa esperando o chefe; inspecionar vale mais. */
            justificado: boolean;
          }
        | {
            resultado: "de_outra_pessoa";
            rondaId: string;
            pavimentoId: string;
            pavimento: string;
            /** Vazio para quem não vê os nomes da brigada. */
            pessoas: string[];
            justificado: boolean;
          }
        /** O chefe aceitou a falta de acesso: resolvido, como na lista. */
        | { resultado: "justificativa_aceita"; rondaId: string }
        /** A ronda na tela fechou; `rondaId` é a do mês novo. */
        | { resultado: "ronda_fechou"; rondaId: string }
        | {
            resultado: "ja_inspecionado";
            rondaId: string;
            inspecaoId: string;
            em: Date;
            por: string | null;
          }
        | { resultado: "outra_ronda"; rondaId: string }
        | { resultado: "manutencao" }
        | { resultado: "retirado" }
        | { resultado: "fora_de_ronda" }
        | { resultado: "nao_inspeciona" }
      ));

type Equipamento = typeof equipamento.$inferSelect;

/** O alcance primeiro: fora dele, nada se diz sobre o equipamento. */
async function permissoesNele(tx: Transacao, ator: Ator, q: Equipamento) {
  const alcance = await alcanceDaEdificacao(ator, q.edificacaoId, tx);
  if (!alcance?.unidadeId) return null;
  const ver = pode(ator, "equipamentos.ver", alcance);
  const faz = pode(ator, "rondas.inspecionar", alcance);
  if (!ver && !faz) return null;
  return {
    ver,
    faz,
    // Quem inspecionou e quando é da ronda, como no histórico da ficha.
    verRonda: pode(ator, "rondas.ver", alcance),
    unidadeId: alcance.unidadeId,
    nomes: pode(ator, "brigada.ver", alcance),
  };
}

/**
 * O equipamento na ronda aberta deste mês. Não fecha nem abre ronda: quem faz
 * isso é o painel e a lista de rondas.
 */
async function naRondaDoMes(tx: Transacao, q: Equipamento, unidadeId: string) {
  const hoje = hojeDasRondas();
  const [r] = await tx
    .select()
    .from(ronda)
    .where(
      and(
        eq(ronda.mes, mesDe(hoje)),
        eq(ronda.tipo, q.tipo),
        eq(ronda.unidadeId, unidadeId),
      ),
    );
  if (!r || !rondaAberta(r, hoje)) return null;
  const { estados, inspecoes } = await estadosNaRonda(tx, r.id);
  const feita = inspecoes.find(
    (i) => i.equipamentoId === q.id && !i.substituidaPor,
  );
  // Quem foi inspecionado e depois saiu de uso continua contando como feito.
  if (!feita && !naRonda(r, q, unidadeId)) return null;
  return { r, feita, estado: estados.get(q.id) ?? "pendente" };
}

async function classificar(
  tx: Transacao,
  ator: Ator,
  q: Equipamento,
  rondaId: string | null,
): Promise<Leitura> {
  const p = await permissoesNele(tx, ator, q);
  if (!p) return { resultado: "nao_encontrado" };
  const achado: Achado = {
    equipamentoId: q.id,
    codigo: q.codigo,
    tipo: q.tipo,
    verFicha: p.ver,
  };
  if (q.situacao === "retirado") return { ...achado, resultado: "retirado" };
  const nela = await naRondaDoMes(tx, q, p.unidadeId);
  if (nela?.feita && (p.faz || p.verRonda)) {
    const por = p.nomes
      ? (await nomesDosUsuarios(tx, [nela.feita.atorUsuarioId])).get(
          nela.feita.atorUsuarioId,
        )
      : undefined;
    return {
      ...achado,
      resultado: "ja_inspecionado",
      rondaId: nela.r.id,
      inspecaoId: nela.feita.id,
      em: nela.feita.salvaEm,
      por: por ?? null,
    };
  }
  if (q.situacao === "manutencao") {
    return { ...achado, resultado: "manutencao" };
  }
  if (!p.faz) return { ...achado, resultado: "nao_inspeciona" };
  if (!nela) return { ...achado, resultado: "fora_de_ronda" };
  // Antes de "outra ronda": lá a pessoa também não tem o que inspecionar.
  if (nela.estado === "sem_acesso") {
    return { ...achado, resultado: "justificativa_aceita", rondaId: nela.r.id };
  }
  if (rondaId && rondaId !== nela.r.id) {
    const [daTela] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    const virou = daTela?.tipo === q.tipo && daTela.mes < nela.r.mes;
    return {
      ...achado,
      resultado: virou ? "ronda_fechou" : "outra_ronda",
      rondaId: nela.r.id,
    };
  }
  const pavimento = (await pavimentos(tx, [q.localId])).get(q.localId);
  if (pavimento) {
    const [dono] = await tx
      .select()
      .from(rondaPavimento)
      .where(
        and(
          eq(rondaPavimento.rondaId, nela.r.id),
          eq(rondaPavimento.pavimentoId, pavimento.id),
        ),
      );
    const ids = dono?.membroIds ?? [];
    if (ids.length > 0 && !ids.includes(ator.membroId)) {
      const pessoas = p.nomes
        ? (
            await tx
              .select({ nome: membro.nome, daConta: user.name })
              .from(membro)
              .innerJoin(user, eq(user.id, membro.usuarioId))
              .where(inArray(membro.id, ids))
          ).map((m) => m.nome ?? m.daConta)
        : [];
      return {
        ...achado,
        resultado: "de_outra_pessoa",
        rondaId: nela.r.id,
        pavimentoId: pavimento.id,
        pavimento: pavimento.nome,
        pessoas,
        justificado: nela.estado === "esperando",
      };
    }
  }
  return {
    ...achado,
    resultado: "pendente",
    rondaId: nela.r.id,
    justificado: nela.estado === "esperando",
  };
}

/**
 * O equipamento, se a pessoa o vê ou o inspeciona. O alcance vai na consulta:
 * "não existe" e "não alcanço" custam o mesmo e dão a mesma resposta.
 */
async function acharNoAlcance(
  tx: Transacao,
  ator: Ator,
  onde: SQL,
): Promise<Equipamento | undefined> {
  const alcances = [
    noAlcance(ator, "equipamentos.ver"),
    noAlcance(ator, "rondas.inspecionar"),
  ];
  const [achado] = await tx
    .select({ q: equipamento })
    .from(equipamento)
    .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
    .where(
      and(
        onde,
        // Sem condição em um deles, a pessoa alcança a empresa toda.
        alcances.includes(undefined) ? undefined : or(...alcances),
      ),
    );
  return achado?.q;
}

/** O QR lido dentro de uma ronda. */
export async function lerNaRonda(
  ator: Ator,
  rondaId: string,
  codigoQr: string,
): Promise<Leitura> {
  if (!ehId(rondaId) || !ehCodigoDoQr(codigoQr)) {
    return { resultado: "nao_encontrado" };
  }
  await porEmDiaSemPrender(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    const q = await acharNoAlcance(tx, ator, eq(equipamento.qr, codigoQr));
    return q
      ? classificar(tx, ator, q, rondaId)
      : { resultado: "nao_encontrado" };
  });
}

/**
 * O código escrito na etiqueta, digitado por quem não usa a câmera. Com
 * `rondaId`, responde como a leitura na ronda; sem, a tela vai à ficha se
 * `verFicha`, ou à inspeção se vier "pendente".
 */
export async function buscarPorCodigo(
  ator: Ator,
  texto: string,
  rondaId?: string,
): Promise<Leitura> {
  const codigo = typeof texto === "string" ? texto.trim() : "";
  if (!ehCodigo(codigo)) return { resultado: "nao_encontrado" };
  await porEmDiaSemPrender(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    const q = await acharNoAlcance(
      tx,
      ator,
      eq(equipamento.codigoChave, chaveDoCodigo(codigo)),
    );
    return q
      ? classificar(tx, ator, q, ehId(rondaId) ? rondaId : null)
      : { resultado: "nao_encontrado" };
  });
}

/**
 * Para onde a etiqueta leva: a ficha, ou direto a inspeção para quem só
 * inspeciona. Null: "Equipamento não encontrado".
 */
export async function destinoDoEquipamento(
  ator: Ator,
  codigoQr: string,
): Promise<string | null> {
  if (!ehCodigoDoQr(codigoQr)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const q = await acharNoAlcance(tx, ator, eq(equipamento.qr, codigoQr));
    if (!q) return null;
    const lido = await classificar(tx, ator, q, null);
    if (lido.resultado === "nao_encontrado") return null;
    if (lido.verFicha) {
      return `/equipamentos/${DO_TIPO[q.tipo].endereco}/${q.id}?etiqueta=${codigoQr}`;
    }
    return lido.resultado === "pendente" || lido.resultado === "de_outra_pessoa"
      ? `/rondas/${lido.rondaId}/inspecionar/${q.id}?qr=${codigoQr}`
      : null;
  });
}

/**
 * Para a ficha: "Inspecionar agora" se está pendente, ou "Inspecionado nesta
 * ronda em...". Null: nada a dizer.
 */
export async function situacaoNaRondaDoMes(ator: Ator, equipamentoId: string) {
  if (!ehId(equipamentoId)) return null;
  await porEmDiaSemPrender(ator);
  const { lido, verRonda } = await comContexto(contextoDe(ator), async (tx) => {
    const [q] = await tx
      .select()
      .from(equipamento)
      .where(eq(equipamento.id, equipamentoId));
    if (!q) return { lido: null, verRonda: false };
    return {
      lido: await classificar(tx, ator, q, null),
      verRonda: (await permissoesNele(tx, ator, q))?.verRonda ?? false,
    };
  });
  if (lido?.resultado === "pendente" || lido?.resultado === "de_outra_pessoa") {
    return { pendente: true as const, rondaId: lido.rondaId };
  }
  if (lido?.resultado === "ja_inspecionado" && verRonda) {
    return {
      pendente: false as const,
      rondaId: lido.rondaId,
      inspecaoId: lido.inspecaoId,
      em: lido.em,
    };
  }
  return null;
}

/**
 * Algum equipamento desta ronda já tem etiqueta? Decide qual é o botão
 * principal no pé da ronda, que pergunta de tempos em tempos: uma consulta só.
 */
export async function temEtiquetaNaRonda(ator: Ator, rondaId: string) {
  if (!ehId(rondaId) || !pode(ator, "rondas.inspecionar")) return false;
  return comContexto(contextoDe(ator), async (tx) => {
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    if (!r) return false;
    const [achado] = await tx
      .select({ id: equipamento.id })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(
        and(
          isNotNull(equipamento.etiquetaImpressaEm),
          eq(equipamento.tipo, r.tipo as Tipo),
          eq(equipamento.situacao, "em_uso"),
          eq(edificacao.unidadeId, r.unidadeId),
          r.edificacaoIds
            ? inArray(equipamento.edificacaoId, r.edificacaoIds)
            : undefined,
          noAlcance(ator, "rondas.inspecionar"),
        ),
      )
      .limit(1);
    return Boolean(achado);
  });
}
