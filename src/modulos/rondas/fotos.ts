import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { comContexto, type Transacao } from "@/db/cliente";
import { equipamento } from "@/modulos/equipamentos/schema";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { organizacao } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { armazenamento } from "./armazenamento";
import { lerId, SEM_ESTE } from "./comum";
import { lerImagem } from "./imagem";
import { FOTOS_POR_ITEM } from "./regras";
import { foto, naoConformidade } from "./schema";

const QUEM_FOTOGRAFA = [
  "rondas.inspecionar",
  "nao_conformidades.abrir",
  "nao_conformidades.tratar",
] as const;

/** Fotos enviadas e ainda não usadas, por pessoa. PROVISÓRIO. */
const SOLTAS_POR_PESSOA = 100;
/** Quanto dura o rascunho no aparelho: a foto dele dura o mesmo. */
const DIAS_DA_FOTO_SOLTA = 7;
const POR_LOTE = 1000;

const limiteDasSoltas = (agora: Date) =>
  new Date(agora.getTime() - DIAS_DA_FOTO_SOLTA * 24 * 60 * 60 * 1000);

const chaveDe = (organizacaoId: string, id: string) => `${organizacaoId}/${id}`;

/**
 * Pode fotografar este equipamento? O equipamento, ou a recusa. O responsável
 * por uma não-conformidade aberta daqui também registra foto, enquanto vê o
 * lugar.
 */
async function quemPodeFotografar(
  tx: Transacao,
  ator: Ator,
  equipamentoId: string,
) {
  const [alvo] = await tx
    .select()
    .from(equipamento)
    .where(eq(equipamento.id, equipamentoId));
  const alcance =
    alvo && (await alcanceDaEdificacao(ator, alvo.edificacaoId, tx));
  if (!alcance) throw new RegraDeNegocio(SEM_ESTE);
  if (!QUEM_FOTOGRAFA.some((p) => pode(ator, p, alcance))) {
    const [dele] = pode(ator, "nao_conformidades.ver", alcance)
      ? await tx
          .select({ id: naoConformidade.id })
          .from(naoConformidade)
          .where(
            and(
              eq(naoConformidade.equipamentoId, equipamentoId),
              eq(naoConformidade.responsavelId, ator.membroId),
              ne(naoConformidade.situacao, "concluida"),
            ),
          )
          .limit(1)
      : [];
    if (!dele) throw new AcessoNegado("rondas.inspecionar");
  }
  const [{ soltas }] = await tx
    .select({ soltas: sql<number>`count(*)::int` })
    .from(foto)
    .where(
      and(
        eq(foto.enviadaPor, ator.usuarioId),
        isNull(foto.usadaEm),
        isNull(foto.descartadaEm),
        // As vencidas esperam o comando e não contam contra a pessoa.
        gt(foto.criadoEm, limiteDasSoltas(new Date())),
      ),
    );
  if (soltas >= SOLTAS_POR_PESSOA) {
    throw new RegraDeNegocio(
      "Há fotos demais esperando para ser usadas. Tente mais tarde.",
    );
  }
  return alvo;
}

/**
 * A leitura da imagem e a gravação do arquivo ficam fora da fila da empresa:
 * foto de um não segura o trabalho dos outros. A fila confere de novo e grava
 * a linha.
 */
export async function enviarFoto(
  ator: Ator,
  pedido: { equipamentoId: unknown; dados: Buffer; daGaleria: boolean },
) {
  const equipamentoId = lerId(pedido.equipamentoId);
  // Antes de gastar trabalho e disco com quem não pode.
  await comContexto(contextoDe(ator), (tx) =>
    quemPodeFotografar(tx, ator, equipamentoId),
  );
  const imagem = lerImagem(pedido.dados);
  if ("erro" in imagem) throw new RegraDeNegocio(imagem.erro);
  const id = randomUUID();
  const chave = chaveDe(ator.organizacaoId, id);
  await armazenamento().guardar(chave, imagem.dados);
  try {
    await naFila(ator, async (tx, atual) => {
      const alvo = await quemPodeFotografar(tx, atual, equipamentoId);
      await tx.insert(foto).values({
        id,
        organizacaoId: atual.organizacaoId,
        equipamentoId,
        edificacaoId: alvo.edificacaoId,
        enviadaPor: atual.usuarioId,
        mime: imagem.mime,
        bytes: imagem.dados.length,
        daGaleria: pedido.daGaleria === true,
      });
    });
  } catch (erro) {
    await armazenamento().apagar(chave);
    throw erro;
  }
  return { id };
}

