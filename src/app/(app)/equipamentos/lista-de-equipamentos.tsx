"use client";

import {
  ArrowDown,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileUp,
  FireExtinguisher,
  ListFilter,
  Plus,
  Printer,
  Wrench,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  equipamentosPorIds,
  listarMaisEquipamentos,
  locaisDaEdificacao,
  marcarDoFiltro,
} from "@/modulos/equipamentos/acoes";
import type {
  Item,
  ItemDaLista,
  listarEquipamentos,
} from "@/modulos/equipamentos/consulta";
import {
  type EstadoDaLista,
  enderecoDaLista,
  LISTA_SEM_FILTRO,
} from "@/modulos/equipamentos/endereco-da-lista";
import {
  CADASTRO_POR_VEZ,
  type ColunaDeOrdem,
  DO_PRAZO,
  DO_TIPO,
  POR_PAGINA,
  SELECAO_POR_VEZ,
  SITUACOES,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { medirBarra } from "@/ui/barra-de-acoes";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEstreito } from "@/ui/use-estreito";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import { useFocoSalvo } from "../empresa/estrutura/foco";
import { MaisAcoes } from "../empresa/estrutura/mais-acoes";
import { criarVez } from "./[tipo]/vez";
import { type DasJanelas, useAcoesDoItem } from "./acoes-do-item";
import { DialogoDeServico } from "./dialogos";
import {
  ABAS,
  contarEquipamentos,
  filtrosDoEstado,
  filtrosLigados,
  lerLugar,
  lugarDe,
  NOME_DA_SITUACAO,
  proximaOrdem,
  proximoPrazo,
} from "./estado-da-lista";
import { EtiquetaDePrazo } from "./etiqueta-de-prazo";
import {
  ENDERECO_DOS_ESCOLHIDOS,
  guardarEscolhidos,
} from "./etiquetas/escolhidos";
import type { FichaAberta } from "./ficha-aberta";
import { JanelaDoEquipamento } from "./janela-do-equipamento";
import type { EdificacaoDoFiltro } from "./lugar";
import { esquecerNovos, lerNovos } from "./memoria";
import { DialogoDeMover } from "./mover";
import { dataPorExtenso, textoDoPrazo } from "./textos";
import { DA_TELA, descrever, enderecoDe } from "./tipos";

// A lista ÚNICA de equipamentos, no molde novo: as seis famílias juntas, com o
// tipo como filtro; abas com contagem pela situação do prazo; busca e filtros
// numa barra só; tabela na largura toda, com a página fatiada no servidor.
//
// Tudo o que escolhe o que a lista mostra (aba, tipo, lugar, situação, ordem,
// página) mora no endereço, e é o servidor que filtra e fatia. Só a busca por
// texto fica na tela, como já era: ela vem por ação, uma página de cada vez.

type Resultado = Awaited<ReturnType<typeof listarEquipamentos>>;

/** A linha: os recém-criados vêm por id, sem a última inspeção. */
type Linha = Item & Partial<Pick<ItemDaLista, "ultimaInspecao">>;

type Dados = Pick<Resultado, "total" | "temMais" | "abas"> & {
  itens: Linha[];
};

const SEM_REDE =
  "Não deu para falar com o sistema. Confira a internet e tente de novo.";

// Colunas que só aparecem com espaço: a tabela nunca rola de lado. A largura
// que conta é a da própria lista (o menu lateral toma um pedaço da tela).
const DE_1024 = "hidden @5xl/equipamentos:table-cell";
const DE_1280 = "hidden @7xl/equipamentos:table-cell";

// O controle da barra de filtros: como o Campo e a Selecao, sem o rótulo em
// cima (quem não vê lê o `aria-label`).
const CONTROLE =
  "min-h-comando min-w-0 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 placeholder:text-discreto hover:border-apoio";

