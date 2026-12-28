import "server-only";
// O que as telas das rondas e das não-conformidades leem. Tudo cortado pelo que
// a pessoa alcança; nome de pessoa só com "Ver as pessoas da brigada" ali.
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { descrever } from "@/modulos/equipamentos/atributos";
import { enderecos } from "@/modulos/equipamentos/comum";
import { hojeEmBrasilia, TIPOS } from "@/modulos/equipamentos/regras";
import { equipamento, prazo } from "@/modulos/equipamentos/schema";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import type { PessoaVista } from "@/modulos/organizacoes/lugar-do-cargo";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, concessoesPara, pode } from "@/modulos/organizacoes/pode";
import { EMPRESA_OCUPADA, RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import {
  alcanceDaEdificacao,
  alcanceDaLinha,
} from "@/modulos/organizacoes/servico";
import { itensQueValem } from "./checklists";
import { atrasado, emDia } from "./ciclo";
import {
  arvore,
  exigirEmAlgumLugar,
  noAlcance,
  nomesDosUsuarios,
  podeNa,
  quemPode,
  quemPodeNos,
} from "./comum";
import {
  type Estado,
  equipamentosDaRonda,
  estadosNaRonda,
  naRonda,
  type Ronda,
  resolvido,
} from "./lista";
import { lerTipo, versao, vigente } from "./modelos";
import {
  FILTROS_DA_RONDA,
  type FiltroDaRonda,
  GRAVIDADES,
  hojeDasRondas,
  mesDe,
  rondaAberta,
  SITUACOES_DA_NC,
  type SituacaoDaNc,
  situacaoDaRonda,
} from "./regras";
import {
  checklist,
  checklistRascunho,
  falhaDispensada,
  foto,
  inspecao,
  justificativa,
  naoConformidade,
  ncAndamento,
  programacao,
  ronda,
  rondaItemFechado,
  rondaPavimento,
} from "./schema";

const VER = "rondas.ver" as const;
const INSPECIONAR = "rondas.inspecionar" as const;
const NC_VER = "nao_conformidades.ver" as const;
export const POR_PAGINA = 50;

const lerPagina = (v: unknown) =>
  Number.isInteger(v) && (v as number) > 0 ? Math.min(v as number, 400) : 0;

/** As edificações em que a pessoa pode isto. */
async function alcancadas(tx: Transacao, ator: Ator, permissao: Permissao) {
  const concessoes = concessoesPara(ator, permissao);
  const todas = await tx
    .select({ id: edificacao.id, unidadeId: edificacao.unidadeId })
    .from(edificacao);
  return new Set(
    todas
      .filter((e) =>
        concessoes.some(
          (c) =>
            !c.unidadeId ||
            (c.unidadeId === e.unidadeId &&
              (!c.edificacaoId || c.edificacaoId === e.id)),
        ),
      )
      .map((e) => e.id),
  );
}

/**
 * Os prazos da virada feita por quem abre a tela. Objeto para os testes
 * poderem encurtar. PROVISÓRIO.
 */
export const PRAZOS_DA_VIRADA = {
  /** Quanto espera quem chega durante a virada de outro, como na fila. */
  espera: 5_000,
  /** Depois disto a virada em andamento deixa de ser compartilhada. */
  vida: 60_000,
  /** A consulta da virada que passar disto é cancelada: solta a conexão. */
  consulta: 60_000,
};

/** Fecha e abre o que a tarefa do dia 1º ainda não fez. */
export async function porEmDia(
  ator: Ator,
  podeEsperar = true,
  ate = Date.now() + PRAZOS_DA_VIRADA.espera,
): Promise<void> {
  const hoje = hojeDasRondas();
  const falta = await comContexto(contextoDe(ator), (tx) => atrasado(tx, hoje));
  if (!falta) return;

  // Quem chega durante uma virada da mesma empresa espera por ela: cada pedido
  // na fila do banco segura uma conexão, e trinta secavam o pool de todas as
  // empresas. Vale dentro de um processo: com várias instâncias, cada uma
  // ainda põe o seu pedido na fila.
  const chave = `${ator.organizacaoId}:${mesDe(hoje)}`;
  const andando = viradas.get(chave);
  if (andando) {
    const espera = noPrazo(andando, ate - Date.now());
    // Na segunda tentativa, fica com o resultado da que estiver em andamento.
    if (!podeEsperar) return espera;
    return espera.catch((erro) => {
      // Fila ocupada vale para todos. O resto pode ser de quem começou (perdeu
      // o acesso, por exemplo): aí tentam de novo, juntos, uma vez.
      if (erro instanceof Error && erro.message === EMPRESA_OCUPADA) throw erro;
      return porEmDia(ator, false, ate);
    });
  }
  // Uma virada que travasse sem dar erro prenderia a empresa até o processo
  // reiniciar: passado o prazo, quem chegar tenta por conta própria.
  const vence = setTimeout(() => viradas.delete(chave), PRAZOS_DA_VIRADA.vida);
  vence.unref();
  const minha: Promise<void> = virar(ator, hoje).finally(() => {
    clearTimeout(vence);
    if (viradas.get(chave) === minha) viradas.delete(chave);
  });
  viradas.set(chave, minha);
  return minha;
}

const viradas = new Map<string, Promise<void>>();

/** Desiste de esperar, com o recado da fila. A virada continua. */
async function noPrazo(virada: Promise<void>, ms: number) {
  let relogio: NodeJS.Timeout | undefined;
  const desiste = new Promise<never>((_, recusar) => {
    relogio = setTimeout(
      () => recusar(new RegraDeNegocio(EMPRESA_OCUPADA)),
      Math.max(ms, 0),
    );
  });
  try {
    await Promise.race([virada, desiste]);
  } finally {
    clearTimeout(relogio);
  }
}

// Um passo por vez: entre eles a fila da empresa fica livre.
async function virar(ator: Ator, hoje: string) {
  let falta = true;
  while (falta) {
    try {
      falta = await naFila(ator, async (tx) => {
        // A fila só limita a espera para entrar nela; uma linha travada no
        // meio da virada esperaria sem fim.
        await tx.execute(
          sql`select set_config('statement_timeout', ${String(PRAZOS_DA_VIRADA.consulta)}, true)`,
        );
        return (await emDia(tx, hoje)).falta;
      });
    } catch (erro) {
      // 57014: a consulta passou do prazo.
      if ((erro as { code?: string }).code !== "57014") throw erro;
      throw new RegraDeNegocio(EMPRESA_OCUPADA);
    }
  }
}

type NaLista = {
  id: string;
  codigo: string;
  edificacaoId: string;
  localId: string;
  referencia: string;
  /** "Pó ABC, 6 kg". */
  descricao: string;
  manutencao: boolean;
  estado: Estado;
};

/** A lista de uma ronda, só com o que a pessoa vê. */
async function listaVisivel(tx: Transacao, r: Ronda, vejo: Set<string>) {
  const estados = await estadosNaRonda(tx, r.id);
  const todos = await equipamentosDaRonda(tx, r);
  const itens: NaLista[] = todos
    .filter(({ q }) => vejo.has(q.edificacaoId))
    .map(({ q }) => ({
      id: q.id,
      codigo: q.codigo,
      edificacaoId: q.edificacaoId,
      localId: q.localId,
      referencia: q.referencia ?? "",
      descricao: descrever(q.tipo, q.atributos),
      // Em manutenção não conta como pendente, com ou sem justificativa antiga.
      manutencao:
        q.situacao === "manutencao" &&
        !resolvido(estados.estados.get(q.id) ?? "pendente"),
      estado: estados.estados.get(q.id) ?? "pendente",
    }));
  return { itens, ...estados };
}

function contar(itens: { manutencao: boolean; estado: Estado }[]) {
  const validos = itens.filter((i) => !i.manutencao);
  return {
    total: validos.length,
    resolvidos: validos.filter((i) => resolvido(i.estado)).length,
    comProblema: validos.filter((i) => i.estado === "nao_conforme").length,
    esperando: validos.filter((i) => i.estado === "esperando").length,
    manutencao: itens.length - validos.length,
  };
}

/** A lista guardada de um mês que fechou. */
function fechada(tx: Transacao, rondaId: string, vejo: Set<string>) {
  return tx
    .select()
    .from(rondaItemFechado)
    .where(eq(rondaItemFechado.rondaId, rondaId))
    .then((linhas) => linhas.filter((l) => vejo.has(l.edificacaoId)));
}

/**
 * Quantas destas rondas, abertas, têm algo faltando no que a pessoa vê: a
 * conta `total > resolvidos` da tela, numa consulta só, para o custo não
 * crescer com o número de rondas (é o sino, em toda página).
 *
 * Falta é equipamento EM USO (o em manutenção ou está resolvido ou não conta)
 * sem inspeção válida e cuja última justificativa não foi aceita: a regra de
 * `estadosNaRonda` e `contar`. Há um teste que compara as duas.
 */
export async function contarRondasComFalta(
  tx: Transacao,
  ator: Ator,
  rondas: Ronda[],
): Promise<number> {
  if (rondas.length === 0) return 0;
  const ids = rondas.map((r) => r.id);
  // Com a estatística velha, o cruzamento virava um laço aninhado de segundos.
  // Pelo mesmo motivo a última justificativa é uma junção, e não uma
  // subconsulta repetida a cada equipamento.
  const [{ n }] = await semLacoAninhado(tx, () => {
    const ultima = tx
      .selectDistinctOn([justificativa.rondaId, justificativa.equipamentoId], {
        rondaId: justificativa.rondaId,
        equipamentoId: justificativa.equipamentoId,
        situacao: justificativa.situacao,
      })
      .from(justificativa)
      .where(inArray(justificativa.rondaId, ids))
      .orderBy(
        justificativa.rondaId,
        justificativa.equipamentoId,
        desc(justificativa.criadoEm),
      )
      .as("ultima");
    return tx
      .select({ n: sql<number>`count(distinct ${ronda.id})::int` })
      .from(ronda)
      .innerJoin(edificacao, eq(edificacao.unidadeId, ronda.unidadeId))
      .innerJoin(
        equipamento,
        and(
          eq(equipamento.edificacaoId, edificacao.id),
          sql`${equipamento.tipo} = ${ronda.tipo}`,
        ),
      )
      .leftJoin(
        ultima,
        and(
          eq(ultima.rondaId, ronda.id),
          eq(ultima.equipamentoId, equipamento.id),
        ),
      )
      .where(
        and(
          inArray(ronda.id, ids),
          eq(equipamento.situacao, "em_uso"),
          sql`(${ronda.edificacaoIds} is null
            or ${ronda.edificacaoIds} ? ${equipamento.edificacaoId}::text)`,
          noAlcance(ator, VER),
          // Só as inspeções destas rondas: sem o corte, a junção lia o
          // histórico inteiro da empresa, que cresce a cada mês.
          notExists(
            tx
              .select({ um: sql`1` })
              .from(inspecao)
              .where(
                and(
                  inArray(inspecao.rondaId, ids),
                  eq(inspecao.rondaId, ronda.id),
                  eq(inspecao.equipamentoId, equipamento.id),
                  isNull(inspecao.substituidaPor),
                ),
              ),
          ),
          sql`${ultima.situacao} is distinct from 'aceita'`,
        ),
      );
  });
  return n;
}

/**
 * Onde a pessoa inspeciona e responde, lido uma vez por pedido: a tela pergunta
 * a cada 10 segundos, e perguntar prédio a prédio pesava.
 */
async function ondeAge(tx: Transacao, ator: Ator) {
  return {
    faz: await alcancadas(tx, ator, INSPECIONAR),
    responde: await alcancadas(tx, ator, "rondas.aceitar_justificativa"),
  };
}

type Onde = Awaited<ReturnType<typeof ondeAge>>;

/** O que o cartão diz da pessoa: onde é dela e o que espera resposta. */
async function meuNaRonda(
  tx: Transacao,
  ator: Ator,
  r: Ronda,
  itens: NaLista[],
  onde: Onde,
) {
  const meus = (
    await tx
      .select()
      .from(rondaPavimento)
      .where(eq(rondaPavimento.rondaId, r.id))
  ).filter(
    (p) => p.membroIds.includes(ator.membroId) && onde.faz.has(p.edificacaoId),
  );
  const { locais } = await arvore(
    tx,
    meus.map((p) => p.edificacaoId),
  );
  const comItens = new Set(
    itens
      .filter((i) => !i.manutencao)
      .map((i) => locais.get(i.localId)?.pavimentoId),
  );
  return {
    seus: meus
      // Só pavimento que tem o que inspecionar nesta ronda.
      .filter((p) => comItens.has(p.pavimentoId))
      .map((p) => locais.get(p.pavimentoId))
      .filter((l) => l !== undefined)
      .sort((a, b) => a.ordem - b.ordem)
      .map((l) => l.pavimento),
    possoInspecionar: itens.some((i) => onde.faz.has(i.edificacaoId)),
    justificativasEsperando: itens.filter(
      (i) => i.estado === "esperando" && onde.responde.has(i.edificacaoId),
    ).length,
  };
}

async function resumoDaRonda(
  tx: Transacao,
  ator: Ator,
  r: Ronda,
  vejo: Set<string>,
  onde: Onde,
  hoje: string,
) {
  const itens = r.fechadaEm ? [] : (await listaVisivel(tx, r, vejo)).itens;
  const contagem = r.fechadaEm
    ? contar(
        (await fechada(tx, r.id, vejo)).map((l) => ({
          manutencao: false,
          estado: l.resultado,
        })),
      )
    : contar(itens);
  if (contagem.total + contagem.manutencao === 0) return null;
  const meu = rondaAberta(r, hoje)
    ? await meuNaRonda(tx, ator, r, itens, onde)
    : { seus: [], possoInspecionar: false, justificativasEsperando: 0 };
  return {
    id: r.id,
    tipo: r.tipo,
    mes: r.mes,
    unidadeId: r.unidadeId,
    fazerAte: r.fazerAte,
    aberta: rondaAberta(r, hoje),
    ...situacaoDaRonda(r, contagem, hoje),
    ...contagem,
    ...meu,
  };
}

export async function listarRondas(
  ator: Ator,
  { mes, unidadeId }: { mes?: string; unidadeId?: string } = {},
) {
  exigirEmAlgumLugar(ator, VER);
  await porEmDia(ator);
  const hoje = hojeDasRondas();
  const qual = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : mesDe(hoje);
  return comContexto(contextoDe(ator), async (tx) => {
    const vejo = await alcancadas(tx, ator, VER);
    const linhas = await tx
      .select()
      .from(ronda)
      .where(
        and(
          eq(ronda.mes, qual),
          ehId(unidadeId) ? eq(ronda.unidadeId, unidadeId) : undefined,
        ),
      )
      .orderBy(ronda.tipo);
    const nomes = new Map(
      (await tx.select().from(unidade)).map((u) => [u.id, u.nome]),
    );
    const onde = await ondeAge(tx, ator);
    const rondas = [];
    for (const r of linhas) {
      const resumo = await resumoDaRonda(tx, ator, r, vejo, onde, hoje);
      if (resumo) rondas.push({ ...resumo, unidade: nomes.get(r.unidadeId) });
    }
    return {
      mes: qual,
      rondas,
      justificativasEsperando: rondas.reduce(
        (soma, r) => soma + r.justificativasEsperando,
        0,
      ),
    };
  });
}

// A lista mora em regras.ts (sem banco); daqui sai para quem já a importava.
export { FILTROS_DA_RONDA };

/**
 * Uma ronda: os pavimentos com o progresso e quem faz cada um, e uma página de
 * equipamentos. Null: não existe para a pessoa.
 */
export async function telaDaRonda(
  ator: Ator,
  rondaId: string,
  {
    filtro = "falta",
    meus = false,
    pavimentoId,
    pagina = 0,
  }: {
    filtro?: string;
    meus?: boolean;
    /** Um pavimento só; vale mais que `meus`. */
    pavimentoId?: string;
    pagina?: number;
  } = {},
) {
  if (!ehId(rondaId) || !pode(ator, VER)) return null;
  await porEmDia(ator);
  const hoje = hojeDasRondas();
  return comContexto(contextoDe(ator), async (tx) => {
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    if (!r) return null;
    const vejo = await alcancadas(tx, ator, VER);
    const onde = await ondeAge(tx, ator);
    const resumo = await resumoDaRonda(tx, ator, r, vejo, onde, hoje);
    if (!resumo) return null;
    const [daRonda] = await tx
      .select({ nome: unidade.nome })
      .from(unidade)
      .where(eq(unidade.id, r.unidadeId));
    if (r.fechadaEm) {
      const linhas = (await fechada(tx, r.id, vejo)).sort((a, b) =>
        a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
      );
      const desde = lerPagina(pagina) * POR_PAGINA;
      return {
        ...resumo,
        unidade: daRonda?.nome,
        fechada: linhas.slice(desde, desde + POR_PAGINA),
        temMais: linhas.length > desde + POR_PAGINA,
      };
    }
    const { itens, justificativas, inspecoes } = await listaVisivel(
      tx,
      r,
      vejo,
    );
    const { locais, predios } = await arvore(
      tx,
      itens.map((i) => i.edificacaoId),
    );
    const donos = new Map(
      (
        await tx
          .select()
          .from(rondaPavimento)
          .where(eq(rondaPavimento.rondaId, r.id))
      ).map((l) => [l.pavimentoId, l]),
    );
    const usuarioDe = new Map(
      (
        await tx
          .select({ id: membro.id, usuario: membro.usuarioId })
          .from(membro)
      ).map((m) => [m.id, m.usuario]),
    );
    const validas = new Map(
      inspecoes
        .filter((i) => !i.substituidaPor)
        .map((i) => [i.equipamentoId, i]),
    );
    const nomes = await nomesDosUsuarios(tx, [
      ...[...donos.values()]
        .flatMap((d) => d.membroIds)
        .map((id) => usuarioDe.get(id) ?? ""),
      ...[...validas.values()].map((i) => i.atorUsuarioId),
    ]);
    // Um prédio tem muitos pavimentos: a permissão se pergunta uma vez.
    const podemNo = await quemPodeNos(
      tx,
      ator,
      INSPECIONAR,
      itens.map((i) => i.edificacaoId),
    );
    const vejoNomes = await alcancadas(tx, ator, "brigada.ver");
    const porPredio = new Map(
      [...podemNo].map(([id, podem]) => [
        id,
        { podem, veNomes: vejoNomes.has(id) },
      ]),
    );
    const doPavimento = (i: NaLista) =>
      locais.get(i.localId)?.pavimentoId ?? "";
    const grupos = [...Map.groupBy(itens, doPavimento)].map(([id, lista]) => {
      const predio = lista[0].edificacaoId;
      const aqui = porPredio.get(predio);
      // Quem perdeu o acesso não aparece como dono.
      const membros = (donos.get(id)?.membroIds ?? []).filter((m) =>
        aqui?.podem.has(m),
      );
      return {
        pavimentoId: id,
        pavimento: locais.get(id)?.pavimento ?? "",
        edificacao: predios.get(predio)?.nome ?? "",
        ordem: locais.get(id)?.ordem ?? 0,
        meu: membros.includes(ator.membroId),
        livre: membros.length === 0,
        definido: donos.get(id)?.definido ?? false,
        pessoas: aqui?.veNomes
          ? membros.map((m) => nomes.get(usuarioDe.get(m) ?? "") ?? "")
          : [],
        possoInspecionar: Boolean(aqui?.podem.has(ator.membroId)),
        ...contar(lista),
      };
    });
    // Os seus, depois os livres, depois os dos outros; cada bloco na ordem da
    // estrutura.
    grupos.sort(
      (a, b) =>
        Number(b.meu) - Number(a.meu) ||
        Number(b.livre) - Number(a.livre) ||
        a.ordem - b.ordem,
    );
    const posicao = new Map(grupos.map((g, n) => [g.pavimentoId, n]));
    const meusPavimentos = new Set(
      grupos.filter((g) => g.meu).map((g) => g.pavimentoId),
    );
    // Sem pavimento nenhum, "os meus" seria uma lista vazia: vão todos, numa
    // chamada só.
    const meusVazio = meus && !pavimentoId && meusPavimentos.size === 0;
    const soOsMeus = meus && !meusVazio;
    const aVista = itens
      .filter((i) => {
        if (pavimentoId) return doPavimento(i) === pavimentoId;
        return !soOsMeus || meusPavimentos.has(doPavimento(i));
      })
      .sort(
        (a, b) =>
          (posicao.get(doPavimento(a)) ?? 0) -
            (posicao.get(doPavimento(b)) ?? 0) ||
          (locais.get(a.localId)?.ordem ?? 0) -
            (locais.get(b.localId)?.ordem ?? 0) ||
          a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
      );
    const noFiltro = (i: NaLista, qual: string) => {
      // A aba "Tudo": o que está em manutenção aparece junto.
      if (qual === "tudo") return true;
      if (qual === "manutencao") return i.manutencao;
      if (i.manutencao) return false;
      if (qual === "feitos") return resolvido(i.estado);
      if (qual === "sem_acesso") {
        return i.estado === "sem_acesso" || i.estado === "esperando";
      }
      if (qual === "com_problema") return i.estado === "nao_conforme";
      return !resolvido(i.estado);
    };
    const escolhidos = aVista.filter((i) => noFiltro(i, filtro));
    // Quantos cada aba tem, no pavimento escolhido. Sai da lista que já está
    // na mão: nenhuma leitura a mais. As abas se cruzam, como sempre: "feitos"
    // inclui o que tem problema e o sem acesso aceito, e quem espera resposta
    // está em "falta" e em "sem acesso". Por isso as cinco não somam o total.
    const contagens = Object.fromEntries(
      FILTROS_DA_RONDA.map((f) => [
        f,
        aVista.filter((i) => noFiltro(i, f)).length,
      ]),
    ) as Record<FiltroDaRonda, number>;
    const desde = lerPagina(pagina) * POR_PAGINA;
    const daPagina = escolhidos.slice(desde, desde + POR_PAGINA);
    const marcas = await marcasDe(
      tx,
      r,
      daPagina.map((i) => i.id),
      hoje,
    );
    const caminho = (i: NaLista) => [
      predios.get(i.edificacaoId)?.nome ?? "",
      ...(locais.get(i.localId)?.caminho ?? []),
    ];
    // O primeiro que falta, para o botão preso no pé da tela.
    const proximo = aVista.find(
      (i) => !i.manutencao && i.estado === "pendente",
    );
    return {
      ...resumo,
      unidade: daRonda?.nome,
      meusVazio,
      grupos,
      /** Quantos equipamentos cada aba tem, no pavimento escolhido. */
      contagens,
      proximo: proximo
        ? {
            id: proximo.id,
            codigo: proximo.codigo,
            referencia: proximo.referencia,
            caminho: caminho(proximo),
          }
        : null,
      itens: daPagina.map((i) => {
        const feita = validas.get(i.id);
        return {
          ...i,
          pavimentoId: doPavimento(i),
          caminho: caminho(i),
          inspecao: feita
            ? {
                id: feita.id,
                em: feita.salvaEm,
                // Veio da fila do aparelho (sem sinal). Com `feitaEm`, é
                // quando foi feita; `em` continua a hora da chegada.
                daFila: feita.origem === "fila",
                feitaEm: feita.feitaEm,
                naoConformes: feita.naoConformes,
                autor: porPredio.get(i.edificacaoId)?.veNomes
                  ? nomes.get(feita.atorUsuarioId)
                  : undefined,
              }
            : null,
          // O recado da última recusa, para quem vai tentar de novo.
          recado:
            i.estado === "pendente"
              ? justificativas.findLast((j) => j.equipamentoId === i.id)?.recado
              : undefined,
          ...marcas.get(i.id),
        };
      }),
      temMais: escolhidos.length > desde + POR_PAGINA,
    };
  });
}

/** Os avisos ao lado de cada equipamento. */
async function marcasDe(tx: Transacao, r: Ronda, ids: string[], hoje: string) {
  type Marca = {
    prazoVencido: string[];
    naoConformidades: number;
    naoFoiInspecionadoEm?: string;
  };
  const marcas = new Map<string, Marca>(
    ids.map((id) => [id, { prazoVencido: [], naoConformidades: 0 }]),
  );
  if (ids.length === 0) return marcas;
  const vencidos = await tx
    .select()
    .from(prazo)
    .where(
      and(
        inArray(prazo.equipamentoId, ids),
        eq(prazo.ativo, true),
        lt(prazo.venceEm, hoje),
      ),
    );
  for (const p of vencidos) {
    marcas.get(p.equipamentoId)?.prazoVencido.push(p.tipo);
  }
  const abertas = await tx
    .select({
      id: naoConformidade.equipamentoId,
      total: sql<number>`count(*)::int`,
    })
    .from(naoConformidade)
    .where(
      and(
        inArray(naoConformidade.equipamentoId, ids),
        ne(naoConformidade.situacao, "concluida"),
      ),
    )
    .groupBy(naoConformidade.equipamentoId);
  for (const a of abertas) {
    const marca = marcas.get(a.id);
    if (marca) marca.naoConformidades = a.total;
  }
  const [anterior] = await tx
    .select()
    .from(ronda)
    .where(
      and(
        eq(ronda.unidadeId, r.unidadeId),
        eq(ronda.tipo, r.tipo),
        lt(ronda.mes, r.mes),
      ),
    )
    .orderBy(desc(ronda.mes))
    .limit(1);
  if (anterior) {
    const faltaram = await tx
      .select({ id: rondaItemFechado.equipamentoId })
      .from(rondaItemFechado)
      .where(
        and(
          eq(rondaItemFechado.rondaId, anterior.id),
          eq(rondaItemFechado.resultado, "pendente"),
          inArray(rondaItemFechado.equipamentoId, ids),
        ),
      );
    for (const f of faltaram) {
      const marca = marcas.get(f.id);
      if (marca) marca.naoFoiInspecionadoEm = anterior.mes;
    }
  }
  return marcas;
}

/** Só os números, para a tela perguntar a cada 10 segundos. */
export async function progressoDaRonda(ator: Ator, rondaId: string) {
  if (!ehId(rondaId) || !pode(ator, VER)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    if (!r) return null;
    const vejo = await alcancadas(tx, ator, VER);
    const onde = await ondeAge(tx, ator);
    return resumoDaRonda(tx, ator, r, vejo, onde, hojeDasRondas());
  });
}

