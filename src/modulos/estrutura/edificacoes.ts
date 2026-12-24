import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { user } from "@/modulos/identidade/schema";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, exigir, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import { concessoesDosMembros } from "@/modulos/organizacoes/servico";
import {
  auditar,
  contarSoAqui,
  EDITAR,
  exigirNaEdificacao,
  exigirNomesLivres,
  exigirSemEquipamentoEmUso,
  exigirTeto,
  gravarOrdem,
  lerId,
  novaOrdem,
  proximaOrdem,
  semEsta,
} from "./comum";
import { inserirLocais, lerAndares } from "./locais";
import {
  EDIFICACOES_POR_EMPRESA,
  ITEM_MUDOU,
  lerNome,
  versaoDoNo,
} from "./regras";

// O formato dos registros de auditoria daqui é fonte de dados de
// rondas/lista.ts (a lista de um mês que fechou): não mude os campos nem apague
// por prazo sem rever lista.ts.

const REPETIDA = () => "Já existe uma edificação com este nome nesta unidade.";

const daUnidade = (tx: Transacao, unidadeId: string) =>
  tx
    .select()
    .from(edificacao)
    .where(eq(edificacao.unidadeId, unidadeId))
    .orderBy(edificacao.ordem, edificacao.criadoEm, edificacao.id);

/** A unidade existe e está à vista. */
async function unidadeAberta(tx: Transacao, id: string) {
  const [u] = await tx.select().from(unidade).where(eq(unidade.id, id));
  if (!u) throw new RegraDeNegocio(semEsta.unidade);
  if (u.arquivadoEm) {
    throw new RegraDeNegocio("Esta unidade está arquivada. Reative antes.");
  }
  return u;
}

async function achar(tx: Transacao, id: string) {
  const [atual] = await tx
    .select()
    .from(edificacao)
    .where(eq(edificacao.id, id));
  if (!atual) throw new RegraDeNegocio(semEsta.edificacao);
  return atual;
}

const versao = (e: typeof edificacao.$inferSelect) =>
  versaoDoNo({
    nome: e.nome,
    dentroDe: e.unidadeId,
    arquivado: Boolean(e.arquivadoEm),
  });

/**
 * O prédio já com os andares (e os setores que se repetem em cada um), em uma
 * transação: ou entra tudo, ou nada.
 */
export async function criarEdificacao(
  ator: Ator,
  dados: {
    unidadeId: string;
    nome: string;
    pavimentos: string[];
    setores?: string[];
  },
  ip: string,
): Promise<{ id: string; nome: string; pavimentos: number }> {
  const unidadeId = lerId(dados.unidadeId, semEsta.unidade);
  exigir(ator, EDITAR, { unidadeId });
  const nome = lerNome(dados.nome);
  const lote = lerAndares(dados.pavimentos, dados.setores ?? [], "pavimentos");
  // Todo prédio nasce com um lugar para receber equipamento.
  if (lote.nomes.length === 0) {
    throw new RegraDeNegocio("Marque pelo menos um pavimento.", "pavimentos");
  }
  return naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, { unidadeId });
    await unidadeAberta(tx, unidadeId);
    const irmas = await daUnidade(tx, unidadeId);
    exigirNomesLivres(irmas, [nome], REPETIDA);
    await exigirTeto(
      tx,
      edificacao,
      { novos: 1, maximo: EDIFICACOES_POR_EMPRESA },
      "A empresa pode ter até 500 edificações, contando as arquivadas.",
    );
    const [nova] = await tx
      .insert(edificacao)
      .values({
        organizacaoId: ator.organizacaoId,
        unidadeId,
        nome,
        ordem: proximaOrdem(irmas),
      })
      .returning({ id: edificacao.id });
    await auditar(tx, ator, ip, "edificacao.criada", "edificacao", nova.id, {
      nome,
      unidadeId,
    });
    await inserirLocais(tx, ator, ip, {
      ...lote,
      edificacaoId: nova.id,
      paiId: null,
      tipo: "pavimento",
      primeiraOrdem: 0,
    });
    return { id: nova.id, nome, pavimentos: lote.nomes.length };
  });
}

