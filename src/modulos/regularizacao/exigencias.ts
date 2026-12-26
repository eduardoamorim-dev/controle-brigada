import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import type { Acao } from "@/modulos/auditoria/catalogo";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { GERIR, gereEm, MUDOU, VER, veEm } from "./comum";
import { DE_HOJE, exigirEmAlgumLugar } from "./operacoes";
import { JA_ENVIADO, SEM_ESTE_PROCESSO } from "./processos";
import {
  type CamposDaExigencia,
  EXIGENCIAS_POR_EMPRESA,
  EXIGENCIAS_POR_PESSOA_POR_DIA,
  EXIGENCIAS_POR_PROCESSO,
  lerCamposDaExigencia,
  SITUACOES_ABERTAS,
} from "./regras";
import {
  exigenciaDoProcesso as exigencia,
  processoDeRegularizacao as processo,
} from "./schema";

// As exigências que o bombeiro faz num processo, com prazo. Quem vê e quem
// cuida é quem vê e cuida do prédio do processo.

export const SEM_ESTA_EXIGENCIA =
  "Esta exigência não está mais disponível. Recarregue a página.";

const proximaVersao = sql`${exigencia.versao} + 1`;

function campos(
  dados: Partial<Record<keyof CamposDaExigencia, unknown>>,
): CamposDaExigencia {
  const lidos = lerCamposDaExigencia(dados);
  if ("mensagem" in lidos) {
    throw new RegraDeNegocio(lidos.mensagem, lidos.campo);
  }
  return lidos;
}

/** O processo com o lugar do prédio, ou nada. */
async function doProcesso(tx: Transacao, id: string) {
  const [achado] = await tx
    .select({
      p: processo,
      unidadeId: edificacao.unidadeId,
      predioArquivado: sql<boolean>`${edificacao.arquivadoEm} is not null or ${unidade.arquivadoEm} is not null`,
    })
    .from(processo)
    .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(eq(processo.id, id));
  return (
    achado && {
      ...achado,
      lugar: {
        unidadeId: achado.unidadeId,
        edificacaoId: achado.p.edificacaoId,
      },
    }
  );
}

export type NovaExigencia = Partial<
  Record<keyof CamposDaExigencia, unknown>
> & {
  /** Um uuid por formulário aberto. */
  chave: string;
  processoId: string;
};

export async function registrarExigencia(
  ator: Ator,
  dados: NovaExigencia,
  ip: string,
): Promise<{ id: string }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(dados.chave)) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  if (!ehId(dados.processoId)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  const lidos = campos(dados);
  const processoId = dados.processoId.toLowerCase();
  const { chave } = dados;
  const envio = resumoDe("regularizacao:exigencia", { processoId, lidos });

  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [ja] = await tx
      .select({ id: exigencia.id, envio: exigencia.envio })
      .from(exigencia)
      .where(eq(exigencia.chave, chave));
    if (ja) {
      if (ja.envio !== envio) throw new RegraDeNegocio(JA_ENVIADO);
      return { id: ja.id };
    }
    const achado = await doProcesso(tx, processoId);
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
    }
    if (!gereEm(ator, achado.lugar)) throw new AcessoNegado(GERIR);
    // Exigência nova só onde o processo ainda anda.
    if (
      achado.p.arquivadoEm ||
      achado.predioArquivado ||
      !(SITUACOES_ABERTAS as readonly string[]).includes(achado.p.situacao)
    ) {
      throw new RegraDeNegocio(
        "Este processo não está em aberto. Reabra-o antes de registrar exigências.",
      );
    }
    const deHoje = await tx.$count(
      auditoria,
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        DE_HOJE,
        eq(auditoria.acao, "exigencia.registrada"),
      ),
    );
    if (deHoje >= EXIGENCIAS_POR_PESSOA_POR_DIA) {
      throw new RegraDeNegocio(
        `Você já registrou ${EXIGENCIAS_POR_PESSOA_POR_DIA} exigências hoje. O limite é por dia.`,
      );
    }
    // Contam as arquivadas: nada se apaga.
    if (
      (await tx.$count(exigencia, eq(exigencia.processoId, processoId))) >=
      EXIGENCIAS_POR_PROCESSO
    ) {
      throw new RegraDeNegocio(
        `Este processo chegou a ${EXIGENCIAS_POR_PROCESSO} exigências, contando as arquivadas.`,
      );
    }
    if ((await tx.$count(exigencia)) >= EXIGENCIAS_POR_EMPRESA) {
      throw new RegraDeNegocio(
        `A empresa chegou a ${EXIGENCIAS_POR_EMPRESA.toLocaleString("pt-BR")} exigências, contando as arquivadas.`,
      );
    }
    const [{ id }] = await tx
      .insert(exigencia)
      .values({
        organizacaoId: ator.organizacaoId,
        processoId,
        ...lidos,
        chave,
        envio,
      })
      .returning({ id: exigencia.id });
    await auditar(tx, ator, "exigencia.registrada", id, achado.p, ip);
    return { id };
  });
}

