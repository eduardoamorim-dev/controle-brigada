import "server-only";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { alcancaNoBanco } from "@/modulos/atas/comum";
import {
  ata,
  ataAssinatura,
  ataDeliberacao,
  ataParticipante,
} from "@/modulos/atas/schema";
import { montarCsv } from "@/modulos/auditoria/csv";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { descrever } from "@/modulos/equipamentos/atributos";
import { type Endereco, enderecos } from "@/modulos/equipamentos/comum";
import {
  DO_PRAZO,
  DO_TIPO,
  ehData,
  hojeEmBrasilia,
  PRAZOS,
  pior,
  SITUACOES,
  type Situacao,
  type SituacaoDePrazo,
  situacaoDoPrazo,
  somarDias,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { equipamento, prazo } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { contem, type Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { equipeNa } from "@/modulos/organizacoes/pessoas";
import {
  AcessoNegado,
  type Ator,
  concessoesPara,
  pode,
} from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  edificacao,
  membro,
  organizacao,
  unidade,
} from "@/modulos/organizacoes/schema";
import { temRegularizacao } from "@/modulos/regularizacao/comum";
import {
  CHAVES_DOS_PROCESSOS,
  CHAVES_DOS_TIPOS,
  SITUACOES as SITUACOES_DO_DOCUMENTO,
  SITUACOES_DO_PROCESSO,
  TIPOS_DE_DOCUMENTO,
  TIPOS_DE_PROCESSO,
  type TipoDeDocumento,
  type TipoDeProcesso,
} from "@/modulos/regularizacao/regras";
import { nomesDosUsuarios } from "@/modulos/rondas/comum";
import {
  GRAVIDADES,
  type Gravidade,
  SITUACOES_DA_NC,
  type SituacaoDaNc,
} from "@/modulos/rondas/regras";
import { inspecao, naoConformidade, ronda } from "@/modulos/rondas/schema";
import { pessoasDaEmpresa } from "@/modulos/treinamentos/comum";
import { certificados as certificadosDaEmpresa } from "@/modulos/treinamentos/consulta";
import type { SituacaoDoCertificado } from "@/modulos/treinamentos/regras";
import {
  participacao,
  tipoDeTreinamento,
  treinamento,
} from "@/modulos/treinamentos/schema";
import * as daRegularizacao from "./regularizacao";
import {
  type ArquivoDoRelatorio,
  DA_SITUACAO_DO_DOCUMENTO,
  DA_SITUACAO_DO_PREDIO,
  type FiltrosDoRelatorio,
  type FolhaDoRelatorio,
  LINHAS_NA_FOLHA,
  RELATORIOS,
  RELATORIOS_NA_FOLHA,
  RELATORIOS_NA_FRASE,
  type Relatorio,
  type RelatorioNaFolha,
  SITUACOES_DA_ATA_NO_RELATORIO,
  SITUACOES_DA_EXIGENCIA_NO_RELATORIO,
  SITUACOES_DA_TURMA_NO_RELATORIO,
  SITUACOES_DO_CERTIFICADO_NO_RELATORIO,
  SITUACOES_DO_PREDIO_NO_RELATORIO,
} from "./tipos";

// Os relatórios em CSV. Cada linha sai só se a pessoa, naquele lugar, vê o dado
// e pode tirar relatório dele.
//
// PROVISÓRIO, até o dono decidir; em cada um ficou a opção mais restritiva:
// 1. "Exportar em PDF e CSV" só vale na empresa inteira, como no catálogo e no
//    arquivo da auditoria. A alternativa é valer também num lugar.
// 2. O arquivo pede "Gerar relatório" E "Exportar": ainda não há relatório na
//    tela que separe os dois.
// 3. Em pessoas, quem gera só num lugar leva só os cargos dados dentro dele, e
//    não os que vêm de cima, ainda que a lista os mostre.

export const LINHAS_POR_ARQUIVO = 10_000;
const ARQUIVOS_POR_HORA = 20;

/** Os que saem de um prédio, com uma permissão de ver só. */
type DaRegularizacao = "documentos" | "processos" | "exigencias" | "predios";
type DePredio = Exclude<
  Relatorio,
  "atas" | "turmas" | "certificados" | DaRegularizacao
>;

/** O que se precisa ver para o relatório de cada um. */
const VER: Record<DePredio, Permissao> = {
  equipamentos: "equipamentos.ver",
  inspecoes: "rondas.ver",
  "nao-conformidades": "nao_conformidades.ver",
  pessoas: "brigada.ver",
};

/** Estas cortam as linhas pelo lugar de cada uma. */
const noLugarDe = (qual: DePredio): Permissao[] => [
  VER[qual],
  "relatorios.gerar",
];

/** A ata se vê com uma ou com outra, como na lista de atas. */
const VE_ATAS = ["brigada.ver", "brigada.atas"] as const;

/** A turma, do mesmo jeito, como na lista de treinamentos. */
const VE_TURMAS = ["brigada.ver", "brigada.treinamentos"] as const;

/** O certificado é de uma pessoa: sai para quem a vê e gera relatório nela. */
const DO_CERTIFICADO = ["brigada.ver", "relatorios.gerar"] as const;

/** A regularização se vê com uma ou com outra: quem cuida também vê. */
const VE_REGULARIZACAO = ["regularizacao.ver", "regularizacao.gerir"] as const;

/** Esta se pergunta na empresa inteira. */
const EXPORTAR = "relatorios.exportar" as const;

/** O que falta à pessoa para tirar este relatório de algum lugar. */
function faltaPara(ator: Ator, qual: Relatorio): Permissao | undefined {
  if (!pode(ator, EXPORTAR, {})) return EXPORTAR;
  if (qual === "atas") {
    if (!VE_ATAS.some((p) => pode(ator, p))) return "brigada.ver";
    return pode(ator, "relatorios.gerar") ? undefined : "relatorios.gerar";
  }
  if (qual === "turmas") {
    if (!VE_TURMAS.some((p) => pode(ator, p))) return "brigada.ver";
    return pode(ator, "relatorios.gerar") ? undefined : "relatorios.gerar";
  }
  if (qual === "certificados") {
    return DO_CERTIFICADO.find((p) => !pode(ator, p));
  }
  if (
    qual === "documentos" ||
    qual === "processos" ||
    qual === "exigencias" ||
    qual === "predios"
  ) {
    if (!temRegularizacao(ator)) return "regularizacao.ver";
    return pode(ator, "relatorios.gerar") ? undefined : "relatorios.gerar";
  }
  return noLugarDe(qual).find((p) => !pode(ator, p));
}

/** Para a tela mostrar o botão. */
export function podeExportarRelatorio(ator: Ator, qual: Relatorio): boolean {
  return !faltaPara(ator, qual);
}

/** A condição de banco para um lugar. Undefined: tudo. Falso: nada. */
function ondeAlcanca(
  ator: Ator,
  permissao: Permissao,
  predio: AnyPgColumn,
  unidade: AnyPgColumn,
) {
  const concessoes = concessoesPara(ator, permissao);
  if (concessoes.some((c) => !c.unidadeId)) return undefined;
  if (concessoes.length === 0) return sql`false`;
  return or(
    ...concessoes.map((c) =>
      c.edificacaoId
        ? eq(predio, c.edificacaoId)
        : eq(unidade, c.unidadeId as string),
    ),
  );
}

/** Ver o dado e gerar relatório, os dois no lugar de cada linha. */
const noRelatorio = (ator: Ator, qual: DePredio, predio: AnyPgColumn) =>
  and(
    ...noLugarDe(qual).map((p) =>
      ondeAlcanca(ator, p, predio, edificacao.unidadeId),
    ),
  );

/** O que cada relatório aplica. Preenchido fora disto é recusado. */
const USA: Record<Relatorio, readonly (keyof FiltrosDoRelatorio)[]> = {
  equipamentos: ["situacao", "tipo", "unidadeId", "edificacaoId"],
  inspecoes: ["de", "ate", "tipo", "unidadeId", "edificacaoId"],
  "nao-conformidades": [
    "de",
    "ate",
    "situacao",
    "tipo",
    "unidadeId",
    "edificacaoId",
  ],
  pessoas: ["unidadeId", "edificacaoId"],
  atas: ["de", "ate", "situacao", "unidadeId", "edificacaoId"],
  turmas: ["de", "ate", "situacao", "unidadeId", "edificacaoId"],
  certificados: ["situacao", "unidadeId", "edificacaoId"],
  documentos: ["de", "ate", "situacao", "tipo", "unidadeId", "edificacaoId"],
  processos: ["de", "ate", "situacao", "tipo", "unidadeId", "edificacaoId"],
  exigencias: ["de", "ate", "situacao", "tipo", "unidadeId", "edificacaoId"],
  predios: ["situacao", "unidadeId", "edificacaoId"],
};

const SITUACOES_DE: Partial<Record<Relatorio, readonly string[]>> = {
  equipamentos: SITUACOES,
  "nao-conformidades": SITUACOES_DA_NC,
  atas: SITUACOES_DA_ATA_NO_RELATORIO,
  turmas: SITUACOES_DA_TURMA_NO_RELATORIO,
  certificados: SITUACOES_DO_CERTIFICADO_NO_RELATORIO,
  documentos: SITUACOES_DO_DOCUMENTO,
  processos: Object.keys(SITUACOES_DO_PROCESSO),
  exigencias: SITUACOES_DA_EXIGENCIA_NO_RELATORIO,
  predios: SITUACOES_DO_PREDIO_NO_RELATORIO,
};

/** O "tipo" é o do equipamento, menos nos da regularização. */
const TIPOS_DE: Partial<Record<Relatorio, readonly string[]>> = {
  documentos: CHAVES_DOS_TIPOS,
  processos: CHAVES_DOS_PROCESSOS,
  exigencias: CHAVES_DOS_PROCESSOS,
};

/**
 * Do navegador vem qualquer coisa. Um filtro que não se reconhece é recusado, e
 * nunca ignorado: ignorado, o arquivo sairia com mais do que a pessoa pediu. O
 * que volta é o que o relatório aplica, e é o que vai para a auditoria.
 */
function lerFiltros(qual: Relatorio, bruto: unknown): FiltrosDoRelatorio {
  if (typeof bruto !== "object" || bruto === null || Array.isArray(bruto)) {
    throw new RegraDeNegocio("Filtro inválido.", "filtros");
  }
  const lidos: FiltrosDoRelatorio = {};
  for (const [nome, valor] of Object.entries(bruto)) {
    if (valor === undefined || valor === null || valor === "") continue;
    const campo = USA[qual].find((c) => c === nome);
    if (!campo) {
      throw new RegraDeNegocio(
        "Este relatório não usa esse filtro.",
        Object.values(USA)
          .flat()
          .find((c) => c === nome) ?? "filtros",
      );
    }
    const recusar = (frase: string) => new RegraDeNegocio(frase, campo);
    if (typeof valor !== "string") throw recusar("Filtro inválido.");
    if (campo === "de" || campo === "ate") {
      if (!ehData(valor)) throw recusar("Data inválida.");
      lidos[campo] = valor;
    } else if (campo === "tipo") {
      if (!(TIPOS_DE[qual] ?? TIPOS).includes(valor)) {
        throw recusar("Este tipo não existe.");
      }
      lidos[campo] = valor;
    } else if (campo === "situacao") {
      if (!SITUACOES_DE[qual]?.includes(valor)) {
        throw recusar("Esta situação não existe.");
      }
      lidos[campo] = valor;
    } else {
      if (!ehId(valor)) throw recusar("Este lugar não existe.");
      lidos[campo] = valor.toLowerCase();
    }
  }
  if (lidos.de && lidos.ate && lidos.de > lidos.ate) {
    throw new RegraDeNegocio("A data final vem antes da inicial.", "ate");
  }
  return lidos;
}

const lugarPedido = (f: FiltrosDoRelatorio, predio: AnyPgColumn) =>
  and(
    f.unidadeId ? eq(edificacao.unidadeId, f.unidadeId) : undefined,
    f.edificacaoId ? eq(predio, f.edificacaoId) : undefined,
  );

/** Os dois dias entram, no horário de Brasília. */
function noPeriodo(coluna: AnyPgColumn, { de, ate }: FiltrosDoRelatorio) {
  const inicio = (dia: string) =>
    sql`(${dia}::date::timestamp at time zone 'America/Sao_Paulo')`;
  return and(
    de ? gte(coluna, inicio(de)) : undefined,
    ate ? lt(coluna, inicio(somarDias(ate, 1))) : undefined,
  );
}

const data = (d: string | null | undefined) =>
  d ? d.split("-").reverse().join("/") : "";
const diaDe = (d: Date | null) => (d ? data(hojeEmBrasilia(d)) : "");
const horaDe = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});
const onde = (e: Endereco | undefined) => [
  e?.unidade ?? "",
  e?.edificacao ?? "",
  e?.caminho.join(" > ") ?? "",
];
const ONDE = ["Unidade", "Edificação", "Local"];

