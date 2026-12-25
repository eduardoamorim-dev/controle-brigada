import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { auditoria } from "@/modulos/auditoria/schema";
import { DADO, descrever } from "@/modulos/equipamentos/atributos";
import { equipamento, equipamentoEvento } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { somarAoMes } from "./regras";
import { inspecao, justificativa, type ronda } from "./schema";

export type Ronda = typeof ronda.$inferSelect;

/** O equipamento está na lista desta ronda, hoje. */
export function naRonda(
  r: Ronda,
  q: { tipo: string; situacao: string; edificacaoId: string },
  unidadeId: string,
) {
  return (
    q.tipo === r.tipo &&
    q.situacao === "em_uso" &&
    unidadeId === r.unidadeId &&
    (!r.edificacaoIds || r.edificacaoIds.includes(q.edificacaoId))
  );
}

/** Os equipamentos em uso ou em manutenção que a ronda cobre. */
export function equipamentosDaRonda(tx: Transacao, r: Ronda) {
  return tx
    .select({ q: equipamento, predio: edificacao.nome })
    .from(equipamento)
    .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
    .where(
      and(
        eq(equipamento.tipo, r.tipo as "extintor"),
        inArray(equipamento.situacao, ["em_uso", "manutencao"]),
        eq(edificacao.unidadeId, r.unidadeId),
        r.edificacaoIds
          ? inArray(equipamento.edificacaoId, r.edificacaoIds)
          : undefined,
      ),
    );
}

export type Estado =
  | "conforme"
  | "nao_conforme"
  | "sem_acesso"
  | "esperando"
  | "pendente";

/** Resolvido: conta para o "18 de 48". */
export const resolvido = (e: Estado) =>
  e === "conforme" || e === "nao_conforme" || e === "sem_acesso";

/**
 * Como cada equipamento está na ronda. A inspeção válida vale mais que a
 * justificativa; "esperando" é a justificativa sem resposta.
 */
export async function estadosNaRonda(tx: Transacao, rondaId: string) {
  const inspecoes = await tx
    .select({
      id: inspecao.id,
      equipamentoId: inspecao.equipamentoId,
      edificacaoId: inspecao.edificacaoId,
      substituidaPor: inspecao.substituidaPor,
      naoConformes: inspecao.naoConformes,
      atorUsuarioId: inspecao.atorUsuarioId,
      salvaEm: inspecao.salvaEm,
      feitaEm: inspecao.feitaEm,
      origem: inspecao.origem,
    })
    .from(inspecao)
    .where(eq(inspecao.rondaId, rondaId));
  const justificativas = await tx
    .select()
    .from(justificativa)
    .where(eq(justificativa.rondaId, rondaId))
    .orderBy(justificativa.criadoEm);
  const estados = new Map<string, Estado>();
  // A mais recente fica por cima.
  for (const j of justificativas) {
    estados.set(
      j.equipamentoId,
      j.situacao === "aceita"
        ? "sem_acesso"
        : j.situacao === "pendente"
          ? "esperando"
          : "pendente",
    );
  }
  for (const i of inspecoes) {
    if (i.substituidaPor) continue;
    estados.set(
      i.equipamentoId,
      i.naoConformes > 0 ? "nao_conforme" : "conforme",
    );
  }
  return { estados, inspecoes, justificativas };
}

/** 2h do dia 1º seguinte, em Brasília (UTC−3, sem horário de verão). */
export const fimDoMes = (mes: string) =>
  new Date(`${somarAoMes(mes, 1)}-01T05:00:00.000Z`);

const MUDA_SITUACAO: Record<string, "em_uso" | "manutencao" | "retirado"> = {
  manutencao: "manutencao",
  voltou_da_manutencao: "em_uso",
  servico: "em_uso",
  retirado: "retirado",
  voltou_ao_uso: "em_uso",
};

type Endereco = { unidade: string; edificacao: string; caminho: string[] };

type Mudanca = { antes?: unknown; depois?: unknown };

/**
 * A estrutura e os nomes como estavam no fim do mês. O que mudou depois volta
 * ao que era pela auditoria: vale o "antes" da primeira mudança de depois.
 */