/** O que a tela de inspeção precisa de uma vez, para não perguntar de novo. */
export async function telaDeInspecao(
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
) {
  if (!ehId(rondaId) || !ehId(equipamentoId)) return null;
  if (!pode(ator, INSPECIONAR)) return null;
  // Sem a fila da empresa: criar a primeira versão do checklist não a pede.
  return comContexto(contextoDe(ator), async (tx) => {
    const [q] = await tx
      .select()
      .from(equipamento)
      .where(eq(equipamento.id, equipamentoId));
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    if (!q || !r || !(await podeNa(tx, ator, INSPECIONAR, q.edificacaoId))) {
      return null;
    }
    const lista = await vigente(tx, ator, lerTipo(q.tipo));
    const prazos = await tx
      .select()
      .from(prazo)
      .where(and(eq(prazo.equipamentoId, q.id), eq(prazo.ativo, true)));
    const [feita] = await tx
      .select({
        id: inspecao.id,
        salvaEm: inspecao.salvaEm,
        feitaEm: inspecao.feitaEm,
        daFila: sql<boolean>`${inspecao.origem} = 'fila'`,
      })
      .from(inspecao)
      .where(
        and(
          eq(inspecao.rondaId, r.id),
          eq(inspecao.equipamentoId, q.id),
          isNull(inspecao.substituidaPor),
        ),
      );
    const abertas = await tx
      .select({
        id: naoConformidade.id,
        itemId: naoConformidade.itemId,
        numero: naoConformidade.numero,
      })
      .from(naoConformidade)
      .where(
        and(
          eq(naoConformidade.equipamentoId, q.id),
          ne(naoConformidade.situacao, "concluida"),
        ),
      );
    const [aceita] = await tx
      .select({ id: justificativa.id })
      .from(justificativa)
      .where(
        and(
          eq(justificativa.rondaId, r.id),
          eq(justificativa.equipamentoId, q.id),
          eq(justificativa.situacao, "aceita"),
        ),
      )
      .limit(1);
    const hoje = hojeDasRondas();
    const alcance = await alcanceDaEdificacao(ator, q.edificacaoId, tx);
    const marca = (await marcasDe(tx, r, [q.id], hoje)).get(q.id);
    return {
      equipamento: {
        id: q.id,
        codigo: q.codigo,
        tipo: q.tipo,
        referencia: q.referencia ?? "",
        descricao: descrever(q.tipo, q.atributos),
        atributos: q.atributos,
        /** Vai de volta no salvar. */
        versao: q.versao,
        endereco: (await enderecos(tx, [q.localId])).get(q.localId),
      },
      rondaAberta: rondaAberta(r, hoje),
      naRonda: Boolean(alcance?.unidadeId && naRonda(r, q, alcance.unidadeId)),
      prazos: prazos.map((p) => ({
        tipo: p.tipo,
        venceEm: p.venceEm,
        vencido: p.venceEm !== null && p.venceEm < hoje,
      })),
      naoFoiInspecionadoEm: marca?.naoFoiInspecionadoEm,
      checklistVersao: lista.versao,
      itens: itensQueValem(lista.itens, q.atributos).map((i) => ({
        ...i,
        venceEm: i.prazo
          ? (prazos.find((p) => p.tipo === i.prazo)?.venceEm ?? null)
          : undefined,
      })),
      jaInspecionado: feita ?? null,
      /** A tela apaga o rascunho: a falta de acesso valeu pela inspeção. */
      justificativaAceita: Boolean(aceita),
      abertas,
      podeAbrirNc: await podeNa(
        tx,
        ator,
        "nao_conformidades.abrir",
        q.edificacaoId,
      ),
    };
  });
}