/** O tipo de uma linha, no singular: "Extintor". */
const nomeDoTipo = (tipo: Tipo) =>
  DO_TIPO[tipo].um.replace(/^./, (l) => l.toLocaleUpperCase("pt-BR"));

const DA_SITUACAO: Record<Situacao, string> = {
  em_uso: "Em uso",
  manutencao: "Em manutenção",
  retirado: "Retirado",
};
const DO_AVISO: Record<SituacaoDePrazo, string> = {
  vencido: "Vencido",
  breve: "Vence em breve",
  sem_data: "Sem data",
  em_dia: "Em dia",
};
const DA_NC: Record<SituacaoDaNc, string> = {
  aberta: "Aberta",
  em_atendimento: "Em atendimento",
  concluida: "Concluída",
};
const DA_GRAVIDADE: Record<Gravidade, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

type Tabela = { colunas: string[]; linhas: string[][]; total: number };

async function equipamentos(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const tipo = TIPOS.find((t) => t === f.tipo);
  const situacao = SITUACOES.find((s) => s === f.situacao);
  // O pavimento de cada local, para ordenar antes do teto.
  const pavimento = sql`(with recursive p as (
      select id, id as raiz, ordem, nome from ${local} where pai_id is null
      union all
      select f.id, p.raiz, p.ordem, p.nome from ${local} f join p on f.pai_id = p.id
    ) select * from p) as pavimento`;
  const filtro = and(
    noRelatorio(ator, "equipamentos", equipamento.edificacaoId),
    lugarPedido(f, equipamento.edificacaoId),
    tipo ? eq(equipamento.tipo, tipo) : undefined,
    // Como a lista: sem dizer, o que não foi retirado.
    situacao
      ? eq(equipamento.situacao, situacao)
      : ne(equipamento.situacao, "retirado"),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(filtro),
  );
  const lidos = await semLacoAninhado(tx, () =>
    tx
      .select({ q: equipamento })
      .from(equipamento)
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .innerJoin(unidade, eq(unidade.id, edificacao.unidadeId))
      .leftJoin(pavimento, sql`pavimento.id = ${equipamento.localId}`)
      .where(filtro)
      .orderBy(
        unidade.nome,
        unidade.id,
        edificacao.nome,
        edificacao.id,
        sql`pavimento.ordem`,
        sql`pavimento.nome`,
        sql`pavimento.raiz`,
        sql`${equipamento.codigoOrdem} collate "C"`,
        equipamento.id,
      )
      .limit(teto),
  );
  const ids = lidos.map((l) => l.q.id);
  const prazos = ids.length
    ? await tx
        .select()
        .from(prazo)
        .where(and(inArray(prazo.equipamentoId, ids), eq(prazo.ativo, true)))
    : [];
  const dele = new Map<string, typeof prazos>();
  for (const p of prazos) {
    const lista = dele.get(p.equipamentoId);
    if (lista) lista.push(p);
    else dele.set(p.equipamentoId, [p]);
  }
  const lugares = await enderecos(
    tx,
    lidos.map((l) => l.q.localId),
  );
  const hoje = hojeEmBrasilia();
  return {
    colunas: [
      "Código",
      "Tipo",
      "Descrição",
      "Situação",
      ...ONDE,
      "Ponto de referência",
      "Situação do prazo",
      ...PRAZOS.flatMap((p) => [
        `${DO_PRAZO[p].nome}: feito em`,
        `${DO_PRAZO[p].nome}: vence em`,
      ]),
    ],
    linhas: lidos.map(({ q }) => {
      const seus = dele.get(q.id) ?? [];
      const grave =
        q.situacao === "retirado"
          ? null
          : pior(seus.map((p) => situacaoDoPrazo(p.venceEm, hoje)));
      return [
        q.codigo,
        nomeDoTipo(q.tipo),
        descrever(q.tipo, q.atributos),
        DA_SITUACAO[q.situacao],
        ...onde(lugares.get(q.localId)),
        q.referencia ?? "",
        grave ? DO_AVISO[grave] : "",
        ...PRAZOS.flatMap((nome) => {
          const p = seus.find((x) => x.tipo === nome);
          return [data(p?.feitoEm), data(p?.venceEm)];
        }),
      ];
    }),
    total,
  };
}

