import "server-only";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { GERIR, gereEm, MUDOU, SEM_ESTE, SEM_ESTE_PREDIO, veEm } from "./comum";
import { doProcesso, SEM_ESTE_PROCESSO } from "./do-processo";
import {
  type CamposDoDocumento,
  CHAVES_DOS_TIPOS,
  DE_REGULARIDADE,
  DOCUMENTOS_POR_EDIFICACAO,
  DOCUMENTOS_POR_EMPRESA,
  DOCUMENTOS_POR_PESSOA_POR_DIA,
  lerCampos,
  nomeDoDocumento,
  TIPOS_DE_DOCUMENTO,
  type TipoDeDocumento,
  UM_EM_VIGOR,
} from "./regras";
import { documentoDeRegularizacao as documento } from "./schema";

// Tudo o que grava. O que vem do navegador é conferido aqui, campo a campo;
// permissão e lugar, de novo dentro da fila, com o ator relido.

export type Anterior = {
  id: string;
  versao: number;
  /** "AVCB nº 12/2026". */
  nome: string;
  venceEm: Data | null;
};

/**
 * Já há um documento deste tipo em vigor no prédio, e o pedido não disse se o
 * novo o substitui. Nada foi gravado: a tela confirma e reenvia.
 */
export class HaAnterior extends RegraDeNegocio {
  constructor(
    tipo: TipoDeDocumento,
    readonly anterior: Anterior,
  ) {
    super(
      `Já há um ${TIPOS_DE_DOCUMENTO[tipo]} em vigor neste prédio. Confirme que o novo o substitui.`,
    );
  }
}

/** O primeiro envio desta chave já valeu, e este pede outra coisa. */
export class JaRegistrado extends RegraDeNegocio {
  constructor() {
    super(
      "O primeiro envio já foi gravado, e estas mudanças não. Confira como ficou antes de enviar de novo.",
    );
  }
}

const proximaVersao = sql`${documento.versao} + 1`;

export function exigirEmAlgumLugar(ator: Ator) {
  if (!ator.concessoes.some((c) => c.permissao === GERIR)) {
    throw new AcessoNegado(GERIR);
  }
}

function campos(
  dados: Partial<Record<keyof CamposDoDocumento, unknown>>,
  hoje: Data,
): CamposDoDocumento {
  const lidos = lerCampos(dados, hoje);
  if ("mensagem" in lidos) {
    throw new RegraDeNegocio(lidos.mensagem, lidos.campo);
  }
  return lidos;
}

/** O prédio, com a unidade dele e se algum dos dois está arquivado. */
export async function predio(tx: Transacao, id: string) {
  const [achado] = await tx
    .select({
      id: edificacao.id,
      unidadeId: edificacao.unidadeId,
      arquivado: sql<boolean>`${edificacao.arquivadoEm} is not null or ${unidade.arquivadoEm} is not null`,
    })
    .from(edificacao)
    .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
    .where(eq(edificacao.id, id));
  return achado;
}

/**
 * O documento, para mexer nele. Duas respostas, nesta ordem: quem não vê o
 * prédio ouve o mesmo que ouviria de um documento que não existe; quem vê e
 * não cuida ouve que não tem permissão.
 */
async function achar(tx: Transacao, ator: Ator, id: string) {
  const [achado] = await tx
    .select({ doc: documento, unidadeId: edificacao.unidadeId })
    .from(documento)
    .innerJoin(edificacao, eq(edificacao.id, documento.edificacaoId))
    .where(eq(documento.id, id));
  const lugar = achado && {
    unidadeId: achado.unidadeId,
    edificacaoId: achado.doc.edificacaoId,
  };
  if (!lugar || !veEm(ator, lugar)) throw new RegraDeNegocio(SEM_ESTE);
  if (!gereEm(ator, lugar)) throw new AcessoNegado(GERIR);
  return achado.doc;
}

/** Os que valem hoje no prédio, deste tipo: nem arquivados nem substituídos. */
const emVigor = (edificacaoId: string, tipo: string) =>
  and(
    eq(documento.edificacaoId, edificacaoId),
    eq(documento.tipo, tipo),
    isNull(documento.arquivadoEm),
    isNull(documento.substituidoPor),
  );