export async function renomearEdificacao(
  ator: Ator,
  id: string,
  dados: { nome: string; versao: string },
  ip: string,
): Promise<void> {
  lerId(id, semEsta.edificacao);
  const nome = lerNome(dados.nome);
  await naFila(ator, async (tx, ator) => {
    await exigirNaEdificacao(tx, ator, id);
    const atual = await achar(tx, id);
    await unidadeAberta(tx, atual.unidadeId);
    if (dados.versao !== versao(atual)) throw new RegraDeNegocio(ITEM_MUDOU);
    if (atual.arquivadoEm) {
      throw new RegraDeNegocio("Reative a edificação antes de mudar o nome.");
    }
    const irmas = await daUnidade(tx, atual.unidadeId);
    exigirNomesLivres(irmas, [nome], REPETIDA, { menos: id });
    await tx.update(edificacao).set({ nome }).where(eq(edificacao.id, id));
    await auditar(tx, ator, ip, "edificacao.renomeada", "edificacao", id, {
      antes: atual.nome,
      depois: nome,
    });
  });
}

export type Afetados = {
  quantosPerdem: number;
  quantosGanham: number;
  /** Nomes só para quem já vê a equipe nas duas unidades; senão, vazios. */
  perdem: string[];
  ganham: string[];
  /** Devolver em `confirmacao` para mover sabendo disso. */
  confirmacao: string;
};

/**
 * Quem tem cargo em uma unidade inteira deixa de alcançar o prédio, ou passa a
 * alcançar. Cargo dado só no prédio vai junto com ele, e o da empresa inteira
 * não muda. Suspensos entram: o que ganharem vale quando voltarem.
 */
async function afetados(
  tx: Transacao,
  edificacaoId: string,
  origem: string,
  destino: string,
) {
  const pessoas = await tx
    .select({ id: membro.id, nome: membro.nome, daConta: user.name })
    .from(membro)
    .innerJoin(user, eq(user.id, membro.usuarioId))
    .orderBy(user.name);
  const todas = await concessoesDosMembros(tx);
  const perdem: { id: string; nome: string }[] = [];
  const ganham: { id: string; nome: string }[] = [];
  const mudancas: [string, string[], string[]][] = [];
  for (const pessoa of pessoas) {
    const concessoes = todas.get(pessoa.id) ?? [];
    const podeEm = (unidadeId: string) =>
      new Set(
        concessoes
          .filter(
            (c) =>
              !c.unidadeId ||
              c.edificacaoId === edificacaoId ||
              (c.unidadeId === unidadeId && !c.edificacaoId),
          )
          .map((c) => c.permissao),
      );
    const antes = podeEm(origem);
    const depois = podeEm(destino);
    const saem = [...antes].filter((p) => !depois.has(p)).sort();
    const entram = [...depois].filter((p) => !antes.has(p)).sort();
    const quem = { id: pessoa.id, nome: pessoa.nome ?? pessoa.daConta };
    if (saem.length > 0) perdem.push(quem);
    if (entram.length > 0) ganham.push(quem);
    if (saem.length + entram.length > 0) {
      mudancas.push([pessoa.id, saem, entram]);
    }
  }
  // Presa a quem e ao que muda: se algo disso mudar entre o aviso e o sim,
  // pergunta de novo.
  const confirmacao = createHash("sha256")
    .update(JSON.stringify([destino, mudancas.sort()]))
    .digest("hex")
    .slice(0, 16);
  return { perdem, ganham, confirmacao };
}

/**
 * Leva a edificação, com os locais dela, para outra unidade. Se isso mudar o que
 * alguém alcança, nada é gravado sem a `confirmacao` devolvida na primeira vez.
 */
