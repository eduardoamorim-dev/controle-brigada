import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { anotar } from "@/modulos/equipamentos/comum";
import {
  type Data,
  ehData,
  hojeEmBrasilia,
} from "@/modulos/equipamentos/regras";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import {
  acharEquipamento,
  auditar,
  exigirEmAlgumLugar,
  lerId,
  lerTexto,
  MUDOU,
  quemPode,
  SEM_ESTE,
} from "./comum";
import { lerListaDeFotos, usarFotos } from "./fotos";
import {
  type AcaoNaNc,
  CONCLUSOES,
  depoisDe,
  GRAVIDADES,
  type Gravidade,
  prazoSugerido,
} from "./regras";
import { naoConformidade, ncAndamento } from "./schema";

const VER = "nao_conformidades.ver" as const;
const ABRIR = "nao_conformidades.abrir" as const;
const TRATAR = "nao_conformidades.tratar" as const;
const REABRIR = "nao_conformidades.reabrir" as const;

function andamento(
  tx: Transacao,
  ator: Ator,
  naoConformidadeId: string,
  acao: string,
  { texto, dados }: { texto?: string; dados?: Record<string, unknown> } = {},
) {
  return tx.insert(ncAndamento).values({
    organizacaoId: ator.organizacaoId,
    naoConformidadeId,
    acao,
    texto,
    dados,
    atorUsuarioId: ator.usuarioId,
  });
}

/**
 * Abre uma não-conformidade, ou registra que o problema foi visto de novo se já
 * há uma aberta para o mesmo item. Só dentro da fila da empresa, e depois de a
 * permissão de quem chama ter sido conferida.
 */
export async function abrirOuSomar(
  tx: Transacao,
  ator: Ator,
  ip: string,
  dados: {
    equipamentoId: string;
    edificacaoId: string;
    itemId: string | null;
    titulo: string;
    gravidade: Gravidade;
    observacao?: string | null;
    fotoIds: string[];
    inspecaoId?: string;
    rondaId?: string;
  },
) {
  const { fotoIds, ...nova } = dados;
  if (dados.itemId) {
    const [aberta] = await tx
      .select()
      .from(naoConformidade)
      .where(
        and(
          eq(naoConformidade.equipamentoId, dados.equipamentoId),
          eq(naoConformidade.itemId, dados.itemId),
          ne(naoConformidade.situacao, "concluida"),
        ),
      );
    if (aberta) {
      await usarFotos(tx, ator, dados.equipamentoId, fotoIds, {
        naoConformidadeId: aberta.id,
        inspecaoId: dados.inspecaoId,
      });
      await andamento(tx, ator, aberta.id, "visto_de_novo", {
        texto: dados.observacao ?? undefined,
        dados: { fotoIds },
      });
      await auditar(tx, ator, ip, "nc.vista_de_novo", "nc", aberta.id);
      return { id: aberta.id, numero: aberta.numero, nova: false };
    }
  }
  // A fila da empresa impede dois pedidos de pegarem o mesmo número.
  const [{ numero }] = await tx
    .select({
      numero: sql<number>`coalesce(max(${naoConformidade.numero}), 0)::int + 1`,
    })
    .from(naoConformidade);
  const [criada] = await tx
    .insert(naoConformidade)
    .values({
      ...nova,
      organizacaoId: ator.organizacaoId,
      numero,
      prazo: prazoSugerido(dados.gravidade, hojeEmBrasilia()),
      abertaPor: ator.usuarioId,
    })
    .returning({ id: naoConformidade.id });
  await usarFotos(tx, ator, dados.equipamentoId, fotoIds, {
    naoConformidadeId: criada.id,
    inspecaoId: dados.inspecaoId,
  });
  await andamento(tx, ator, criada.id, "aberta", {
    dados: { gravidade: dados.gravidade, fotoIds },
  });
  // O nome do problema vem do checklist; o título digitado à mão é texto livre
  // e fica fora do histórico.
  await anotar(tx, ator, "nc_aberta", [
    {
      equipamentoId: dados.equipamentoId,
      dados: {
        numero,
        ncId: criada.id,
        ...(dados.itemId && { problema: dados.titulo }),
        ...(dados.inspecaoId && { inspecaoId: dados.inspecaoId }),
      },
    },
  ]);
  await auditar(tx, ator, ip, "nc.aberta", "nc", criada.id, {
    numero,
    equipamentoId: dados.equipamentoId,
    gravidade: dados.gravidade,
  });
  return { id: criada.id, numero, nova: true };
}

function lerGravidade(valor: unknown) {
  const gravidade = GRAVIDADES.find((g) => g === valor);
  if (!gravidade) {
    throw new RegraDeNegocio("Escolha a gravidade.", "gravidade");
  }
  return gravidade;
}

