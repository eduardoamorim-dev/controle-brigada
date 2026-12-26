import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { comContexto, semLacoAninhado } from "@/db/cliente";
import {
  levantar,
  linhasDosAlertas,
  paraATela,
  pedeAtencao,
  temAlertas,
} from "@/modulos/alertas/consulta";
import { ncsAbertas, rondasAbertas } from "@/modulos/alertas/dados";
import { faltaPorPavimento } from "@/modulos/alertas/falta";
import { type Alerta, filtrar } from "@/modulos/alertas/regras";
import { ehId } from "@/modulos/comum/id";
import { enderecos } from "@/modulos/equipamentos/comum";
import {
  diasEntre,
  hojeEmBrasilia,
  somarDias,
} from "@/modulos/equipamentos/regras";
import { equipamento } from "@/modulos/equipamentos/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { unidade } from "@/modulos/organizacoes/schema";
import { alcancesDasEdificacoes } from "@/modulos/organizacoes/servico";
import { temRegularizacao } from "@/modulos/regularizacao/comum";
import { listarRondas } from "@/modulos/rondas/consulta";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import { justificativa, ronda } from "@/modulos/rondas/schema";
import {
  type Contado,
  comecePorAqui,
  type MinhaRonda,
  type Situacoes,
  semRepetir,
  tipoDePainel,
} from "./comece";