/**
 * `pode` para um lugar lido como dois ids de uma linha. Toda permissão daqui
 * alcança o que está dentro do lugar em que foi dada.
 */
const podeAli = (ator: Ator, permissao: Permissao, lugar: Lugar) =>
  concessoesPara(ator, permissao).some((c) => contem(c, lugar));

/** Nomes só dos prédios em que a pessoa vê a brigada, como nas telas. */
const podeVerNome = (ator: Ator) => (lugar: Lugar) =>
  podeAli(ator, "brigada.ver", lugar);

async function inspecoes(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const tipo = TIPOS.find((t) => t === f.tipo);
  // O lugar é o de onde a inspeção foi feita, não o de onde o item está hoje.
  const filtro = and(
    noRelatorio(ator, "inspecoes", inspecao.edificacaoId),
    lugarPedido(f, inspecao.edificacaoId),
    tipo ? eq(equipamento.tipo, tipo) : undefined,
    noPeriodo(inspecao.salvaEm, f),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(inspecao)
      .innerJoin(edificacao, eq(edificacao.id, inspecao.edificacaoId))
      .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
      .where(filtro),
  );
  const lidas = await semLacoAninhado(tx, () =>
    tx
      .select({
        salvaEm: inspecao.salvaEm,
        feitaEm: inspecao.feitaEm,
        origem: inspecao.origem,
        naoConformes: inspecao.naoConformes,
        observacao: inspecao.observacao,
        autor: inspecao.atorUsuarioId,
        aberta: inspecao.aberta,
        substituida: inspecao.substituidaPor,
        pavimentoId: inspecao.pavimentoId,
        edificacaoId: inspecao.edificacaoId,
        unidadeId: edificacao.unidadeId,
        codigo: equipamento.codigo,
        tipo: equipamento.tipo,
        mes: ronda.mes,
      })
      .from(inspecao)
      .innerJoin(edificacao, eq(edificacao.id, inspecao.edificacaoId))
      .innerJoin(equipamento, eq(equipamento.id, inspecao.equipamentoId))
      .innerJoin(ronda, eq(ronda.id, inspecao.rondaId))
      .where(filtro)
      // A mais nova primeiro: passando do teto, ficam de fora as antigas.
      .orderBy(desc(inspecao.salvaEm), inspecao.id)
      .limit(teto),
  );
  const veNome = podeVerNome(ator);
  const nomes = await nomesDosUsuarios(
    tx,
    lidas.filter(veNome).map((l) => l.autor),
  );
  // O pavimento é o gravado na inspeção. A sala não fica guardada, e a de hoje
  // poderia ser outra: só sai o que é certo.
  const lugares = await enderecos(
    tx,
    lidas.map((l) => l.pavimentoId),
  );
  return {
    colunas: [
      "Data",
      "Hora",
      "Mês da ronda",
      "Código",
      "Tipo",
      "Unidade",
      "Edificação",
      "Pavimento",
      "Resultado",
      "Itens não conformes",
      "Observação",
      "Quem fez",
      "Aberta por",
      "Substituída",
      // No fim, para as colunas de antes não mudarem de lugar. "Data" e
      // "Hora" continuam sendo as da chegada ao servidor, que é por onde o
      // período filtra; estas dizem quando foi feita, se veio sem sinal.
      "Sem sinal",
      "Feita em (data)",
      "Feita em (hora)",
    ],
    linhas: lidas.map((l) => [
      diaDe(l.salvaEm),
      horaDe.format(l.salvaEm),
      l.mes.split("-").reverse().join("/"),
      l.codigo,
      nomeDoTipo(l.tipo),
      ...onde(lugares.get(l.pavimentoId)),
      l.naoConformes ? "Com problema" : "Conforme",
      String(l.naoConformes),
      l.observacao ?? "",
      veNome(l) ? (nomes.get(l.autor) ?? "") : "",
      l.aberta === "qr" ? "QR Code" : "Lista",
      l.substituida ? "Sim" : "Não",
      l.origem === "fila" ? "Sim" : "Não",
      l.feitaEm ? diaDe(l.feitaEm) : "",
      l.feitaEm ? horaDe.format(l.feitaEm) : "",
    ]),
    total,
  };
}

