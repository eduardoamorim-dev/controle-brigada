import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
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
import { GERIR, gereEm, MUDOU, VER, veEm } from "./comum";
import { DE_HOJE, exigirEmAlgumLugar } from "./operacoes";
import {
  doProcesso,
  JA_ENVIADO,
  porQueNaoRecebe,
  SEM_ESTE_PROCESSO,
} from "./processos";
import {
  type CamposDaVistoria,
  lerCamposDaVistoria,
  type ResultadoDaVistoria,
  type TipoDeVistoria,
  VISTORIAS_POR_EMPRESA,
  VISTORIAS_POR_PESSOA_POR_DIA,
  VISTORIAS_POR_PROCESSO,
} from "./regras";
import { vistoriaDoProcesso as vistoria } from "./schema";

// As vistorias de um processo: marcar, dizer o resultado, arquivar. Quem vê e
// quem cuida é quem vê e cuida do prédio do processo.

export const SEM_ESTA_VISTORIA =
  "Esta vistoria não está mais disponível. Recarregue a página.";

const proximaVersao = sql`${vistoria.versao} + 1`;

type DaTela = Partial<Record<keyof CamposDaVistoria, unknown>>;

function campos(dados: DaTela, hoje: Data): CamposDaVistoria {
  const lidos = lerCamposDaVistoria(dados, hoje);
  if ("mensagem" in lidos) {
    throw new RegraDeNegocio(lidos.mensagem, lidos.campo);
  }
  return lidos;
}

export type NovaVistoria = DaTela & {
  /** Um uuid por formulário aberto. */
  chave: string;
  processoId: string;
};

export async function marcarVistoria(
  ator: Ator,
  dados: NovaVistoria,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ id: string }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(dados.chave)) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  if (!ehId(dados.processoId)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  const lidos = campos(dados, hoje);
  const processoId = dados.processoId.toLowerCase();
  const { chave } = dados;
  const envio = resumoDe("regularizacao:vistoria", { processoId, lidos });

  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [ja] = await tx
      .select({ id: vistoria.id, envio: vistoria.envio })
      .from(vistoria)
      .where(eq(vistoria.chave, chave));
    if (ja) {
      if (ja.envio !== envio) throw new RegraDeNegocio(JA_ENVIADO);
      return { id: ja.id };
    }
    const achado = await doProcesso(tx, processoId);
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
    }
    if (!gereEm(ator, achado.lugar)) throw new AcessoNegado(GERIR);
    // Vistoria nova só onde o processo ainda anda.
    const motivo = porQueNaoRecebe(achado);
    if (motivo) throw new RegraDeNegocio(motivo);
    const deHoje = await tx.$count(
      auditoria,
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        DE_HOJE,
        eq(auditoria.acao, "vistoria.marcada"),
      ),
    );
    if (deHoje >= VISTORIAS_POR_PESSOA_POR_DIA) {
      throw new RegraDeNegocio(
        `Você já marcou ${VISTORIAS_POR_PESSOA_POR_DIA} vistorias hoje. O limite é por dia.`,
      );
    }
    // Contam as arquivadas: nada se apaga.
    if (
      (await tx.$count(vistoria, eq(vistoria.processoId, processoId))) >=
      VISTORIAS_POR_PROCESSO
    ) {
      throw new RegraDeNegocio(
        `Este processo chegou a ${VISTORIAS_POR_PROCESSO} vistorias, contando as arquivadas.`,
      );
    }
    if ((await tx.$count(vistoria)) >= VISTORIAS_POR_EMPRESA) {
      throw new RegraDeNegocio(
        `A empresa chegou a ${VISTORIAS_POR_EMPRESA.toLocaleString("pt-BR")} vistorias, contando as arquivadas.`,
      );
    }
    const [{ id }] = await tx
      .insert(vistoria)
      .values({
        organizacaoId: ator.organizacaoId,
        processoId,
        ...lidos,
        chave,
        envio,
      })
      .returning({ id: vistoria.id });
    await auditar(tx, ator, "vistoria.marcada", id, achado.p, ip);
    return { id };
  });
}