/**
 * Quem registra ou reativa um AVCB ou CLCB mostrou que o prédio precisa: a
 * dispensa sai junto, na mesma transação. Senão, arquivado o documento, o
 * prédio voltaria a "dispensado" sem ninguém ver. Diz se havia o que tirar.
 */
async function tirarDispensa(
  tx: Transacao,
  ator: Ator,
  tipo: TipoDeDocumento,
  edificacaoId: string,
  ip: string,
): Promise<boolean> {
  if (!DE_REGULARIDADE.includes(tipo)) return false;
  const voltou = await tx
    .update(edificacao)
    .set({ avcbDispensadoEm: null, avcbDispensadoPor: null })
    .where(
      and(
        eq(edificacao.id, edificacaoId),
        isNotNull(edificacao.avcbDispensadoEm),
      ),
    )
    .returning({ id: edificacao.id });
  if (voltou.length === 0) return false;
  await registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao: "edificacao.avcb_exigido",
    alvoTipo: "edificacao",
    alvoId: voltou[0].id,
    ip,
  });
  return true;
}

export const DE_HOJE = sql`${auditoria.criadoEm} >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`;

export type NovoDocumento = Partial<
  Record<keyof CamposDoDocumento, unknown>
> & {
  /** Um uuid por formulário aberto. */
  chave: string;
  edificacaoId: string;
  tipo: string;
  /** O documento em vigor que este substitui, como a tela o viu. */
  substituiId?: string;
  substituiVersao?: number;
  /** O processo concluído de que ele saiu. */
  processoId?: string;
};

/** O documento não arquivado que saiu deste processo, se houver. */
async function doMesmoProcesso(tx: Transacao, processoId: string) {
  const [achado] = await tx
    .select({ id: documento.id })
    .from(documento)
    .where(
      and(eq(documento.processoId, processoId), isNull(documento.arquivadoEm)),
    );
  return achado;
}

/**
 * Só se liga documento a processo concluído, do mesmo prédio e do mesmo tipo,
 * e um por vez. Quem chega aqui já cuida do prédio.
 */
async function conferirProcesso(
  tx: Transacao,
  processoId: string,
  edificacaoId: string,
  tipo: TipoDeDocumento,
) {
  const achado = await doProcesso(tx, processoId);
  // De outro prédio, responde como o que não existe.
  if (!achado || achado.p.edificacaoId !== edificacaoId.toLowerCase()) {
    throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  }
  if (achado.p.arquivadoEm) {
    throw new RegraDeNegocio("Este processo está arquivado.");
  }
  if (achado.p.situacao !== "concluido") {
    throw new RegraDeNegocio(
      "Só um processo concluído recebe o documento. Conclua-o antes.",
    );
  }
  if (achado.p.tipo !== tipo) {
    throw new RegraDeNegocio(
      "O documento tem de ser do mesmo tipo do processo.",
      "tipo",
    );
  }
  if (await doMesmoProcesso(tx, processoId)) {
    throw new RegraDeNegocio(
      "Este processo já tem o documento. Desligue-o ou arquive-o antes de pôr outro.",
    );
  }
}