/**
 * A ronda aberta em que o equipamento está, para oferecer "salvar na do mês
 * novo" a quem tentou salvar na que fechou.
 */
export async function rondaAbertaDe(ator: Ator, equipamentoId: string) {
  if (!ehId(equipamentoId) || !pode(ator, INSPECIONAR)) return null;
  await porEmDia(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    const [q] = await tx
      .select()
      .from(equipamento)
      .where(eq(equipamento.id, equipamentoId));
    const alcance = q && (await alcanceDaEdificacao(ator, q.edificacaoId, tx));
    if (!alcance?.unidadeId || !pode(ator, INSPECIONAR, alcance)) return null;
    const [r] = await tx
      .select()
      .from(ronda)
      .where(
        and(
          eq(ronda.mes, mesDe(hojeDasRondas())),
          eq(ronda.tipo, q.tipo),
          eq(ronda.unidadeId, alcance.unidadeId),
        ),
      );
    return r && naRonda(r, q, alcance.unidadeId)
      ? { id: r.id, mes: r.mes }
      : null;
  });
}

/** As programações das unidades que a pessoa alcança. */
export async function programacoes(ator: Ator) {
  if (!pode(ator, VER) && !pode(ator, "rondas.planejar")) return [];
  return comContexto(contextoDe(ator), async (tx) => {
    const linhas = await tx
      .select({ p: programacao, unidade: unidade.nome })
      .from(programacao)
      .innerJoin(unidade, eq(unidade.id, programacao.unidadeId))
      .where(isNull(programacao.paradaEm))
      .orderBy(unidade.nome, programacao.tipo);
    const mes = mesDe(hojeDasRondas());
    return linhas
      .filter(({ p }) => p.repeticao !== 0 || p.mesInicial >= mes)
      .filter(({ p }) =>
        [
          ...concessoesPara(ator, VER),
          ...concessoesPara(ator, "rondas.planejar"),
        ].some((c) => !c.unidadeId || c.unidadeId === p.unidadeId),
      )
      .map(({ p, unidade }) => ({
        ...p,
        unidade,
        possoMudar: pode(ator, "rondas.planejar", { unidadeId: p.unidadeId }),
      }));
  });
}