async function estruturaNoFim(tx: Transacao, fim: Date) {
  const mudancas = await tx
    .select({
      acao: auditoria.acao,
      alvoId: auditoria.alvoId,
      dados: auditoria.dados,
      em: auditoria.criadoEm,
    })
    .from(auditoria)
    .where(
      inArray(auditoria.acao, [
        "edificacao.movida",
        "edificacao.renomeada",
        "unidade.renomeada",
        "local.editado",
        "local.movido",
      ]),
    )
    .orderBy(auditoria.criadoEm);
  const predios = await tx.select().from(edificacao);
  const unidades = await tx.select().from(unidade);
  const locais = new Map((await tx.select().from(local)).map((l) => [l.id, l]));
  // Todos os nomes que já tiveram, para os eventos antigos, que só guardam nome.
  const nomesDoPredio = new Map(predios.map((p) => [p.id, new Set([p.nome])]));
  const nomesDaUnidade = new Map(
    unidades.map((u) => [u.id, new Set([u.nome])]),
  );
  const unidadesDoPredio = new Map(
    predios.map((p) => [p.id, new Set([p.unidadeId])]),
  );
  const depois = new Map<string, Map<string, unknown>>();
  const primeiro = (campo: string, id: string, valor: unknown) => {
    const mapa = depois.get(campo) ?? new Map<string, unknown>();
    if (!mapa.has(id)) mapa.set(id, valor);
    depois.set(campo, mapa);
  };
  for (const m of mudancas) {
    const id = m.alvoId;
    if (!id) continue;
    const dados = (m.dados ?? {}) as {
      de?: string | null;
      antes?: string | { nome?: string };
    };
    if (m.acao === "edificacao.movida") {
      if (dados.de) unidadesDoPredio.get(id)?.add(dados.de);
      if (m.em >= fim) primeiro("unidadeDoPredio", id, dados.de);
    } else if (m.acao === "local.movido") {
      // Nulo é valor: era um pavimento.
      if (m.em >= fim && "de" in dados) primeiro("pai", id, dados.de);
    } else if (m.acao === "local.editado") {
      const antes = dados.antes as { nome?: string } | undefined;
      if (m.em >= fim && antes?.nome) primeiro("local", id, antes.nome);
    } else {
      const antes = dados.antes as string | undefined;
      if (!antes) continue;
      const predio = m.acao === "edificacao.renomeada";
      (predio ? nomesDoPredio : nomesDaUnidade).get(id)?.add(antes);
      if (predio && m.em >= fim) primeiro("predio", id, antes);
    }
  }
  const valor = <T>(campo: string, id: string, hoje: T) => {
    const mapa = depois.get(campo);
    return mapa?.has(id) ? (mapa.get(id) as T) : hoje;
  };
  const noDia = predios.map((p) => ({
    id: p.id,
    criadoEm: p.criadoEm,
    nome: valor("predio", p.id, p.nome),
    unidadeId: valor("unidadeDoPredio", p.id, p.unidadeId),
  }));
  /** Do pavimento até o local. */
  const caminho = (localId: string) => {
    const nomes: string[] = [];
    let atual = locais.get(localId);
    // O limite cobre uma cadeia que as voltas no tempo deixassem em círculo.
    for (let n = 0; atual && n < 50; n++) {
      nomes.unshift(valor("local", atual.id, atual.nome));
      const pai: string | null = valor("pai", atual.id, atual.paiId);
      atual = pai ? locais.get(pai) : undefined;
    }
    return nomes;
  };
  const nomeada = (nome: string) =>
    unidades
      .filter((u) => nomesDaUnidade.get(u.id)?.has(nome))
      .map((u) => u.id);
  /** Os prédios que podem ser o do endereço guardado num evento antigo. */
  const candidatos = (de: Endereco) => {
    const ids = nomeada(de.unidade);
    return noDia.filter(
      (p) =>
        p.criadoEm < fim &&
        nomesDoPredio.get(p.id)?.has(de.edificacao) &&
        ids.some((u) => unidadesDoPredio.get(p.id)?.has(u)),
    );
  };
  return {
    predio: (id: string) => noDia.find((p) => p.id === id),
    local: (id: string) => locais.get(id),
    caminho,
    candidatos,
    unidadesComNome: nomeada,
  };
}

/** O equipamento com o que foi editado depois do fim do mês desfeito. */
function comoEra(
  q: typeof equipamento.$inferSelect,
  antes: Map<string, unknown>,
) {
  const atributos: Record<string, unknown> = { ...q.atributos };
  for (const [campo, valor] of antes) {
    if (!campo.startsWith(DADO)) continue;
    const nome = campo.slice(DADO.length);
    if (valor === null) delete atributos[nome];
    else atributos[nome] = valor;
  }
  return {
    codigo: (antes.get("codigo") as string | undefined) ?? q.codigo,
    atributos: atributos as typeof q.atributos,
  };
}

/**
 * A lista de uma ronda como estava no último instante do mês dela. O fechamento
 * pode rodar dias ou meses depois, e o que se grava não se corrige: o que foi
 * cadastrado, retirado, mandado para manutenção, editado ou mudado de lugar
 * depois não conta. Quem não se consegue localizar nunca some: fica na lista,
 * marcado como lugar incerto.
 */