export async function registrarDocumento(
  ator: Ator,
  dados: NovoDocumento,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ id: string; dispensaSaiu?: true }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(dados.chave)) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  if (!ehId(dados.edificacaoId)) {
    throw new RegraDeNegocio("Escolha a edificação.", "edificacaoId");
  }
  const tipo = CHAVES_DOS_TIPOS.find((t) => t === dados.tipo);
  if (!tipo) throw new RegraDeNegocio("Escolha o tipo.", "tipo");
  const lidos = campos(dados, hoje);
  const substituiId = dados.substituiId || null;
  if (substituiId && !ehId(substituiId)) throw new RegraDeNegocio(MUDOU);
  const { chave, edificacaoId } = dados;
  const processoId = dados.processoId?.toLowerCase() || null;
  if (processoId && !ehId(processoId)) {
    throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  }
  // O que foi pedido, inteiro: só o mesmo pedido é repetição.
  const envio = resumoDe("regularizacao:envio", {
    edificacaoId,
    tipo,
    lidos,
    substituiId,
    // Só quando há: o resumo dos envios antigos não muda.
    ...(processoId && { processoId }),
  });

  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const [ja] = await tx
      .select({ id: documento.id, envio: documento.envio })
      .from(documento)
      .where(eq(documento.chave, chave));
    if (ja) {
      // O resumo leva o prédio: quem repete é quem enviou.
      if (ja.envio !== envio) throw new JaRegistrado();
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

    if (processoId) {
      await conferirProcesso(tx, processoId, edificacaoId, tipo);
    }

    const deHoje = await tx.$count(
      auditoria,
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        DE_HOJE,
        eq(auditoria.acao, "documento.registrado"),
      ),
    );
    if (deHoje >= DOCUMENTOS_POR_PESSOA_POR_DIA) {
      throw new RegraDeNegocio(
        `Você já registrou ${DOCUMENTOS_POR_PESSOA_POR_DIA} documentos hoje. O limite é por dia: registre os próximos amanhã.`,
      );
    }
    // Contam os arquivados: nada se apaga.
    const noPredio = await tx.$count(
      documento,
      eq(documento.edificacaoId, edificacaoId),
    );
    if (noPredio >= DOCUMENTOS_POR_EDIFICACAO) {
      throw new RegraDeNegocio(
        `Esta edificação chegou a ${DOCUMENTOS_POR_EDIFICACAO} documentos, contando os arquivados.`,
      );
    }
    const naEmpresa = await tx.$count(documento);
    if (naEmpresa >= DOCUMENTOS_POR_EMPRESA) {
      throw new RegraDeNegocio(
        `A empresa chegou a ${DOCUMENTOS_POR_EMPRESA.toLocaleString("pt-BR")} documentos, contando os arquivados.`,
      );
    }

    // O servidor nunca escolhe sozinho o que sai: ou o pedido diz qual, ou,
    // nos tipos de um só em vigor, a tela pergunta antes.
    let substituido: string | null = null;
    if (substituiId) {
      const [anterior] = await tx
        .select({ id: documento.id, versao: documento.versao })
        .from(documento)
        .where(and(eq(documento.id, substituiId), emVigor(edificacaoId, tipo)));
      if (!anterior || anterior.versao !== dados.substituiVersao) {
        throw new RegraDeNegocio(MUDOU);
      }
      substituido = anterior.id;
    } else if (UM_EM_VIGOR.includes(tipo)) {
      const [anterior] = await tx
        .select()
        .from(documento)
        .where(emVigor(edificacaoId, tipo))
        .orderBy(documento.criadoEm, documento.id)
        .limit(1);
      if (anterior) {
        throw new HaAnterior(tipo, {
          id: anterior.id,
          versao: anterior.versao,
          nome: nomeDoDocumento({ tipo, numero: anterior.numero }),
          venceEm: anterior.venceEm,
        });
      }
    }

    // O banco não aceita dois em vigor nem por um instante, e o anterior só
    // pode apontar para um documento que já existe. Por isso, na renovação, o
    // novo nasce guardado, o anterior passa a apontar para ele, e só então o
    // novo começa a valer. Tudo na mesma transação: ninguém vê o meio.
    const [{ id }] = await tx
      .insert(documento)
      .values({
        organizacaoId: ator.organizacaoId,
        edificacaoId,
        tipo,
        ...lidos,
        processoId,
        chave,
        envio,
        arquivadoEm: substituido ? new Date() : null,
      })
      .returning({ id: documento.id });
    if (substituido) {
      await tx
        .update(documento)
        .set({ substituidoPor: id, versao: proximaVersao })
        .where(eq(documento.id, substituido));
      await tx
        .update(documento)
        .set({ arquivadoEm: null })
        .where(eq(documento.id, id));
    }
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "documento.registrado",
      alvoTipo: "documento",
      alvoId: id,
      // Tipo, prédio e datas. Número, órgão e observação são texto livre e
      // não entram: a auditoria não se apaga.
      dados: {
        ...(processoId && { processoId }),
        tipo,
        edificacaoId,
        emitidoEm: lidos.emitidoEm,
        venceEm: lidos.venceEm,
        ...(substituido && { substituiu: substituido }),
      },
      ip,
    });
    if (await tirarDispensa(tx, ator, tipo, edificacaoId, ip)) {
      return { id, dispensaSaiu: true };
    }
    return { id };
  });
}