/** "Esperam você": justificativas sem resposta e falhas sem destino. */
export async function esperandoVoce(ator: Ator, rondaId: string) {
  const vazio = { justificativas: [], falhas: [] };
  if (!ehId(rondaId)) return vazio;
  return comContexto(contextoDe(ator), async (tx) => {
    // O alcance entra na busca: cortar em 50 antes deixaria de fora o que é
    // da pessoa.
    const respondo = [
      ...(await alcancadas(tx, ator, "rondas.aceitar_justificativa")),
    ];
    const abro = [...(await alcancadas(tx, ator, "nao_conformidades.abrir"))];
    const justificativas = [];
    const pendentes = await semLacoAninhado(tx, () =>
      tx
        .select({ j: justificativa, codigo: equipamento.codigo })
        .from(justificativa)
        .innerJoin(equipamento, eq(equipamento.id, justificativa.equipamentoId))
        .where(
          and(
            eq(justificativa.rondaId, rondaId),
            eq(justificativa.situacao, "pendente"),
            inArray(justificativa.edificacaoId, respondo),
            sql`not exists (select 1 from inspecao i
                where i.ronda_id = ${justificativa.rondaId}
                  and i.equipamento_id = ${justificativa.equipamentoId}
                  and i.substituida_por is null)`,
          ),
        )
        .orderBy(justificativa.criadoEm, justificativa.id)
        .limit(POR_PAGINA),
    );
    for (const { j, codigo } of pendentes) {
      const alcance = await alcanceDaEdificacao(ator, j.edificacaoId, tx);
      if (!alcance) continue;
      const fotos = await tx
        .select({ id: foto.id })
        .from(foto)
        .where(eq(foto.justificativaId, j.id));
      const autor = pode(ator, "brigada.ver", alcance)
        ? (await nomesDosUsuarios(tx, [j.porUsuarioId])).get(j.porUsuarioId)
        : undefined;
      justificativas.push({
        id: j.id,
        equipamentoId: j.equipamentoId,
        codigo,
        motivo: j.motivo,
        observacao: j.observacao,
        em: j.criadoEm,
        autor,
        fotos: fotos.map((f) => f.id),
      });
    }

    const falhas: {
      inspecaoId: string;
      itemId: string;
      codigo: string;
      problema: string;
      observacao?: string;
      fotos: string[];
    }[] = [];
    const comFalha = await semLacoAninhado(tx, () =>
      tx
        .select({
          i: inspecao,
          codigo: equipamento.codigo,
          tipo: equipamento.tipo,
        })
        .from(inspecao)
        .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
        .where(
          and(
            eq(inspecao.rondaId, rondaId),
            isNull(inspecao.substituidaPor),
            sql`${inspecao.naoConformes} > 0`,
            inArray(inspecao.edificacaoId, abro),
          ),
        )
        .orderBy(inspecao.salvaEm, inspecao.id),
    );
    if (comFalha.length === 0) return { justificativas, falhas };
    const dispensadas = new Set(
      (
        await tx
          .select()
          .from(falhaDispensada)
          .where(
            inArray(
              falhaDispensada.inspecaoId,
              comFalha.map((c) => c.i.id),
            ),
          )
      ).map((d) => `${d.inspecaoId}:${d.itemId}`),
    );
    const ncs = await tx
      .select()
      .from(naoConformidade)
      .where(
        inArray(
          naoConformidade.equipamentoId,
          comFalha.map((c) => c.i.equipamentoId),
        ),
      );
    const versoes = await tx.select().from(checklist);
    for (const { i, codigo, tipo } of comFalha) {
      if (falhas.length >= POR_PAGINA) break;
      const itens = versoes.find(
        (v) => v.tipo === tipo && v.versao === i.checklistVersao,
      )?.itens;
      for (const r of i.respostas) {
        const item = itens?.find((x) => x.id === r.itemId);
        if (r.resposta !== "nao_conforme" || !item || item.critico) continue;
        // Aberta, ou concluída depois desta inspeção: a falha já foi tratada.
        const tratada = ncs.some(
          (n) =>
            n.equipamentoId === i.equipamentoId &&
            n.itemId === r.itemId &&
            (n.concluidaEm === null || n.concluidaEm >= i.salvaEm),
        );
        if (tratada) continue;
        if (dispensadas.has(`${i.id}:${r.itemId}`)) continue;
        falhas.push({
          inspecaoId: i.id,
          itemId: r.itemId,
          codigo,
          problema: item.problema,
          observacao: r.observacao,
          fotos: r.fotoIds ?? [],
        });
      }
    }
    return { justificativas, falhas };
  });
}

