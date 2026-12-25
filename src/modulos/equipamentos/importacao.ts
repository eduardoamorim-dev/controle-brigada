import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { contextoDe, naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { codigosEmUso, exigirQueCaibam, inserir } from "./cadastro";
import {
  auditar,
  destino,
  EDITAR,
  exigirEmAlgumLugar,
  guardarEnvio,
  jaEnviado,
  lerChave,
  lerId,
} from "./comum";
import { ArquivoRecusado } from "./csv";
import {
  CONFERENCIAS_POR_PESSOA_POR_DIA,
  ERROS_MOSTRADOS,
  type ErroDaPlanilha,
  IMPORTADOS_POR_PESSOA_POR_DIA,
  type Lida,
  lerPlanilha,
} from "./planilha";
import {
  chaveDoCodigo,
  type Data,
  hojeEmBrasilia,
  TIPOS,
  type Tipo,
} from "./regras";

// Importar por planilha, em duas etapas que não guardam nada entre si:
// conferir lê e responde; importar lê de novo o mesmo arquivo e só então grava.
// A segunda nunca confia na primeira.

export type Planilha = {
  tipo: string;
  /** PROVISÓRIO: um local por arquivo. Cada linha já carrega o seu. */
  localId: string;
  arquivo: Uint8Array;
};

export type Previa = {
  /** Linhas de equipamento no arquivo. */
  total: number;
  /** Até 200; `totalDeErros` diz quantos são. */
  erros: ErroDaPlanilha[];
  totalDeErros: number;
};

type Conferida = Lida & { tipo: Tipo; localId: string };

/** O que não depende do banco. A falha do arquivo inteiro volta no campo. */
function ler(dados: Planilha, hoje: Data): Conferida {
  const tipo = TIPOS.find((t) => t === dados.tipo);
  if (!tipo) throw new RegraDeNegocio("Escolha o tipo.", "tipo");
  const localId = lerId(dados.localId, "Escolha o local.", "localId");
  try {
    return { ...lerPlanilha(tipo, dados.arquivo, hoje), tipo, localId };
  } catch (erro) {
    if (!(erro instanceof ArquivoRecusado)) throw erro;
    throw new RegraDeNegocio(erro.message, "arquivo");
  }
}

const previaDe = (lida: Lida, erros: ErroDaPlanilha[]): Previa => ({
  total: lida.total,
  erros: erros.slice(0, ERROS_MOSTRADOS),
  totalDeErros: erros.length,
});

const DE_HOJE = sql`${auditoria.criadoEm} >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`;

/**
 * Conta e registra uma conferência que respondeu pelo banco. A resposta diz
 * quais códigos já existem na empresa, também em prédio que a pessoa não vê:
 * sem freio, daria para listar todos. Recusa depois de 60 no dia.
 */
async function registrarConferencia(
  tx: Transacao,
  ator: Ator,
  ip: string,
  lida: Conferida,
) {
  // A trava é da pessoa, não da empresa: duas conferências dela ao mesmo
  // tempo contam uma depois da outra, e ninguém mais espera.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`conferir-planilha:${ator.usuarioId}`}, 0))`,
  );
  const deHoje = await tx.$count(
    auditoria,
    and(
      eq(auditoria.atorUsuarioId, ator.usuarioId),
      DE_HOJE,
      eq(auditoria.acao, "equipamento.planilha_conferida"),
    ),
  );
  if (deHoje >= CONFERENCIAS_POR_PESSOA_POR_DIA) {
    throw new RegraDeNegocio(
      `Você já conferiu ${CONFERENCIAS_POR_PESSOA_POR_DIA} planilhas hoje. O limite é por dia: confira as próximas amanhã.`,
    );
  }
  await registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao: "equipamento.planilha_conferida",
    // Sem o nome do arquivo e sem nada do que está escrito nele.
    dados: { tipo: lida.tipo, localId: lida.localId, linhas: lida.total },
    ip,
  });
}

/** Os que a pessoa importou desde a meia-noite de Brasília. */
async function importadosHoje(tx: Transacao, ator: Ator): Promise<number> {
  // Pela auditoria, que tem uma linha por lote e índice por autor. Lote de um
  // só não guarda a lista: conta 1.
  const [{ soma }] = await tx
    .select({
      soma: sql<number>`coalesce(sum(coalesce(jsonb_array_length(${auditoria.dados} -> 'ids'), 1)), 0)::int`,
    })
    .from(auditoria)
    .where(
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        DE_HOJE,
        eq(auditoria.acao, "equipamento.importado"),
      ),
    );
  return soma;
}