/**
 * Marca como usadas as fotos que vieram no pedido: só as da própria pessoa,
 * deste equipamento e ainda soltas. Todas ou nenhuma.
 */
export async function usarFotos(
  tx: Transacao,
  ator: Ator,
  equipamentoId: string,
  ids: string[],
  destino: {
    inspecaoId?: string;
    justificativaId?: string;
    naoConformidadeId?: string;
  },
) {
  if (ids.length === 0) return;
  const usadas = await tx
    .update(foto)
    .set({ usadaEm: new Date(), ...destino })
    .where(
      and(
        inArray(foto.id, ids),
        eq(foto.equipamentoId, equipamentoId),
        eq(foto.enviadaPor, ator.usuarioId),
        isNull(foto.usadaEm),
        isNull(foto.descartadaEm),
      ),
    )
    .returning({ id: foto.id });
  if (usadas.length !== ids.length) {
    throw new RegraDeNegocio("Uma foto não chegou. Tire outra.");
  }
}

export function lerListaDeFotos(valor: unknown): string[] {
  if (valor === undefined) return [];
  if (!Array.isArray(valor) || valor.length > FOTOS_POR_ITEM) {
    throw new RegraDeNegocio(`São até ${FOTOS_POR_ITEM} fotos.`);
  }
  return [...new Set(valor.map((v) => lerId(v)))];
}

/**
 * Apaga o arquivo das fotos que ninguém usou em 7 dias; a linha fica. É a
 * única coisa que se apaga neste módulo. PROVISÓRIO.
 */
export async function descartarSoltas(
  organizacaoId: string,
  agora = new Date(),
) {
  let total = 0;
  let lote: number;
  do {
    lote = await descartarLote(organizacaoId, agora);
    total += lote;
  } while (lote === POR_LOTE);
  return total;
}

async function descartarLote(organizacaoId: string, agora: Date) {
  const limite = limiteDasSoltas(agora);
  // Com as linhas presas, ninguém as usa no meio; se cair antes do fim, a
  // marca é desfeita e a próxima vez apaga de novo o que sobrou.
  return comContexto({ usuarioId: "sistema", organizacaoId }, async (tx) => {
    // De empresa suspensa nada se apaga.
    const [empresa] = await tx
      .select({ suspensaDesde: organizacao.suspensaDesde })
      .from(organizacao)
      .where(eq(organizacao.id, organizacaoId));
    if (empresa?.suspensaDesde) return 0;
    const soltas = await tx
      .select({ id: foto.id })
      .from(foto)
      .where(
        and(
          isNull(foto.usadaEm),
          isNull(foto.descartadaEm),
          lt(foto.criadoEm, limite),
        ),
      )
      .limit(POR_LOTE)
      .for("update");
    for (const { id } of soltas) {
      await armazenamento().apagar(chaveDe(organizacaoId, id));
    }
    if (soltas.length > 0) {
      await tx
        .update(foto)
        .set({ descartadaEm: agora })
        .where(
          inArray(
            foto.id,
            soltas.map((s) => s.id),
          ),
        );
    }
    return soltas.length;
  });
}

/**
 * Os bytes de uma foto, para quem vê a inspeção ou a não-conformidade dela. A
 * que ainda não foi usada só quem enviou vê. Null: não existe para a pessoa.
 */
export async function lerFoto(ator: Ator, fotoId: string) {
  // Um id torto é uma foto que não existe, não um erro.
  if (!z.guid().safeParse(fotoId).success) return null;
  const id = fotoId;
  const achada = await comContexto(contextoDe(ator), async (tx) => {
    const [linha] = await tx
      .select({ f: foto, edificacaoId: equipamento.edificacaoId })
      .from(foto)
      .innerJoin(equipamento, eq(equipamento.id, foto.equipamentoId))
      .where(and(eq(foto.id, id), isNull(foto.descartadaEm)));
    if (!linha) return null;
    const { f } = linha;
    if (!f.usadaEm) return f.enviadaPor === ator.usuarioId ? f : null;
    const alcance = await alcanceDaEdificacao(ator, linha.edificacaoId, tx);
    if (!alcance) return null;
    const vePorRonda =
      Boolean(f.inspecaoId || f.justificativaId) &&
      pode(ator, "rondas.ver", alcance);
    const vePorNc =
      Boolean(f.naoConformidadeId) &&
      pode(ator, "nao_conformidades.ver", alcance);
    return vePorRonda || vePorNc ? f : null;
  });
  if (!achada) return null;
  const dados = await armazenamento().ler(
    chaveDe(ator.organizacaoId, achada.id),
  );
  return dados && { dados, mime: achada.mime };
}
