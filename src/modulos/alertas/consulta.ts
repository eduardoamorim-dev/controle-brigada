import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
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
import { tipoDePainel } from "@/modulos/painel/comece";
import {
  documentosQueVencem,
  exigenciasQueVencem,
  prediosSemAvcb,
  vistoriasSemResultado,
} from "@/modulos/regularizacao/consulta";
import { nomeDoDocumento } from "@/modulos/regularizacao/regras";
import { nomesDosUsuarios } from "@/modulos/rondas/comum";
import { contarRondasComFalta, listarRondas } from "@/modulos/rondas/consulta";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import { oQueVence } from "@/modulos/treinamentos/consulta";
import { treinamento } from "@/modulos/treinamentos/schema";
import {
  contarNcsEmAlerta,
  contarPrazosEmAlerta,
  contarSemDecisao,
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
  alertasDeDocumento,
  alertasDeExigencia,
  alertasDeFalta,
  alertasDeTreinamento,
  alertasDeVistoria,
  filtrar,
  GRUPOS,
  type Grupo,
  numerosDosAlertas,
  QUANDOS,
  type Quando,
  type RondaEmAlerta,
  rondaPedeAtencao,
  totalDoResumo,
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
  // Com tipo de equipamento escolhido, documento sai: ele não tem tipo desses.
  const documentos = lugar.tipo
    ? []
    : await documentosQueVencem(ator, lugar, hoje);
  const semAvcb = lugar.tipo ? [] : await prediosSemAvcb(ator, lugar);
  const exigencias = lugar.tipo
    ? []
    : await exigenciasQueVencem(ator, lugar, hoje);
  const vistorias = lugar.tipo
    ? []
    : await vistoriasSemResultado(ator, lugar, hoje);
  return [
    ...alertas({ ...fontes, rondas }, hoje),
    ...alertasDosPredios(documentos, exigencias, vistorias, semAvcb),
  ];
}

