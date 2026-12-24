import { createHash } from "node:crypto";
import { z } from "zod";
import { temControle } from "@/modulos/identidade/caracteres";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";

// Regras sem banco da estrutura (docs/design/estrutura-da-empresa.md).

export const PROFUNDIDADE_MAXIMA = 5;
export const NOMES_POR_VEZ = 100;
export const SETORES_REPETIDOS = 10;
/** Contando os setores repetidos em cada pavimento. */
export const LOCAIS_POR_ENVIO = 1000;

// Tetos do que se guarda (os arquivados contam: nada se apaga). Folgados para
// uma empresa de verdade, e o bastante para a árvore continuar abrindo rápido.
export const LOCAIS_POR_EDIFICACAO = 2000;
export const LOCAIS_POR_EMPRESA = 20_000;
export const EDIFICACOES_POR_EMPRESA = 500;
export const UNIDADES_POR_EMPRESA = 100;

export const ITEM_MUDOU =
  "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.";
export const LISTA_MUDOU =
  "A lista mudou enquanto você organizava. Recarregue a página para ver como ficou.";
export const FUNDO_DEMAIS = `Dá para ter até ${PROFUNDIDADE_MAXIMA} níveis de locais, um dentro do outro.`;

/** Resumo do que o item é agora (a posição não entra: reordenar não conflita). */
export function versaoDoNo(no: {
  nome: string;
  tipo?: string;
  /** Unidade da edificação, ou pai do local. */
  dentroDe?: string | null;
  arquivado: boolean;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([no.nome, no.tipo ?? "", no.dentroDe ?? "", no.arquivado]),
    )
    .digest("hex")
    .slice(0, 16);
}

/** Só os espaços: tabulação e quebra de linha continuam recusadas. */
const juntarEspacos = (nome: string) => nome.replace(/\p{Zs}+/gu, " ");

/** "Térreo", "terreo" e "TÉRREO" são o mesmo nome. */
export const chaveDoNome = (nome: string) =>
  juntarEspacos(nome)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");

// Os esquemas são montados uma vez só: criar um por nome custa caro em lote.
const nomeDe = (minimo: number, maximo: number) => ({
  minimo,
  maximo,
  esquema: z
    .string()
    .trim()
    .min(minimo)
    .max(maximo)
    .refine((v) => !temControle(v)),
});
const DE_PREDIO = nomeDe(2, 120);
const DE_LOCAL = nomeDe(1, 80);

function ler(valor: string, regra: typeof DE_PREDIO, campo: string) {
  const lido = regra.esquema.safeParse(juntarEspacos(valor));
  if (!lido.success) {
    throw new RegraDeNegocio(
      `Informe um nome de ${regra.minimo} a ${regra.maximo} letras.`,
      campo,
    );
  }
  return lido.data;
}

/** Unidade e edificação. */
export const lerNome = (valor: string, campo = "nome") =>
  ler(valor, DE_PREDIO, campo);

/** Local: "A" e "3" são nomes comuns. */
export const lerNomeDoLocal = (valor: string, campo = "nome") =>
  ler(valor, DE_LOCAL, campo);

/** Vários nomes para o mesmo lugar. Linha vazia não conta. */
export function lerLote(
  valores: string[],
  maximo: number,
  campo: string,
): string[] {
  const preenchidos = valores.filter((v) => v.trim());
  // Conta antes de examinar: a lista vem do navegador e pode ser enorme.
  if (preenchidos.length > maximo) {
    throw new RegraDeNegocio(`São no máximo ${maximo} por vez.`, campo);
  }
  const nomes = preenchidos.map((v) => lerNomeDoLocal(v, campo));
  const vistos = new Set<string>();
  for (const nome of nomes) {
    if (vistos.has(chaveDoNome(nome))) {
      throw new RegraDeNegocio(`${nome} aparece duas vezes.`, campo);
    }
    vistos.add(chaveDoNome(nome));
  }
  return nomes;
}