/** Uma parte que falha não vira zero: vem null, e a tela diz que falhou. */
async function tentar<T>(parte: string, ler: () => Promise<T>) {
  try {
    return await ler();
  } catch (erro) {
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[painel] ${parte} não carregou (${tipo})`);
    return null;
  }
}

function contado<T>(
  itens: T[],
  um: (item: T) => NonNullable<Contado["unico"]>,
): Contado {
  return {
    total: itens.length,
    unico: itens.length === 1 ? um(itens[0]) : null,
  };
}

type Nc = Extract<Alerta, { linha: "nc" }>;
type DePrazo = Extract<Alerta, { linha: "prazo" }>;

const daNc = (n: { id: string; codigo: string; titulo: string }) => ({
  id: n.id,
  codigo: n.codigo,
  titulo: n.titulo,
});
const doPrazo = (p: DePrazo) => ({ id: p.equipamentoId, codigo: p.codigo });

export async function painel(
  ator: Ator,
  {
    unidadeId,
    atencao,
  }: {
    unidadeId?: string;
    /**
     * Quantas linhas de "Pede atenção" (o Início novo). Sem dizer, o bloco não
     * é lido e vem null: a tela de hoje não paga pelos certificados.
     */
    atencao?: number;
  } = {},
) {
  const hoje = hojeEmBrasilia();
  const dasRondas = hojeDasRondas();
  const unidadeEscolhida = ehId(unidadeId) ? unidadeId : undefined;
  const lugar = { unidadeId: unidadeEscolhida };
  const qual = tipoDePainel(ator);

  // Primeiro as rondas: a lista delas abre a do mês que ainda faltar.
  const doMes = pode(ator, "rondas.ver")
    ? await tentar("rondas", () => listarRondas(ator, lugar))
    : { rondas: [] };
  const lista = temAlertas(ator)
    ? await tentar("alertas", () =>
        levantar(ator, lugar, hoje, doMes?.rondas ?? []),
      )
    : [];

  const meu = await tentar("o que é seu", () =>
    comContexto(contextoDe(ator), async (tx) => {
      const abertas = (await rondasAbertas(tx, dasRondas)).filter(
        (r) => !unidadeEscolhida || r.unidadeId === unidadeEscolhida,
      );
      const falta = await faltaPorPavimento(tx, ator, abertas);
      const ncsDaLista = await ncsAbertas(tx, ator, lugar);
      const minhasNcs = ncsDaLista.filter(
        (n) => n.responsavelId === ator.membroId,
      );
      // Justificativa minha que o chefe recusou e que ainda está pendente.
      const recusadas =
        abertas.length === 0
          ? []
          : await semLacoAninhado(tx, () =>
              tx
                .select({
                  rondaId: justificativa.rondaId,
                  equipamentoId: justificativa.equipamentoId,
                  codigo: equipamento.codigo,
                })
                .from(justificativa)
                .innerJoin(
                  equipamento,
                  eq(equipamento.id, justificativa.equipamentoId),
                )
                .where(
                  and(
                    inArray(
                      justificativa.rondaId,
                      abertas.map((r) => r.id),
                    ),
                    eq(justificativa.porUsuarioId, ator.usuarioId),
                    eq(justificativa.situacao, "recusada"),
                    // Só a última vale, e só enquanto ninguém inspecionou.
                    // Em manutenção ou retirado, não há o que tentar de novo.
                    eq(equipamento.situacao, "em_uso"),
                    sql`not exists (select 1 from justificativa outra
                        where outra.ronda_id = ${justificativa.rondaId}
                          and outra.equipamento_id = ${justificativa.equipamentoId}
                          and outra.criado_em > ${justificativa.criadoEm})`,
                    sql`not exists (select 1 from inspecao i
                        where i.ronda_id = ${justificativa.rondaId}
                          and i.equipamento_id = ${justificativa.equipamentoId}
                          and i.substituida_por is null)`,
                  ),
                )
                // Sem ordem, a lista mudaria conforme o caminho do banco.
                .orderBy(equipamento.codigoOrdem, justificativa.rondaId),
            );
      const unidades = await tx.select().from(unidade);
      const minhasUnidades = new Set<string>();
      for (const alcance of (await alcancesDasEdificacoes(ator, tx)).values()) {
        // Uma vez por unidade basta.
        if (
          !minhasUnidades.has(alcance.unidadeId) &&
          ator.concessoes.some((c) => pode(ator, c.permissao, alcance))
        ) {
          minhasUnidades.add(alcance.unidadeId);
        }
      }
      const [algumaRonda] = await tx
        .select({ id: ronda.id })
        .from(ronda)
        .limit(1);
      return {
        falta,
        ncsDaLista,
        minhasNcs,
        recusadas,
        unidades: unidades
          .filter((u) => minhasUnidades.has(u.id))
          .map((u) => ({ id: u.id, nome: u.nome })),
        temRonda: Boolean(algumaRonda),
      };
    }),
  );

  const rondas = doMes?.rondas ?? [];
  const porId = new Map(rondas.map((r) => [r.id, r]));
  const falta = meu?.falta ?? [];

  const minhasRondas: MinhaRonda[] = [];
  const meus = falta.filter((p) => p.meu);
  for (const [rondaId, pavimentos] of Map.groupBy(
    meus.filter((p) => p.faltam > 0),
    (p) => p.rondaId,
  )) {
    const r = porId.get(rondaId);
    if (!r) continue;
    minhasRondas.push({
      rondaId,
      tipo: pavimentos[0].tipo,
      unidade: r.unidade ?? "",
      edificacoes: [...new Set(pavimentos.map((p) => p.edificacao))],
      pavimentos: pavimentos.map((p) => p.pavimento),
      faltam: pavimentos.reduce((soma, p) => soma + p.faltam, 0),
      fazerAte: r.fazerAte,
      comecou: r.resolvidos > 0,
    });
  }
  // O botão do cartão abre a primeira: a mesma ordem que "É seu" usa.
  minhasRondas.sort((a, b) => a.fazerAte.localeCompare(b.fazerAte));
  const esperando = [
    ...Map.groupBy(
      meus.filter((p) => p.esperando > 0),
      (p) => p.rondaId,
    ),
  ].map(([rondaId, pavimentos]) => ({
    rondaId,
    tipo: pavimentos[0].tipo,
    unidade: porId.get(rondaId)?.unidade ?? "",
    quantos: pavimentos.reduce((soma, p) => soma + p.esperando, 0),
  }));
  const livres = falta.filter((p) => p.livre && p.faltam > 0);

  const ncs = (lista ?? []).filter((a): a is Nc => a.linha === "nc");
  const foraDoPrazo = ncs.filter((n) => n.foraDoPrazo);
  const prazos = (quando: "passou" | "proximos" | "sem_data") =>
    filtrar(lista ?? [], { assunto: "prazos", quando }) as DePrazo[];
  const vencidos = prazos("passou");
  const vencendo = prazos("proximos");
  const semData = prazos("sem_data");
  const justificativas = (lista ?? []).filter(
    (a) => a.linha === "justificativa",
  );
  const problemas = (lista ?? []).filter((a) => a.linha === "problema");
  const documentos = (lista ?? []).flatMap((a) =>
    a.linha === "documento" ? [a] : [],
  );
  const semAvcb = (lista ?? []).filter((a) => a.linha === "sem_documento");
  const exigencias = (lista ?? []).flatMap((a) =>
    a.linha === "exigencia" ? [a] : [],
  );
  const vistorias = (lista ?? []).flatMap((a) =>
    a.linha === "vistoria" ? [a] : [],
  );

  const fimDoMes = somarDias(`${somarAoMes(mesDe(dasRondas), 1)}-01`, -1);
  const diasDoMes = diasEntre(dasRondas, fimDoMes);
  // A ronda que fecha e tem o que fazer nos prédios em que a pessoa age.
  let fechando: Situacoes["rondaFechando"] = null;
  if (diasDoMes <= 1) {
    for (const r of rondas.filter((r) => r.aberta)) {
      const dela = falta.filter(
        (p) => p.rondaId === r.id && p.faltam > 0 && (p.faz || p.organiza),
      );
      if (dela.length === 0) continue;
      fechando = {
        rondaId: r.id,
        tipo: r.tipo as MinhaRonda["tipo"],
        faltam: dela.reduce((soma, p) => soma + p.faltam, 0),
        dias: diasDoMes,
        possoInspecionar: dela.some((p) => p.faz),
      };
      break;
    }
  }

  const minhas = meu?.minhasNcs ?? [];
  const minhasAtrasadas = minhas.filter((n) => n.prazo && n.prazo < hoje);
  const minhasNoPrazo = minhas.filter((n) => !n.prazo || n.prazo >= hoje);
  const primeiroAVencer = vencendo[0];

  const situacoes: Situacoes = {
    podeEditar: pode(ator, "equipamentos.editar"),
    podeTratar: pode(ator, "nao_conformidades.tratar"),
    rondaFechando: fechando,
    graveSemResponsavel: contado(
      ncs.filter((n) => n.gravidade === "alta" && !n.responsavelId),
      daNc,
    ),
    minhasForaDoPrazo: contado(minhasAtrasadas, daNc),
    justificativas: {
      total: justificativas.length,
      rondaId:
        new Set(justificativas.map((j) => j.rondaId)).size === 1
          ? justificativas[0].rondaId
          : null,
    },
    vencidos: contado(vencidos, doPrazo),
    outrasForaDoPrazo: contado(
      foraDoPrazo.filter((n) => n.responsavelId !== ator.membroId),
      daNc,
    ),
    minhasRondas,
    minhasNoPrazo: {
      ...contado(minhasNoPrazo, daNc),
      ate: minhasNoPrazo.flatMap((n) => n.prazo ?? []).sort()[0] ?? null,
    },
    livre: livres[0]
      ? {
          rondaId: livres[0].rondaId,
          tipo: livres[0].tipo,
          pavimento: livres[0].pavimento,
          faltam: livres[0].faltam,
        }
      : null,
    vencendo: {
      ...contado(vencendo, doPrazo),
      primeiro: primeiroAVencer?.breve
        ? {
            ...doPrazo(primeiroAVencer),
            venceEm: primeiroAVencer.breve.venceEm,
          }
        : null,
    },
    semData: contado(semData, doPrazo),
  };

  const tudoLido = doMes !== null && lista !== null && meu !== null;
  const comece = tudoLido ? comecePorAqui(situacoes) : null;
  const seu = semRepetir(comece, minhasRondas, {
    total: minhas.length,
    foraDoPrazo: minhasAtrasadas.length,
    ate: situacoes.minhasNoPrazo.ate,
  });

  // Até o dia 10, o mês anterior que fechou com falta.
  let mesAnterior: { mes: string; faltaram: number } | null = null;
  if (
    qual === "cuida" &&
    pode(ator, "rondas.ver") &&
    +dasRondas.slice(8) <= 10
  ) {
    const mes = somarAoMes(mesDe(dasRondas), -1);
    const passadas = await tentar("mês anterior", () =>
      listarRondas(ator, { ...lugar, mes }),
    );
    const faltaram = (passadas?.rondas ?? []).reduce(
      (soma, r) => soma + r.total - r.resolvidos,
      0,
    );
    if (faltaram > 0) mesAnterior = { mes, faltaram };
  }

  // O bloco "Vencidos": as mesmas linhas da aba de Alertas, até 5. Para ficar só
  // com os prazos de equipamento, é juntar `assunto: "prazos"` ao filtro.
  const passados = filtrar(lista ?? [], { quando: "passou" });
  const blocoDeVencidos =
    lista &&
    (await tentar("vencidos", async () => ({
      total: passados.length,
      itens: await linhasDosAlertas(ator, passados.slice(0, 5)),
    })));

  const blocoDeAtencao =
    atencao === undefined || lista === null
      ? null
      : await tentar("pede atenção", () =>
          pedeAtencao(ator, lugar, lista, atencao, hoje),
        );

  // PROVISÓRIO: "sem data" não enche o bloco de vencidos e a vencer.
  const destaques = (
    lista === null
      ? []
      : filtrar(lista, { assunto: "prazos" })
          .filter((a) => a.grupo !== "sem_data")
          .slice(0, 5)
  ) as DePrazo[];
  const lugares =
    destaques.length > 0
      ? await comContexto(contextoDe(ator), (tx) =>
          enderecos(
            tx,
            destaques.map((d) => d.localId),
          ),
        )
      : new Map();

  return {
    tipo: qual,
    /**
     * `falhou`: não se sabe o que vem primeiro. `nada`: pode dizer "Nada
     * vencido nem atrasado". Null sem `nada`: não há cartão nem aviso.
     */
    comece: {
      falhou: !tudoLido,
      cartao: comece,
      nada:
        tudoLido &&
        !comece &&
        temAlertas(ator) &&
        vencidos.length === 0 &&
        semData.length === 0 &&
        foraDoPrazo.length === 0 &&
        // Documento do prédio vencido também é coisa vencida.
        !documentos.some((d) => d.vencido) &&
        // Nem exigência com o prazo passado.
        !exigencias.some((x) => x.vencida) &&
        // Nem vistoria que passou sem resposta.
        !vistorias.some((v) => v.atrasada) &&
        // Nem prédio sem AVCB.
        semAvcb.length === 0 &&
        !rondas.some((r) => r.situacao === "atrasada"),
    },
    seu: meu && {
      rondas: seu.rondas,
      ncs: seu.ncs,
      esperando,
      recusadas: meu.recusadas,
    },
    /** Null: a parte falhou. Sem a permissão, vem zerada. */
    atencao: lista && {
      prazos: {
        vencidos: vencidos.length,
        vencendo: vencendo.length,
        semData: semData.length,
      },
      // Os mesmos cortes dos atalhos da lista de não-conformidades.
      // Null: sem a permissão. "falhou": não se sabe.
      ncs: !pode(ator, "nao_conformidades.ver")
        ? null
        : meu
          ? {
              foraDoPrazo: foraDoPrazo.length,
              semResponsavel: meu.ncsDaLista.filter((n) => !n.responsavelId)
                .length,
              abertas: meu.ncsDaLista.length,
            }
          : ("falhou" as const),
      espera: {
        justificativas: justificativas.length,
        problemas: problemas.length,
      },
      // Documentos do prédio (AVCB, laudos), pelo prazo de aviso de cada tipo.
      // Null: sem a área. As linhas dos vencidos vêm no bloco "Vencidos".
      documentos: temRegularizacao(ator)
        ? {
            // Documentos, exigências e vistorias, na mesma conta.
            vencidos:
              documentos.filter((d) => d.vencido).length +
              exigencias.filter((x) => x.vencida).length +
              vistorias.filter((v) => v.atrasada).length,
            vencendo:
              documentos.filter((d) => !d.vencido).length +
              exigencias.filter((x) => !x.vencida).length +
              vistorias.filter((v) => !v.atrasada).length,
            sem: semAvcb.length,
          }
        : null,
    },
    rondas: doMes && rondas,
    /** Null: a parte falhou. `total` é o de todos, para o "Ver todos". */
    vencidos: blocoDeVencidos,
    /**
     * As primeiras linhas da lista de Alertas, de todos os assuntos. Null: não
     * foi pedido, a parte falhou, ou a pessoa não tem Alertas.
     */
    pedeAtencao: blocoDeAtencao,
    mesAnterior,
    destaques:
      lista &&
      destaques.map((d) => ({
        ...paraATela(d),
        endereco: lugares.get(d.localId) ?? null,
      })),
    /** Para o brigadista: até 5 pavimentos sem dono. */
    livres: livres.slice(0, 5),
    haMaisLivres: livres.length > 5,
    unidades: meu?.unidades ?? [],
    /** Falso: "Seu acesso está pronto", sem ronda nenhuma ainda. */
    temRonda: meu?.temRonda ?? true,
  };
}