const LIVRES: ReadonlySet<string> = new Set(["numero", "orgao", "observacao"]);

export async function editarDocumento(
  ator: Ator,
  id: string,
  dados: Partial<Record<keyof CamposDoDocumento, unknown>> & { versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE);
  const novos = campos(dados, hoje);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (atual.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    if (atual.arquivadoEm) {
      throw new RegraDeNegocio(
        "Este documento está arquivado. Reative antes de editar.",
      );
    }
    const mudaram = (Object.keys(novos) as (keyof CamposDoDocumento)[]).filter(
      (c) => novos[c] !== atual[c],
    );
    if (mudaram.length === 0) return { mudou: false };
    await tx
      .update(documento)
      .set({ ...novos, versao: proximaVersao })
      .where(eq(documento.id, id));
    const datas = mudaram.filter((c) => !LIVRES.has(c));
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "documento.editado",
      alvoTipo: "documento",
      alvoId: id,
      // Do texto livre, só que mudou; das datas, o antes e o depois.
      dados: {
        tipo: atual.tipo,
        edificacaoId: atual.edificacaoId,
        campos: mudaram,
        antes: Object.fromEntries(datas.map((c) => [c, atual[c]])),
        depois: Object.fromEntries(datas.map((c) => [c, novos[c]])),
      },
      ip,
    });
    return { mudou: true };
  });
}

export async function arquivarDocumento(
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
): Promise<void> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (atual.versao !== dados.versao || atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    await tx
      .update(documento)
      .set({ arquivadoEm: new Date(), versao: proximaVersao })
      .where(eq(documento.id, id));
    // O que este tinha substituído herda o destino dele.
    const herdeiros = await tx
      .select({ id: documento.id, arquivadoEm: documento.arquivadoEm })
      .from(documento)
      .where(eq(documento.substituidoPor, id))
      // O mais novo primeiro: é ele que volta a valer.
      .orderBy(desc(documento.criadoEm), desc(documento.id));
    const apontar = (ids: string[], para: string | null) =>
      ids.length === 0
        ? null
        : tx
            .update(documento)
            .set({ substituidoPor: para, versao: proximaVersao })
            .where(inArray(documento.id, ids));
    const todos = herdeiros.map((h) => h.id);
    let devolvidos: string[] = [];
    if (atual.substituidoPor) {
      // Este já tinha sido substituído: os anteriores passam a apontar para o
      // sucessor. Senão um documento velho voltaria a valer ao lado do atual.
      await apontar(todos, atual.substituidoPor);
    } else if (UM_EM_VIGOR.includes(atual.tipo as TipoDeDocumento)) {
      // Este valia, e do tipo só um vale por prédio: volta o mais novo que
      // não está arquivado, e os outros passam a apontar para ele. Assim o
      // prédio não fica sem documento em vigor, nem com dois.
      const volta = herdeiros.find((h) => !h.arquivadoEm)?.id ?? null;
      if (volta) {
        await apontar([volta], null);
        devolvidos = [volta];
      }
      await apontar(
        todos.filter((h) => h !== volta),
        volta,
      );
    } else {
      // Dos outros tipos convivem vários: todos voltam.
      await apontar(todos, null);
      devolvidos = herdeiros.filter((h) => !h.arquivadoEm).map((h) => h.id);
    }
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "documento.arquivado",
      alvoTipo: "documento",
      alvoId: id,
      dados: {
        tipo: atual.tipo,
        edificacaoId: atual.edificacaoId,
        ...(devolvidos.length > 0 && { voltaram: devolvidos }),
      },
      ip,
    });
  });
}

