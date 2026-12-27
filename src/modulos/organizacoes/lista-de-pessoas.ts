import "server-only";
import { eq } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { lerBusca } from "@/modulos/organograma/regras";
import { situacaoDasPessoas } from "@/modulos/treinamentos/consulta";
import type { SituacaoDoCertificado } from "@/modulos/treinamentos/regras";
import { contextoDe } from "./equipe";
import { equipeNa, type Pessoa, veContatos } from "./pessoas";
import type { Ator } from "./pode";
import { cargo } from "./schema";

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
  /**
   * É o último Master ativo que a empresa não pode perder: a tela trava a
   * caixa do Master em "Mudar cargo". A conta é feita com a equipe inteira,
   * não com a página. Sempre falso para quem não dá cargos (não vê quais
   * cargos são Master). É conforto: quem recusa de verdade é o servidor.
   */
  ultimoMaster: boolean;
};

/** As opções dos filtros de cargo e de lugar: só o que aparece nas linhas. */
export type OpcoesDePessoas = {
  cargos: { id: string; nome: string }[];
  unidades: {
    id: string;
    nome: string;
    arquivado: boolean;
    edificacoes: { id: string; nome: string; arquivado: boolean }[];
  }[];
};

/**
 * O filtro de situação: os quatro grupos em que a lista antiga separava as
 * pessoas, com a mesma regra, mais "aguardando senha" sozinha (quem o Master
 * precisa atender). Cada pessoa está num grupo só.
 */
export const SITUACOES_DE_PESSOAS = [
  "atencao",
  "esperam",
  "ativas",
  "suspensas",
  "aguardando-senha",
] as const;
export type SituacaoDePessoas = (typeof SITUACOES_DE_PESSOAS)[number];

// Situações que pedem alguma coisa de quem cuida da equipe.
const PENDENTES: Pessoa["situacao"][] = [
  "convite-vencido",
  "convite-nao-enviado",
  "senha-vencida",
  "aguardando-senha",
];

/**
 * O grupo de uma pessoa, pela regra da lista antiga: suspensa; precisa de
 * atenção (sem cargo que quem pede veja, ou com pendência); ativa; ou ainda
 * não entrou. Sai da `situacao` e dos cargos que `equipeNa` já entregou: não
 * mostra nada que a linha não mostre.
 */
export const grupoDaPessoa = (
  p: Pick<Pessoa, "situacao" | "cargos">,
): Exclude<SituacaoDePessoas, "aguardando-senha"> =>
  p.situacao === "suspenso"
    ? "suspensas"
    : p.cargos.length === 0 || PENDENTES.includes(p.situacao)
      ? "atencao"
      : p.situacao === "ativo"
        ? "ativas"
        : "esperam";

/** No filtro de cargo: quem não tem cargo nenhum (dos que quem pede vê). */
export const SEM_CARGO = "sem";

/**
 * O recorte exato de lugar: a pessoa tem um cargo dado EXATAMENTE ali. É a
 * conta da Brigada por lugar (`brigadaPorLugar`), para a lista que abre de um
 * nó da árvore ter o mesmo número dele.
 */
export const LUGARES_EXATOS = ["empresa", "unidade", "predio"] as const;
export type LugarExato = (typeof LUGARES_EXATOS)[number];

export type FiltrosDePessoas = {
  aba?: string;
  /** Pedaço do nome. Só o nome: e-mail e CPF não se buscam. */
  busca?: string;
  /** Quem tem cargo (dos que quem pede vê) nesta unidade ou num prédio dela. */
  unidadeId?: string;
  /** Quem tem cargo (dos que quem pede vê) neste prédio. */
  edificacaoId?: string;
  /** Um de `SITUACOES_DE_PESSOAS`. */
  situacao?: string;
  /** Um id de cargo, ou `SEM_CARGO`. */
  cargoId?: string;
  /**
   * Um de `LUGARES_EXATOS`. "empresa": cargo dado na empresa inteira (unidade
   * e prédio do filtro não contam). "unidade": cargo dado na unidade em si,
   * sem os prédios dela (precisa de `unidadeId`). "predio": cargo dado no
   * prédio (precisa de `edificacaoId`). Com `cargoId` junto, é ESTE cargo
   * naquele lugar. Sem o lugar que ele pede, não vale, e o filtro é o de hoje.
   */
  lugar?: string;
  pagina?: number;
};

