import "server-only";
import { comContexto } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { lerBusca } from "@/modulos/organograma/regras";
import { situacaoDasPessoas } from "@/modulos/treinamentos/consulta";
import type { SituacaoDoCertificado } from "@/modulos/treinamentos/regras";
import { contextoDe } from "./equipe";
import { equipeNa, type Pessoa } from "./pessoas";
import type { Ator } from "./pode";

// A lista de Pessoas da interface nova: a mesma de hoje, por página, com as
// abas contadas e a validade dos treinamentos ao lado.
//
// A regra que não se quebra: aqui não há regra de quem vê quem. As pessoas, os
// cargos, o e-mail e o CPF saem de `equipeNa`, já cortados; a validade sai de
// `situacaoDasPessoas`, já cortada. Este arquivo só filtra, conta e fatia o
// que as duas devolveram. Quem `equipeNa` recusa continua recusado.

export const PESSOAS_POR_PAGINA = 50;

export const ABAS_DE_PESSOAS = [
  "todas",
  "brigada",
  "treinamento",
  "convite",
] as const;
export type AbaDePessoas = (typeof ABAS_DE_PESSOAS)[number];

export type TreinamentoNaLista = {
  /** O pior entre os certificados dela. Null: não tem nenhum. */
  situacao: SituacaoDoCertificado | null;
  /** O vencimento mais próximo entre os de pior situação. */
  venceEm: Data | null;
};

export type PessoaNaLista = Pessoa & {
  /**
   * Null: quem pede não vê os certificados desta pessoa (ou é um convite). Não
   * quer dizer "sem treinamento".
   */
  treinamento: TreinamentoNaLista | null;
};

export type FiltrosDePessoas = {
  aba?: string;
  /** Pedaço do nome. Só o nome: e-mail e CPF não se buscam. */
  busca?: string;
  /** Quem tem cargo (dos que quem pede vê) nesta unidade ou num prédio dela. */
  unidadeId?: string;
  /** Quem tem cargo (dos que quem pede vê) neste prédio. */
  edificacaoId?: string;
  cargoId?: string;
  pagina?: number;
};

const GRAVIDADE: SituacaoDoCertificado[] = ["vencido", "breve", "em_dia"];

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** Cada aba é um corte da lista já filtrada pela barra. */
const NA_ABA: Record<AbaDePessoas, (p: PessoaNaLista) => boolean> = {
  todas: () => true,
  // Hoje, ser da brigada é ter cargo: a mesma conta da Brigada por lugar, com
  // os cargos que quem pede vê. Convite não é pessoa da empresa.
  brigada: (p) => p.tipo === "membro" && p.cargos.length > 0,
  // Vencido ou a vencer em 30 dias. Suspenso não se cobra, como nos alertas.
  treinamento: (p) =>
    p.situacao !== "suspenso" &&
    (p.treinamento?.situacao === "vencido" ||
      p.treinamento?.situacao === "breve"),
  convite: (p) => p.tipo === "convite",
};

export async function listarPessoas(
  ator: Ator,
  filtros: FiltrosDePessoas = {},
  {
    hoje = hojeEmBrasilia(),
    // Só os testes mudam: a página vem do endereço, o tamanho dela não.
    porPagina = PESSOAS_POR_PAGINA,
  }: { hoje?: Data; porPagina?: number } = {},
) {
  const aba = ABAS_DE_PESSOAS.find((a) => a === filtros.aba) ?? "todas";
  const busca = semAcento(lerBusca(filtros.busca));
  const id = (v: unknown) => (ehId(v) ? v.toLowerCase() : undefined);
  const unidadeId = id(filtros.unidadeId);
  const edificacaoId = id(filtros.edificacaoId);
  const cargoId = id(filtros.cargoId);
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    100_000,
  );

  // Recusa aqui quem não abre Pessoas, antes de ler os certificados.
  const equipe = await comContexto(contextoDe(ator), (tx) =>
    equipeNa(tx, ator),
  );
  const validades = new Map(
    (await situacaoDasPessoas(ator, hoje)).map((p) => [p.membroId, p]),
  );

  const todas: PessoaNaLista[] = equipe.map((p) => {
    const dela = p.tipo === "membro" ? validades.get(p.id) : undefined;
    if (!dela) return { ...p, treinamento: null };
    // Tipo arquivado não se renova: fica fora, como nos alertas.
    const validos = dela.certificados.filter((c) => !c.tipoArquivado);
    const pior = GRAVIDADE.find((s) => validos.some((c) => c.situacao === s));
    const datas = validos
      .filter((c) => c.situacao === pior)
      .flatMap((c) => c.venceEm ?? [])
      .sort();
    return {
      ...p,
      treinamento: { situacao: pior ?? null, venceEm: datas[0] ?? null },
    };
  });

  const daBarra = todas.filter(
    (p) =>
      (!busca || semAcento(p.nome).includes(busca)) &&
      (!cargoId || p.cargos.some((c) => c.id === cargoId)) &&
      (!unidadeId || p.cargos.some((c) => c.unidadeId === unidadeId)) &&
      (!edificacaoId || p.cargos.some((c) => c.edificacaoId === edificacaoId)),
  );
  const conta = (a: AbaDePessoas) => daBarra.filter(NA_ABA[a]).length;
  const daAba = daBarra.filter(NA_ABA[aba]);
  const desde = pagina * porPagina;
  const itens = daAba.slice(desde, desde + porPagina);
  return {
    aba,
    itens,
    total: daAba.length,
    temMais: desde + itens.length < daAba.length,
    /** Com os filtros da barra, sem o da aba: cada número é o que a aba abre. */
    abas: {
      todas: conta("todas"),
      brigada: conta("brigada"),
      treinamento: conta("treinamento"),
      convite: conta("convite"),
    },
  };
}