/** Aberta à mão, pela ficha do equipamento. A foto é obrigatória. */
export function abrirNaoConformidade(
  ator: Ator,
  pedido: {
    equipamentoId: unknown;
    titulo: unknown;
    observacao?: unknown;
    gravidade?: unknown;
    fotoIds: unknown;
  },
  ip: string,
) {
  exigirEmAlgumLugar(ator, ABRIR);
  const equipamentoId = lerId(pedido.equipamentoId);
  const titulo = lerTexto(pedido.titulo, {
    min: 3,
    max: 80,
    recado: "Diga qual é o problema, com 3 a 80 letras.",
    campo: "titulo",
  });
  const observacao = lerTexto(pedido.observacao ?? "", {
    max: 500,
    recado: "A observação tem até 500 letras.",
    campo: "observacao",
  });
  const gravidade = lerGravidade(pedido.gravidade ?? "media");
  const fotoIds = lerListaDeFotos(pedido.fotoIds);
  if (fotoIds.length === 0) {
    throw new RegraDeNegocio("Tire uma foto do problema.", "fotos");
  }
  return naFila(ator, async (tx, atual) => {
    const alvo = await acharEquipamento(tx, atual, equipamentoId, VER, ABRIR);
    return abrirOuSomar(tx, atual, ip, {
      equipamentoId,
      edificacaoId: alvo.edificacaoId,
      itemId: null,
      titulo,
      gravidade,
      observacao: observacao || null,
      fotoIds,
    });
  });
}

/** Não é item de checklist: só serve para haver uma aberta por equipamento. */
const ETIQUETA_ERRADA = "etiqueta_errada";

/**
 * Cada aviso soma um andamento e uma foto: há um teto enquanto a
 * não-conformidade do equipamento está aberta. PROVISÓRIO.
 */
const AVISOS_POR_EQUIPAMENTO = 10;
const AVISOS_POR_PESSOA = 3;

async function exigirPoucosAvisos(
  tx: Transacao,
  ator: Ator,
  equipamentoId: string,
) {
  const avisos = await tx
    .select({ por: ncAndamento.atorUsuarioId })
    .from(ncAndamento)
    .innerJoin(
      naoConformidade,
      eq(naoConformidade.id, ncAndamento.naoConformidadeId),
    )
    .where(
      and(
        eq(naoConformidade.equipamentoId, equipamentoId),
        eq(naoConformidade.itemId, ETIQUETA_ERRADA),
        ne(naoConformidade.situacao, "concluida"),
        inArray(ncAndamento.acao, ["aberta", "visto_de_novo"]),
      ),
    );
  if (
    avisos.length >= AVISOS_POR_EQUIPAMENTO ||
    avisos.filter((a) => a.por === ator.usuarioId).length >= AVISOS_POR_PESSOA
  ) {
    throw new RegraDeNegocio(
      "Este problema já foi avisado. Fale com o chefe de brigada.",
    );
  }
}

/**
 * "A etiqueta está em outro equipamento": abre no equipamento da etiqueta, com
 * título fixo e gravidade média. Se já há uma aberta, a foto entra nela.
 */
export function avisarEtiquetaErrada(
  ator: Ator,
  pedido: {
    equipamentoId: unknown;
    observacao?: unknown;
    fotoIds: unknown;
  },
  ip: string,
) {
  exigirEmAlgumLugar(ator, ABRIR);
  const equipamentoId = lerId(pedido.equipamentoId);
  const observacao = lerTexto(pedido.observacao ?? "", {
    max: 500,
    recado: "A observação tem até 500 letras.",
    campo: "observacao",
  });
  const fotoIds = lerListaDeFotos(pedido.fotoIds);
  if (fotoIds.length === 0) {
    throw new RegraDeNegocio(
      "Tire uma foto do equipamento com a etiqueta.",
      "fotos",
    );
  }
  return naFila(ator, async (tx, atual) => {
    const alvo = await acharEquipamento(tx, atual, equipamentoId, VER, ABRIR);
    await exigirPoucosAvisos(tx, atual, equipamentoId);
    return abrirOuSomar(tx, atual, ip, {
      equipamentoId,
      edificacaoId: alvo.edificacaoId,
      itemId: ETIQUETA_ERRADA,
      titulo: "Etiqueta no equipamento errado",
      gravidade: "media",
      observacao: observacao || null,
      fotoIds,
    });
  });
}

/**
 * A não-conformidade como a tela a viu, na edificação onde o equipamento está
 * agora, com o que a pessoa pode fazer ali.
 */