async function naoConformidades(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const tipo = TIPOS.find((t) => t === f.tipo);
  const situacao = SITUACOES_DA_NC.find((s) => s === f.situacao);
  // Como a lista: o lugar é o de onde o equipamento está hoje.
  const filtro = and(
    noRelatorio(ator, "nao-conformidades", equipamento.edificacaoId),
    lugarPedido(f, equipamento.edificacaoId),
    tipo ? eq(equipamento.tipo, tipo) : undefined,
    situacao ? eq(naoConformidade.situacao, situacao) : undefined,
    noPeriodo(naoConformidade.criadoEm, f),
  );
  const [{ total }] = await semLacoAninhado(tx, () =>
    tx
      .select({ total: count() })
      .from(naoConformidade)
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(filtro),
  );
  const lidas = await semLacoAninhado(tx, () =>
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
      .innerJoin(equipamento, eq(equipamento.id, naoConformidade.equipamentoId))
      .innerJoin(edificacao, eq(edificacao.id, equipamento.edificacaoId))
      .where(filtro)
      .orderBy(naoConformidade.numero)
      .limit(teto),
  );
  const usuarioDe = new Map(
    (
      await tx.select({ id: membro.id, usuario: membro.usuarioId }).from(membro)
    ).map((m) => [m.id, m.usuario]),
  );
  const veNome = podeVerNome(ator);
  const nomes = await nomesDosUsuarios(
    tx,
    lidas
      .filter(veNome)
      .flatMap((l) => usuarioDe.get(l.n.responsavelId ?? "") ?? []),
  );
  const lugares = await enderecos(
    tx,
    lidas.map((l) => l.localId),
  );
  const hoje = hojeEmBrasilia();
  return {
    colunas: [
      "Número",
      "Aberta em",
      "Situação",
      "Gravidade",
      "Problema",
      "Código",
      "Tipo",
      ...ONDE,
      "Responsável",
      "Prazo",
      "Atrasada",
      "Concluída em",
      "Conclusão",
      "O que foi feito",
    ],
    linhas: lidas.map((l) => [
      String(l.n.numero),
      diaDe(l.n.criadoEm),
      DA_NC[l.n.situacao],
      DA_GRAVIDADE[GRAVIDADES.find((g) => g === l.n.gravidade) ?? "media"],
      l.n.titulo,
      l.codigo,
      nomeDoTipo(l.tipo),
      ...onde(lugares.get(l.localId)),
      veNome(l)
        ? (nomes.get(usuarioDe.get(l.n.responsavelId ?? "") ?? "") ?? "")
        : "",
      data(l.n.prazo),
      l.n.situacao !== "concluida" && l.n.prazo && l.n.prazo < hoje
        ? "Sim"
        : "Não",
      diaDe(l.n.concluidaEm),
      l.n.conclusao === "engano"
        ? "Aberta por engano"
        : l.n.conclusao
          ? "Resolvida"
          : "",
      l.n.oQueFoiFeito ?? "",
    ]),
    total,
  };
}

// As palavras da lista de Pessoas.
const DA_PESSOA = {
  ativo: "Ativa",
  suspenso: "Suspensa",
  "primeiro-acesso": "Falta o primeiro acesso",
  "aguardando-senha": "Aguarda a senha do Master",
  "senha-vencida": "A senha provisória venceu",
  "convite-enviado": "Convite enviado",
  "convite-vencido": "Convite vencido",
  "convite-nao-enviado": "O convite não saiu",
} as const;

async function pessoas(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  // A mesma lista da tela, que já decide quem se vê e quem tem o e-mail; o CPF
  // dela não sai daqui.
  const equipe = await equipeNa(tx, ator);
  const aqui = (lugar: Lugar) =>
    noLugarDe("pessoas").every((p) => podeAli(ator, p, lugar));
  const tudo = aqui({ unidadeId: null, edificacaoId: null });
  const pedido = Boolean(f.unidadeId || f.edificacaoId);
  const linhas = equipe.flatMap((p) => {
    const cargos = p.cargos.filter(
      (c) =>
        aqui(c) &&
        (!f.unidadeId || c.unidadeId === f.unidadeId) &&
        (!f.edificacaoId || c.edificacaoId === f.edificacaoId),
    );
    // Como na tela: "Sem cargo" vence "Ativa" e "Convite enviado".
    const situacao =
      p.cargos.length === 0 &&
      (p.situacao === "ativo" || p.situacao === "convite-enviado")
        ? "Sem cargo"
        : DA_PESSOA[p.situacao];
    const inicio = [p.nome, p.email ?? "", situacao];
    if (cargos.length === 0) {
      return tudo && !pedido ? [[...inicio, "", ""]] : [];
    }
    return cargos.map((c) => [
      ...inicio,
      c.nome,
      c.lugar.tipo === "empresa"
        ? "Empresa inteira"
        : [c.lugar.unidadeNome, c.lugar.nome].filter(Boolean).join(" > "),
    ]);
  });
  return {
    colunas: ["Nome", "E-mail", "Situação", "Cargo", "Onde vale"],
    linhas: linhas.slice(0, teto),
    total: linhas.length,
  };
}

const DA_ATA = { publicada: "Publicada", cancelada: "Cancelada" } as const;

/**
 * PROVISÓRIO: rascunho não sai (só quem cuida da ata o vê), e a ata sai para
 * quem a vê pelo lugar (brigada.ver ou brigada.atas) e gera relatório nele.
 * Participar da ata, sozinho, não a põe no arquivo. Sem o texto da ata e sem
 * nome de ninguém: só contagens.
 */