export async function reativarDocumento(
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
): Promise<{ dispensaSaiu?: true }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (atual.versao !== dados.versao || !atual.arquivadoEm) {
      throw new RegraDeNegocio(MUDOU);
    }
    const tipo = atual.tipo as TipoDeDocumento;
    // Voltaria a valer ao lado de outro: nos tipos de um só, não pode.
    if (UM_EM_VIGOR.includes(tipo) && !atual.substituidoPor) {
      const [outro] = await tx
        .select({ id: documento.id })
        .from(documento)
        .where(and(emVigor(atual.edificacaoId, tipo), ne(documento.id, id)))
        .limit(1);
      if (outro) {
        throw new RegraDeNegocio(
          `Já há um ${TIPOS_DE_DOCUMENTO[tipo]} em vigor neste prédio. Arquive-o antes de reativar este.`,
        );
      }
    }
    if (atual.processoId && (await doMesmoProcesso(tx, atual.processoId))) {
      throw new RegraDeNegocio(
        "O processo deste documento já tem outro. Arquive aquele antes de reativar este.",
      );
    }
    await tx
      .update(documento)
      .set({ arquivadoEm: null, versao: proximaVersao })
      .where(eq(documento.id, id));
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "documento.reativado",
      alvoTipo: "documento",
      alvoId: id,
      dados: { tipo: atual.tipo, edificacaoId: atual.edificacaoId },
      ip,
    });
    const saiu = await tirarDispensa(tx, ator, tipo, atual.edificacaoId, ip);
    return saiu ? { dispensaSaiu: true } : {};
  });
}

/**
 * Diz que o prédio não precisa de AVCB nem CLCB, ou volta a exigir. Quem cuida
 * dos documentos daquele prédio decide. Pedir o que já está não grava nem
 * audita de novo.
 */
async function mudarDispensa(
  ator: Ator,
  edificacaoId: string,
  dispensar: boolean,
  ip: string,
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(edificacaoId)) throw new RegraDeNegocio(SEM_ESTE_PREDIO);
  const id = edificacaoId.toLowerCase();
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const achado = await predio(tx, id);
    const lugar = achado && {
      unidadeId: achado.unidadeId,
      edificacaoId: achado.id,
    };
    // Quem não vê o prédio ouve o mesmo que ouviria de um que não existe.
    if (!lugar || !veEm(ator, lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PREDIO);
    }
    if (!gereEm(ator, lugar)) throw new AcessoNegado(GERIR);
    if (achado.arquivado) throw new RegraDeNegocio(SEM_ESTE_PREDIO);
    // Com AVCB ou CLCB em vigor não há o que dispensar: a tela nem oferece, e
    // quem pede está vendo uma tela velha.
    if (
      dispensar &&
      (await tx.$count(
        documento,
        and(
          eq(documento.edificacaoId, id),
          inArray(documento.tipo, [...DE_REGULARIDADE]),
          isNull(documento.arquivadoEm),
          isNull(documento.substituidoPor),
        ),
      )) > 0
    ) {
      throw new RegraDeNegocio(MUDOU);
    }
    const gravadas = await tx
      .update(edificacao)
      .set({
        avcbDispensadoEm: dispensar ? new Date() : null,
        avcbDispensadoPor: dispensar ? ator.usuarioId : null,
      })
      .where(
        and(
          eq(edificacao.id, id),
          dispensar
            ? isNull(edificacao.avcbDispensadoEm)
            : isNotNull(edificacao.avcbDispensadoEm),
        ),
      )
      .returning({ id: edificacao.id });
    if (gravadas.length === 0) return { mudou: false };
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: dispensar
        ? "edificacao.avcb_dispensado"
        : "edificacao.avcb_exigido",
      alvoTipo: "edificacao",
      alvoId: id,
      ip,
    });
    return { mudou: true };
  });
}

export const dispensarAvcb = (ator: Ator, edificacaoId: string, ip: string) =>
  mudarDispensa(ator, edificacaoId, true, ip);

export const exigirAvcb = (ator: Ator, edificacaoId: string, ip: string) =>
  mudarDispensa(ator, edificacaoId, false, ip);

/**
 * Liga a um processo concluído um documento que já estava cadastrado. As regras
 * são as de quem registra a partir do processo, e a fila da empresa faz de dois
 * pedidos juntos um depois do outro. Prédio arquivado não trava: é histórico.
 */