export async function listarNaoConformidades(
  ator: Ator,
  {
    situacao,
    gravidade,
    tipo,
    unidadeId,
    edificacaoId,
    responsavelId,
    busca,
    minhas = false,
    vencidas = false,
    semResponsavel = false,
    porSituacao = false,
    pagina = 0,
  }: {
    /** Sem nada: abertas e em atendimento. */
    situacao?: string;
    gravidade?: string;
    tipo?: string;
    unidadeId?: string;
    edificacaoId?: string;
    responsavelId?: string;
    /** Número, código ou problema. */
    busca?: string;
    minhas?: boolean;
    vencidas?: boolean;
    semResponsavel?: boolean;
    /**
     * Para a lista agrupada: aberta, em atendimento, concluída. Nas duas
     * primeiras: vencidas (a mais atrasada primeiro), grave sem prazo, com prazo
     * de hoje em diante e, por fim, média e baixa sem prazo. Nas concluídas, a
     * mais recente primeiro.
     */
    porSituacao?: boolean;
    pagina?: number;
  } = {},
) {
  exigirEmAlgumLugar(ator, NC_VER);
  const hoje = hojeEmBrasilia();
  return comContexto(contextoDe(ator), async (tx) => {
    const qualSituacao = SITUACOES_DA_NC.find((s) => s === situacao);
    const qualGravidade = GRAVIDADES.find((g) => g === gravidade);
    const qualTipo = TIPOS.find((t) => t === tipo);
    const desde = lerPagina(pagina) * POR_PAGINA;
    // Sem caractere de controle: o Postgres recusa o nulo com erro.
    const procurado = (typeof busca === "string" ? busca : "")
      .replace(/\p{Cc}/gu, "")
      .trim()
      .slice(0, 80);
    const contem = `%${procurado.replace(/[\\%_]/g, "\\$&")}%`;
    const numero = /^\d{1,9}$/.test(procurado) ? Number(procurado) : null;
    const abertas = ne(naoConformidade.situacao, "concluida");
    // Onde a pessoa vê nomes: decide o nome de cada linha e o filtro por
    // responsável, pelo mesmo conjunto.
    const vejoNomes = await alcancadas(tx, ator, "brigada.ver");
    // Tudo menos a situação: é sobre isto que as abas contam, para o número
    // de cada aba não depender de qual está aberta.
    const semSituacao = and(
      noAlcance(ator, NC_VER),
      qualGravidade ? eq(naoConformidade.gravidade, qualGravidade) : undefined,
      qualTipo ? eq(equipamento.tipo, qualTipo) : undefined,
      ehId(unidadeId) ? eq(edificacao.unidadeId, unidadeId) : undefined,
      ehId(edificacaoId)
        ? eq(equipamento.edificacaoId, edificacaoId)
        : undefined,
      // Filtrar por outra pessoa só onde se vê nomes: senão a lista diria de
      // quem é a não-conformidade num prédio em que o nome não aparece.
      ehId(responsavelId)
        ? and(
            eq(naoConformidade.responsavelId, responsavelId),
            responsavelId.toLowerCase() === ator.membroId
              ? undefined
              : inArray(equipamento.edificacaoId, [...vejoNomes]),
          )
        : undefined,
      minhas ? eq(naoConformidade.responsavelId, ator.membroId) : undefined,
      vencidas ? lt(naoConformidade.prazo, hoje) : undefined,
      semResponsavel ? isNull(naoConformidade.responsavelId) : undefined,
      procurado
        ? or(
            ilike(equipamento.codigo, contem),
            ilike(naoConformidade.titulo, contem),
            numero === null ? undefined : eq(naoConformidade.numero, numero),
          )
        : undefined,
    );
    const filtros = and(
      semSituacao,
      qualSituacao ? eq(naoConformidade.situacao, qualSituacao) : abertas,
    );
    const comJuncoes = () =>
      tx
        .select({
          n: naoConformidade,
          codigo: equipamento.codigo,
          tipo: equipamento.tipo,
          localId: equipamento.localId,
          edificacaoId: equipamento.edificacaoId,
          unidadeId: edificacao.unidadeId,
        })
        .from(naoConformidade)
        .innerJoin(
          equipamento,
          eq(equipamento.id, naoConformidade.equipamentoId),
        )
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .$dynamic();
    const piorGravidade = sql`case ${naoConformidade.gravidade} when 'alta' then 0 when 'media' then 1 else 2 end`;
    const prazoMaisPerto = sql`${naoConformidade.prazo} asc nulls last`;
    // Sem data ninguém é cobrado: a grave sem prazo só perde para a vencida.
    // "Hoje" é o mesmo da marca de atrasada de cada linha.
    const faixaDoPrazo = sql`case
      when ${naoConformidade.situacao} = 'concluida'
        or ${naoConformidade.prazo} < ${hoje} then 0
      when ${naoConformidade.prazo} is not null then 2
      when ${naoConformidade.gravidade} = 'alta' then 1
      else 3 end`;
    const linhas = await semLacoAninhado(tx, () =>
      comJuncoes()
        .where(filtros)
        .orderBy(
          ...(porSituacao === true
            ? [
                sql`case ${naoConformidade.situacao} when 'aberta' then 0 when 'em_atendimento' then 1 else 2 end`,
                // Vazia nas que não foram concluídas: não mexe na ordem delas.
                sql`${naoConformidade.concluidaEm} desc nulls last`,
                faixaDoPrazo,
                prazoMaisPerto,
                piorGravidade,
              ]
            : // Atrasadas primeiro, depois a gravidade e o prazo mais perto.
              [
                sql`(${naoConformidade.situacao} <> 'concluida'
                   and ${naoConformidade.prazo} < ${hoje}) desc nulls last`,
                piorGravidade,
                prazoMaisPerto,
              ]),
          naoConformidade.numero,
        )
        .limit(POR_PAGINA + 1)
        .offset(desde),
    );

    // Os números do alto e dos atalhos: tudo o que está aberto no alcance.
    // Os de `grupos` são os do filtro aplicado, e somam o total dele.
    const aberta = (e: SQL) =>
      sql<number>`count(*) filter (where ${abertas} and ${e})::int`;
    const doFiltro = (s: (typeof SITUACOES_DA_NC)[number]) =>
      sql<number>`count(*) filter (where ${filtros} and ${naoConformidade.situacao} = ${s})::int`;
    // Vê tudo e não filtrou nada: `semSituacao` é vazio, e sem o `true` o SQL
    // sairia como "where and ...".
    const daAba = (s: (typeof SITUACOES_DA_NC)[number]) =>
      sql<number>`count(*) filter (where ${semSituacao ?? sql`true`} and ${naoConformidade.situacao} = ${s})::int`;
    const [contado] = await semLacoAninhado(tx, () =>
      tx
        .select({
          abertas: sql<number>`count(*) filter (where ${naoConformidade.situacao} = 'aberta')::int`,
          emAtendimento: sql<number>`count(*) filter (where ${naoConformidade.situacao} = 'em_atendimento')::int`,
          vencidas: aberta(sql`${naoConformidade.prazo} < ${hoje}`),
          semResponsavel: aberta(sql`${naoConformidade.responsavelId} is null`),
          comigo: aberta(
            sql`${naoConformidade.responsavelId} = ${ator.membroId}`,
          ),
          concluidas: sql<number>`count(*) filter (where ${naoConformidade.situacao} = 'concluida')::int`,
          filtroAberta: doFiltro("aberta"),
          filtroEmAtendimento: doFiltro("em_atendimento"),
          filtroConcluida: doFiltro("concluida"),
          abaAberta: daAba("aberta"),
          abaEmAtendimento: daAba("em_atendimento"),
          abaConcluida: daAba("concluida"),
        })
        .from(naoConformidade)
        .innerJoin(
          equipamento,
          eq(equipamento.id, naoConformidade.equipamentoId),
        )
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .where(noAlcance(ator, NC_VER)),
    );
    const {
      filtroAberta,
      filtroEmAtendimento,
      filtroConcluida,
      abaAberta,
      abaEmAtendimento,
      abaConcluida,
      ...numeros
    } = contado;
    const grupos = {
      aberta: filtroAberta,
      em_atendimento: filtroEmAtendimento,
      concluida: filtroConcluida,
    };

    // Para os filtros: as combinações que existem entre as que a pessoa vê.
    const vistas = await semLacoAninhado(tx, () =>
      tx
        .selectDistinct({
          responsavelId: naoConformidade.responsavelId,
          edificacaoId: equipamento.edificacaoId,
          unidadeId: edificacao.unidadeId,
        })
        .from(naoConformidade)
        .innerJoin(
          equipamento,
          eq(equipamento.id, naoConformidade.equipamentoId),
        )
        .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
        .where(noAlcance(ator, NC_VER)),
    );
    const usuarioDe = new Map(
      (
        await tx
          .select({ id: membro.id, usuario: membro.usuarioId })
          .from(membro)
      ).map((m) => [m.id, m.usuario]),
    );
    const nomes = await nomesDosUsuarios(
      tx,
      vistas
        .map((v) => usuarioDe.get(v.responsavelId ?? ""))
        .filter((u): u is string => Boolean(u)),
    );
    const nomeDe = (v: {
      edificacaoId: string;
      responsavelId: string | null;
    }) =>
      vejoNomes.has(v.edificacaoId)
        ? nomes.get(usuarioDe.get(v.responsavelId ?? "") ?? "")
        : undefined;
    const predios = await tx.select().from(edificacao);
    const unidades = await tx.select().from(unidade);
    const temPredio = new Set(vistas.map((v) => v.edificacaoId));
    const temUnidade = new Set(vistas.map((v) => v.unidadeId));
    const responsaveis = new Map<string, string>();
    for (const v of vistas) {
      const nome = nomeDe(v);
      if (v.responsavelId && nome) responsaveis.set(v.responsavelId, nome);
    }
    const lugares = await enderecos(
      tx,
      linhas.map((l) => l.localId),
    );
    return {
      itens: linhas.slice(0, POR_PAGINA).map((linha) => {
        const { n } = linha;
        return {
          id: n.id,
          numero: n.numero,
          titulo: n.titulo,
          gravidade: n.gravidade,
          situacao: n.situacao,
          prazo: n.prazo,
          concluidaEm: n.concluidaEm,
          atrasada:
            n.situacao !== "concluida" && n.prazo !== null && n.prazo < hoje,
          equipamentoId: n.equipamentoId,
          codigo: linha.codigo,
          tipo: linha.tipo,
          responsavelId: n.responsavelId,
          temResponsavel: n.responsavelId !== null,
          responsavel: nomeDe({
            edificacaoId: linha.edificacaoId,
            responsavelId: n.responsavelId,
          }),
          endereco: lugares.get(linha.localId),
        };
      }),
      temMais: linhas.length > POR_PAGINA,
      numeros,
      grupos,
      /**
       * O número de cada aba: por situação, com todos os outros filtros (busca,
       * gravidade, tipo, lugar, responsável e os três atalhos) e SEM o corte de
       * situação. Não muda quando se troca de aba. A aba padrão (abertas e em
       * atendimento) é a soma das duas primeiras.
       */
      abas: {
        aberta: abaAberta,
        em_atendimento: abaEmAtendimento,
        concluida: abaConcluida,
      },
      /**
       * A pessoa vê nomes em algum prédio em que vê não-conformidades: a coluna
       * Responsável existe para ela, mesmo que ninguém tenha sido definido. Em
       * cada linha o nome continua saindo só onde ela vê nomes.
       */
      veNomes: predios.some(
        (p) => vejoNomes.has(p.id) && pode(ator, NC_VER, alcanceDaLinha(p)),
      ),
      /** Quantas o filtro alcança, e não só as desta página. */
      total: filtroAberta + filtroEmAtendimento + filtroConcluida,
      opcoes: {
        unidades: unidades
          .filter((u) => temUnidade.has(u.id))
          .map((u) => ({ id: u.id, nome: u.nome })),
        edificacoes: predios
          .filter((p) => temPredio.has(p.id))
          .map((p) => ({ id: p.id, nome: p.nome, unidadeId: p.unidadeId })),
        // Em ordem de nome: a do banco muda com o caminho que ele toma.
        responsaveis: [...responsaveis]
          .map(([id, nome]) => ({ id, nome }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      },
    };
  });
}

export async function fichaDaNaoConformidade(ator: Ator, id: string) {
  if (!ehId(id)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [achada] = await tx
      .select({ n: naoConformidade, q: equipamento })
      .from(naoConformidade)
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .where(eq(naoConformidade.id, id));
    if (!achada) return null;
    const { n, q } = achada;
    const alcance = await alcanceDaEdificacao(ator, q.edificacaoId, tx);
    if (!alcance || !pode(ator, NC_VER, alcance)) return null;
    const veNomes = pode(ator, "brigada.ver", alcance);
    const andamentos = await tx
      .select()
      .from(ncAndamento)
      .where(eq(ncAndamento.naoConformidadeId, id))
      .orderBy(ncAndamento.criadoEm, ncAndamento.id);
    const fotos = await tx
      .select({ id: foto.id, daGaleria: foto.daGaleria, em: foto.criadoEm })
      .from(foto)
      .where(and(isNull(foto.descartadaEm), eq(foto.naoConformidadeId, id)))
      .orderBy(foto.criadoEm);
    const membros = await tx
      .select({ id: membro.id, usuarioId: membro.usuarioId })
      .from(membro);
    const usuarioDe = new Map(membros.map((m) => [m.id, m.usuarioId]));
    const nomes = veNomes
      ? await nomesDosUsuarios(tx, [
          ...andamentos.map((a) => a.atorUsuarioId ?? ""),
          ...membros.map((m) => m.usuarioId),
        ])
      : new Map<string, string>();
    const podeTratar = pode(ator, "nao_conformidades.tratar", alcance);
    const responsaveis = podeTratar
      ? [...(await quemPode(tx, ator, NC_VER, q.edificacaoId))].map((m) => ({
          id: m,
          nome: nomes.get(usuarioDe.get(m) ?? "") ?? "Pessoa sem nome",
        }))
      : [];
    return {
      ...n,
      responsavel: nomes.get(usuarioDe.get(n.responsavelId ?? "") ?? ""),
      equipamento: {
        id: q.id,
        codigo: q.codigo,
        tipo: q.tipo,
        retirado: q.situacao === "retirado",
        endereco: (await enderecos(tx, [q.localId])).get(q.localId),
      },
      andamentos: andamentos.map((a) => ({
        id: a.id,
        acao: a.acao,
        dados: a.dados,
        texto: a.texto,
        em: a.criadoEm,
        autor: nomes.get(a.atorUsuarioId ?? ""),
      })),
      fotos,
      podeTratar,
      podeContar: podeTratar || n.responsavelId === ator.membroId,
      podeReabrir: pode(ator, "nao_conformidades.reabrir", alcance),
      responsaveis: veNomes ? responsaveis : [],
    };
  });
}

/** O bloco da ficha do equipamento: as inspeções e o que está aberto. */
export async function inspecoesDoEquipamento(
  ator: Ator,
  equipamentoId: string,
) {
  if (!ehId(equipamentoId)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [q] = await tx
      .select()
      .from(equipamento)
      .where(eq(equipamento.id, equipamentoId));
    const alcance = q && (await alcanceDaEdificacao(ator, q.edificacaoId, tx));
    if (!alcance) return null;
    const veRondas = pode(ator, VER, alcance);
    const veNc = pode(ator, NC_VER, alcance);
    if (!veRondas && !veNc) return null;
    const linhas = veRondas
      ? await tx
          .select({
            id: inspecao.id,
            salvaEm: inspecao.salvaEm,
            feitaEm: inspecao.feitaEm,
            daFila: sql<boolean>`${inspecao.origem} = 'fila'`,
            naoConformes: inspecao.naoConformes,
            atorUsuarioId: inspecao.atorUsuarioId,
            substituida: sql<boolean>`${inspecao.substituidaPor} is not null`,
            mes: ronda.mes,
          })
          .from(inspecao)
          .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
          .where(eq(inspecao.equipamentoId, equipamentoId))
          .orderBy(desc(inspecao.salvaEm))
          .limit(13)
      : [];
    const nomes = pode(ator, "brigada.ver", alcance)
      ? await nomesDosUsuarios(
          tx,
          linhas.map((l) => l.atorUsuarioId),
        )
      : new Map<string, string>();
    const abertas = veNc
      ? await tx
          .select({
            id: naoConformidade.id,
            numero: naoConformidade.numero,
            titulo: naoConformidade.titulo,
            gravidade: naoConformidade.gravidade,
            situacao: naoConformidade.situacao,
            prazo: naoConformidade.prazo,
          })
          .from(naoConformidade)
          .where(
            and(
              eq(naoConformidade.equipamentoId, equipamentoId),
              ne(naoConformidade.situacao, "concluida" as SituacaoDaNc),
            ),
          )
          .orderBy(naoConformidade.numero)
      : [];
    const [corrente] =
      pode(ator, INSPECIONAR, alcance) && q.situacao === "em_uso"
        ? await tx
            .select()
            .from(ronda)
            .where(
              and(
                eq(ronda.mes, mesDe(hojeDasRondas())),
                eq(ronda.tipo, q.tipo),
                eq(ronda.unidadeId, alcance.unidadeId),
                sql`(${ronda.edificacaoIds} is null
                     or ${ronda.edificacaoIds} ? ${q.edificacaoId})`,
              ),
            )
        : [];
    return {
      inspecoes: linhas.map(({ atorUsuarioId, ...l }) => ({
        ...l,
        autor: nomes.get(atorUsuarioId),
      })),
      abertas,
      /** Para o "Inspecionar agora". */
      rondaId: corrente?.id ?? null,
      podeAbrirNc: pode(ator, "nao_conformidades.abrir", alcance),
    };
  });
}