/**
 * O que só o banco sabe. Devolve o lugar e os erros de linha; o que impede o
 * arquivo inteiro (lugar, tetos) lança.
 */
async function conferirNoBanco(tx: Transacao, ator: Ator, lida: Conferida) {
  // Primeiro o lugar: antes dele, nada do banco responde.
  const onde = await destino(tx, ator, EDITAR, lida.localId);
  const deHoje = await importadosHoje(tx, ator);
  if (deHoje + lida.total > IMPORTADOS_POR_PESSOA_POR_DIA) {
    const limite = IMPORTADOS_POR_PESSOA_POR_DIA.toLocaleString("pt-BR");
    throw new RegraDeNegocio(
      deHoje === 0
        ? `Dá para importar até ${limite} equipamentos por dia.`
        : `Você já importou ${deHoje.toLocaleString("pt-BR")} equipamentos hoje, e o limite é de ${limite} por dia. Importe os outros amanhã.`,
    );
  }
  await exigirQueCaibam(tx, lida.total);
  const usados = await codigosEmUso(
    tx,
    lida.codigos.map((c) => c.codigo),
  );
  const erros = lida.codigos
    .filter((c) => usados.has(chaveDoCodigo(c.codigo)))
    .map((c) => ({
      linha: c.linha,
      coluna: "Código",
      mensagem: "Este código já está em uso na empresa.",
    }));
  return { onde, erros };
}

const juntar = (a: ErroDaPlanilha[], b: ErroDaPlanilha[]) =>
  [...a, ...b].sort((x, y) => x.linha - y.linha);

/**
 * A primeira etapa: lê, confere e conta o que acharia. Não grava equipamento;
 * só a linha de auditoria da conferência, que é o que o freio do dia conta.
 */
export async function conferirPlanilha(
  ator: Ator,
  dados: Planilha,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<Previa> {
  exigirEmAlgumLugar(ator, EDITAR);
  const lida = ler(dados, hoje);
  return comContexto(contextoDe(ator), async (tx) => {
    const { erros } = await conferirNoBanco(tx, ator, lida);
    await registrarConferencia(tx, ator, ip, lida);
    return previaDe(lida, juntar(lida.erros, erros));
  });
}

/**
 * A segunda etapa: confere tudo de novo e grava, ou tudo ou nada. Com erro,
 * devolve a mesma lista da conferência e não grava.
 */
export async function importarPlanilha(
  ator: Ator,
  dados: Planilha & { chave: string },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ ids: string[]; codigos: string[] } | { previa: Previa }> {
  exigirEmAlgumLugar(ator, EDITAR);
  const chave = lerChave(dados.chave);
  const lida = ler(dados, hoje);
  const { tipo, localId, linhas } = lida;
  const pedido = {
    chave,
    acao: "importar",
    destinoId: localId,
    // As linhas já lidas, não os bytes: o mesmo conteúdo salvo de novo pela
    // planilha é o mesmo pedido.
    conteudo: {
      tipo,
      linhas: lida.erros.length > 0 ? null : linhas,
    },
  } as const;

  return naFila(ator, async (tx, ator) => {
    // Antes de tudo: no reenvio os códigos já estão em uso, por ele mesmo.
    const repetido = await jaEnviado(tx, ator, pedido);
    if (repetido) return { ids: repetido.ids, codigos: repetido.codigos };

    const { onde, erros } = await conferirNoBanco(tx, ator, lida);
    const todos = juntar(lida.erros, erros);
    if (todos.length > 0) {
      // Importar com erro responde o mesmo que conferir: conta igual, senão
      // seria o caminho para conferir sem limite.
      await registrarConferencia(tx, ator, ip, lida);
      return { previa: previaDe(lida, todos) };
    }

    const codigos = linhas.map((l) => l.codigo);
    const ids = await inserir(
      tx,
      ator,
      linhas.map(({ linha: _, ...l }) => ({
        ...l,
        tipo,
        localId,
        edificacaoId: onde.edificacaoId,
      })),
    );
    await guardarEnvio(tx, ator, pedido, ids, codigos);
    // Uma linha pelo lote. Sem o nome do arquivo e sem o que foi escrito nas
    // células de texto livre.
    await auditar(tx, ator, ip, "equipamento.importado", ids, {
      tipo,
      codigos,
      localId,
    });
    return { ids, codigos };
  });
}