async function acharNc(tx: Transacao, ator: Ator, id: string, versao: number) {
  const { rows } = await tx.execute(sql`
    select q.edificacao_id as "edificacaoId" from nao_conformidade n
      join equipamento q on q.id = n.equipamento_id
     where n.id = ${id}`);
  const onde = (rows[0] as { edificacaoId: string } | undefined)?.edificacaoId;
  const alcance = onde && (await alcanceDaEdificacao(ator, onde, tx));
  const [nc] = await tx
    .select()
    .from(naoConformidade)
    .where(eq(naoConformidade.id, id));
  if (!nc || !onde || !alcance) throw new RegraDeNegocio(SEM_ESTE);
  const meu = nc.responsavelId === ator.membroId;
  // Ser o responsável não basta: quem perdeu o acesso ao lugar não age mais.
  if (!pode(ator, VER, alcance) && !pode(ator, TRATAR, alcance)) {
    throw new RegraDeNegocio(SEM_ESTE);
  }
  if (nc.versao !== versao) throw new RegraDeNegocio(MUDOU);
  return { nc, alcance, meu, edificacaoId: onde };
}

function passo(
  nc: { situacao: "aberta" | "em_atendimento" | "concluida" },
  acao: AcaoNaNc,
) {
  const depois = depoisDe(nc.situacao, acao);
  if (!depois) throw new RegraDeNegocio(MUDOU);
  return depois;
}

function mudar(
  tx: Transacao,
  nc: { id: string; versao: number },
  valores: Partial<typeof naoConformidade.$inferInsert>,
) {
  return tx
    .update(naoConformidade)
    .set({ ...valores, versao: nc.versao + 1 })
    .where(eq(naoConformidade.id, nc.id));
}

type Alvo = { id: unknown; versao: number };

function lerPrazo(valor: unknown, hoje: Data) {
  if (typeof valor !== "string" || !ehData(valor) || valor < hoje) {
    throw new RegraDeNegocio("O prazo não pode ser antes de hoje.", "prazo");
  }
  return valor;
}

const lerPorque = (valor: unknown) =>
  lerTexto(valor, {
    min: 3,
    max: 200,
    recado: "Diga por quê, com 3 a 200 letras.",
    campo: "porque",
  });

export function definirResponsavel(
  ator: Ator,
  pedido: Alvo & {
    responsavelId: unknown;
    prazo: unknown;
    recado?: unknown;
  },
  ip: string,
) {
  exigirEmAlgumLugar(ator, TRATAR);
  const id = lerId(pedido.id);
  const responsavelId = lerId(pedido.responsavelId, "Escolha quem resolve.");
  const prazo = lerPrazo(pedido.prazo, hojeEmBrasilia());
  const recado = lerTexto(pedido.recado ?? "", {
    max: 500,
    recado: "O recado tem até 500 letras.",
    campo: "recado",
  });
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance, edificacaoId } = await acharNc(
      tx,
      atual,
      id,
      pedido.versao,
    );
    exigir(atual, TRATAR, alcance);
    if (!(await quemPode(tx, atual, VER, edificacaoId)).has(responsavelId)) {
      throw new RegraDeNegocio("Escolha quem resolve.", "responsavelId");
    }
    await mudar(tx, nc, {
      situacao: passo(nc, "definir_responsavel"),
      responsavelId,
      prazo,
    });
    const dados = { responsavelId, prazo, antes: nc.prazo };
    await andamento(tx, atual, id, "responsavel", {
      dados,
      texto: recado || undefined,
    });
    await auditar(tx, atual, ip, "nc.responsavel", "nc", id, dados);
  });
}

/** "Contar o que foi feito": o responsável ou quem trata. */
export function registrarAndamento(
  ator: Ator,
  pedido: Alvo & { texto: unknown; fotoIds?: unknown },
  ip: string,
) {
  const id = lerId(pedido.id);
  const texto = lerTexto(pedido.texto, {
    min: 3,
    max: 500,
    recado: "Conte o que foi feito, com 3 a 500 letras.",
    campo: "texto",
  });
  const fotoIds = lerListaDeFotos(pedido.fotoIds);
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance, meu } = await acharNc(tx, atual, id, pedido.versao);
    if (!meu) exigir(atual, TRATAR, alcance);
    await mudar(tx, nc, { situacao: passo(nc, "contar") });
    await usarFotos(tx, atual, nc.equipamentoId, fotoIds, {
      naoConformidadeId: id,
    });
    await andamento(tx, atual, id, "andamento", { texto, dados: { fotoIds } });
    await auditar(tx, atual, ip, "nc.andamento", "nc", id);
  });
}

export function mudarGravidade(
  ator: Ator,
  pedido: Alvo & { gravidade: unknown; porque: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, TRATAR);
  const id = lerId(pedido.id);
  const gravidade = lerGravidade(pedido.gravidade);
  const porque = lerPorque(pedido.porque);
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance } = await acharNc(tx, atual, id, pedido.versao);
    exigir(atual, TRATAR, alcance);
    // O prazo não muda sozinho.
    await mudar(tx, nc, {
      situacao: passo(nc, "mudar_gravidade"),
      gravidade,
    });
    const dados = { antes: nc.gravidade, depois: gravidade };
    await andamento(tx, atual, id, "gravidade", { dados, texto: porque });
    await auditar(tx, atual, ip, "nc.gravidade", "nc", id, dados);
  });
}