/** Quem lê os checklists. O menu usa a mesma condição da página. */
export const podeLerChecklist = (ator: Ator) =>
  pode(ator, VER) || pode(ator, "rondas.editar_checklists", {});

/** Os seis cartões: quantos itens, quantos críticos e quem mudou. */
export async function listarChecklists(ator: Ator) {
  if (!podeLerChecklist(ator)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const cartoes = [];
    for (const tipo of TIPOS) {
      const v = await vigente(tx, ator, tipo);
      cartoes.push({
        tipo,
        versao: v.versao,
        itens: v.itens.length,
        criticos: v.itens.filter((i) => i.critico).length,
        padrao: v.publicadoPor === null,
        publicadoEm: v.publicadoEm,
        publicadoPor: v.publicadoPor,
      });
    }
    const nomes = pode(ator, "brigada.ver", {})
      ? await nomesDosUsuarios(
          tx,
          cartoes.flatMap((c) => c.publicadoPor ?? []),
        )
      : new Map<string, string>();
    return cartoes.map((c) => ({
      ...c,
      publicadoPor: nomes.get(c.publicadoPor ?? ""),
    }));
  });
}

/** Um checklist. Sem a permissão de editar, só leitura e sem o rascunho. */
export async function checklistDaEmpresa(ator: Ator, tipo: string) {
  if (!podeLerChecklist(ator)) return null;
  const podeEditar = pode(ator, "rondas.editar_checklists", {});
  const qual = lerTipo(tipo);
  return comContexto(contextoDe(ator), async (tx) => {
    const emVigor = await vigente(tx, ator, qual);
    const [rascunho] = podeEditar
      ? await tx
          .select()
          .from(checklistRascunho)
          .where(eq(checklistRascunho.tipo, qual))
      : [];
    const versoes = await tx
      .select({
        versao: checklist.versao,
        em: checklist.publicadoEm,
        por: checklist.publicadoPor,
      })
      .from(checklist)
      .where(eq(checklist.tipo, qual))
      .orderBy(desc(checklist.versao))
      .limit(POR_PAGINA);
    const nomes = pode(ator, "brigada.ver", {})
      ? await nomesDosUsuarios(tx, [
          ...versoes.flatMap((v) => v.por ?? []),
          ...(rascunho?.alteradoPor ? [rascunho.alteradoPor] : []),
        ])
      : new Map<string, string>();
    return {
      podeEditar,
      versao: emVigor.versao,
      itens: emVigor.itens,
      rascunho: rascunho?.itens ?? null,
      rascunhoDe: rascunho?.itens
        ? nomes.get(rascunho.alteradoPor ?? "")
        : undefined,
      revisao: rascunho?.versao ?? 0,
      versoes: versoes.map((v) => ({
        versao: v.versao,
        em: v.em,
        // A cópia do modelo não tem quem publicou. Sai à parte do nome, que só
        // vai para quem vê a brigada.
        padrao: v.por === null,
        por: nomes.get(v.por ?? ""),
      })),
    };
  });
}