const GRAVIDADE: SituacaoDoCertificado[] = ["vencido", "breve", "em_dia"];

const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

/** Fica letra, espaço, hífen e apóstrofo; depois, só palavra com letra. */
const soLetras = (texto: string) =>
  texto
    .replace(/[^\p{L}\p{M}\s'-]/gu, " ")
    .split(/\s+/u)
    .filter((palavra) => /\p{L}/u.test(palavra))
    .join(" ");

/**
 * A busca da lista de Pessoas: a da Brigada, sem algarismos. Algarismo
 * digitado nunca vai ao endereço nem à consulta.
 */
export const buscaPorNome = (valor: unknown) =>
  lerBusca(typeof valor === "string" ? soLetras(valor) : valor);

/**
 * O nome como a busca o enxerga: sem os algarismos, igual à busca. Sem isso,
 * "João 2 Ativo" não se acharia pelo nome inteiro, porque a busca vira "João
 * Ativo", que não é pedaço de "João 2 Ativo".
 */
const nomeParaBusca = (nome: string) => semAcento(soLetras(nome));

/**
 * As opções dos filtros saem dos cargos que as linhas já mostram: quem só vê
 * a brigada de um lugar não recebe cargo nem lugar que não vê.
 */
function opcoesDe(pessoas: Pessoa[]): OpcoesDePessoas {
  const cargos = new Map<string, string>();
  const unidades = new Map<string, OpcoesDePessoas["unidades"][number]>();
  const unidade = (id: string) => {
    const u = unidades.get(id) ?? {
      id,
      nome: "",
      arquivado: false,
      edificacoes: [],
    };
    unidades.set(id, u);
    return u;
  };
  for (const c of pessoas.flatMap((p) => p.cargos)) {
    cargos.set(c.id, c.nome);
    if (!c.unidadeId) continue;
    const u = unidade(c.unidadeId);
    if (!c.edificacaoId) {
      u.nome = c.lugar.nome ?? u.nome;
      u.arquivado = c.lugar.arquivado;
    } else {
      u.nome = c.lugar.unidadeNome ?? u.nome;
      if (!u.edificacoes.some((e) => e.id === c.edificacaoId)) {
        u.edificacoes.push({
          id: c.edificacaoId,
          nome: c.lugar.nome ?? "",
          arquivado: c.lugar.arquivado,
        });
      }
    }
  }
  const porNome = (a: { nome: string }, b: { nome: string }) =>
    a.nome.localeCompare(b.nome, "pt-BR");
  return {
    cargos: [...cargos].map(([id, nome]) => ({ id, nome })).sort(porNome),
    unidades: [...unidades.values()]
      .map((u) => ({ ...u, edificacoes: u.edificacoes.sort(porNome) }))
      .sort(porNome),
  };
}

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
    pessoa,
  }: {
    hoje?: Data;
    porPagina?: number;
    /**
     * O id (de membro) da pessoa aberta na janela, vindo do endereço. A linha
     * dela volta em `aberta`, mesmo que os filtros ou a página a deixem de
     * fora de `itens`.
     */
    pessoa?: string | null;
  } = {},
) {
  const aba = ABAS_DE_PESSOAS.find((a) => a === filtros.aba) ?? "todas";
  // Só nome: algarismo sai, para um CPF digitado não virar busca.
  const busca = semAcento(buscaPorNome(filtros.busca));
  const id = (v: unknown) => (ehId(v) ? v.toLowerCase() : undefined);
  const unidadeId = id(filtros.unidadeId);
  const edificacaoId = id(filtros.edificacaoId);
  const situacao = SITUACOES_DE_PESSOAS.find((s) => s === filtros.situacao);
  const semCargo = filtros.cargoId === SEM_CARGO;
  const cargoId = id(filtros.cargoId);
  // O lugar exato pedido, ou undefined: sem recorte, ou recorte sem o lugar.
  const pedido = LUGARES_EXATOS.find((l) => l === filtros.lugar);
  const exato =
    pedido === "empresa"
      ? { unidadeId: null, edificacaoId: null }
      : pedido === "unidade" && unidadeId
        ? { unidadeId, edificacaoId: null }
        : pedido === "predio" && edificacaoId
          ? { edificacaoId }
          : undefined;
  const pagina = Math.min(
    Math.max(0, Math.trunc(filtros.pagina ?? 0) || 0),
    100_000,
  );

  // Recusa aqui quem não abre Pessoas, antes de ler os certificados.
  const { equipe, masters } = await comContexto(
    contextoDe(ator),
    async (tx) => {
      const equipe = await equipeNa(tx, ator);
      // Quais cargos são Master: só para quem `listarCargosParaDar` já entrega
      // essa marca, que é quem cadastra, convida ou dá cargo na empresa
      // inteira. Quem só dá cargo num lugar não recebe lá o cargo Master, e
      // aqui também não.
      const daCargos = veContatos(ator);
      const masters = daCargos
        ? (
            await tx
              .select({ id: cargo.id })
              .from(cargo)
              .where(eq(cargo.master, true))
          ).map((c) => c.id)
        : [];
      return { equipe, masters };
    },
  );
  // O critério da tela de hoje, que é o do servidor: tem de sobrar um Master
  // ativo que entre com e-mail (conta de CPF não recupera a senha). Entre os
  // de CPF, basta sobrar algum.
  const ehMasterAtivo = (p: Pessoa) =>
    p.tipo === "membro" &&
    p.situacao === "ativo" &&
    p.cargos.some((c) => !c.unidadeId && masters.includes(c.id));
  const ehUltimoMaster = (p: Pessoa) =>
    ehMasterAtivo(p) &&
    !equipe.some(
      (o) =>
        o.id !== p.id &&
        ehMasterAtivo(o) &&
        (p.acesso === "cpf" || o.acesso === "email"),
    );
  // Por nome, como a lista de hoje; o id desempata os homônimos, para a
  // página seguinte não repetir nem pular ninguém.
  equipe.sort(
    (a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id),
  );
  const validades = new Map(
    (await situacaoDasPessoas(ator, hoje)).map((p) => [p.membroId, p]),
  );

  const todas: PessoaNaLista[] = equipe.map((p) => {
    const dela = p.tipo === "membro" ? validades.get(p.id) : undefined;
    const ultimoMaster = ehUltimoMaster(p);
    if (!dela) return { ...p, treinamento: null, ultimoMaster };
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
      ultimoMaster,
    };
  });

  const daBarra = todas.filter(
    (p) =>
      (!busca || nomeParaBusca(p.nome).includes(busca)) &&
      (!situacao ||
        (situacao === "aguardando-senha"
          ? p.situacao === "aguardando-senha"
          : grupoDaPessoa(p) === situacao)) &&
      (exato
        ? // Um cargo dado exatamente ali; com o filtro de cargo, esse cargo.
          // "Sem cargo" e "tem cargo ali" não se juntam: ninguém.
          !semCargo &&
          p.cargos.some(
            (c) =>
              (c.edificacaoId ?? null) === exato.edificacaoId &&
              (exato.unidadeId === undefined ||
                (c.unidadeId ?? null) === exato.unidadeId) &&
              (!cargoId || c.id === cargoId),
          )
        : (semCargo
            ? p.cargos.length === 0
            : !cargoId || p.cargos.some((c) => c.id === cargoId)) &&
          (!unidadeId || p.cargos.some((c) => c.unidadeId === unidadeId)) &&
          (!edificacaoId ||
            p.cargos.some((c) => c.edificacaoId === edificacaoId))),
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
    /**
     * A linha da pessoa aberta na janela, igual à que viria em `itens`. Null:
     * não foi pedida, não existe, é de outra empresa ou quem pede não a vê na
     * lista, sem diferença. É dado de LISTA, o mesmo que a pessoa já recebe
     * percorrendo as páginas: não é a ficha, não passa pelo freio e não grava
     * auditoria. Convite não abre janela de pessoa.
     */
    aberta:
      (ehId(pessoa) &&
        todas.find(
          (p) => p.tipo === "membro" && p.id === pessoa.toLowerCase(),
        )) ||
      null,
    /** Do que a pessoa vê na lista inteira, sem filtro nenhum. */
    opcoes: opcoesDe(todas),
    /** Com os filtros da barra, sem o da aba: cada número é o que a aba abre. */
    abas: {
      todas: conta("todas"),
      brigada: conta("brigada"),
      treinamento: conta("treinamento"),
      convite: conta("convite"),
    },
  };
}
