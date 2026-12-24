import "server-only";
import { comContexto } from "@/db/cliente";
import { enderecos } from "@/modulos/equipamentos/comum";
import {
  type Data,
  diasEntre,
  hojeEmBrasilia,
  somarDias,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import { alcancesDasEdificacoes } from "@/modulos/organizacoes/servico";
import { nomesDosUsuarios } from "@/modulos/rondas/comum";
import { listarRondas } from "@/modulos/rondas/consulta";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import {
  justificativasEsperando,
  type Lugar,
  ncsAbertas,
  prazosEmAlerta,
  problemasSemDecisao,
  rondasAbertas,
} from "./dados";
import { faltaPorPavimento } from "./falta";
import {
  type Alerta,
  ASSUNTOS,
  type Assunto,
  alertas,
  filtrar,
  numerosDosAlertas,
  QUANDOS,
  type Quando,
  type RondaEmAlerta,
} from "./regras";

export const ALERTAS_POR_PAGINA = 50;

const ultimoDia = (mes: string) => somarDias(`${somarAoMes(mes, 1)}-01`, -1);

type RondasDoMes = Awaited<ReturnType<typeof listarRondas>>["rondas"];

/**
 * As rondas abertas com os mesmos números da tela de Rondas. Com edificação,
 * só as que têm algo faltando nela.
 */
export async function rondasParaAlerta(
  ator: Ator,
  lugar: Lugar,
  /** Para quem já leu a lista: ela é a parte cara. */
  lidas?: RondasDoMes,
): Promise<RondaEmAlerta[]> {
  if (!pode(ator, "rondas.ver")) return [];
  const hoje = hojeDasRondas();
  const rondas =
    lidas ?? (await listarRondas(ator, { unidadeId: lugar.unidadeId })).rondas;
  let abertas = rondas.filter(
    (r) => r.aberta && (!lugar.tipo || r.tipo === lugar.tipo),
  );
  if (lugar.edificacaoId && abertas.length > 0) {
    const nela = await comContexto(contextoDe(ator), async (tx) => {
      const linhas = await rondasAbertas(tx, hoje);
      const falta = await faltaPorPavimento(tx, ator, linhas);
      return new Set(
        falta
          .filter((p) => p.edificacaoId === lugar.edificacaoId)
          .map((p) => p.rondaId),
      );
    });
    abertas = abertas.filter((r) => nela.has(r.id));
  }
  return abertas.map((r) => ({
    rondaId: r.id,
    tipo: r.tipo as Tipo,
    unidadeId: r.unidadeId,
    unidade: r.unidade ?? "",
    total: r.total,
    resolvidos: r.resolvidos,
    fazerAte: r.fazerAte,
    atrasada: r.situacao === "atrasada",
    diasParaFechar: diasEntre(hoje, ultimoDia(mesDe(hoje))),
  }));
}

/** Tudo o que é alerta para a pessoa, no lugar pedido. */
export async function levantar(
  ator: Ator,
  lugar: Lugar,
  hoje: Data = hojeEmBrasilia(),
  lidas?: RondasDoMes,
): Promise<Alerta[]> {
  const rondas = await rondasParaAlerta(ator, lugar, lidas);
  const fontes = await comContexto(contextoDe(ator), async (tx) => {
    const ids = (await rondasAbertas(tx, hojeDasRondas())).map((r) => r.id);
    return {
      prazos: await prazosEmAlerta(tx, ator, lugar, hoje),
      ncs: await ncsAbertas(tx, ator, lugar),
      justificativas: await justificativasEsperando(tx, ator, lugar, ids),
      problemas: await problemasSemDecisao(tx, ator, lugar, ids),
    };
  });
  return alertas({ ...fontes, rondas }, hoje);
}

export type FiltrosDeAlertas = {
  assunto?: string;
  quando?: string;
  /** Só com o assunto Respostas: "justificativa" ou "problema". */
  resposta?: string;
  tipo?: string;
  unidadeId?: string;
  edificacaoId?: string;
  /** Código, problema ou lugar. */
  busca?: string;
  pagina?: number;
};

/** Ids que o servidor usa para montar a linha e que não saem dele. */
const SO_DO_SERVIDOR = [
  "localId",
  "edificacaoAtualId",
  "porUsuarioId",
  "responsavelId",
] as const;

type ParaATela<T> = T extends unknown
  ? Omit<T, (typeof SO_DO_SERVIDOR)[number]> &
      (T extends { linha: "nc" } ? { temResponsavel: boolean } : unknown)
  : never;

/** A tela é um componente de cliente: tudo o que entra nela vai ao navegador. */
export function paraATela<T extends Alerta>(a: T): ParaATela<T> {
  const saida: Record<string, unknown> = Object.fromEntries(
    Object.entries(a).filter(
      ([chave]) => !(SO_DO_SERVIDOR as readonly string[]).includes(chave),
    ),
  );
  if (a.linha === "nc") saida.temResponsavel = Boolean(a.responsavelId);
  return saida as ParaATela<T>;
}

export type LinhaDeAlerta = ParaATela<Alerta> & {
  /** Null na ronda, que é da unidade. */
  endereco: {
    unidade: string;
    edificacao: string;
    caminho: string[];
  } | null;
  /** Responsável da NC, ou quem mandou a justificativa; só com brigada.ver. */
  pessoa: string | null;
};

/** Quem nem vê equipamentos, não-conformidades nem rondas não tem alertas. */
export function temAlertas(ator: Ator) {
  return (
    [
      "equipamentos.ver",
      "nao_conformidades.ver",
      "rondas.ver",
      "rondas.aceitar_justificativa",
    ] as const
  ).some((p) => pode(ator, p));
}

export async function listarAlertas(
  ator: Ator,
  filtros: FiltrosDeAlertas = {},
) {
  if (!temAlertas(ator)) throw new AcessoNegado("equipamentos.ver");
  const assunto = ASSUNTOS.find((a) => a === filtros.assunto) as
    | Assunto
    | undefined;
  const quando = QUANDOS.find((q) => q === filtros.quando) as
    | Quando
    | undefined;
  const lugar = {
    unidadeId: filtros.unidadeId,
    edificacaoId: filtros.edificacaoId,
    tipo: TIPOS.find((t) => t === filtros.tipo),
  };
  const tudo = await levantar(ator, lugar);
  const resposta = (["justificativa", "problema"] as const).find(
    (r) => r === filtros.resposta,
  );
  let lista = filtrar(tudo, { assunto, quando }).filter(
    (a) => !resposta || a.linha === resposta,
  );
  const busca = (typeof filtros.busca === "string" ? filtros.busca : "")
    .trim()
    .slice(0, 80)
    .toLocaleLowerCase("pt-BR");
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    100_000,
  );
  const desde = pagina * ALERTAS_POR_PAGINA;

  return comContexto(contextoDe(ator), async (tx) => {
    const alcances = await alcancesDasEdificacoes(ator, tx);
    const posso = (id: string, ...permissoes: Permissao[]) => {
      const alcance = alcances.get(id);
      return Boolean(alcance && permissoes.some((p) => pode(ator, p, alcance)));
    };
    // Justificativa e problema são do prédio onde aconteceram. O endereço é o
    // de hoje: só para quem vê equipamentos ou rondas onde ele está agora.
    const localDe = (a: Alerta) => {
      if (!("localId" in a)) return null;
      if (
        "edificacaoAtualId" in a &&
        !posso(a.edificacaoAtualId, "equipamentos.ver", "rondas.ver")
      ) {
        return null;
      }
      return a.localId;
    };
    // Buscar por lugar pede o endereço de tudo; sem busca, só o da página.
    const comLugar = busca
      ? lista
      : lista.slice(desde, desde + ALERTAS_POR_PAGINA);
    const lugares = await enderecos(
      tx,
      comLugar.flatMap((a) => localDe(a) ?? []),
    );
    const enderecoDe = (a: Alerta) => lugares.get(localDe(a) ?? "") ?? null;
    if (busca) {
      lista = lista.filter((a) => {
        const e = enderecoDe(a);
        return [
          "codigo" in a ? a.codigo : "",
          a.linha === "nc" ? `${a.titulo} nº ${a.numero}` : "",
          a.linha === "problema" ? a.problema : "",
          a.linha === "ronda" ? a.unidade : "",
          e ? [e.unidade, e.edificacao, ...e.caminho].join(" ") : "",
        ]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(busca);
      });
    }
    const daPagina = lista.slice(desde, desde + ALERTAS_POR_PAGINA);

    const usuarioDoMembro = new Map(
      (
        await tx
          .select({ id: membro.id, usuario: membro.usuarioId })
          .from(membro)
      ).map((m) => [m.id, m.usuario]),
    );
    const quem = (a: Alerta) =>
      a.linha === "nc"
        ? usuarioDoMembro.get(a.responsavelId ?? "")
        : a.linha === "justificativa"
          ? a.porUsuarioId
          : undefined;
    const nomes = await nomesDosUsuarios(
      tx,
      daPagina.flatMap((a) => quem(a) ?? []),
    );
    const predios = await tx.select().from(edificacao);
    const alcancados = predios.filter((p) =>
      posso(p.id, "equipamentos.ver", "rondas.ver"),
    );
    const unidades = await tx.select().from(unidade);
    const comPredio = new Set(alcancados.map((p) => p.unidadeId));
    return {
      numeros: numerosDosAlertas(tudo),
      total: lista.length,
      temMais: desde + daPagina.length < lista.length,
      itens: daPagina.map(
        (a): LinhaDeAlerta => ({
          ...paraATela(a),
          endereco: enderecoDe(a),
          pessoa:
            "edificacaoId" in a && posso(a.edificacaoId, "brigada.ver")
              ? (nomes.get(quem(a) ?? "") ?? null)
              : null,
        }),
      ),
      opcoes: {
        unidades: unidades
          .filter((u) => comPredio.has(u.id))
          .map((u) => ({ id: u.id, nome: u.nome })),
        edificacoes: alcancados.map((p) => ({
          id: p.id,
          nome: p.nome,
          unidadeId: p.unidadeId,
        })),
      },
    };
  });
}