/** As perguntas de uma versão antiga. */
export async function versaoDoChecklist(
  ator: Ator,
  tipo: string,
  numero: number,
) {
  if (!podeLerChecklist(ator) || !Number.isInteger(numero)) return null;
  const qual = lerTipo(tipo);
  if (numero < 1 || numero > 1_000_000) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const achada = await versao(tx, qual, numero);
    return achada
      ? {
          versao: achada.versao,
          em: achada.publicadoEm,
          padrao: achada.publicadoPor === null,
          itens: achada.itens,
        }
      : null;
  });
}

/** A inspeção salva, só leitura. Null: não existe para a pessoa. */
export async function inspecaoSalva(ator: Ator, id: string) {
  if (!ehId(id) || !pode(ator, VER)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const [achada] = await tx
      .select({ i: inspecao, r: ronda, q: equipamento })
      .from(inspecao)
      .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
      .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
      .where(eq(inspecao.id, id));
    if (!achada) return null;
    const { i, r, q } = achada;
    const alcance = await alcanceDaEdificacao(ator, i.edificacaoId, tx);
    if (!alcance || !pode(ator, VER, alcance)) return null;
    const lista = await versao(tx, lerTipo(r.tipo), i.checklistVersao);
    const fotos = await tx
      .select({ id: foto.id, daGaleria: foto.daGaleria })
      .from(foto)
      .where(and(eq(foto.inspecaoId, id), isNull(foto.descartadaEm)));
    const autor = pode(ator, "brigada.ver", alcance)
      ? (await nomesDosUsuarios(tx, [i.atorUsuarioId])).get(i.atorUsuarioId)
      : undefined;
    const [nova] = i.substituidaPor
      ? await tx
          .select({ em: inspecao.salvaEm })
          .from(inspecao)
          .where(eq(inspecao.id, i.substituidaPor))
      : [];
    const atual = await alcanceDaEdificacao(ator, q.edificacaoId, tx);
    return {
      id: i.id,
      rondaId: i.rondaId,
      mes: r.mes,
      equipamento: {
        id: q.id,
        codigo: q.codigo,
        tipo: q.tipo,
        descricao: descrever(q.tipo, q.atributos),
      },
      em: i.salvaEm,
      daFila: i.origem === "fila",
      feitaEm: i.feitaEm,
      autor,
      aberta: i.aberta,
      checklistVersao: i.checklistVersao,
      naoConformes: i.naoConformes,
      observacao: i.observacao,
      itens: i.respostas.map((resposta) => {
        const item = lista?.itens.find((x) => x.id === resposta.itemId);
        return {
          ...resposta,
          pergunta: item?.pergunta ?? "",
          problema: item?.problema ?? "",
          critico: item?.critico ?? false,
          fotos: fotos.filter((f) => resposta.fotoIds?.includes(f.id)),
        };
      }),
      substituidaEm: nova?.em ?? null,
      motivoDaSubstituicao: i.motivoDaSubstituicao,
      podeRefazer: Boolean(
        !i.substituidaPor &&
          rondaAberta(r, hojeDasRondas()) &&
          atual?.unidadeId &&
          pode(ator, INSPECIONAR, atual) &&
          naRonda(r, q, atual.unidadeId),
      ),
    };
  });
}

