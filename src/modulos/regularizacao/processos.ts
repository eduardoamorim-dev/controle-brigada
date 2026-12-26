import "server-only";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { naFila } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { GERIR, gereEm, MUDOU, SEM_ESTE_PREDIO, veEm } from "./comum";
import { DE_HOJE, exigirEmAlgumLugar, predio } from "./operacoes";
import {
  type CamposDoProcesso,
  CHAVES_DOS_PROCESSOS,
  lerCamposDoProcesso,
  PROCESSOS_POR_EDIFICACAO,
  PROCESSOS_POR_EMPRESA,
  PROCESSOS_POR_PESSOA_POR_DIA,
  SITUACOES_ABERTAS,
  SITUACOES_DO_PROCESSO,
  type SituacaoDoProcesso,
  TIPOS_DE_PROCESSO,
  type TipoDeProcesso,
} from "./regras";
import { processoDeRegularizacao as processo } from "./schema";

// O processo junto aos bombeiros: abrir, mudar e arquivar. Sempre de um
// prédio, com a mesma permissão dos documentos.

export const SEM_ESTE_PROCESSO =
  "Este processo não está mais disponível. Recarregue a página.";

export const JA_ENVIADO =
  "O primeiro envio já foi gravado, e estas mudanças não. Confira como ficou antes de enviar de novo.";

const proximaVersao = sql`${processo.versao} + 1`;

function campos(
  dados: Partial<Record<keyof CamposDoProcesso, unknown>>,
  hoje: Data,
): CamposDoProcesso {
  const lidos = lerCamposDoProcesso(dados, hoje);
  if ("mensagem" in lidos) {
    throw new RegraDeNegocio(lidos.mensagem, lidos.campo);
  }
  return lidos;
}

const aberta = (situacao: string) =>
  (SITUACOES_ABERTAS as readonly string[]).includes(situacao);

/**
 * Um processo em aberto de cada tipo por prédio. O banco também recusa; aqui é
 * para a pessoa ouvir o porquê.
 */
async function exigirSemOutroAberto(
  tx: Transacao,
  edificacaoId: string,
  tipo: TipoDeProcesso,
  menos?: string,
) {
  const outros = await tx.$count(
    processo,
    and(
      eq(processo.edificacaoId, edificacaoId),
      eq(processo.tipo, tipo),
      inArray(processo.situacao, [...SITUACOES_ABERTAS]),
      isNull(processo.arquivadoEm),
      menos ? ne(processo.id, menos) : undefined,
    ),
  );
  if (outros > 0) {
    throw new RegraDeNegocio(
      `Já há um processo de ${TIPOS_DE_PROCESSO[tipo]} em aberto neste prédio. Conclua ou encerre aquele antes.`,
    );
  }
}

export type NovoProcesso = Partial<Record<keyof CamposDoProcesso, unknown>> & {
  /** Um uuid por formulário aberto. */
  chave: string;
  edificacaoId: string;
  tipo: string;
};

export async function abrirProcesso(
  ator: Ator,
  dados: NovoProcesso,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ id: string }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(dados.chave)) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  if (!ehId(dados.edificacaoId)) {
    throw new RegraDeNegocio("Escolha a edificação.", "edificacaoId");
  }
  const tipo = CHAVES_DOS_PROCESSOS.find((t) => t === dados.tipo);
  if (!tipo) throw new RegraDeNegocio("Escolha o tipo.", "tipo");
  const lidos = campos(dados, hoje);
  const edificacaoId = dados.edificacaoId.toLowerCase();
  const { chave } = dados;
  const envio = resumoDe("regularizacao:processo", {
    edificacaoId,
    tipo,
    lidos,
  });

  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [ja] = await tx
      .select({ id: processo.id, envio: processo.envio })
      .from(processo)
      .where(eq(processo.chave, chave));
    if (ja) {
      if (ja.envio !== envio) throw new RegraDeNegocio(JA_ENVIADO);
      return { id: ja.id };
    }

    // Primeiro o lugar: antes dele, nada do banco responde.
    const onde = await predio(tx, edificacaoId);
    const lugar = onde && { unidadeId: onde.unidadeId, edificacaoId };
    if (!lugar || !veEm(ator, lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PREDIO, "edificacaoId");
    }
    if (!gereEm(ator, lugar)) throw new AcessoNegado(GERIR);
    if (onde.arquivado) {
      throw new RegraDeNegocio(
        "Esta edificação está arquivada. Escolha outra.",
        "edificacaoId",
      );
    }

    const deHoje = await tx.$count(
      auditoria,
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        DE_HOJE,
        eq(auditoria.acao, "processo.aberto"),
      ),
    );
    if (deHoje >= PROCESSOS_POR_PESSOA_POR_DIA) {
      throw new RegraDeNegocio(
        `Você já abriu ${PROCESSOS_POR_PESSOA_POR_DIA} processos hoje. O limite é por dia: abra os próximos amanhã.`,
      );
    }
    // Contam os arquivados: nada se apaga.
    const noPredio = await tx.$count(
      processo,
      eq(processo.edificacaoId, edificacaoId),
    );
    if (noPredio >= PROCESSOS_POR_EDIFICACAO) {
      throw new RegraDeNegocio(
        `Esta edificação chegou a ${PROCESSOS_POR_EDIFICACAO} processos, contando os arquivados.`,
      );
    }
    if ((await tx.$count(processo)) >= PROCESSOS_POR_EMPRESA) {
      throw new RegraDeNegocio(
        `A empresa chegou a ${PROCESSOS_POR_EMPRESA.toLocaleString("pt-BR")} processos, contando os arquivados.`,
      );
    }
    await exigirSemOutroAberto(tx, edificacaoId, tipo);

    const [{ id }] = await tx
      .insert(processo)
      .values({
        organizacaoId: ator.organizacaoId,
        edificacaoId,
        tipo,
        ...lidos,
        chave,
        envio,
      })
      .returning({ id: processo.id });
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "processo.aberto",
      alvoTipo: "processo",
      alvoId: id,
      // Protocolo e órgão são texto livre e não entram.
      dados: { tipo, edificacaoId },
      ip,
    });
    return { id };
  });
}