async function atas(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const situacao = SITUACOES_DA_ATA_NO_RELATORIO.find((s) => s === f.situacao);
  // A ata tem o apelido `a`: é o que `alcancaNoBanco` espera.
  const de = sql`
    from ${ata} a
    where a.situacao ${situacao ? sql`= ${situacao}` : sql`<> 'rascunho'`}
      and (${alcancaNoBanco(ator, "brigada.ver")}
        or ${alcancaNoBanco(ator, "brigada.atas")})
      and ${alcancaNoBanco(ator, "relatorios.gerar")}
      and ${f.unidadeId ? sql`a.unidade_id = ${f.unidadeId}` : sql`true`}
      and ${f.edificacaoId ? sql`a.edificacao_id = ${f.edificacaoId}` : sql`true`}
      and ${f.de ? sql`a.data >= ${f.de}::date` : sql`true`}
      and ${f.ate ? sql`a.data <= ${f.ate}::date` : sql`true`}`;
  const [{ total }] = (
    await tx.execute(sql`select count(*)::int as total ${de}`)
  ).rows as { total: number }[];
  // A mais nova primeiro: passando do teto, ficam de fora as antigas.
  const { rows } = await tx.execute(sql`
    select a.numero, a.data, a.titulo, a.situacao,
           a.versao_do_texto as versao,
           a.unidade_id as "unidadeId", a.edificacao_id as "edificacaoId",
           (select count(*)::int from ${ataParticipante} p
             where p.ata_id = a.id) as participantes,
           (select count(*)::int from ${ataAssinatura} s
             where s.ata_id = a.id
               and s.versao_do_texto = a.versao_do_texto) as assinaram,
           (select count(*)::int from ${ataAssinatura} s
             where s.ata_id = a.id and s.membro_id is not null
               and s.versao_do_texto = a.versao_do_texto) as "daLista",
           (select count(*)::int from ${ataDeliberacao} d
             where d.ata_id = a.id and d.situacao = 'aberta') as abertas,
           (select count(*)::int from ${ataDeliberacao} d
             where d.ata_id = a.id and d.situacao = 'concluida') as concluidas
    ${de}
    order by a.numero desc
    limit ${teto}`);
  const lidas = rows as {
    numero: number;
    data: string;
    titulo: string;
    situacao: keyof typeof DA_ATA;
    versao: number;
    unidadeId: string | null;
    edificacaoId: string | null;
    participantes: number;
    assinaram: number;
    daLista: number;
    abertas: number;
    concluidas: number;
  }[];
  const unidades = new Map(
    (await tx.select({ id: unidade.id, nome: unidade.nome }).from(unidade)).map(
      (u) => [u.id, u.nome],
    ),
  );
  const predios = new Map(
    (
      await tx
        .select({ id: edificacao.id, nome: edificacao.nome })
        .from(edificacao)
    ).map((p) => [p.id, p.nome]),
  );
  return {
    colunas: [
      "Número",
      "Data da reunião",
      "Título",
      "Lugar",
      "Situação",
      "Versão do texto",
      "Participantes",
      "Assinaram",
      "Faltam",
      "Deliberações abertas",
      "Deliberações concluídas",
    ],
    linhas: lidas.map((l) => [
      String(l.numero),
      data(l.data),
      l.titulo,
      l.unidadeId
        ? [unidades.get(l.unidadeId), predios.get(l.edificacaoId ?? "")]
            .filter(Boolean)
            .join(" > ")
        : "Empresa inteira",
      DA_ATA[l.situacao],
      String(l.versao),
      String(l.participantes),
      String(l.assinaram),
      // Ata cancelada não se assina mais: não falta ninguém. Quem assinou e
      // teve a conta apagada já não está na lista de participantes.
      l.situacao === "publicada" ? String(l.participantes - l.daLista) : "",
      String(l.abertas),
      String(l.concluidas),
    ]),
    total,
  };
}

const DA_TURMA = {
  aberto: "Aberto",
  fechado: "Fechado",
  cancelado: "Cancelado",
} as const;

/**
 * PROVISÓRIO: a turma sai para quem a vê pelo lugar (brigada.ver ou
 * brigada.treinamentos) e gera relatório nele. Estar na lista ou ser o
 * instrutor, sozinho, não a põe no arquivo. Da lista de presença só saem as
 * contagens. O instrutor da empresa sai com o nome só para quem já o vê em
 * Pessoas; o de fora, como foi escrito na turma.
 */
async function turmas(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const situacao = SITUACOES_DA_TURMA_NO_RELATORIO.find(
    (s) => s === f.situacao,
  );
  // A turma tem o apelido `a`: é o que `alcancaNoBanco` espera.
  const de = sql`
    from ${treinamento} a
    where ${situacao ? sql`a.situacao = ${situacao}` : sql`true`}
      and (${alcancaNoBanco(ator, "brigada.ver")}
        or ${alcancaNoBanco(ator, "brigada.treinamentos")})
      and ${alcancaNoBanco(ator, "relatorios.gerar")}
      and ${f.unidadeId ? sql`a.unidade_id = ${f.unidadeId}` : sql`true`}
      and ${f.edificacaoId ? sql`a.edificacao_id = ${f.edificacaoId}` : sql`true`}
      and ${f.de ? sql`a.data >= ${f.de}::date` : sql`true`}
      and ${f.ate ? sql`a.data <= ${f.ate}::date` : sql`true`}`;
  const [{ total }] = (
    await tx.execute(sql`select count(*)::int as total ${de}`)
  ).rows as { total: number }[];
  // A mais nova primeiro: passando do teto, ficam de fora as antigas.
  const { rows } = await tx.execute(sql`
    select a.data::text as data, a.situacao,
           a.unidade_id as "unidadeId", a.edificacao_id as "edificacaoId",
           a.instrutor_id as "instrutorId", a.instrutor_nome as "instrutorNome",
           (select t.nome from ${tipoDeTreinamento} t
             where t.id = a.tipo_id) as tipo,
           (select count(*)::int from ${participacao} p
             where p.treinamento_id = a.id) as inscritos,
           (select count(*)::int from ${participacao} p
             where p.treinamento_id = a.id
               and p.presenca = 'presente') as presentes
    ${de}
    order by a.data desc, a.id
    limit ${teto}`);
  const lidas = rows as {
    data: string;
    situacao: keyof typeof DA_TURMA;
    unidadeId: string | null;
    edificacaoId: string | null;
    instrutorId: string | null;
    instrutorNome: string | null;
    tipo: string;
    inscritos: number;
    presentes: number;
  }[];
  const gente = await pessoasDaEmpresa(tx, ator);
  const unidades = new Map(
    (await tx.select({ id: unidade.id, nome: unidade.nome }).from(unidade)).map(
      (u) => [u.id, u.nome],
    ),
  );
  const predios = new Map(
    (
      await tx
        .select({ id: edificacao.id, nome: edificacao.nome })
        .from(edificacao)
    ).map((p) => [p.id, p.nome]),
  );
  return {
    colunas: [
      "Data",
      "Tipo",
      "Lugar",
      "Instrutor",
      "Situação",
      "Inscritos",
      "Presentes",
    ],
    linhas: lidas.map((l) => {
      const daEmpresa = gente.get(l.instrutorId ?? "");
      return [
        data(l.data),
        l.tipo,
        l.unidadeId
          ? [unidades.get(l.unidadeId), predios.get(l.edificacaoId ?? "")]
              .filter(Boolean)
              .join(" > ")
          : "Empresa inteira",
        l.instrutorNome ?? (daEmpresa?.vejo ? daEmpresa.nome : ""),
        DA_TURMA[l.situacao],
        String(l.inscritos),
        String(l.presentes),
      ];
    }),
    total,
  };
}