/** A observação é texto livre e não entra na auditoria: só ids. */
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
    alvoTipo: "vistoria",
    alvoId: id,
    dados: { tipo: p.tipo, edificacaoId: p.edificacaoId, processoId: p.id },
    ip,
  });
}

/** Acha a vistoria, confere quem pede e a versão, muda e audita. */
async function mexer(
  ator: Ator,
  id: string,
  versao: number,
  ip: string,
  o: (atual: typeof vistoria.$inferSelect) => {
    mudanca: Partial<typeof vistoria.$inferInsert>;
    acao: Acao;
  } | null,
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTA_VISTORIA);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [atual] = await tx.select().from(vistoria).where(eq(vistoria.id, id));
    const achado = atual && (await doProcesso(tx, atual.processoId));
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTA_VISTORIA);
    }
    if (!gereEm(ator, achado.lugar)) throw new AcessoNegado(GERIR);
    if (atual.versao !== versao || atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    const feito = o(atual);
    if (!feito) return { mudou: false };
    await tx
      .update(vistoria)
      .set({ ...feito.mudanca, versao: proximaVersao })
      .where(eq(vistoria.id, atual.id));
    await auditar(tx, ator, feito.acao, atual.id, achado.p, ip);
    return { mudou: true };
  });
}

/** Muda data, tipo, resultado e observação. */
export async function editarVistoria(
  ator: Ator,
  id: string,
  dados: DaTela & { versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  const lidos = campos(dados, hoje);
  return mexer(ator, id, dados.versao, ip, (atual) =>
    atual.data === lidos.data &&
    atual.tipo === lidos.tipo &&
    atual.resultado === lidos.resultado &&
    atual.observacao === lidos.observacao
      ? null
      : { mudanca: lidos, acao: "vistoria.editada" },
  );
}

export const arquivarVistoria = (
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
) =>
  mexer(ator, id, dados.versao, ip, () => ({
    mudanca: { arquivadoEm: new Date() },
    acao: "vistoria.arquivada",
  }));

/**
 * As vistorias de cada um destes processos, na ordem da tela. Não confere quem
 * vê: quem chama já conferiu o prédio dos processos.
 */
export async function vistoriasDosProcessos(
  tx: Transacao,
  processoIds: string[],
): Promise<Map<string, VistoriaNaLista[]>> {
  const porProcesso = new Map<string, VistoriaNaLista[]>();
  if (processoIds.length === 0) return porProcesso;
  const linhas = await tx
    .select({
      processoId: vistoria.processoId,
      id: vistoria.id,
      versao: vistoria.versao,
      data: vistoria.data,
      tipo: vistoria.tipo,
      resultado: vistoria.resultado,
      observacao: vistoria.observacao,
    })
    .from(vistoria)
    .where(
      and(
        inArray(vistoria.processoId, processoIds),
        isNull(vistoria.arquivadoEm),
      ),
    )
    .orderBy(
      sql`${vistoria.resultado} is not null`,
      sql`case when ${vistoria.resultado} is null then ${vistoria.data} end asc`,
      desc(vistoria.data),
      asc(vistoria.id),
    );
  for (const { processoId, ...item } of linhas) {
    const itens = porProcesso.get(processoId);
    if (itens) itens.push(item);
    else porProcesso.set(processoId, [item]);
  }
  return porProcesso;
}

export type VistoriaNaLista = {
  id: string;
  versao: number;
  data: Data;
  tipo: TipoDeVistoria;
  resultado: ResultadoDaVistoria | null;
  observacao: string | null;
};

/**
 * As vistorias de um processo: as sem resultado primeiro, a mais próxima na
 * frente; depois as feitas, da mais nova para a mais velha. Vão todas.
 */
export async function listarVistorias(
  ator: Ator,
  processoId: string,
): Promise<{ itens: VistoriaNaLista[]; gerir: boolean }> {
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
    const porProcesso = await vistoriasDosProcessos(tx, [achado.p.id]);
    const itens = porProcesso.get(achado.p.id) ?? [];
    return { itens, gerir: gereEm(ator, achado.lugar) };
  });
}