/** A tela de distribuir: os pavimentos por prédio e quem pode em cada um. */
export async function telaDeDistribuicao(ator: Ator, rondaId: string) {
  const DISTRIBUIR = "rondas.distribuir" as const;
  if (!ehId(rondaId) || !pode(ator, DISTRIBUIR)) return null;
  await porEmDia(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    if (!r || !rondaAberta(r, hojeDasRondas())) return null;
    const meus = await alcancadas(tx, ator, DISTRIBUIR);
    const itens = (await equipamentosDaRonda(tx, r)).filter(
      ({ q }) => q.situacao === "em_uso" && meus.has(q.edificacaoId),
    );
    if (itens.length === 0) return null;
    const { locais, predios } = await arvore(
      tx,
      itens.map(({ q }) => q.edificacaoId),
    );
    const donos = new Map(
      (
        await tx
          .select()
          .from(rondaPavimento)
          .where(eq(rondaPavimento.rondaId, r.id))
      ).map((l) => [l.pavimentoId, l]),
    );
    const usuarioDe = new Map(
      (
        await tx
          .select({ id: membro.id, usuario: membro.usuarioId })
          .from(membro)
      ).map((m) => [m.id, m.usuario]),
    );
    const edificacoes = [];
    const podemNo = await quemPodeNos(tx, ator, INSPECIONAR, predios.keys());
    const vejoNomes = await alcancadas(tx, ator, "brigada.ver");
    for (const [id, predio] of predios) {
      const podem = podemNo.get(id) ?? new Set<string>();
      const nomes = vejoNomes.has(id)
        ? await nomesDosUsuarios(
            tx,
            [...podem].map((m) => usuarioDe.get(m) ?? ""),
          )
        : new Map<string, string>();
      const daqui = itens.filter(({ q }) => q.edificacaoId === id);
      const pavimentos = [
        ...Map.groupBy(
          daqui,
          ({ q }) => locais.get(q.localId)?.pavimentoId ?? "",
        ),
      ]
        .map(([pavimentoId, lista]) => ({
          pavimentoId,
          pavimento: locais.get(pavimentoId)?.pavimento ?? "",
          ordem: locais.get(pavimentoId)?.ordem ?? 0,
          total: lista.length,
          definido: donos.get(pavimentoId)?.definido ?? false,
          membroIds: (donos.get(pavimentoId)?.membroIds ?? []).filter((m) =>
            podem.has(m),
          ),
        }))
        .sort((a, b) => a.ordem - b.ordem);
      edificacoes.push({
        id,
        nome: predio.nome,
        pessoas: [...podem].map((m) => ({
          id: m,
          nome: nomes.get(usuarioDe.get(m) ?? "") ?? "Pessoa sem nome",
        })),
        pavimentos,
      });
    }
    const outras = await tx
      .select({ id: ronda.id })
      .from(ronda)
      .where(
        and(
          eq(ronda.mes, r.mes),
          eq(ronda.unidadeId, r.unidadeId),
          ne(ronda.id, r.id),
        ),
      );
    return {
      id: r.id,
      tipo: r.tipo,
      mes: r.mes,
      edificacoes,
      outrasRondas: outras.length,
    };
  });
}

/**
 * As inspeções que UMA pessoa fez nas rondas destes meses, para a ficha dela.
 * Só as dos prédios em que quem pede vê as rondas e vê a brigada: é onde a
 * tela da ronda mostra o nome de quem fez. A própria pessoa vê as dela onde vê
 * as rondas. Só as que valem (a substituída não conta). Parte das rondas dos
 * meses pedidos porque não há índice por quem fez. O que não entra não é
 * contado. Só aceita pessoa já conferida (`pessoaVista`). Null: quem pede não
 * vê ronda em prédio nenhum.
 */
export async function inspecoesDaPessoa(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
  meses: string[],
  limite: number,
) {
  if (!pode(ator, "rondas.ver")) return null;
  const veRondas = await alcancadas(tx, ator, "rondas.ver");
  const veNomes =
    pessoa.usuarioId === ator.usuarioId
      ? veRondas
      : await alcancadas(tx, ator, "brigada.ver");
  const predios = [...veRondas].filter((id) => veNomes.has(id));
  if (predios.length === 0 || meses.length === 0) {
    return {
      total: 0,
      porMes: meses.map((mes) => ({ mes, total: 0 })),
      itens: [],
    };
  }
  const filtro = and(
    inArray(ronda.mes, meses),
    eq(inspecao.atorUsuarioId, pessoa.usuarioId),
    inArray(inspecao.edificacaoId, predios),
    isNull(inspecao.substituidaPor),
  );
  const contadas = new Map(
    (
      await tx
        .select({ mes: ronda.mes, total: count() })
        .from(inspecao)
        .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
        .where(filtro)
        .groupBy(ronda.mes)
    ).map((c) => [c.mes, c.total]),
  );
  const itens = await tx
    .select({
      id: inspecao.id,
      salvaEm: inspecao.salvaEm,
      feitaEm: inspecao.feitaEm,
      daFila: sql<boolean>`${inspecao.origem} = 'fila'`,
      mes: ronda.mes,
      edificacaoId: inspecao.edificacaoId,
      unidadeId: edificacao.unidadeId,
      codigo: equipamento.codigo,
      tipo: equipamento.tipo,
      naoConformes: inspecao.naoConformes,
    })
    .from(inspecao)
    .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
    .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
    .innerJoin(edificacao, eq(edificacao.id, inspecao.edificacaoId))
    .where(filtro)
    .orderBy(desc(inspecao.salvaEm), inspecao.id)
    .limit(limite);
  const porMes = meses.map((mes) => ({ mes, total: contadas.get(mes) ?? 0 }));
  return {
    total: porMes.reduce((soma, m) => soma + m.total, 0),
    porMes,
    itens,
  };
}
