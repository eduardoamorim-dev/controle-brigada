import "server-only";
import { eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { unidade } from "@/modulos/organizacoes/schema";
import {
  auditar,
  contarSoAqui,
  EDITAR,
  exigirNomesLivres,
  exigirSemEquipamentoEmUso,
  exigirTeto,
  gravarOrdem,
  lerId,
  novaOrdem,
  proximaOrdem,
  semEsta,
} from "./comum";
import {
  ITEM_MUDOU,
  lerNome,
  UNIDADES_POR_EMPRESA,
  versaoDoNo,
} from "./regras";

// O formato dos registros de auditoria daqui é fonte de dados de
// rondas/lista.ts (a lista de um mês que fechou): não mude os campos nem apague
// por prazo sem rever lista.ts.

// Criar, arquivar e ordenar unidades é da empresa inteira; renomear, de quem
// cuida daquela unidade.

const REPETIDA = () => "Já existe uma unidade com este nome.";

const todas = (tx: Transacao) =>
  tx
    .select()
    .from(unidade)
    .orderBy(unidade.ordem, unidade.criadoEm, unidade.id);

async function achar(tx: Transacao, id: string) {
  const lista = await todas(tx);
  const atual = lista.find((u) => u.id === id);
  if (!atual) throw new RegraDeNegocio(semEsta.unidade);
  return { atual, lista };
}

export async function criarUnidade(
  ator: Ator,
  nomeDigitado: string,
  ip: string,
): Promise<{ id: string }> {
  exigir(ator, EDITAR, {});
  const nome = lerNome(nomeDigitado);
  return naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, {});
    const lista = await todas(tx);
    exigirNomesLivres(lista, [nome], REPETIDA);
    await exigirTeto(
      tx,
      unidade,
      { novos: 1, maximo: UNIDADES_POR_EMPRESA },
      "A empresa pode ter até 100 unidades, contando as arquivadas.",
    );
    const [nova] = await tx
      .insert(unidade)
      .values({
        organizacaoId: ator.organizacaoId,
        nome,
        ordem: proximaOrdem(lista),
      })
      .returning({ id: unidade.id });
    await auditar(tx, ator, ip, "unidade.criada", "unidade", nova.id, { nome });
    return nova;
  });
}

export async function renomearUnidade(
  ator: Ator,
  id: string,
  dados: { nome: string; versao: string },
  ip: string,
): Promise<void> {
  lerId(id, semEsta.unidade);
  exigir(ator, EDITAR, { unidadeId: id });
  const nome = lerNome(dados.nome);
  await naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, { unidadeId: id });
    const { atual, lista } = await achar(tx, id);
    const arquivado = Boolean(atual.arquivadoEm);
    if (dados.versao !== versaoDoNo({ nome: atual.nome, arquivado })) {
      throw new RegraDeNegocio(ITEM_MUDOU);
    }
    if (arquivado) {
      throw new RegraDeNegocio("Reative a unidade antes de mudar o nome.");
    }
    exigirNomesLivres(lista, [nome], REPETIDA, { menos: id });
    await tx.update(unidade).set({ nome }).where(eq(unidade.id, id));
    await auditar(tx, ator, ip, "unidade.renomeada", "unidade", id, {
      antes: atual.nome,
      depois: nome,
    });
  });
}

/** Arquivar esconde a unidade com tudo o que está dentro; reativar devolve. */
export async function arquivarUnidade(
  ator: Ator,
  id: string,
  arquivar: boolean,
  ip: string,
): Promise<{ nome: string; pessoasSoAqui: number }> {
  lerId(id, semEsta.unidade);
  exigir(ator, EDITAR, {});
  return naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, {});
    const { atual, lista } = await achar(tx, id);
    const soAqui = arquivar ? (await contarSoAqui(tx)).get(id) : undefined;
    const feito = { nome: atual.nome, pessoasSoAqui: soAqui?.pessoas ?? 0 };
    if (Boolean(atual.arquivadoEm) === arquivar) return feito;
    if (arquivar) await exigirSemEquipamentoEmUso(tx, { unidadeId: id });
    if (arquivar) {
      if (!lista.some((u) => u.id !== id && !u.arquivadoEm)) {
        throw new RegraDeNegocio(
          "A empresa precisa de pelo menos uma unidade ativa.",
        );
      }
    } else {
      exigirNomesLivres(lista, [atual.nome], REPETIDA, {
        menos: id,
        campo: null,
      });
    }
    await tx
      .update(unidade)
      .set({ arquivadoEm: arquivar ? new Date() : null })
      .where(eq(unidade.id, id));
    const acao = arquivar ? "unidade.arquivada" : "unidade.reativada";
    await auditar(tx, ator, ip, acao, "unidade", id);
    return feito;
  });
}

export async function reordenarUnidades(
  ator: Ator,
  ids: string[],
  ip: string,
): Promise<void> {
  exigir(ator, EDITAR, {});
  await naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, {});
    const ordens = novaOrdem(await todas(tx), ids);
    if (ordens.length === 0) return;
    await gravarOrdem(tx, unidade, ordens);
    await auditar(tx, ator, ip, "unidade.reordenadas", "unidade", undefined, {
      ids: ordens.map((o) => o.id),
    });
  });
}