export async function listaNoFim(
  tx: Transacao,
  r: Pick<Ronda, "mes" | "tipo" | "unidadeId" | "edificacaoIds">,
  estados: Map<string, Estado>,
) {
  const fim = fimDoMes(r.mes);
  const todos = await tx
    .select()
    .from(equipamento)
    .where(
      and(
        eq(equipamento.tipo, r.tipo as "extintor"),
        lt(equipamento.criadoEm, fim),
      ),
    );
  if (todos.length === 0) return [];
  const estrutura = await estruturaNoFim(tx, fim);
  const eventos = await tx
    .select({
      id: equipamentoEvento.equipamentoId,
      acao: equipamentoEvento.acao,
      dados: equipamentoEvento.dados,
      em: equipamentoEvento.criadoEm,
    })
    .from(equipamentoEvento)
    // Pelos ids já lidos, sem juntar com `equipamento`: empresa que ainda não
    // está na estatística do banco é estimada em uma linha, e a junção vira um
    // laço de milhões de voltas (5 mil equipamentos passavam de 8 s).
    .where(
      and(
        sql`${equipamentoEvento.equipamentoId} = any(${sql.param(
          todos.map((q) => q.id),
        )}::uuid[])`,
        sql`(${equipamentoEvento.acao} in ('manutencao', 'voltou_da_manutencao',
              'retirado', 'voltou_ao_uso', 'movido', 'editado')
             or (${equipamentoEvento.acao} = 'servico'
                 and ${equipamentoEvento.dados} ? 'voltouAoUso'))`,
      ),
    )
    .orderBy(equipamentoEvento.criadoEm);
  const situacao = new Map<string, string>();
  const saiuDe = new Map<
    string,
    { de?: Endereco; deLocalId?: string; deEdificacaoId?: string }
  >();
  const editado = new Map<string, Map<string, unknown>>();
  for (const e of eventos) {
    if (e.em < fim) {
      const nova = MUDA_SITUACAO[e.acao];
      if (nova) situacao.set(e.id, nova);
      continue;
    }
    const dados = (e.dados ?? {}) as {
      de?: Endereco;
      deLocalId?: string;
      deEdificacaoId?: string;
      mudancas?: Record<string, Mudanca>;
    };
    if (e.acao === "editado") {
      const antes = editado.get(e.id) ?? new Map<string, unknown>();
      for (const [campo, m] of Object.entries(dados.mudancas ?? {})) {
        // Texto livre só diz que mudou, sem o valor de antes.
        if ("antes" in m && !antes.has(campo)) antes.set(campo, m.antes);
      }
      editado.set(e.id, antes);
    } else if ((dados.de || dados.deLocalId) && !saiuDe.has(e.id)) {
      saiuDe.set(e.id, dados);
    }
  }
  const cobre = (p: { id: string; unidadeId: string } | undefined) =>
    p !== undefined &&
    p.unidadeId === r.unidadeId &&
    (!r.edificacaoIds || r.edificacaoIds.includes(p.id));

  /** Onde estava no fim do mês. */
  const lugar = (q: (typeof todos)[number]) => {
    const saida = saiuDe.get(q.id);
    const localId = saida ? saida.deLocalId : q.localId;
    const achado = localId ? estrutura.local(localId) : undefined;
    const predio = estrutura.predio(
      saida?.deEdificacaoId ?? achado?.edificacaoId ?? "",
    );
    if (predio && achado) {
      return { predio, caminho: estrutura.caminho(achado.id), incerto: false };
    }
    const de = saida?.de;
    const candidatos = de ? estrutura.candidatos(de) : [];
    // Pelo nome, só quando sobra exatamente um.
    if (de && candidatos.length === 1) {
      return { predio: candidatos[0], caminho: de.caminho, incerto: false };
    }
    const atual = estrutura.predio(q.edificacaoId);
    // Não achado. Com candidatos, fica se algum deles era desta ronda; o nome
    // da unidade no evento é o do dia da mudança e não serve para descartar.
    // Sem nenhum, só sai se esse nome diz que era de outra unidade.
    // Com candidatos em duas unidades, a ronda de cada uma o guarda, e pode
    // haver um "não inspecionado" a mais. Não se escolhe uma: a escolhida pode
    // não ter ronda no mês, e o equipamento sumiria das duas sem aviso.
    const unidades = de ? estrutura.unidadesComNome(de.unidade) : [];
    const daqui =
      candidatos.length > 0
        ? candidatos.some(cobre)
        : unidades.includes(r.unidadeId) ||
          (unidades.length === 0 && cobre(atual));
    if (!daqui) return null;
    // O registro fica no prédio de hoje: escolher um candidato daria a quem vê
    // aquele prédio um equipamento que talvez nunca tenha sido dele.
    return {
      predio: atual && { ...atual, nome: de?.edificacao ?? atual.nome },
      caminho: de?.caminho ?? estrutura.caminho(q.localId),
      incerto: true,
    };
  };

  return todos.flatMap((q) => {
    const onde = lugar(q);
    const estado = estados.get(q.id);
    const feito = estado !== undefined && resolvido(estado);
    const noAlcance =
      onde !== null && (onde.incerto || cobre(onde.predio ?? undefined));
    // O que já foi resolvido fica na lista, mesmo que tenha saído depois.
    if (
      !feito &&
      !(noAlcance && (situacao.get(q.id) ?? "em_uso") === "em_uso")
    ) {
      return [];
    }
    const era = comoEra(q, editado.get(q.id) ?? new Map());
    return [
      {
        equipamentoId: q.id,
        edificacaoId: onde?.predio?.id ?? q.edificacaoId,
        codigo: era.codigo,
        descricao: descrever(q.tipo, era.atributos),
        caminho: [onde?.predio?.nome ?? "", ...(onde?.caminho ?? [])],
        lugarIncerto: onde?.incerto ?? false,
        resultado: feito
          ? (estado as "conforme" | "nao_conforme" | "sem_acesso")
          : ("pendente" as const),
      },
    ];
  });
}