/** O texto da exigência é livre e não entra na auditoria: só ids. */
function auditar(
  tx: Transacao,
  ator: Ator,
  acao: Acao,
  id: string,
  p: { id: string; tipo: string; edificacaoId: string },
  ip: string,
) {
  return registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: "exigencia",
    alvoId: id,
    dados: { tipo: p.tipo, edificacaoId: p.edificacaoId, processoId: p.id },
    ip,
  });
}

/** Acha a exigência, confere quem pede e a versão, muda e audita. */
async function mexer(
  ator: Ator,
  id: string,
  versao: number,
  ip: string,
  o: (atual: typeof exigencia.$inferSelect) => {
    mudanca: Partial<typeof exigencia.$inferInsert>;
    acao: Acao;
  } | null,
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTA_EXIGENCIA);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [atual] = await tx
      .select()
      .from(exigencia)
      .where(eq(exigencia.id, id));
    const achado = atual && (await doProcesso(tx, atual.processoId));
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTA_EXIGENCIA);
    }
    if (!gereEm(ator, achado.lugar)) throw new AcessoNegado(GERIR);
    if (atual.versao !== versao || atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    const feito = o(atual);
    if (!feito) return { mudou: false };
    await tx
      .update(exigencia)
      .set({ ...feito.mudanca, versao: proximaVersao })
      .where(eq(exigencia.id, atual.id));
    await auditar(tx, ator, feito.acao, atual.id, achado.p, ip);
    return { mudou: true };
  });
}

export async function editarExigencia(
  ator: Ator,
  id: string,
  dados: Partial<Record<keyof CamposDaExigencia, unknown>> & {
    versao: number;
  },
  ip: string,
) {
  const lidos = campos(dados);
  return mexer(ator, id, dados.versao, ip, (atual) =>
    atual.texto === lidos.texto && atual.prazo === lidos.prazo
      ? null
      : { mudanca: lidos, acao: "exigencia.editada" },
  );
}

/** Marca como cumprida hoje, ou reabre. */
export const cumprirExigencia = (
  ator: Ator,
  id: string,
  dados: { versao: number; cumprida: boolean },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) =>
  mexer(ator, id, dados.versao, ip, (atual) =>
    Boolean(atual.cumpridaEm) === dados.cumprida
      ? null
      : dados.cumprida
        ? { mudanca: { cumpridaEm: hoje }, acao: "exigencia.cumprida" }
        : { mudanca: { cumpridaEm: null }, acao: "exigencia.reaberta" },
  );

export const arquivarExigencia = (
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
) =>
  mexer(ator, id, dados.versao, ip, () => ({
    mudanca: { arquivadoEm: new Date() },
    acao: "exigencia.arquivada",
  }));

export type ExigenciaNaLista = {
  id: string;
  versao: number;
  texto: string;
  prazo: Data | null;
  cumpridaEm: Data | null;
};

/**
 * As exigências de um processo: as abertas primeiro, a de prazo mais perto na
 * frente. São no máximo cem, então vão todas.
 */
export async function listarExigencias(
  ator: Ator,
  processoId: string,
): Promise<{ itens: ExigenciaNaLista[]; gerir: boolean }> {
  if (!ehId(processoId)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  if (
    !ator.concessoes.some((c) => c.permissao === VER || c.permissao === GERIR)
  ) {
    throw new AcessoNegado(VER);
  }
  return comContexto(contextoDe(ator), async (tx) => {
    const achado = await doProcesso(tx, processoId);
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
    }
    const itens = await tx
      .select({
        id: exigencia.id,
        versao: exigencia.versao,
        texto: exigencia.texto,
        prazo: exigencia.prazo,
        cumpridaEm: exigencia.cumpridaEm,
      })
      .from(exigencia)
      .where(
        and(
          eq(exigencia.processoId, achado.p.id),
          isNull(exigencia.arquivadoEm),
        ),
      )
      .orderBy(
        sql`${exigencia.cumpridaEm} is not null`,
        sql`${exigencia.prazo} asc nulls last`,
        asc(exigencia.criadoEm),
        asc(exigencia.id),
      );
    return { itens, gerir: gereEm(ator, achado.lugar) };
  });
}