/**
 * O processo, para mexer nele: quem não vê o prédio ouve o mesmo que ouviria de
 * um que não existe; quem vê e não cuida ouve que não tem permissão. Prédio
 * arquivado não trava: é preciso poder encerrar e arquivar o processo de um
 * prédio que saiu de uso. Só abrir processo novo nele é recusado.
 */
/** O processo com o lugar do prédio, ou nada. Para o que se pendura nele. */
export async function doProcesso(tx: Transacao, id: string) {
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

/** Por que o processo não recebe nada novo, ou nada se recebe. */
export function porQueNaoRecebe(
  achado: NonNullable<Awaited<ReturnType<typeof doProcesso>>>,
): string | null {
  if (achado.p.arquivadoEm) return "Este processo está arquivado.";
  if (achado.predioArquivado) return "O prédio deste processo está arquivado.";
  if (!(SITUACOES_ABERTAS as readonly string[]).includes(achado.p.situacao)) {
    return "Este processo não está em aberto. Reabra-o antes.";
  }
  return null;
}

async function achar(tx: Transacao, ator: Ator, id: string) {
  const [achado] = await tx
    .select({ p: processo, unidadeId: edificacao.unidadeId })
    .from(processo)
    .innerJoin(edificacao, eq(edificacao.id, processo.edificacaoId))
    .where(eq(processo.id, id));
  const lugar = achado && {
    unidadeId: achado.unidadeId,
    edificacaoId: achado.p.edificacaoId,
  };
  if (!lugar || !veEm(ator, lugar)) {
    throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  }
  if (!gereEm(ator, lugar)) throw new AcessoNegado(GERIR);
  return achado.p;
}

export async function atualizarProcesso(
  ator: Ator,
  id: string,
  dados: Partial<Record<keyof CamposDoProcesso, unknown>> & {
    versao: number;
    situacao: string;
  },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  const situacao = (
    Object.keys(SITUACOES_DO_PROCESSO) as SituacaoDoProcesso[]
  ).find((s) => s === dados.situacao);
  if (!situacao) {
    throw new RegraDeNegocio("Escolha a situação.", "situacao");
  }
  const lidos = campos(dados, hoje);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (atual.versao !== dados.versao || atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    const mudou =
      atual.situacao !== situacao ||
      (Object.keys(lidos) as (keyof CamposDoProcesso)[]).some(
        (c) => lidos[c] !== atual[c],
      );
    if (!mudou) return { mudou: false };
    // Reabrir um concluído ou encerrado passa pela mesma regra de abrir.
    if (aberta(situacao) && !aberta(atual.situacao)) {
      await exigirSemOutroAberto(
        tx,
        atual.edificacaoId,
        atual.tipo as TipoDeProcesso,
        atual.id,
      );
    }
    await tx
      .update(processo)
      .set({ ...lidos, situacao, versao: proximaVersao })
      .where(eq(processo.id, atual.id));
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "processo.editado",
      alvoTipo: "processo",
      alvoId: atual.id,
      dados: {
        tipo: atual.tipo,
        edificacaoId: atual.edificacaoId,
        ...(atual.situacao !== situacao && {
          antes: atual.situacao,
          depois: situacao,
        }),
      },
      ip,
    });
    return { mudou: true };
  });
}

export async function arquivarProcesso(
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
): Promise<void> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (atual.versao !== dados.versao || atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    await tx
      .update(processo)
      .set({ arquivadoEm: new Date(), versao: proximaVersao })
      .where(eq(processo.id, atual.id));
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "processo.arquivado",
      alvoTipo: "processo",
      alvoId: atual.id,
      dados: { tipo: atual.tipo, edificacaoId: atual.edificacaoId },
      ip,
    });
  });
}