export async function ligarDocumento(
  ator: Ator,
  id: string,
  dados: { versao: number; processoId: string },
  ip: string,
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE);
  if (!ehId(dados.processoId)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  const processoId = dados.processoId.toLowerCase();
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    // O mesmo pedido de novo não grava nem audita.
    if (atual.processoId === processoId) return { mudou: false };
    if (atual.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    if (atual.arquivadoEm) {
      throw new RegraDeNegocio(
        "Este documento está arquivado. Reative antes de ligar.",
      );
    }
    if (atual.processoId) {
      throw new RegraDeNegocio(
        "Este documento já está em outro processo. Desligue-o de lá antes.",
      );
    }
    await conferirProcesso(
      tx,
      processoId,
      atual.edificacaoId,
      atual.tipo as TipoDeDocumento,
    );
    await mudarVinculo(tx, ator, atual, processoId, ip);
    return { mudou: true };
  });
}

/** Solta o documento do processo. Vale em qualquer estado: conserta engano. */
export async function desligarDocumento(
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
): Promise<{ mudou: boolean }> {
  exigirEmAlgumLugar(ator);
  if (!ehId(id)) throw new RegraDeNegocio(SEM_ESTE);
  return naFila(ator, async (tx, ator) => {
    exigirEmAlgumLugar(ator);
    const atual = await achar(tx, ator, id);
    if (!atual.processoId) return { mudou: false };
    if (atual.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    await mudarVinculo(tx, ator, atual, null, ip);
    return { mudou: true };
  });
}

/** Grava o vínculo novo (ou nenhum) e audita com o processo envolvido. */
async function mudarVinculo(
  tx: Transacao,
  ator: Ator,
  atual: typeof documento.$inferSelect,
  processoId: string | null,
  ip: string,
) {
  await tx
    .update(documento)
    .set({ processoId, versao: proximaVersao })
    .where(eq(documento.id, atual.id));
  await registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao: processoId ? "documento.ligado" : "documento.desligado",
    alvoTipo: "documento",
    alvoId: atual.id,
    dados: {
      tipo: atual.tipo,
      edificacaoId: atual.edificacaoId,
      processoId: processoId ?? atual.processoId,
    },
    ip,
  });
}

export type DocumentoParaLigar = {
  id: string;
  versao: number;
  nome: string;
  emitidoEm: Data | null;
  venceEm: Data | null;
  /** Já há outro no lugar dele. Liga do mesmo jeito: é histórico. */
  substituido: boolean;
};

/**
 * Os documentos que este processo pode receber: do mesmo prédio e tipo, não
 * arquivados e sem processo. Só para quem cuida do prédio. O teto é o de
 * documentos por prédio.
 *
 * A recusa volta como resposta, não como erro: o Next esconde a mensagem de um
 * erro em produção, e uma página velha pede esta lista quando o processo já
 * recebeu um documento. Falha de verdade continua lançando.
 */
export async function documentosParaLigar(
  ator: Ator,
  processoId: string,
): Promise<{ itens: DocumentoParaLigar[] } | { recusa: string }> {
  try {
    return { itens: await candidatos(ator, processoId) };
  } catch (erro) {
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return { recusa: erro.message };
    }
    throw erro;
  }
}

async function candidatos(
  ator: Ator,
  processoId: string,
): Promise<DocumentoParaLigar[]> {
  exigirEmAlgumLugar(ator);
  if (!ehId(processoId)) throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
  return comContexto(contextoDe(ator), async (tx) => {
    const achado = await doProcesso(tx, processoId);
    if (!achado || !veEm(ator, achado.lugar)) {
      throw new RegraDeNegocio(SEM_ESTE_PROCESSO);
    }
    if (!gereEm(ator, achado.lugar)) throw new AcessoNegado(GERIR);
    const { edificacaoId } = achado.p;
    const tipo = achado.p.tipo as TipoDeDocumento;
    await conferirProcesso(tx, achado.p.id, edificacaoId, tipo);
    const linhas = await tx
      .select()
      .from(documento)
      .where(
        and(
          eq(documento.edificacaoId, edificacaoId),
          eq(documento.tipo, tipo),
          isNull(documento.arquivadoEm),
          isNull(documento.processoId),
        ),
      )
      .orderBy(desc(documento.criadoEm), documento.id)
      .limit(DOCUMENTOS_POR_EDIFICACAO);
    return linhas.map((d) => ({
      id: d.id,
      versao: d.versao,
      nome: nomeDoDocumento({ tipo, numero: d.numero }),
      emitidoEm: d.emitidoEm,
      venceEm: d.venceEm,
      substituido: d.substituidoPor !== null,
    }));
  });
}
