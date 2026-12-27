import { ehId } from "@/modulos/comum/id";
import { lerBusca } from "@/modulos/organograma/regras";
import type {
  AbaDePessoas,
  FiltrosDePessoas,
  LugarExato,
  SituacaoDePessoas,
} from "./lista-de-pessoas";

// O estado da lista de Pessoas mora no endereço: aba, busca, filtros, página e
// a pessoa aberta na janela. Assim o link abre a mesma lista e o "voltar" do
// navegador funciona. Sem banco e sem `server-only`: a tela usa as duas funções
// para ler e para montar links.
//
// A busca vai no endereço porque é só por nome, e sem algarismos: um CPF
// digitado ali não chega ao endereço. E-mail e CPF não se buscam.
//
// A pessoa aberta (`pessoa`) é só o id: a página NUNCA lê a ficha a partir
// dele. Quem lê é a janela, pela ação `abrirFicha`, depois de montada, senão a
// busca antecipada do Next abriria fichas (e gravaria auditoria) sozinha.

export type EstadoDePessoas = {
  aba: AbaDePessoas;
  /** Pedaço do nome, já limpo. Vazio: sem busca. */
  busca: string;
  unidadeId: string | null;
  edificacaoId: string | null;
  situacao: SituacaoDePessoas | null;
  /** Um id de cargo, ou "sem" (quem não tem cargo). */
  cargoId: string | null;
  /**
   * O recorte exato de lugar, de quando se toca num nó da Brigada por lugar:
   * só quem tem cargo dado exatamente ali. "empresa" não leva unidade nem
   * prédio; "unidade" leva a unidade e não leva prédio; "predio" leva o
   * prédio. Sem o lugar que pede, vira null. Trocar o filtro comum de lugar é
   * de quem chama passar `lugar: null`.
   */
  lugar: LugarExato | null;
  /** Começa em 0. No endereço aparece a partir de 1. */
  pagina: number;
  /** O id (de membro) da pessoa aberta na janela. */
  pessoa: string | null;
  /**
   * A janela de adicionar uma pessoa está aberta. Não vale junto com `pessoa`:
   * com as duas no endereço, fica a pessoa aberta.
   */
  adicionar: "uma" | null;
  /**
   * A janela "Por lugar" está aberta. Só uma janela mora no endereço: com
   * `pessoa` ou `adicionar` junto, ficam elas, nessa ordem.
   */
  porLugar: boolean;
};

export const PESSOAS_SEM_FILTRO: EstadoDePessoas = {
  aba: "todas",
  busca: "",
  situacao: null,
  unidadeId: null,
  edificacaoId: null,
  cargoId: null,
  pagina: 0,
  pessoa: null,
  adicionar: null,
  lugar: null,
  porLugar: false,
};