const DO_CERTIFICADO_NA_LINHA: Record<SituacaoDoCertificado, string> = {
  em_dia: "Em dia",
  breve: "Vence em 30 dias",
  vencido: "Vencido",
};

/**
 * A mesma conta dos alertas (`oQueVence`): a presença mais recente de cada
 * pessoa em cada tipo, em turma fechada; sem tipo arquivado e sem pessoa
 * suspensa. Aqui sai também o que está em dia.
 *
 * PROVISÓRIO: a pessoa entra por um cargo dado num lugar em que quem pede vê a
 * brigada E gera relatório, como no relatório de pessoas; o cargo que vem de
 * cima não a põe no arquivo de quem gera só num prédio, nem a própria pessoa
 * entra sem isso. O filtro de lugar olha esse mesmo cargo. Quem não tem cargo
 * nenhum sai só para quem vê e gera na empresa inteira.
 */
async function certificados(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDoRelatorio,
  teto: number,
): Promise<Tabela> {
  const situacao = SITUACOES_DO_CERTIFICADO_NO_RELATORIO.find(
    (s) => s === f.situacao,
  );
  const gente = await pessoasDaEmpresa(tx, ator);
  const entra = (lugar: Lugar) =>
    DO_CERTIFICADO.every((p) => podeAli(ator, p, lugar)) &&
    (!f.unidadeId || lugar.unidadeId === f.unidadeId) &&
    (!f.edificacaoId || lugar.edificacaoId === f.edificacaoId);
  const tudo = DO_CERTIFICADO.every((p) =>
    podeAli(ator, p, { unidadeId: null, edificacaoId: null }),
  );
  const pedido = Boolean(f.unidadeId || f.edificacaoId);
  const linhas = (await certificadosDaEmpresa(tx, ator, hojeEmBrasilia()))
    .flatMap((c) => {
      const p = gente.get(c.membroId);
      if (!p || p.suspensa || c.tipoArquivado) return [];
      // Ver a brigada no lugar do cargo é ver a pessoa: não há outra conta.
      // Quem ficou sem cargo nenhum só sai para quem vê e gera na empresa
      // inteira, e sem filtro de lugar, como no relatório de pessoas.
      const semCargo = p.lugares.length === 0 && tudo && !pedido;
      if (!semCargo && !p.lugares.some(entra)) return [];
      if (situacao && c.situacao !== situacao) return [];
      return [{ ...c, nome: p.nome }];
    })
    .sort(
      (a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR") ||
        a.membroId.localeCompare(b.membroId) ||
        a.tipo.localeCompare(b.tipo, "pt-BR") ||
        a.tipoId.localeCompare(b.tipoId),
    );
  return {
    colunas: ["Pessoa", "Curso", "Concluído em", "Vence em", "Situação"],
    linhas: linhas
      .slice(0, teto)
      .map((c) => [
        c.nome,
        c.tipo,
        data(c.data),
        data(c.venceEm),
        DO_CERTIFICADO_NA_LINHA[c.situacao],
      ]),
    total: linhas.length,
  };
}

/** As da regularização recebem pronto o corte de onde a pessoa gera. */
function daRegularizacaoCom(ler: typeof daRegularizacao.documentos) {
  return (tx: Transacao, ator: Ator, f: FiltrosDoRelatorio, teto: number) =>
    ler(
      tx,
      ator,
      f,
      teto,
      ondeAlcanca(
        ator,
        "relatorios.gerar",
        edificacao.id,
        edificacao.unidadeId,
      ),
    );
}

const LEITURAS = {
  equipamentos,
  inspecoes,
  "nao-conformidades": naoConformidades,
  pessoas,
  atas,
  turmas,
  certificados,
  documentos: daRegularizacaoCom(daRegularizacao.documentos),
  processos: daRegularizacaoCom(daRegularizacao.processos),
  exigencias: daRegularizacaoCom(daRegularizacao.exigencias),
  predios: daRegularizacaoCom(daRegularizacao.situacaoDosPredios),
} satisfies Record<Relatorio, typeof equipamentos>;

const numero = new Intl.NumberFormat("pt-BR");

/**
 * A porta única dos relatórios, para o CSV e para a folha de impressão: a
 * permissão, os filtros, o limite por hora, a trava, a leitura pelo alcance de
 * quem pede e a auditoria, tudo na mesma transação. Não sai relatório sem
 * registro, e uma saída não tem como mostrar o que a outra esconde nem passar
 * sem o freio: as duas só existem por cima disto.
 */
async function gerar<T>(
  ator: Ator,
  qual: Relatorio,
  filtros: FiltrosDoRelatorio,
  ip: string,
  teto: number,
  formato: "csv" | "impressao",
  montar: (
    tx: Transacao,
    tabela: Tabela,
    aplicados: FiltrosDoRelatorio,
  ) => T | Promise<T>,
): Promise<T> {
  if (!RELATORIOS.includes(qual)) {
    throw new RegraDeNegocio("Este relatório não existe.");
  }
  const falta = faltaPara(ator, qual);
  if (falta) throw new AcessoNegado(falta);
  const aplicados = lerFiltros(qual, filtros);
  return comContexto(contextoDe(ator), async (tx) => {
    // CSV e folha somam no mesmo limite: as duas gravam esta mesma ação.
    const conferirCota = async () => {
      const recentes = await tx.$count(
        auditoria,
        and(
          eq(auditoria.organizacaoId, ator.organizacaoId),
          eq(auditoria.atorUsuarioId, ator.usuarioId),
          eq(auditoria.acao, "relatorio.exportado"),
          gte(auditoria.criadoEm, sql`now() - interval '1 hour'`),
        ),
      );
      if (recentes >= ARQUIVOS_POR_HORA) {
        throw new RegraDeNegocio(
          "Você já exportou muitas vezes. Tente de novo daqui a uma hora.",
        );
      }
    };
    // Antes da trava: quem já passou do limite não atrasa os colegas. E de novo
    // com ela, contra dois pedidos da mesma pessoa ao mesmo tempo.
    await conferirCota();
    // Um arquivo por vez em cada empresa, sem fila, como o da auditoria.
    const { rows } = await tx.execute(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${`exportar:${ator.organizacaoId}`}, 0)) as livre`,
    );
    if (!rows[0].livre) {
      throw new RegraDeNegocio(
        "Já há um arquivo sendo gerado. Espere terminar.",
      );
    }
    await conferirCota();
    const tabela = await LEITURAS[qual](tx, ator, aplicados, teto);
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "relatorio.exportado",
      alvoTipo: "relatorio",
      // Os filtros aplicados e as contagens; nada do que vai no arquivo. O
      // formato só aparece na folha: linha sem ele é CSV, como as antigas.
      dados: {
        relatorio: qual,
        ...aplicados,
        linhas: tabela.linhas.length,
        total: tabela.total,
        ...(formato === "impressao" && { formato }),
      },
      ip,
    });
    return montar(tx, tabela, aplicados);
  });
}

const avisoDoCorte = ({ linhas, total }: Tabela) =>
  total > linhas.length
    ? `Saíram as primeiras ${numero.format(linhas.length)} linhas de ${numero.format(total)}; ficaram de fora ${numero.format(total - linhas.length)}. Use os filtros para pegar o restante.`
    : undefined;

/** O relatório em CSV. */
export async function exportarRelatorio(
  ator: Ator,
  qual: Relatorio,
  filtros: FiltrosDoRelatorio,
  ip: string,
  { teto = LINHAS_POR_ARQUIVO } = {},
): Promise<ArquivoDoRelatorio> {
  return gerar(ator, qual, filtros, ip, teto, "csv", (_tx, tabela) => {
    const aviso = avisoDoCorte(tabela);
    return {
      arquivo: `${qual}-${hojeEmBrasilia()}.csv`,
      conteudo: montarCsv([tabela.colunas, ...tabela.linhas]),
      linhas: tabela.linhas.length,
      total: tabela.total,
      ...(aviso && { aviso }),
    };
  });
}

// A FOLHA DE IMPRESSÃO. O navegador é quem salva em PDF; daqui sai o que a
// folha mostra. PROVISÓRIO, até o dono decidir; em cada um a mais restritiva:
// 4. todo relatório que tem CSV tem folha, com as mesmas regras de quem vê;
// 5. a folha pede o mesmo que o CSV e soma no mesmo limite por hora;
// 6. o teto é de LINHAS_NA_FOLHA linhas, com o corte dito na própria folha;
// 7. o papel leva as colunas de NO_PAPEL, e não todas: A4 não comporta;
// 8. sai o nome de quem gerou; CPF e e-mail, nunca;
// 9. em pessoas, o e-mail não vai ao papel, nem para quem o vê na tela: papel
//    passa de mão em mão. Quem precisa do e-mail tira o CSV.
// Numeração de páginas, assinatura, anexos e cópia guardada ficam de fora.

/** Pelo NOME da coluna do CSV: se uma mudar lá, a folha acusa em vez de errar. */
const NO_PAPEL: Record<RelatorioNaFolha, readonly string[]> = {
  inspecoes: [
    "Data",
    "Código",
    "Tipo",
    "Edificação",
    "Pavimento",
    "Resultado",
    "Itens não conformes",
    "Quem fez",
  ],
  "nao-conformidades": [
    "Número",
    "Aberta em",
    "Situação",
    "Gravidade",
    "Problema",
    "Código",
    "Edificação",
    "Responsável",
    "Prazo",
  ],
  turmas: [
    "Data",
    "Tipo",
    "Lugar",
    "Instrutor",
    "Situação",
    "Inscritos",
    "Presentes",
  ],
  certificados: ["Pessoa", "Curso", "Concluído em", "Vence em", "Situação"],
  atas: [
    "Número",
    "Data da reunião",
    "Título",
    "Lugar",
    "Situação",
    "Participantes",
    "Assinaram",
    "Faltam",
    "Deliberações abertas",
  ],
  equipamentos: [
    "Código",
    "Tipo",
    "Descrição",
    "Situação",
    "Edificação",
    "Local",
    "Situação do prazo",
  ],
  pessoas: ["Nome", "Situação", "Cargo", "Onde vale"],
  documentos: [
    "Edificação",
    "Tipo",
    "Número",
    "Emitido em",
    "Vence em",
    "Situação",
  ],
  processos: [
    "Edificação",
    "Tipo",
    "Protocolo",
    "Situação",
    "Exigências abertas",
    "Próxima vistoria",
  ],
  predios: [
    "Unidade",
    "Edificação",
    "Situação",
    "Documento",
    "Número",
    "Vence em",
    "Processo em aberto",
  ],
};

/**
 * O que cada relatório pede no lugar de uma linha, para o NOME do lugar sair
 * no cabeçalho: de cada grupo, uma das permissões. É a mesma conta das
 * leituras (`noLugarDe`, `VE_ATAS`, `VE_TURMAS`, `DO_CERTIFICADO`).
 */
const PEDE_NO_LUGAR: Record<
  RelatorioNaFolha,
  readonly (readonly Permissao[])[]
> = {
  equipamentos: noLugarDe("equipamentos").map((p) => [p]),
  inspecoes: noLugarDe("inspecoes").map((p) => [p]),
  "nao-conformidades": noLugarDe("nao-conformidades").map((p) => [p]),
  pessoas: noLugarDe("pessoas").map((p) => [p]),
  atas: [VE_ATAS, ["relatorios.gerar"]],
  turmas: [VE_TURMAS, ["relatorios.gerar"]],
  certificados: DO_CERTIFICADO.map((p) => [p]),
  documentos: [VE_REGULARIZACAO, ["relatorios.gerar"]],
  processos: [VE_REGULARIZACAO, ["relatorios.gerar"]],
  predios: [VE_REGULARIZACAO, ["relatorios.gerar"]],
};

/**
 * No papel não há proteção de fórmula, e não precisa: célula de papel não se
 * executa. O que se tira é o que não se vê e engana quem lê: caractere de
 * controle, os que invertem ou marcam a direção do texto e o espaço de largura
 * zero.
 */
const noPapel = (texto: string) =>
  String(texto).replace(
    /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu,
    " ",
  );

const SEM_LUGAR = "Lugar não encontrado";

/**
 * O lugar do filtro, por extenso. O nome só sai para quem alcança o lugar com
 * o que este relatório pede; lugar de outra empresa, lugar que a pessoa não
 * alcança e lugar que não existe respondem a mesma frase.
 */
async function lugarPorExtenso(
  tx: Transacao,
  ator: Ator,
  qual: RelatorioNaFolha,
  { unidadeId, edificacaoId }: FiltrosDoRelatorio,
): Promise<string> {
  if (!unidadeId && !edificacaoId) return "Todos os lugares que você alcança";
  const [predio] = edificacaoId
    ? await tx
        .select({ nome: edificacao.nome, unidadeId: edificacao.unidadeId })
        .from(edificacao)
        .where(eq(edificacao.id, edificacaoId))
    : [];
  if (
    edificacaoId &&
    (!predio || (unidadeId && predio.unidadeId !== unidadeId))
  ) {
    return SEM_LUGAR;
  }
  const daUnidade = predio?.unidadeId ?? unidadeId;
  const [u] = daUnidade
    ? await tx
        .select({ nome: unidade.nome })
        .from(unidade)
        .where(eq(unidade.id, daUnidade))
    : [];
  if (!u) return SEM_LUGAR;
  // Filtro por unidade: basta alcançar algo dentro dela, porque as linhas já
  // trazem o nome da unidade. Filtro por prédio: o prédio, ou algo acima.
  const alcanca = PEDE_NO_LUGAR[qual].every((umaDestas) =>
    umaDestas
      .flatMap((p) => concessoesPara(ator, p))
      .some(
        (c) =>
          !c.unidadeId ||
          (c.unidadeId === daUnidade &&
            (!c.edificacaoId ||
              !edificacaoId ||
              c.edificacaoId === edificacaoId)),
      ),
  );
  if (!alcanca) return SEM_LUGAR;
  return predio ? `${u.nome} > ${predio.nome}` : u.nome;
}

/** O dia que o período filtra em cada um; quem não tem período não aparece. */
const DO_PERIODO: Partial<Record<RelatorioNaFolha, string>> = {
  // O período das inspeções filtra pela CHEGADA ao servidor, e a coluna
  // "Data" do papel é essa. Quando foi feita, se veio sem sinal, está no CSV.
  inspecoes: "Período (recebida em)",
  "nao-conformidades": "Período (abertura)",
  atas: "Período (dia da reunião)",
  turmas: "Período (dia do treinamento)",
  documentos: "Período (vencimento)",
  processos: "Período (protocolo)",
};

/** A situação do filtro com as palavras da linha de cada relatório. */
const DA_SITUACAO_NO_FILTRO: Partial<
  Record<RelatorioNaFolha, Record<string, string>>
> = {
  equipamentos: DA_SITUACAO,
  "nao-conformidades": DA_NC,
  atas: DA_ATA,
  turmas: DA_TURMA,
  certificados: DO_CERTIFICADO_NA_LINHA,
  documentos: DA_SITUACAO_DO_DOCUMENTO,
  processos: SITUACOES_DO_PROCESSO,
  predios: { ...DA_SITUACAO_DO_PREDIO, irregulares: "Irregulares" },
};

/** O filtro de tipo com o nome que ele tem em cada relatório. */
function tipoPorExtenso(qual: RelatorioNaFolha, tipo: string) {
  if (qual === "documentos") {
    return {
      rotulo: "Tipo de documento",
      valor: TIPOS_DE_DOCUMENTO[tipo as TipoDeDocumento],
    };
  }
  if (qual === "processos") {
    return {
      rotulo: "Tipo de processo",
      valor: TIPOS_DE_PROCESSO[tipo as TipoDeProcesso],
    };
  }
  return { rotulo: "Tipo de equipamento", valor: nomeDoTipo(tipo as Tipo) };
}

function filtrosPorExtenso(qual: RelatorioNaFolha, f: FiltrosDoRelatorio) {
  const periodo =
    f.de && f.ate
      ? `de ${data(f.de)} a ${data(f.ate)}`
      : f.de
        ? `a partir de ${data(f.de)}`
        : f.ate
          ? `até ${data(f.ate)}`
          : "Todo o período";
  const doPeriodo = DO_PERIODO[qual];
  const situacao = f.situacao && DA_SITUACAO_NO_FILTRO[qual]?.[f.situacao];
  return [
    ...(doPeriodo ? [{ rotulo: doPeriodo, valor: periodo }] : []),
    ...(f.tipo ? [tipoPorExtenso(qual, f.tipo)] : []),
    ...(situacao ? [{ rotulo: "Situação", valor: situacao }] : []),
  ];
}

/**
 * O papel de inspeções não leva as colunas de "sem sinal" (ele ficou como foi
 * revisado). Em vez de uma marca por linha, o cabeçalho diz quantas das que
 * estão na folha vieram sem sinal, para ninguém ler a data de chegada como a
 * hora em que a inspeção foi feita.
 */
function semSinalNaFolha(tabela: Tabela) {
  const coluna = tabela.colunas.indexOf("Sem sinal");
  const quantas =
    coluna < 0 ? 0 : tabela.linhas.filter((l) => l[coluna] === "Sim").length;
  if (quantas === 0) return [];
  return [
    {
      rotulo: "Sem sinal",
      valor: `${
        quantas === 1
          ? "1 inspeção desta folha foi feita sem sinal"
          : `${numero.format(quantas)} inspeções desta folha foram feitas sem sinal`
      }: a data mostrada é a de chegada ao sistema; a hora em que foi feita está no CSV.`,
    },
  ];
}

/**
 * O papel de processos não leva a coluna "Sem resposta" do CSV: sem este aviso,
 * uma data que já passou se lê como vistoria por vir. Em palavras, junto da
 * data, porque o papel costuma sair em preto e branco.
 */
function comAvisoDeVistoria({ colunas, linhas }: Tabela): string[][] {
  const data = colunas.indexOf("Próxima vistoria");
  const passou = colunas.indexOf("Sem resposta");
  return linhas.map((l) =>
    l[passou] === "Sim"
      ? l.map((v, i) => (i === data ? `${v} (já passou, sem resposta)` : v))
      : l,
  );
}

/**
 * O relatório para a folha de impressão: as mesmas linhas do CSV, com as
 * colunas do papel e o cabeçalho montado aqui (a tela não inventa empresa,
 * lugar, autor nem hora).
 */
export async function folhaDoRelatorio(
  ator: Ator,
  qual: Relatorio,
  filtros: FiltrosDoRelatorio,
  ip: string,
  { teto = LINHAS_NA_FOLHA } = {},
): Promise<FolhaDoRelatorio> {
  const naFolha = RELATORIOS_NA_FOLHA.find((r) => r === qual);
  if (!naFolha) {
    throw new RegraDeNegocio(
      "Este relatório ainda não tem folha de impressão.",
    );
  }
  return gerar(
    ator,
    naFolha,
    filtros,
    ip,
    teto,
    "impressao",
    async (tx, tabela, aplicados) => {
      const indices = NO_PAPEL[naFolha].map((nome) => {
        const i = tabela.colunas.indexOf(nome);
        if (i < 0) throw new Error(`A folha pede uma coluna que não existe.`);
        return i;
      });
      const [daEmpresa] = await tx
        .select({ nome: organizacao.nome })
        .from(organizacao)
        .where(eq(organizacao.id, ator.organizacaoId));
      const nomes = await nomesDosUsuarios(tx, [ator.usuarioId]);
      const agora = new Date();
      const aviso = avisoDoCorte(tabela);
      return {
        cabecalho: {
          empresa: noPapel(daEmpresa?.nome ?? ""),
          relatorio: RELATORIOS_NA_FRASE[naFolha],
          lugar: noPapel(await lugarPorExtenso(tx, ator, naFolha, aplicados)),
          filtros: [
            ...filtrosPorExtenso(naFolha, aplicados),
            ...(naFolha === "inspecoes" ? semSinalNaFolha(tabela) : []),
          ],
          quemGerou: noPapel(nomes.get(ator.usuarioId) ?? ""),
          geradoEm: `${diaDe(agora)} ${horaDe.format(agora)}`,
        },
        colunas: indices.map((i) => tabela.colunas[i]),
        linhas: (naFolha === "processos"
          ? comAvisoDeVistoria(tabela)
          : tabela.linhas
        ).map((l) => indices.map((i) => noPapel(l[i]))),
        colunasNoCsv: tabela.colunas.length,
        total: tabela.total,
        cortado: tabela.total > tabela.linhas.length,
        ...(aviso && { aviso }),
      };
    },
  );
}