function Filtro({
  rotulo,
  className,
  children,
  ...resto
}: ComponentProps<"select"> & { rotulo: string }) {
  return (
    // A seta é desenhada por cima, como na Selecao: a do navegador muda de
    // cara em cada sistema.
    <span className="relative inline-flex max-w-52 min-w-0">
      <select
        aria-label={rotulo}
        className={cn(
          CONTROLE,
          "w-full appearance-none truncate pr-9 hover:bg-recuado disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...resto}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-apoio"
      />
    </span>
  );
}

/** "Extintor", "Luminária": o tipo de UM equipamento, na coluna. */
const nomeDoTipo = (tipo: Tipo) => {
  const { um } = DA_TELA[tipo];
  return um.charAt(0).toLocaleUpperCase("pt-BR") + um.slice(1);
};

/** A carga do extintor ("6 kg"). Os outros tipos não têm capacidade. */
const capacidadeDe = (item: Linha) =>
  item.tipo === "extintor"
    ? descrever("extintor", item.atributos).split(", ").slice(1).join(", ")
    : "";

const localDe = (item: Linha) =>
  [item.caminho.join(" › "), item.referencia].filter(Boolean).join(" · ");

const dataDaInspecao = (em: Date) =>
  new Date(em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** O que não há para mostrar: um traço à vista, a frase para quem não vê. */
function Traco({ quer }: { quer: string }) {
  return (
    <span className="text-discreto">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{quer}</span>
    </span>
  );
}

/** Os locais do prédio escolhido, com recuo pelo nível, para o filtro Local. */
function useLocais(edificacaoId: string | null) {
  const [locais, setLocais] = useState<{ de: string; arvore: NoLocal[] }>();
  useEffect(() => {
    if (!edificacaoId) return;
    let vale = true;
    locaisDaEdificacao(edificacaoId, "ver").then(
      (arvore) => vale && setLocais({ de: edificacaoId, arvore: arvore ?? [] }),
      () => {},
    );
    return () => {
      vale = false;
    };
  }, [edificacaoId]);
  const plano = (nos: NoLocal[], nivel: number): ReactNode[] =>
    nos.flatMap((no) => [
      <option key={no.id} value={no.id}>
        {`${"  ".repeat(nivel)}${no.nome}`}
      </option>,
      ...plano(no.filhos, nivel + 1),
    ]);
  const prontos = edificacaoId !== null && locais?.de === edificacaoId;
  return { prontos, opcoes: prontos ? plano(locais.arvore, 0) : [] };
}

/** A situação da linha: a do pior prazo e, junto, a do próprio equipamento. */
function SituacaoDaLinha({ item }: { item: Linha }) {
  const prazo = item.prazos.find((p) => p.situacao === item.pior);
  return (
    <span className="flex min-w-0 items-center gap-1">
      {item.pior && (
        <span
          className="min-w-0"
          title={
            prazo
              ? `${DO_PRAZO[prazo.tipo].nome}: ${textoDoPrazo(item.pior, prazo.dias)}`
              : undefined
          }
        >
          <EtiquetaDePrazo situacao={item.pior}>
            {NOME_DA_SITUACAO[item.pior]}
          </EtiquetaDePrazo>
        </span>
      )}
      {item.situacao === "manutencao" &&
        (item.pior ? (
          // Ao lado da etiqueta do prazo só cabe o ícone: a palavra vai na
          // dica e para o leitor de tela.
          <span title="Em manutenção" className="shrink-0">
            <Etiqueta tom="neutra" icone={Wrench}>
              <span className="sr-only">Em manutenção</span>
            </Etiqueta>
          </span>
        ) : (
          <span title="Em manutenção">
            <Etiqueta tom="neutra" icone={Wrench}>
              Manutenção
            </Etiqueta>
          </span>
        ))}
      {item.situacao === "retirado" && (
        <Etiqueta tom="neutra" icone={FireExtinguisher}>
          Fora de uso
        </Etiqueta>
      )}
      {!item.pior && item.situacao === "em_uso" && <Traco quer="sem prazo" />}
    </span>
  );
}

/** O título de uma coluna que ordena: um clique sobe, outro desce. */
function Ordenavel({
  coluna,
  ordem,
  aoOrdenar,
  direita = false,
  className,
  children,
}: {
  coluna: ColunaDeOrdem;
  ordem: EstadoDaLista["ordem"];
  aoOrdenar: (coluna: ColunaDeOrdem) => void;
  /** Coluna de data ou número: o texto encosta à direita. */
  direita?: boolean;
  className?: string;
  children: string;
}) {
  const ativa = ordem?.por === coluna;
  const Seta = ordem?.sentido === "desc" ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      aria-sort={
        ativa
          ? ordem.sentido === "desc"
            ? "descending"
            : "ascending"
          : undefined
      }
      className={cn(TH, direita && "text-right", className)}
    >
      {/* A margem negativa alinha o TEXTO do botão com o texto da célula. */}
      <button
        type="button"
        data-ordena={coluna}
        onClick={() => aoOrdenar(coluna)}
        className={cn(
          "inline-flex h-8 max-w-full items-center gap-1 rounded-md px-2 align-middle hover:text-tinta",
          direita ? "-mr-2 flex-row-reverse" : "-ml-2",
          ativa && "text-tinta",
        )}
      >
        <span className="truncate">{children}</span>
        {ativa && <Seta className="size-3.5 shrink-0" aria-hidden="true" />}
      </button>
    </th>
  );
}

/** A tela de etiquetas já aberta no tipo e no lugar que a lista mostra. */
function enderecoDasEtiquetas(e: EstadoDaLista) {
  const busca = new URLSearchParams({
    ...(e.tipo && { tipo: e.tipo }),
    ...(e.unidadeId && { unidade: e.unidadeId }),
    ...(e.edificacaoId && { edificacao: e.edificacaoId }),
  }).toString();
  return busca ? `/equipamentos/etiquetas?${busca}` : "/equipamentos/etiquetas";
}

const medirPai = (marca: HTMLElement | null) =>
  medirBarra(marca?.parentElement ?? null);

export function ListaDeEquipamentos({
  resultado,
  estado,
  semNenhum,
  estruturaPronta,
  podeAdicionar,
  podeMontar,
  podeEtiquetar,
  podeImportar,
  veRondas,
  doFiltro,
  aberta,
  ...janelas
}: DasJanelas & {
  /** O equipamento do `item` do endereço; `null` se não há ou não existe. */
  aberta: FichaAberta | null;
  resultado: Resultado;
  /** O que o servidor leu do endereço para montar esta página. */
  estado: EstadoDaLista;
  /** Nenhum equipamento na empresa, nem retirado. */
  semNenhum: boolean;
  estruturaPronta: boolean;
  podeAdicionar: boolean;
  podeMontar: boolean;
  podeEtiquetar: boolean;
  podeImportar: boolean;
  /** Vê rondas em algum lugar: a coluna "Última inspeção" existe. */
  veRondas: boolean;
  doFiltro: EdificacaoDoFiltro[];
}) {
  const router = useRouter();
  const recado = useRecado();
  const estreito = useEstreito();
  const [indo, transicao] = useTransition();
  // A aba troca na hora do clique; a lista chega logo depois.
  const [aba, verAba] = useOptimistic(estado.aba ?? "todos");
  const filtros = filtrosDoEstado(estado);
  /** O tipo como as ações pedem: "todos" é a lista sem filtro de tipo. */
  const tipoDaAcao = estado.tipo ?? "todos";

  // O estado mais novo, para o que roda depois.
  const atual = useRef(estado);
  atual.current = estado;

  // Os recém-criados sobem e acendem, só nesta abertura.
  const [novos, setNovos] = useState(() => new Set<string>());
  useLayoutEffect(() => {
    const chegaram = lerNovos();
    if (chegaram.size > 0) setNovos(chegaram);
    const depois = setTimeout(esquecerNovos, 500);
    return () => clearTimeout(depois);
  }, []);

  // A busca não vai no endereço: vem por ação, com a página guardada aqui.
  const [busca, setBusca] = useState("");
  const [paginaDaBusca, setPaginaDaBusca] = useState(0);
  const [trazida, setTrazida] = useState<
    Dados & { busca: string; pagina: number }
  >();
  const [procurando, setProcurando] = useState(false);
  const [falha, setFalha] = useState<string>();
  const [tentativa, setTentativa] = useState(0);
  const texto = busca.trim();
  const porAcao = texto !== "";
  // O que muda a lista sem contar a página: troca disto recomeça a seleção.
  const chaveDosFiltros = enderecoDaLista({
    ...estado,
    pagina: 0,
    ordem: null,
    item: null,
  });
  const chaveDaOrdem = `${estado.ordem?.por}/${estado.ordem?.sentido}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `resultado` muda depois de uma ação, e a busca precisa ser refeita; os filtros e a ordem entram pelas chaves
  useEffect(() => {
    if (!porAcao) {
      setTrazida(undefined);
      setFalha(undefined);
      setProcurando(false);
      return;
    }
    let vale = true;
    setProcurando(true);
    const espera = setTimeout(async () => {
      try {
        const parte = await listarMaisEquipamentos(
          tipoDaAcao,
          { ...filtros, busca: texto },
          paginaDaBusca,
          estado.ordem,
        );
        if (!vale) return;
        if (parte)
          setTrazida({ ...parte, busca: texto, pagina: paginaDaBusca });
        setFalha(undefined);
      } catch (erro) {
        // O desvio do servidor (entrar, empresa suspensa) não é falta de rede.
        unstable_rethrow(erro);
        if (vale) setFalha(SEM_REDE);
      }
      if (vale) setProcurando(false);
    }, 300);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [
    texto,
    paginaDaBusca,
    chaveDosFiltros,
    chaveDaOrdem,
    resultado,
    tentativa,
  ]);

  const daBusca = porAcao && trazida?.busca === texto ? trazida : undefined;
  const dados: Dados = daBusca ?? resultado;
  const pagina = daBusca ? daBusca.pagina : porAcao ? 0 : estado.pagina;

  // Os novos podem estar fora dos 50 da página: vêm pelos ids.
  const [recentes, setRecentes] = useState<Item[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `resultado` muda depois de uma ação, e eles podem ter mudado
  useEffect(() => {
    if (novos.size === 0) return setRecentes([]);
    let vale = true;
    equipamentosPorIds("todos", [...novos]).then(
      (lista) => vale && setRecentes(lista),
      () => {},
    );
    return () => {
      vale = false;
    };
  }, [novos, resultado]);
  // Só na primeira página e fora da busca: ali vale o que foi procurado.
  const noAlto: Linha[] =
    texto || pagina > 0
      ? []
      : recentes.length > 0
        ? recentes
        : dados.itens.filter((i) => novos.has(i.id));
  const itens: Linha[] = [
    ...noAlto.map(
      // A linha da página traz a última inspeção; a que veio por id, não.
      (n) => dados.itens.find((i) => i.id === n.id) ?? n,
    ),
    ...dados.itens.filter((i) => !noAlto.some((n) => n.id === i.id)),
  ];

  const acoes = useAcoesDoItem(janelas, itens);
  // Retirar ou registrar serviço pode tirar a linha, e o "⋯" junto.
  useFocoSalvo(dados);

  const [selecionando, setSelecionando] = useState(false);
  const [marcados, setMarcados] = useState(() => new Map<string, Item>());
  const [doLote, setDoLote] = useState<{
    o: "servico" | "mover";
    foco: HTMLElement;
    /** Como estavam ao abrir: a seleção é limpa antes de a janela sair. */
    itens: Item[];
    /** O servidor disse "já gravado": vale o que a lista mostra agora. */
    conferir?: boolean;
    vale: () => boolean;
  }>();
  const [filtrando, setFiltrando] = useState(false);
  const [escolhendoTipo, setEscolhendoTipo] = useState<{
    foco: HTMLElement | null;
  }>();
  const tudo = useRef<HTMLDivElement>(null);

  /** O que "marcar os do filtro" deixou de fora. */
  const [doFiltroTodo, setDoFiltroTodo] = useState<{
    marcados: number;
    marcaveis: number;
    naLista: number;
  }>();
  const [marcando, setMarcando] = useState(false);
  // Resposta que chega depois de a seleção mudar não vale.
  const [vezDaSelecao] = useState(criarVez);
  // À parte: a releitura gasta a vez da seleção, e o lote continua o mesmo.
  const [vezDoLote] = useState(criarVez);
  const devolverFoco = useRef(false);

  /** A resposta que está no caminho não grava mais nada. */
  const anularPedidos = () => {
    vezDaSelecao.anular();
    setMarcando(false);
  };
  const limparSelecao = () => {
    anularPedidos();
    setSelecionando(false);
    setMarcados(new Map());
    setDoFiltroTodo(undefined);
  };
  // Fechar a janela do lote também: a releitura dela não vale mais.
  const fecharLote = () => {
    anularPedidos();
    // Só o fechamento: o Voltar do navegador limpa a seleção com a janela
    // aberta, e a resposta dela ainda precisa fechá-la.
    vezDoLote.anular();
    setDoLote(undefined);
  };
  // Também no Voltar do navegador, que troca o filtro sem passar por aqui. A
  // página e a ordem ficam de fora: a seleção atravessa as páginas.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando o filtro muda
  useEffect(limparSelecao, [chaveDosFiltros]);
  const depoisDoLote = () => {
    devolverFoco.current = true;
    limparSelecao();
  };

  /** Muda a lista: vai ao servidor. Filtro, aba ou ordem voltam à página 1. */
  const ir = (muda: Partial<EstadoDaLista>) =>
    transicao(() => {
      if ("aba" in muda) verAba(muda.aba ?? "todos");
      router.push(
        enderecoDaLista({
          ...atual.current,
          pagina: 0,
          ...muda,
          item: null,
        }),
        { scroll: false },
      );
    });
  // O EQUIPAMENTO NA JANELA. O id fica no endereço (a janela tem link) e quem
  // lê o equipamento é a página, no servidor. O clique abre a janela na hora,
  // com o código da linha, e o resto chega com a página. Transição à parte: a
  // lista de trás não esmaece enquanto a janela carrega.
  const [naJanela, verNaJanela] = useOptimistic(estado.item);
  const [, transicaoDaJanela] = useTransition();
  const origem = useRef<HTMLElement | null>(null);
  const enderecoDoItem = (item: Linha) =>
    enderecoDaLista({ ...estado, item: item.id });
  const abrirItem = (item: Linha, foco: HTMLElement | null) => {
    origem.current = foco;
    transicaoDaJanela(() => {
      verNaJanela(item.id);
      router.push(enderecoDaLista({ ...atual.current, item: item.id }), {
        scroll: false,
      });
    });
  };
  // `replace`: fechar não deixa uma segunda lista igual no Voltar.
  const fecharJanela = () =>
    transicaoDaJanela(() => {
      verNaJanela(null);
      router.replace(enderecoDaLista({ ...atual.current, item: null }), {
        scroll: false,
      });
    });
  /** O link abre a janela; com Ctrl, Shift ou o botão do meio, a aba nova. */
  const aoClicarNoItem =
    (item: Linha) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
        return;
      e.preventDefault();
      abrirItem(item, e.currentTarget);
    };

  const filtrar = (muda: Partial<EstadoDaLista>) => {
    limparSelecao();
    setPaginaDaBusca(0);
    // Filtrou: a lista volta à ordem dela.
    setNovos(new Set());
    ir(muda);
  };
  const ordenar = (coluna: ColunaDeOrdem) => {
    setPaginaDaBusca(0);
    setNovos(new Set());
    ir({ ordem: proximaOrdem(atual.current.ordem, coluna) });
  };
  const irParaPagina = (n: number) => {
    setNovos(new Set());
    if (porAcao) setPaginaDaBusca(n);
    else ir({ pagina: n });
  };
  const limparFiltros = () => {
    setBusca("");
    // A aba não é filtro: quem limpa continua na aba em que está.
    filtrar({ ...LISTA_SEM_FILTRO, aba: atual.current.aba });
  };

  // Retirado não entra em lote. Cada ação confere o que a pessoa pode em cada um.
  const marcavel = (i: Item) =>
    i.situacao !== "retirado" && (i.podeEditar || i.podeEtiquetar);
  const temMarcavel = itens.some(marcavel);
  // Os do filtro podem estar fora da página. Entre a linha e o marcado vale a
  // versão mais nova: depois de reler, a página ainda pode estar velha.
  const escolhidos = [...marcados.values()]
    .map((m) => {
      const linha = itens.find((i) => i.id === m.id);
      return linha && linha.versao >= m.versao ? linha : m;
    })
    .filter(marcavel);
  const editaveis = escolhidos.filter((i) => i.podeEditar);
  const etiquetaveis = escolhidos.filter((i) => i.podeEtiquetar);
  const deFora = (quantos: number, porque: string) =>
    quantos === 0
      ? undefined
      : `${quantos} dos ${escolhidos.length} marcados ${quantos === 1 ? "fica" : "ficam"} de fora: ${porque}.`;
  const semEditar = deFora(
    escolhidos.length - editaveis.length,
    "você não pode editá-los",
  );
  const semEtiquetar = deFora(
    escolhidos.length - etiquetaveis.length,
    "você não pode imprimir a etiqueta deles",
  );
  const emLote = selecionando || escolhidos.length > 0;
  const comServico = editaveis.filter((i) => i.prazos.length > 0);
  // O serviço é de uma família por vez: a janela soma os prazos de todos os
  // marcados, e os de famílias diferentes não se misturam num registro só.
  const umTipoSo = new Set(comServico.map((i) => i.tipo)).size <= 1;

  const titulo = () => {
    const h1 = tudo.current?.parentElement?.querySelector<HTMLElement>("h1");
    h1?.setAttribute("tabindex", "-1");
    return h1;
  };
  // A barra some com a seleção: o foco vai para o botão que a abre de novo.
  // Só depois de a barra sair da tela: numa ação que grava, a limpeza aparece
  // junto com a resposta do servidor, e o botão ainda não existiria.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `marcados` muda a cada limpeza
  useEffect(() => {
    if (emLote || !devolverFoco.current) return;
    const espera = setTimeout(() => {
      devolverFoco.current = false;
      // O "Selecionar vários" só existe no celular: o primeiro que se vê.
      const botao = [
        ...(tudo.current?.querySelectorAll<HTMLElement>("[data-seleciona]") ??
          []),
      ].find((b) => b.offsetParent);
      (botao ?? titulo())?.focus();
    }, 400);
    return () => clearTimeout(espera);
  }, [emLote, marcados]);
  /** "Mover 3" quando nem todos os marcados entram. */
  const comQuantos = (rotulo: string, quantos: number) =>
    quantos < escolhidos.length ? `${rotulo} ${quantos}` : rotulo;

  /**
   * O servidor recusou o lote por algo que mudou: relê os marcados, estejam ou
   * não na página, sem desfazer a marcação.
   */
  async function reler(
    doLoteAgora: Item[],
    semPermissao: boolean,
    oQue: (um: boolean) => string,
  ) {
    const vale = vezDaSelecao.nova();
    setMarcando(false);
    const ids = [...marcados.keys()];
    const partes = [];
    for (let n = 0; n < ids.length; n += CADASTRO_POR_VEZ) {
      partes.push(
        equipamentosPorIds("todos", ids.slice(n, n + CADASTRO_POR_VEZ)),
      );
    }
    const agora = new Map(
      (await Promise.all(partes)).flat().map((i) => [i.id, i]),
    );
    // Fechou, desmarcou ou buscou outra coisa enquanto esperava.
    if (!vale()) return "";
    setDoFiltroTodo(undefined);
    setMarcados(agora);
    // O que está na página também é relido, senão a versão velha voltaria.
    router.refresh();
    const ficam = doLoteAgora.flatMap((i) => {
      const novo = agora.get(i.id);
      return novo?.podeEditar ? [novo] : [];
    });
    const sairam = doLoteAgora.length - ficam.length;
    if (ficam.length === 0) {
      setDoLote(undefined);
      recado(
        sairam === 1
          ? `O marcado mudou e você já não pode ${oQue(true)}.`
          : `Os ${sairam} marcados mudaram e você já não pode ${oQue(false)}.`,
      );
      return "";
    }
    setDoLote((d) => d && { ...d, itens: ficam });
    // Ninguém saiu: a permissão nunca existiu, e tentar de novo não adianta.
    if (sairam === 0 && semPermissao) return "";
    return `A lista foi atualizada${sairam > 0 ? ` (${sairam} ${sairam === 1 ? "saiu" : "saíram"} do lote)` : ""}. Tente de novo.`;
  }

  async function marcarTodos() {
    devolverFoco.current = false;
    const vale = vezDaSelecao.nova();
    const naLista = dados.total;
    setMarcando(true);
    setFalha(undefined);
    try {
      // A mesma aba, os mesmos filtros e a mesma ordem que a pessoa vê.
      const resposta = await marcarDoFiltro(
        tipoDaAcao,
        { ...filtros, busca: texto },
        estado.ordem,
      );
      if (!vale()) return;
      if (resposta) {
        setMarcados(new Map(resposta.itens.map((i) => [i.id, i])));
        setDoFiltroTodo({
          marcados: resposta.itens.length,
          marcaveis: resposta.total,
          naLista,
        });
      }
    } catch (erro) {
      unstable_rethrow(erro);
      if (vale()) setFalha(SEM_REDE);
    }
    if (vale()) setMarcando(false);
  }

  const doDialogo = doLote?.conferir
    ? itens.filter((i) => doLote.itens.some((d) => d.id === i.id))
    : (doLote?.itens ?? []);
  const aoJaGravado = () => setDoLote((d) => d && { ...d, conferir: true });
  // Nenhum do lote continua na lista: a janela fecha, e a pessoa fica sabendo.
  const esvaziou = Boolean(doLote?.conferir) && doDialogo.length === 0;
  useEffect(() => {
    if (!esvaziou) return;
    vezDaSelecao.anular();
    vezDoLote.anular();
    setMarcando(false);
    setDoLote(undefined);
    recado("Os itens selecionados já não estão nesta lista.");
  }, [esvaziou, recado, vezDaSelecao, vezDoLote]);

  function marcarUm(item: Item, sim: boolean) {
    // Quem já mexe de novo não quer o foco levado embora depois.
    devolverFoco.current = false;
    // Um "Marcar os N" no caminho traria de volta o que se desmarcou agora.
    anularPedidos();
    setDoFiltroTodo(undefined);
    setMarcados((antes) => {
      const depois = new Map(antes);
      if (sim && depois.size < SELECAO_POR_VEZ) depois.set(item.id, item);
      else depois.delete(item.id);
      return depois;
    });
  }

  const ligados = filtrosLigados(estado);
  const comFiltro = ligados > 0 || texto !== "";
  const ocupado = indo || procurando;
  const locais = useLocais(estado.edificacaoId);
  const unidades = [...new Map(doFiltro.map((e) => [e.unidadeId, e.unidade]))];

  const adicionar = podeAdicionar && {
    rotulo: "Adicionar equipamento",
    icone: <Plus aria-hidden="true" />,
    cria: true,
    // Com o tipo no filtro já se sabe o formulário; sem ele, pergunta-se.
    ...(estado.tipo
      ? { href: `${enderecoDe(estado.tipo)}/novo` }
      : {
          fazer: (foco: HTMLElement | null) => setEscolhendoTipo({ foco }),
        }),
  };

  const cabecalho = (
    <CabecalhoDaPagina
      titulo="Equipamentos"
      // No celular o "Ler QR" já está na barra de baixo, e três botões no
      // cabeçalho quebravam o título em duas linhas.
      secundario={estreito ? undefined : <BotaoLerQr noCabecalho />}
      mais={[
        ...(podeImportar
          ? [
              {
                rotulo: "Importar planilha",
                icone: <FileUp aria-hidden="true" />,
                href: "/equipamentos/importar",
              },
            ]
          : []),
        ...(podeEtiquetar && !semNenhum
          ? [
              {
                rotulo: "Imprimir etiquetas",
                icone: <Printer aria-hidden="true" />,
                href: enderecoDasEtiquetas(estado),
              },
            ]
          : []),
      ]}
      // Sem nenhum equipamento, o estado vazio já traz o botão.
      primario={!semNenhum && adicionar}
    />
  );

  const escolherTipo = (
    <Dialogo
      aberto={!!escolhendoTipo}
      aoFechar={() => setEscolhendoTipo(undefined)}
      devolverFocoA={escolhendoTipo?.foco}
      largura="formulario"
      titulo="Adicionar equipamento"
      texto="De que tipo é o equipamento?"
    >
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TIPOS.map((t) => (
          <li key={t} className="grid">
            <Link
              href={`${enderecoDe(t)}/novo`}
              className={classesDoBotao({ variante: "secundario" })}
            >
              {DO_TIPO[t].nome}
            </Link>
          </li>
        ))}
      </ul>
    </Dialogo>
  );

  if (semNenhum) {
    return (
      <>
        {cabecalho}
        <div className="mt-4">
          {!estruturaPronta ? (
            <EstadoVazio
              icone={Building2}
              titulo="Primeiro, monte a estrutura"
              texto="Todo equipamento precisa de um local."
            >
              {podeMontar ? (
                <Link href="/empresa/estrutura" className={classesDoBotao()}>
                  Montar estrutura
                </Link>
              ) : (
                <p className="text-leitura">
                  Quem administra a empresa cuida desta parte.
                </p>
              )}
            </EstadoVazio>
          ) : (
            <EstadoVazio
              icone={FireExtinguisher}
              titulo="Nenhum equipamento cadastrado"
              texto={
                podeAdicionar
                  ? "Dá para adicionar vários iguais de uma vez, ou importar uma planilha."
                  : "Quem cuida dos equipamentos ainda não adicionou nenhum."
              }
            >
              {podeAdicionar && (
                <Botao
                  onClick={(e) => setEscolhendoTipo({ foco: e.currentTarget })}
                >
                  <Plus aria-hidden="true" />
                  Adicionar equipamento
                </Botao>
              )}
            </EstadoVazio>
          )}
        </div>
        {escolherTipo}
      </>
    );
  }

  const opcoesDeTipo = (
    <>
      <option value="">Todos os tipos</option>
      {TIPOS.map((t) => (
        <option key={t} value={t}>
          {DO_TIPO[t].nome}
        </option>
      ))}
    </>
  );
  const opcoesDeLugar = (
    <>
      <option value="">Todos os prédios</option>
      {unidades.map(([id, nome]) => {
        const predios = doFiltro
          .filter((e) => e.unidadeId === id)
          .map((e) => (
            <option key={e.id} value={`p:${e.id}`}>
              {e.nome}
            </option>
          ));
        // Com uma unidade só, ela não aparece: são só os prédios.
        return unidades.length === 1 ? (
          predios
        ) : (
          <optgroup key={id} label={nome}>
            <option value={`u:${id}`}>{nome}: a unidade toda</option>
            {predios}
          </optgroup>
        );
      })}
    </>
  );
  const opcoesDeLocal = (
    <>
      <option value="">
        {estado.edificacaoId ? "Todos os locais" : "Escolha o prédio"}
      </option>
      {locais.opcoes}
    </>
  );
  const opcoesDeSituacao = (
    <>
      <option value="">Em uso e em manutenção</option>
      <option value="em_uso">Em uso</option>
      <option value="manutencao">Em manutenção</option>
      <option value="retirado">Retirados</option>
    </>
  );
  const mudarTipo = (valor: string) =>
    filtrar({ tipo: TIPOS.find((t) => t === valor) ?? null });
  const mudarLocal = (valor: string) => filtrar({ localId: valor || null });
  const mudarSituacao = (valor: string) =>
    filtrar({ situacao: SITUACOES.find((s) => s === valor) ?? null });
  const valorDoLocal = locais.prontos ? (estado.localId ?? "") : "";

  const vazio = (
    <>
      {comFiltro
        ? "Nenhum equipamento com esses filtros."
        : estado.aba
          ? "Nenhum equipamento nesta aba."
          : "Os retirados aparecem pelo filtro Situação."}{" "}
      {comFiltro && (
        <button
          type="button"
          onClick={limparFiltros}
          className="rounded-md font-medium text-elo underline"
        >
          Limpar filtros
        </button>
      )}
    </>
  );

  /** A caixa de marcar, com a área de toque em volta. Retirado não tem. */
  const caixa = (item: Linha, className: string) =>
    marcavel(item) ? (
      <label className={className}>
        <input
          type="checkbox"
          checked={marcados.has(item.id)}
          disabled={!marcados.has(item.id) && marcados.size >= SELECAO_POR_VEZ}
          onChange={(e) => marcarUm(item, e.target.checked)}
          aria-label={`Selecionar ${item.codigo}`}
          className="size-4 accent-tinta"
        />
      </label>
    ) : null;

  const paginas = Math.max(1, Math.ceil(dados.total / POR_PAGINA));
  const primeira = pagina * POR_PAGINA + 1;
  // Quem só vê não tem o que fazer na linha: a coluna do "⋯" nem aparece.
  const temAcoes = itens.some((i) => acoes.acoesDe(i).length > 0);
  const quantasColunas =
    7 + Number(temMarcavel) + Number(veRondas) + Number(temAcoes);

  return (
    <>
      {cabecalho}

      <div
        ref={tudo}
        data-equipamentos
        className="@container/equipamentos mt-4 grid grid-cols-1 gap-4"
      >
        <Abas
          valor={aba}
          aoMudar={(a) => {
            const escolhida = ABAS.find(([valor]) => valor === a)?.[0];
            filtrar({
              aba: !escolhida || escolhida === "todos" ? null : escolhida,
            });
          }}
        >
          <ListaDeAbas rotulo="Situação do prazo">
            {ABAS.map(([valor, nome]) => (
              <Aba key={valor} valor={valor} conta={dados.abas[valor]}>
                {nome}
              </Aba>
            ))}
          </ListaDeAbas>
        </Abas>

        <div data-filtros className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            name="busca"
            aria-label="Buscar por código, ponto de referência ou selo"
            placeholder="Buscar código ou referência"
            autoComplete="off"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPaginaDaBusca(0);
              limparSelecao();
            }}
            // No celular a busca leva a linha inteira; os botões vão abaixo.
            className={cn(CONTROLE, "w-full md:w-64")}
          />
          {estreito ? (
            // No celular os filtros vão para uma folha, atrás deste botão.
            <Botao variante="secundario" onClick={() => setFiltrando(true)}>
              <ListFilter aria-hidden="true" />
              Filtros{ligados > 0 ? ` (${ligados})` : ""}
            </Botao>
          ) : (
            <>
              <Filtro
                rotulo="Tipo"
                value={estado.tipo ?? ""}
                onChange={(e) => mudarTipo(e.target.value)}
              >
                {opcoesDeTipo}
              </Filtro>
              {doFiltro.length > 1 && (
                <Filtro
                  rotulo="Prédio"
                  value={lugarDe(estado)}
                  onChange={(e) => filtrar(lerLugar(e.target.value))}
                >
                  {opcoesDeLugar}
                </Filtro>
              )}
              {/* O local é de um prédio: só aparece com o prédio escolhido. */}
              {estado.edificacaoId && (
                <Filtro
                  rotulo="Local"
                  disabled={!locais.prontos}
                  value={valorDoLocal}
                  onChange={(e) => mudarLocal(e.target.value)}
                >
                  {opcoesDeLocal}
                </Filtro>
              )}
              <Filtro
                rotulo="Situação"
                value={estado.situacao ?? ""}
                onChange={(e) => mudarSituacao(e.target.value)}
              >
                {opcoesDeSituacao}
              </Filtro>
              {comFiltro && (
                <Botao variante="discreto" onClick={limparFiltros}>
                  Limpar
                </Botao>
              )}
            </>
          )}
          {temMarcavel && estreito && !selecionando && (
            <Botao
              variante="secundario"
              data-seleciona
              onClick={() => setSelecionando(true)}
            >
              Selecionar vários
            </Botao>
          )}
          {temMarcavel && (!estreito || selecionando) && (
            <Botao
              variante="secundario"
              data-seleciona
              className="md:ml-auto"
              carregando={marcando}
              disabled={ocupado}
              onClick={marcarTodos}
            >
              {dados.total > SELECAO_POR_VEZ
                ? `Marcar ${SELECAO_POR_VEZ} de ${dados.total}`
                : `Marcar os ${dados.total}`}
            </Botao>
          )}
        </div>

        <output className="sr-only">
          {ocupado ? "Procurando…" : contarEquipamentos(dados.total)}
        </output>

        <AvisoDeErro mensagem={acoes.recusa} resposta={acoes.resposta} />
        {falha && (
          <div className="grid justify-items-start gap-2">
            <AvisoDeErro mensagem={falha} />
            <Botao
              variante="secundario"
              onClick={() => {
                // O botão some com o aviso: o foco vai para a busca antes.
                tudo.current
                  ?.querySelector<HTMLElement>("input[name=busca]")
                  ?.focus();
                setFalha(undefined);
                setTentativa((t) => t + 1);
              }}
            >
              Tentar de novo
            </Botao>
          </div>
        )}

        <div
          data-moldura-da-lista
          aria-busy={ocupado || undefined}
          className={cn(
            "overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
            ocupado && "opacity-60",
          )}
        >
          {estreito ? (
            itens.length === 0 ? (
              <p className="flex min-h-24 items-center justify-center px-4 text-center text-apoio">
                <span>{vazio}</span>
              </p>
            ) : (
              // Lista de duas linhas: código, tipo e situação em cima; prédio
              // e local embaixo. O prazo está na ficha, a um toque.
              <ul aria-label="Equipamentos">
                {itens.map((item) => (
                  <li
                    key={item.id}
                    data-linha={item.id}
                    className={cn(
                      "flex items-center border-b border-borda last:border-b-0",
                      novos.has(item.id) && "animate-acender",
                      marcados.has(item.id) && "bg-recuado",
                    )}
                  >
                    {selecionando &&
                      (caixa(
                        item,
                        "flex size-toque shrink-0 items-center justify-center",
                      ) ?? (
                        // O lugar da caixa fica, para os textos não andarem.
                        <span className="size-toque shrink-0" />
                      ))}
                    <Link
                      href={enderecoDoItem(item)}
                      // Sem busca antecipada: cada linha leria um equipamento.
                      prefetch={false}
                      scroll={false}
                      onClick={aoClicarNoItem(item)}
                      data-codigo
                      className={cn(
                        "grid min-h-16 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 py-2 pr-4 hover:bg-recuado",
                        selecionando ? "pl-0" : "pl-4",
                      )}
                    >
                      <span className="truncate font-medium">
                        {item.codigo} · {nomeDoTipo(item.tipo)}
                      </span>
                      <SituacaoDaLinha item={item} />
                      <span className="col-span-2 truncate text-sm text-apoio">
                        {item.edificacao.nome}
                        {localDe(item) && ` · ${localDe(item)}`}
                      </span>
                    </Link>
                    {/* Uma ação na linha mudaria quem está marcado sem a barra saber. */}
                    {!emLote && acoes.acoesDe(item).length > 0 && (
                      <span className="shrink-0 pr-1">
                        <MaisAcoes
                          de={item.codigo}
                          acoes={acoes.acoesDe(item)}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <table className={TABELA}>
              <caption className="sr-only">Equipamentos</caption>
              <thead>
                <tr>
                  {temMarcavel && (
                    <th className={cn(TH, "w-12 px-0")}>
                      <span className="sr-only">Selecionar</span>
                    </th>
                  )}
                  <Ordenavel
                    coluna="codigo"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    className="w-28"
                  >
                    Código
                  </Ordenavel>
                  <Ordenavel
                    coluna="tipo"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    className={cn(DE_1024, "w-32 @7xl/equipamentos:w-48")}
                  >
                    Tipo
                  </Ordenavel>
                  <th scope="col" className={TH}>
                    Local
                  </th>
                  <Ordenavel
                    coluna="predio"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    className={cn(DE_1280, "w-48")}
                  >
                    Prédio
                  </Ordenavel>
                  <th scope="col" className={cn(TH, DE_1280, "w-32")}>
                    Capacidade
                  </th>
                  <th scope="col" className={cn(TH, "w-36")}>
                    Situação
                  </th>
                  <Ordenavel
                    coluna="prazo"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    direita
                    className="w-36"
                  >
                    Próximo prazo
                  </Ordenavel>
                  {veRondas && (
                    <Ordenavel
                      coluna="inspecao"
                      ordem={estado.ordem}
                      aoOrdenar={ordenar}
                      direita
                      className={cn(DE_1024, "w-40")}
                    >
                      Última inspeção
                    </Ordenavel>
                  )}
                  {temAcoes && (
                    <th className={cn(TH, "w-12 px-1")}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {itens.length === 0 ? (
                  <tr>
                    <td
                      colSpan={quantasColunas}
                      className="h-24 px-4 text-center text-apoio"
                    >
                      {vazio}
                    </td>
                  </tr>
                ) : (
                  itens.map((item) => {
                    const proximo = proximoPrazo(item.prazos);
                    const capacidade = capacidadeDe(item);
                    const local = localDe(item);
                    return (
                      <tr
                        key={item.id}
                        data-linha={item.id}
                        data-state={
                          marcados.has(item.id) ? "selected" : undefined
                        }
                        className={cn(
                          TR,
                          "cursor-pointer data-[state=selected]:bg-recuado",
                          novos.has(item.id) && "animate-acender",
                        )}
                        // A linha inteira abre o equipamento; a caixa, o
                        // código e o "⋯" fazem o que é deles.
                        onClick={(e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              "button, a, input, label, [role=menu]",
                            )
                          )
                            return;
                          abrirItem(
                            item,
                            e.currentTarget.querySelector<HTMLElement>(
                              "[data-codigo]",
                            ),
                          );
                        }}
                      >
                        {temMarcavel && (
                          <td className={TD}>
                            {/* A margem negativa devolve à caixa a largura
                                toda da coluna, que o recuo da célula toma. */}
                            {caixa(
                              item,
                              "-mx-4 flex h-full items-center justify-center",
                            )}
                          </td>
                        )}
                        <td className={cn(TD, "truncate")}>
                          <Link
                            href={enderecoDoItem(item)}
                            // Sem busca antecipada: cada linha leria um equipamento.
                            prefetch={false}
                            scroll={false}
                            onClick={aoClicarNoItem(item)}
                            data-codigo
                            // O alvo leva a altura da linha, não só a da letra.
                            className="-my-2 inline-flex min-h-comando max-w-full items-center rounded-md font-medium"
                          >
                            <span className="truncate">{item.codigo}</span>
                          </Link>
                        </td>
                        <td
                          className={cn(TD, DE_1024, "truncate")}
                          title={descrever(item.tipo, item.atributos)}
                        >
                          {nomeDoTipo(item.tipo)}
                        </td>
                        <td
                          className={cn(TD, "truncate")}
                          title={[item.edificacao.nome, local]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {/* Sem a coluna Prédio, o prédio vem aqui na frente. */}
                          <span className="@7xl/equipamentos:hidden">
                            {item.edificacao.nome}
                            {local && " · "}
                          </span>
                          {local || (
                            <span className="hidden @7xl/equipamentos:inline">
                              <Traco quer="sem local detalhado" />
                            </span>
                          )}
                        </td>
                        <td className={cn(TD, DE_1280, "truncate")}>
                          {item.edificacao.nome}
                        </td>
                        <td className={cn(TD, DE_1280, "truncate")}>
                          {capacidade || <Traco quer="não se aplica" />}
                        </td>
                        <td className={TD}>
                          <SituacaoDaLinha item={item} />
                        </td>
                        <td
                          className={cn(TD, "text-right tabular-nums")}
                          title={
                            proximo ? DO_PRAZO[proximo.tipo].nome : undefined
                          }
                        >
                          {proximo?.venceEm ? (
                            dataPorExtenso(proximo.venceEm)
                          ) : (
                            <Traco quer="sem data de vencimento" />
                          )}
                        </td>
                        {veRondas && (
                          <td
                            className={cn(
                              TD,
                              DE_1024,
                              "text-right tabular-nums",
                            )}
                          >
                            {item.ultimaInspecao?.em ? (
                              dataDaInspecao(item.ultimaInspecao.em)
                            ) : item.ultimaInspecao ? (
                              <span className="text-apoio">Nunca</span>
                            ) : (
                              <Traco quer="você não vê as rondas deste prédio" />
                            )}
                          </td>
                        )}
                        {temAcoes && (
                          <td className={TD}>
                            {/* Uma ação na linha mudaria quem está marcado sem a barra saber. */}
                            {!emLote && (
                              <span className="-mx-4 flex justify-center">
                                <MaisAcoes
                                  de={item.codigo}
                                  acoes={acoes.acoesDe(item)}
                                />
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
          <div
            data-rodape-da-lista
            className="flex items-center justify-between gap-4 border-t border-borda px-4 py-2 text-sm"
          >
            <span className="text-apoio tabular-nums">
              {dados.total === 0
                ? "0 de 0"
                : `${primeira}–${primeira + dados.itens.length - 1} de ${dados.total}`}
            </span>
            <div className="flex items-center gap-2">
              <BotaoIcone
                aria-label="Página anterior"
                className="size-pequeno"
                disabled={pagina === 0 || ocupado}
                onClick={() => irParaPagina(pagina - 1)}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </BotaoIcone>
              {/* Largura fixa: os botões não andam quando o número muda. */}
              <span className="w-28 text-center tabular-nums">
                Página {Math.min(pagina + 1, paginas)} de {paginas}
              </span>
              <BotaoIcone
                aria-label="Próxima página"
                className="size-pequeno"
                disabled={!dados.temMais || ocupado}
                onClick={() => irParaPagina(pagina + 1)}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </BotaoIcone>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {emLote && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.22 }}
            data-barra-do-lote
            className="sticky bottom-0 z-10 -mx-pagina mt-4 flex flex-wrap items-center gap-2 border-t border-borda bg-tela px-pagina pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            {/* Mede a barra: o ref do motion.div não devolve a limpeza. */}
            <span hidden ref={medirPai} />
            <output className="w-full text-leitura">
              <span className="block font-medium">
                {escolhidos.length === 1
                  ? "1 marcado"
                  : `${escolhidos.length} marcados`}
              </span>
              {doFiltroTodo &&
                doFiltroTodo.marcaveis > doFiltroTodo.marcados && (
                  <span className="block text-atencao">
                    O filtro tem {doFiltroTodo.marcaveis}: entram no máximo{" "}
                    {SELECAO_POR_VEZ} por vez.
                  </span>
                )}
              {doFiltroTodo &&
                doFiltroTodo.naLista > doFiltroTodo.marcaveis && (
                  <span className="block text-atencao">
                    Não entram {doFiltroTodo.naLista - doFiltroTodo.marcaveis}:
                    estão retirados ou você não pode editar nem imprimir a
                    etiqueta.
                  </span>
                )}
              {!doFiltroTodo && marcados.size >= SELECAO_POR_VEZ && (
                <span className="block text-atencao">
                  São no máximo {SELECAO_POR_VEZ} por vez.
                </span>
              )}
              {editaveis.length > 0 && semEditar && (
                <span className="block text-atencao">{semEditar}</span>
              )}
              {etiquetaveis.length > 0 && semEtiquetar && (
                <span className="block text-atencao">{semEtiquetar}</span>
              )}
              {comServico.length > 0 && !umTipoSo && (
                <span className="block text-apoio">
                  Registrar serviço vale para um tipo por vez: filtre pelo tipo
                  e marque de novo.
                </span>
              )}
            </output>
            {comServico.length > 0 && (
              <Botao
                disabled={!umTipoSo}
                onClick={(e) => {
                  anularPedidos();
                  acoes.avisarQueNaoGravou();
                  setDoLote({
                    vale: vezDoLote.nova(),
                    o: "servico",
                    foco: e.currentTarget,
                    itens: comServico,
                  });
                }}
              >
                {comQuantos("Registrar serviço", comServico.length)}
              </Botao>
            )}
            {editaveis.length > 0 && (
              <Botao
                variante="secundario"
                onClick={(e) => {
                  anularPedidos();
                  acoes.avisarQueNaoGravou();
                  setDoLote({
                    vale: vezDoLote.nova(),
                    o: "mover",
                    foco: e.currentTarget,
                    itens: editaveis,
                  });
                }}
              >
                {comQuantos("Mover", editaveis.length)}
              </Botao>
            )}
            {etiquetaveis.length > 0 && (
              <Botao
                variante="secundario"
                onClick={() => {
                  guardarEscolhidos(etiquetaveis.map((i) => i.id));
                  router.push(ENDERECO_DOS_ESCOLHIDOS);
                }}
              >
                {comQuantos("Imprimir etiquetas", etiquetaveis.length)}
              </Botao>
            )}
            <Botao variante="secundario" onClick={depoisDoLote}>
              Desmarcar
            </Botao>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Os mesmos filtros da barra, numa folha de baixo, para o celular. */}
      <Dialogo
        aberto={filtrando}
        aoFechar={() => setFiltrando(false)}
        largura="formulario"
        titulo="Filtros"
        rodape={
          <>
            <Botao variante="secundario" onClick={limparFiltros}>
              Limpar filtros
            </Botao>
            <Botao onClick={() => setFiltrando(false)}>
              {dados.total === 1
                ? "Ver 1 resultado"
                : `Ver ${dados.total} resultados`}
            </Botao>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4">
          <Selecao
            rotulo="Tipo"
            value={estado.tipo ?? ""}
            onChange={(e) => mudarTipo(e.target.value)}
          >
            {opcoesDeTipo}
          </Selecao>
          {doFiltro.length > 1 && (
            <Selecao
              rotulo="Prédio"
              value={lugarDe(estado)}
              onChange={(e) => filtrar(lerLugar(e.target.value))}
            >
              {opcoesDeLugar}
            </Selecao>
          )}
          <Selecao
            rotulo="Local"
            disabled={!estado.edificacaoId || !locais.prontos}
            value={valorDoLocal}
            onChange={(e) => mudarLocal(e.target.value)}
          >
            {opcoesDeLocal}
          </Selecao>
          <Selecao
            rotulo="Situação"
            value={estado.situacao ?? ""}
            onChange={(e) => mudarSituacao(e.target.value)}
          >
            {opcoesDeSituacao}
          </Selecao>
        </div>
      </Dialogo>

      {escolherTipo}
      {acoes.janelas}
      {doLote?.o === "servico" && doDialogo.length > 0 && (
        <DialogoDeServico
          itens={doDialogo}
          aoJaGravado={aoJaGravado}
          hoje={janelas.hoje}
          empresaAnterior={janelas.empresaAnterior}
          foco={doLote.foco}
          valeAinda={doLote.vale}
          aoFicarVelho={(semPermissao) =>
            reler(doLote.itens, semPermissao, (um) =>
              um ? "registrar o serviço dele" : "registrar o serviço deles",
            )
          }
          aoDarCerto={depoisDoLote}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={fecharLote}
        />
      )}
      {doLote?.o === "mover" && doDialogo.length > 0 && (
        <DialogoDeMover
          itens={doDialogo}
          aoJaGravado={aoJaGravado}
          edificacoes={janelas.edificacoes}
          aviso={semEditar}
          valeAinda={doLote.vale}
          aoFicarVelho={(semPermissao) =>
            reler(doLote.itens, semPermissao, (um) =>
              um ? "movê-lo" : "movê-los",
            )
          }
          foco={doLote.foco}
          aoDarCerto={depoisDoLote}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={fecharLote}
        />
      )}
      {naJanela && (
        <JanelaDoEquipamento
          // Outro equipamento, outra janela: nada do anterior fica na tela.
          key={naJanela}
          aberta={aberta?.ficha.id === naJanela ? aberta : null}
          // Só depois de o servidor responder por ESTE id.
          sumiu={estado.item === naJanela && !aberta}
          codigo={itens.find((i) => i.id === naJanela)?.codigo}
          aoFechar={fecharJanela}
          devolverFocoA={origem.current}
          hoje={janelas.hoje}
          empresaAnterior={janelas.empresaAnterior}
        />
      )}
    </>
  );
}