// As abas de `lista-de-pessoas.ts`, que é só do servidor. O tipo obriga esta
// lista a ter as mesmas: aba nova lá sem entrar aqui não compila.
const ABAS: Record<AbaDePessoas, true> = {
  todas: true,
  brigada: true,
  treinamento: true,
  convite: true,
};
// As duas regras abaixo repetem as de `lista-de-pessoas.ts` (só do servidor):
// a consulta as aplica de novo, então divergir aqui não abre nada.
const SEM_CARGO = "sem";
/** Só nome: algarismo sai, para um CPF digitado não ir para o endereço. */
const buscaPorNome = (valor: unknown) =>
  lerBusca(
    typeof valor === "string"
      ? valor
          // Fica letra, espaço, hífen e apóstrofo; depois, só palavra com letra.
          .replace(/[^\p{L}\p{M}\s'-]/gu, " ")
          .split(/\s+/u)
          .filter((palavra) => /\p{L}/u.test(palavra))
          .join(" ")
      : valor,
  );

const SITUACOES: Record<SituacaoDePessoas, true> = {
  atencao: true,
  esperam: true,
  ativas: true,
  suspensas: true,
  "aguardando-senha": true,
};
const ehSituacao = (valor: unknown): valor is SituacaoDePessoas =>
  typeof valor === "string" && Object.hasOwn(SITUACOES, valor);

// Os lugares exatos de `lista-de-pessoas.ts`; o tipo obriga a ter os mesmos.
const LUGARES: Record<LugarExato, true> = {
  empresa: true,
  unidade: true,
  predio: true,
};
const ehLugar = (valor: unknown): valor is LugarExato =>
  typeof valor === "string" && Object.hasOwn(LUGARES, valor);

/**
 * Fecha o que não combina, igual na leitura e na escrita: o recorte exato sem
 * o lugar que pede não vale, e o lugar que ele não usa sai. Das janelas, fica
 * uma só.
 */
function fechar(e: EstadoDePessoas): EstadoDePessoas {
  const lugar =
    e.lugar === "empresa" ||
    (e.lugar === "unidade" && e.unidadeId) ||
    (e.lugar === "predio" && e.edificacaoId)
      ? e.lugar
      : null;
  const adicionar = !e.pessoa && e.adicionar === "uma" ? "uma" : null;
  return {
    ...e,
    lugar,
    unidadeId: lugar === "empresa" ? null : e.unidadeId,
    edificacaoId:
      lugar === "empresa" || lugar === "unidade" ? null : e.edificacaoId,
    adicionar,
    porLugar: !e.pessoa && !adicionar && e.porLugar === true,
  };
}

const ehAba = (valor: unknown): valor is AbaDePessoas =>
  typeof valor === "string" && Object.hasOwn(ABAS, valor);

type Parametros = Record<string, string | string[] | undefined>;

/** O primeiro valor: o endereço pode repetir a chave. */
const um = (valor: string | string[] | undefined) =>
  Array.isArray(valor) ? valor[0] : valor;

const id = (valor: string | string[] | undefined) => {
  const lido = um(valor);
  return ehId(lido) ? lido.toLowerCase() : null;
};

/**
 * Lê o endereço. Tudo vem do navegador: o que não for aba conhecida, id ou
 * número de página é ignorado, sem erro.
 */
export function lerEstadoDePessoas(parametros: Parametros): EstadoDePessoas {
  const aba = um(parametros.aba);
  // Só algarismos: `Number` aceitaria "1e3" e "0x10".
  const escrita = um(parametros.pagina) ?? "";
  const pagina = /^\d{1,9}$/.test(escrita) ? Number(escrita) : 0;
  const situacao = um(parametros.situacao);
  const lugar = um(parametros.lugar);
  return fechar({
    aba: ehAba(aba) ? aba : "todas",
    situacao: ehSituacao(situacao) ? situacao : null,
    busca: buscaPorNome(um(parametros.busca)),
    unidadeId: id(parametros.unidade),
    edificacaoId: id(parametros.predio),
    cargoId:
      um(parametros.cargo) === SEM_CARGO ? SEM_CARGO : id(parametros.cargo),
    // A mesma faixa que a consulta aceita.
    pagina:
      Number.isInteger(pagina) && pagina >= 1
        ? Math.min(pagina - 1, 100_000)
        : 0,
    pessoa: id(parametros.pessoa),
    adicionar: um(parametros.adicionar) === "uma" ? "uma" : null,
    lugar: ehLugar(lugar) ? lugar : null,
    // Só o valor "1".
    porLugar: um(parametros["por-lugar"]) === "1",
  });
}

/**
 * O que `listarPessoas` recebe. A pessoa aberta e as janelas de adicionar e
 * "Por lugar" não são filtro da lista.
 */
export const filtrosDePessoas = (e: EstadoDePessoas): FiltrosDePessoas => ({
  aba: e.aba,
  busca: e.busca || undefined,
  situacao: e.situacao ?? undefined,
  unidadeId: e.unidadeId ?? undefined,
  edificacaoId: e.edificacaoId ?? undefined,
  cargoId: e.cargoId ?? undefined,
  lugar: e.lugar ?? undefined,
  pagina: e.pagina,
});

/**
 * O endereço de um estado, só com o que foge do padrão e sempre na mesma
 * ordem. Mudar aba, busca ou filtro é de quem chama voltar a página a zero.
 */
export function enderecoDePessoas(
  estado: Partial<EstadoDePessoas>,
  base = "/pessoas",
): string {
  const e = fechar({ ...PESSOAS_SEM_FILTRO, ...estado });
  const pares: [string, string | null][] = [
    ["aba", e.aba === "todas" ? null : e.aba],
    ["busca", buscaPorNome(e.busca) || null],
    ["situacao", e.situacao],
    ["unidade", e.unidadeId],
    ["predio", e.edificacaoId],
    ["cargo", e.cargoId],
    ["lugar", e.lugar],
    ["pagina", e.pagina > 0 ? String(e.pagina + 1) : null],
    ["por-lugar", e.porLugar ? "1" : null],
    ["adicionar", e.adicionar],
    ["pessoa", e.pessoa],
  ];
  const busca = new URLSearchParams(
    pares.filter((p): p is [string, string] => p[1] !== null),
  ).toString();
  return busca ? `${base}?${busca}` : base;
}