export function mudarPrazo(
  ator: Ator,
  pedido: Alvo & { prazo: unknown; porque: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, TRATAR);
  const id = lerId(pedido.id);
  const prazo = lerPrazo(pedido.prazo, hojeEmBrasilia());
  const porque = lerPorque(pedido.porque);
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance } = await acharNc(tx, atual, id, pedido.versao);
    exigir(atual, TRATAR, alcance);
    await mudar(tx, nc, { situacao: passo(nc, "mudar_prazo"), prazo });
    const dados = { antes: nc.prazo, depois: prazo };
    await andamento(tx, atual, id, "prazo", { dados, texto: porque });
    await auditar(tx, atual, ip, "nc.prazo", "nc", id, dados);
  });
}

export function concluir(
  ator: Ator,
  pedido: Alvo & { conclusao: unknown; texto: unknown; fotoIds?: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, TRATAR);
  const id = lerId(pedido.id);
  const conclusao = CONCLUSOES.find((c) => c === pedido.conclusao);
  if (!conclusao) throw new RegraDeNegocio("Escolha como concluir.");
  const texto = lerTexto(pedido.texto, {
    min: 3,
    max: 500,
    recado:
      conclusao === "resolvido"
        ? "Conte o que foi feito, com 3 a 500 letras."
        : "Diga o motivo, com 3 a 500 letras.",
    campo: "texto",
  });
  const fotoIds = lerListaDeFotos(pedido.fotoIds);
  if (conclusao === "resolvido" && fotoIds.length === 0) {
    throw new RegraDeNegocio("Tire uma foto de como ficou.", "fotos");
  }
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance } = await acharNc(tx, atual, id, pedido.versao);
    exigir(atual, TRATAR, alcance);
    await mudar(tx, nc, {
      situacao: passo(nc, "concluir"),
      conclusao,
      oQueFoiFeito: texto,
      concluidaEm: new Date(),
    });
    await usarFotos(tx, atual, nc.equipamentoId, fotoIds, {
      naoConformidadeId: id,
    });
    await andamento(tx, atual, id, "concluida", {
      texto,
      dados: { conclusao, fotoIds },
    });
    await anotar(tx, atual, "nc_concluida", [
      {
        equipamentoId: nc.equipamentoId,
        dados: { numero: nc.numero, ncId: id },
      },
    ]);
    await auditar(tx, atual, ip, "nc.concluida", "nc", id, { conclusao });
  });
}

export function reabrir(
  ator: Ator,
  pedido: Alvo & { porque: unknown; prazo: unknown },
  ip: string,
) {
  exigirEmAlgumLugar(ator, REABRIR);
  const id = lerId(pedido.id);
  const porque = lerPorque(pedido.porque);
  const prazo = lerPrazo(pedido.prazo, hojeEmBrasilia());
  return naFila(ator, async (tx, atual) => {
    const { nc, alcance, edificacaoId } = await acharNc(
      tx,
      atual,
      id,
      pedido.versao,
    );
    exigir(atual, REABRIR, alcance);
    const depois = passo(nc, "reabrir");
    if (nc.itemId) {
      const [outra] = await tx
        .select({ numero: naoConformidade.numero })
        .from(naoConformidade)
        .where(
          and(
            eq(naoConformidade.equipamentoId, nc.equipamentoId),
            eq(naoConformidade.itemId, nc.itemId),
            ne(naoConformidade.situacao, "concluida"),
          ),
        );
      if (outra) {
        throw new RegraDeNegocio(
          `A não-conformidade nº ${outra.numero} já está aberta para este problema.`,
        );
      }
    }
    // Quem resolvia e perdeu o acesso não volta: fica sem responsável.
    const continua =
      nc.responsavelId !== null &&
      (await quemPode(tx, atual, VER, edificacaoId)).has(nc.responsavelId);
    await mudar(tx, nc, {
      situacao: continua ? depois : "aberta",
      responsavelId: continua ? nc.responsavelId : null,
      prazo,
      conclusao: null,
      concluidaEm: null,
    });
    await andamento(tx, atual, id, "reaberta", {
      texto: porque,
      dados: { prazo },
    });
    await anotar(tx, atual, "nc_reaberta", [
      {
        equipamentoId: nc.equipamentoId,
        dados: { numero: nc.numero, ncId: id },
      },
    ]);
    await auditar(tx, atual, ip, "nc.reaberta", "nc", id, { prazo });
  });
}