/** O que a regularização dos prédios vira alerta, já lido no alcance. */
function alertasDosPredios(
  documentos: Awaited<ReturnType<typeof documentosQueVencem>>,
  exigencias: Awaited<ReturnType<typeof exigenciasQueVencem>>,
  vistorias: Awaited<ReturnType<typeof vistoriasSemResultado>>,
  semAvcb: Awaited<ReturnType<typeof prediosSemAvcb>>,
): Alerta[] {
  return [
    ...alertasDeDocumento(
      documentos.map(({ id, tipo, ...d }) => ({
        ...d,
        documentoId: id,
        documento: tipo,
      })),
    ),
    ...alertasDeExigencia(
      exigencias.map(({ id, ...x }) => ({ ...x, exigenciaId: id })),
    ),
    ...alertasDeVistoria(
      vistorias.map(({ id, ...x }) => ({ ...x, vistoriaId: id })),
    ),
    ...alertasDeFalta(semAvcb),
  ];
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
  // O nome do certificado sai em `pessoa`, como nas outras linhas.
  "nome",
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

/**
 * Quem nem vê equipamentos, não-conformidades nem rondas, nem acompanha os
 * treinamentos de alguém, não tem alertas.
 *
 * PROVISÓRIO: quem só participa de treinamentos não entra, mesmo com o próprio
 * certificado vencendo; ele o vê no Painel. Saber disso pede ler o banco, e
 * esta conta é feita sem ele, para o menu.
 */
export function temAlertas(ator: Ator) {
  return (
    [
      "equipamentos.ver",
      "nao_conformidades.ver",
      "rondas.ver",
      "rondas.aceitar_justificativa",
      "brigada.treinamentos",
      "regularizacao.ver",
      "regularizacao.gerir",
    ] as const
  ).some((p) => pode(ator, p));
}

/**
 * O número do sino: a soma do resumo no alto da aba Vencimentos, sem filtro
 * (`totalDoResumo` de `listarAlertas(ator).numeros`), para o layout de toda
 * página. Só lê: não passa pela virada do mês, e por isso a ronda de um mês que
 * ninguém abriu ainda não entra na conta. Null para quem não tem "Alertas" no
 * menu e para qualquer falha: o sino fica sem número, e a página abre.
 */
export async function contarAlertas(
  ator: Ator,
  hoje: Data = hojeEmBrasilia(),
): Promise<number | null> {
  if (tipoDePainel(ator) !== "cuida" || !temAlertas(ator)) return null;
  try {
    return await comContexto(contextoDe(ator), async (tx) => {
      // Roda em toda página: o banco recusa se alguma leitura daqui gravar.
      await tx.execute(sql`set transaction read only`);
      // Cada ronda que pede atenção passou ou vence em breve: conta uma vez.
      const hojeDaRonda = hojeDasRondas();
      const diasParaFechar = diasEntre(
        hojeDaRonda,
        ultimoDia(mesDe(hojeDaRonda)),
      );
      // Abertas de todos os tipos: é nelas que se espera uma decisão.
      const abertas = await rondasAbertas(tx, hojeDaRonda);
      const ids = abertas.map((r) => r.id);
      const rondas = pode(ator, "rondas.ver")
        ? await contarRondasComFalta(
            tx,
            ator,
            abertas.filter((r) =>
              rondaPedeAtencao(r.fazerAte < hojeDaRonda, diasParaFechar),
            ),
          )
        : 0;
      // Uma depois da outra: é uma conexão só, a desta transação.
      const prazos = await contarPrazosEmAlerta(tx, ator, hoje);
      const ncs = await contarNcsEmAlerta(tx, ator, hoje);
      // Sem data e sem prazo: contados no banco, porque as falhas do mês podem
      // ser milhares, quase todas já decididas.
      const semDecisao = await contarSemDecisao(tx, ator, ids);
      // As listas que sobram são curtas: vêm inteiras, pela mesma leitura da
      // tela, e passam pela mesma regra do resumo.
      const curtas = [
        ...alertasDosPredios(
          await documentosQueVencem(ator, {}, hoje, tx),
          await exigenciasQueVencem(ator, {}, hoje, tx),
          await vistoriasSemResultado(ator, {}, hoje, tx),
          await prediosSemAvcb(ator, {}, tx),
        ),
        ...dosCertificados(await oQueVence(ator, {}, hoje, tx)),
      ];
      return (
        rondas +
        prazos +
        ncs +
        semDecisao +
        totalDoResumo(numerosDosAlertas(curtas))
      );
    });
  } catch (erro) {
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[alertas] a contagem do sino falhou (${tipo})`);
    return null;
  }
}

/**
 * O mesmo corte que `levantar(ator, lugar)` faria no banco. Justificativa e
 * problema são do prédio onde aconteceram (`edificacaoId`).
 */
async function doLugar(
  ator: Ator,
  lugar: Lugar,
  lista: Alerta[],
  rondas: RondasDoMes,
  /** As chaves dos certificados de quem é do lugar; com tipo, nenhuma. */
  daquiPorCargo: Set<string>,
): Promise<Alerta[]> {
  const { unidadeId, edificacaoId, tipo } = lugar;
  if (!unidadeId && !edificacaoId && !tipo) return lista;
  // A ronda é da unidade: se falta algo nela num prédio, só o banco diz.
  const daqui = new Set(
    (
      await rondasParaAlerta(
        ator,
        lugar,
        rondas.filter((r) => !unidadeId || r.unidadeId === unidadeId),
      )
    ).map((r) => r.rondaId),
  );
  return lista.filter((a) =>
    a.linha === "treinamento"
      ? daquiPorCargo.has(a.chave)
      : a.linha === "ronda"
        ? daqui.has(a.rondaId)
        : a.linha === "documento" ||
            a.linha === "sem_documento" ||
            a.linha === "exigencia" ||
            a.linha === "vistoria"
          ? !tipo &&
            (!unidadeId || a.unidadeId === unidadeId) &&
            (!edificacaoId || a.edificacaoId === edificacaoId)
          : (!unidadeId || a.unidadeId === unidadeId) &&
            (!edificacaoId || a.edificacaoId === edificacaoId) &&
            (!tipo || a.tipo === tipo),
  );
}

/** Os certificados que a pessoa acompanha (e os dela), já como alertas. */
async function treinamentosQueVencem(
  ator: Ator,
  lugar: { unidadeId?: string; edificacaoId?: string },
  hoje: Data,
): Promise<Alerta[]> {
  return dosCertificados(await oQueVence(ator, lugar, hoje));
}

/** Sem data de validade o certificado não vence, e não é alerta. */
function dosCertificados(
  lista: Awaited<ReturnType<typeof oQueVence>>,
): Alerta[] {
  return alertasDeTreinamento(
    lista.flatMap((c) =>
      c.venceEm
        ? [
            {
              membroId: c.membroId,
              nome: c.nome,
              tipoId: c.tipoId,
              curso: c.tipo,
              venceEm: c.venceEm,
              vencido: c.situacao === "vencido",
              treinamentoId: c.treinamentoId,
            },
          ]
        : [],
    ),
  );
}

/** Onde foi a turma de cada certificado, só das que a pessoa pode abrir. */
async function lugaresDasTurmas(tx: Transacao, lista: Alerta[]) {
  const ids = lista.flatMap((a) =>
    a.linha === "treinamento" && a.treinamentoId ? [a.treinamentoId] : [],
  );
  const lugares = new Map<string, NonNullable<LinhaDeAlerta["endereco"]>>();
  if (ids.length === 0) return lugares;
  const turmas = await tx
    .select({
      id: treinamento.id,
      unidade: unidade.nome,
      edificacao: edificacao.nome,
    })
    .from(treinamento)
    // Turma da empresa inteira não tem unidade: fica sem endereço.
    .innerJoin(unidade, eq(unidade.id, treinamento.unidadeId))
    .leftJoin(edificacao, eq(edificacao.id, treinamento.edificacaoId))
    .where(inArray(treinamento.id, ids));
  for (const t of turmas) {
    lugares.set(t.id, {
      unidade: t.unidade,
      edificacao: t.edificacao ?? "",
      caminho: [],
    });
  }
  return lugares;
}

/** Quantos há em cada aba: a mesma conta do filtro "Quando" sozinho. */
function contarAbas(lista: Alerta[]) {
  const com = (q: Quando) => lista.filter((a) => a.quando.includes(q)).length;
  return {
    todos: lista.length,
    passou: com("passou"),
    proximos: com("proximos"),
    sem_data: com("sem_data"),
  };
}

function contarGrupos(lista: Alerta[]) {
  const grupos = Object.fromEntries(GRUPOS.map((g) => [g, 0])) as Record<
    Grupo,
    number
  >;
  for (const a of lista) grupos[a.grupo] += 1;
  return grupos;
}

/** O que a pessoa pode em cada prédio, e de onde pode mostrar o endereço. */
async function quemVe(tx: Transacao, ator: Ator) {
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
  return { posso, localDe };
}

/** Os alertas já escolhidos viram as linhas da tela. */
async function emLinhas(
  tx: Transacao,
  alertasDaTela: Alerta[],
  posso: Awaited<ReturnType<typeof quemVe>>["posso"],
  enderecoDe: (a: Alerta) => LinhaDeAlerta["endereco"],
): Promise<LinhaDeAlerta[]> {
  const usuarioDoMembro = new Map(
    (
      await tx.select({ id: membro.id, usuario: membro.usuarioId }).from(membro)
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
    alertasDaTela.flatMap((a) => quem(a) ?? []),
  );
  return alertasDaTela.map(
    (a): LinhaDeAlerta => ({
      ...paraATela(a),
      endereco:
        a.linha === "documento" ||
        a.linha === "sem_documento" ||
        a.linha === "exigencia" ||
        a.linha === "vistoria"
          ? // Quem levantou o documento ou a falta já conferiu quem vê o prédio.
            { unidade: a.unidade, edificacao: a.edificacao, caminho: [] }
          : enderecoDe(a),
      pessoa:
        a.linha === "treinamento"
          ? // Quem levantou o certificado já conferiu quem vê a pessoa.
            a.nome
          : "edificacaoId" in a && posso(a.edificacaoId, "brigada.ver")
            ? (nomes.get(quem(a) ?? "") ?? null)
            : null,
    }),
  );
}

/** Linhas como as da lista, para quem já levantou os alertas (o Painel). */
export function linhasDosAlertas(ator: Ator, escolhidos: Alerta[]) {
  return comContexto(contextoDe(ator), async (tx) => {
    const { posso, localDe } = await quemVe(tx, ator);
    const lugares = await enderecos(
      tx,
      escolhidos.flatMap((a) => localDe(a) ?? []),
    );
    return emLinhas(
      tx,
      escolhidos,
      posso,
      (a) => lugares.get(localDe(a) ?? "") ?? null,
    );
  });
}

/** O bloco é um resumo: a lista inteira é a de Alertas, por página. */
export const LINHAS_DO_PEDE_ATENCAO = 5;
export const TETO_DO_PEDE_ATENCAO = 20;

/**
 * "Pede atenção", do Início: as primeiras linhas da lista de Alertas, na mesma
 * ordem e com o mesmo corte, para quem já levantou os alertas do lugar (o
 * Painel). Junta os certificados, que o Painel não levanta. `total` é o de
 * `listarAlertas` com a mesma unidade e sem outro filtro: é o número do "Ver
 * todos". Null para quem não tem Alertas.
 */
export async function pedeAtencao(
  ator: Ator,
  { unidadeId }: { unidadeId?: string },
  levantados: Alerta[],
  linhas: number = LINHAS_DO_PEDE_ATENCAO,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ total: number; itens: LinhaDeAlerta[] } | null> {
  if (!temAlertas(ator)) return null;
  const quantas = Math.min(
    Math.max(1, Math.trunc(linhas) || LINHAS_DO_PEDE_ATENCAO),
    TETO_DO_PEDE_ATENCAO,
  );
  const certificados = await treinamentosQueVencem(
    ator,
    ehId(unidadeId) ? { unidadeId: unidadeId.toLowerCase() } : {},
    hoje,
  );
  const lista = filtrar([...levantados, ...certificados], {});
  const primeiras = lista.slice(0, quantas);
  return comContexto(contextoDe(ator), async (tx) => {
    const { posso, localDe } = await quemVe(tx, ator);
    const lugares = await enderecos(
      tx,
      primeiras.flatMap((a) => localDe(a) ?? []),
    );
    const dasTurmas = await lugaresDasTurmas(tx, primeiras);
    return {
      total: lista.length,
      itens: await emLinhas(tx, primeiras, posso, (a) =>
        a.linha === "treinamento"
          ? (dasTurmas.get(a.treinamentoId ?? "") ?? null)
          : (lugares.get(localDe(a) ?? "") ?? null),
      ),
    };
  });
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
  // Id torto é ignorado aqui, de uma vez: cada fonte o trataria de um jeito. Em
  // minúsculas, porque o corte abaixo compara texto, e o banco não olha a caixa.
  const id = (v: unknown) => (ehId(v) ? v.toLowerCase() : undefined);
  const lugar = {
    unidadeId: id(filtros.unidadeId),
    edificacaoId: id(filtros.edificacaoId),
    tipo: TIPOS.find((t) => t === filtros.tipo),
  };
  // Uma leitura só, da empresa no alcance: as abas e a lista saem dela, e o
  // filtro da barra é um corte aqui.
  const rondas = pode(ator, "rondas.ver")
    ? (await listarRondas(ator)).rondas
    : [];
  const hoje = hojeEmBrasilia();
  // Juntas, cada uma na sua conexão: os certificados somavam 250 ms à lista
  // de uma empresa com 100 mil presenças.
  // O certificado é da pessoa, e a pessoa é do lugar pelos cargos dela: a
  // mesma conta do Painel. Com tipo de equipamento, sai de propósito.
  const { unidadeId, edificacaoId } = lugar;
  const [deEquipamentos, deTreinamentos, doLugarPedido] = await Promise.all([
    levantar(ator, {}, hoje, rondas),
    treinamentosQueVencem(ator, {}, hoje),
    lugar.tipo || !(unidadeId || edificacaoId)
      ? []
      : treinamentosQueVencem(ator, { unidadeId, edificacaoId }, hoje),
  ]);
  const semFiltro = [...deEquipamentos, ...deTreinamentos];
  const daquiPorCargo = new Set(doLugarPedido.map((a) => a.chave));
  const tudo = await doLugar(ator, lugar, semFiltro, rondas, daquiPorCargo);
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
    const { posso, localDe } = await quemVe(tx, ator);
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
          // O certificado se acha pela pessoa e pelo curso; o lugar da turma
          // só é lido para a página.
          a.linha === "treinamento" ? `${a.nome} ${a.curso}` : "",
          // O documento traz o lugar consigo: o prédio é o endereço dele.
          a.linha === "documento"
            ? `${nomeDoDocumento({ tipo: a.documento, numero: a.numero })} ${a.unidade} ${a.edificacao}`
            : "",
          a.linha === "exigencia"
            ? `${a.texto} ${a.unidade} ${a.edificacao}`
            : "",
          a.linha === "vistoria" ? `vistoria ${a.unidade} ${a.edificacao}` : "",
          a.linha === "sem_documento"
            ? `sem AVCB CLCB ${a.unidade} ${a.edificacao}`
            : "",
          e ? [e.unidade, e.edificacao, ...e.caminho].join(" ") : "",
        ]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(busca);
      });
    }
    const daPagina = lista.slice(desde, desde + ALERTAS_POR_PAGINA);

    const dasTurmas = await lugaresDasTurmas(tx, daPagina);
    const itens = await emLinhas(tx, daPagina, posso, (a) =>
      a.linha === "treinamento"
        ? (dasTurmas.get(a.treinamentoId ?? "") ?? null)
        : enderecoDe(a),
    );
    const predios = await tx.select().from(edificacao);
    const alcancados = predios.filter((p) =>
      posso(
        p.id,
        "equipamentos.ver",
        "rondas.ver",
        // Quem só cuida dos documentos também filtra pelo prédio.
        "regularizacao.ver",
        "regularizacao.gerir",
      ),
    );
    const unidades = await tx.select().from(unidade);
    const comPredio = new Set(alcancados.map((p) => p.unidadeId));
    return {
      numeros: numerosDosAlertas(tudo),
      /** Sem os filtros da barra: não muda enquanto a pessoa filtra. */
      abas: contarAbas(semFiltro),
      /** Do total filtrado, e não só da página. */
      grupos: contarGrupos(lista),
      total: lista.length,
      temMais: desde + daPagina.length < lista.length,
      itens,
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