export async function moverEdificacao(
  ator: Ator,
  id: string,
  dados: { unidadeId: string; versao: string; confirmacao?: string },
  ip: string,
): Promise<{ nome: string; unidade: string; confirmar?: Afetados }> {
  lerId(id, semEsta.edificacao);
  const destino = dados.unidadeId;
  lerId(destino, semEsta.unidade);
  return naFila(ator, async (tx, ator) => {
    const atual = await achar(tx, id);
    // Sai de um alcance e entra em outro: precisa mandar nas duas unidades.
    exigir(ator, EDITAR, { unidadeId: atual.unidadeId });
    exigir(ator, EDITAR, { unidadeId: destino });
    // De uma unidade arquivada não se tira nada: reativa primeiro.
    await unidadeAberta(tx, atual.unidadeId);
    if (dados.versao !== versao(atual)) throw new RegraDeNegocio(ITEM_MUDOU);
    if (atual.arquivadoEm) {
      throw new RegraDeNegocio("Reative a edificação antes de mover.");
    }
    const nova = await unidadeAberta(tx, destino);
    const feito = { nome: atual.nome, unidade: nova.nome };
    if (atual.unidadeId === destino) return feito;
    const irmas = await daUnidade(tx, destino);
    exigirNomesLivres(
      irmas,
      [atual.nome],
      () => `Já existe uma edificação com este nome em ${nova.nome}.`,
      { campo: "unidadeId" },
    );
    const quem = await afetados(tx, id, atual.unidadeId, destino);
    const mudaAlguem = quem.perdem.length + quem.ganham.length > 0;
    // Dar e tirar alcance movendo o prédio é mais do que cuidar da estrutura de
    // duas unidades.
    if (mudaAlguem && !pode(ator, EDITAR, {})) {
      throw new RegraDeNegocio(
        "Mudar este prédio de unidade mexe no acesso de outras pessoas. Só quem cuida da estrutura da empresa inteira pode fazer isso.",
      );
    }
    if (mudaAlguem && dados.confirmacao !== quem.confirmacao) {
      const veNomes = [atual.unidadeId, destino].every((unidadeId) =>
        pode(ator, "brigada.ver", { unidadeId }),
      );
      const nomes = (lista: { nome: string }[]) =>
        veNomes ? lista.map((p) => p.nome) : [];
      return {
        ...feito,
        confirmar: {
          quantosPerdem: quem.perdem.length,
          quantosGanham: quem.ganham.length,
          perdem: nomes(quem.perdem),
          ganham: nomes(quem.ganham),
          confirmacao: quem.confirmacao,
        },
      };
    }
    // O banco leva junto a unidade dos cargos dados só neste prédio.
    await tx
      .update(edificacao)
      .set({ unidadeId: destino, ordem: proximaOrdem(irmas) })
      .where(eq(edificacao.id, id));
    await auditar(tx, ator, ip, "edificacao.movida", "edificacao", id, {
      de: atual.unidadeId,
      para: destino,
      ...(mudaAlguem && {
        perderamAlcance: quem.perdem.map((p) => p.id),
        ganharamAlcance: quem.ganham.map((p) => p.id),
      }),
    });
    return feito;
  });
}

export async function arquivarEdificacao(
  ator: Ator,
  id: string,
  arquivar: boolean,
  ip: string,
): Promise<{ nome: string; pessoasSoAqui: number }> {
  lerId(id, semEsta.edificacao);
  return naFila(ator, async (tx, ator) => {
    await exigirNaEdificacao(tx, ator, id);
    const atual = await achar(tx, id);
    await unidadeAberta(tx, atual.unidadeId);
    const soAqui = arquivar ? (await contarSoAqui(tx)).get(id) : undefined;
    const feito = { nome: atual.nome, pessoasSoAqui: soAqui?.pessoas ?? 0 };
    if (Boolean(atual.arquivadoEm) === arquivar) return feito;
    if (arquivar) await exigirSemEquipamentoEmUso(tx, { edificacaoId: id });
    if (!arquivar) {
      const irmas = await daUnidade(tx, atual.unidadeId);
      // Reativar não tem formulário: a recusa não é de um campo.
      exigirNomesLivres(irmas, [atual.nome], REPETIDA, {
        menos: id,
        campo: null,
      });
    }
    await tx
      .update(edificacao)
      .set({ arquivadoEm: arquivar ? new Date() : null })
      .where(eq(edificacao.id, id));
    const acao = arquivar ? "edificacao.arquivada" : "edificacao.reativada";
    await auditar(tx, ator, ip, acao, "edificacao", id);
    return feito;
  });
}

export async function reordenarEdificacoes(
  ator: Ator,
  dados: { unidadeId: string; ids: string[] },
  ip: string,
): Promise<void> {
  const { unidadeId } = dados;
  lerId(unidadeId, semEsta.unidade);
  // A ordem é da unidade: quem cuida de uma edificação só não a muda.
  exigir(ator, EDITAR, { unidadeId });
  await naFila(ator, async (tx, ator) => {
    exigir(ator, EDITAR, { unidadeId });
    await unidadeAberta(tx, unidadeId);
    const irmas = await daUnidade(tx, unidadeId);
    const ordens = novaOrdem(irmas, dados.ids);
    if (ordens.length === 0) return;
    await gravarOrdem(tx, edificacao, ordens);
    await auditar(
      tx,
      ator,
      ip,
      "edificacao.reordenadas",
      "unidade",
      unidadeId,
      { ids: ordens.map((o) => o.id) },
    );
  });
}
