"use client";

import {
  ArrowDown,
  ArrowUp,
  Building2,
  ChevronLeft,
  ChevronRight,
  FileUp,
  FireExtinguisher,
  ListFilter,
  type LucideIcon,
  Plus,
  Printer,
  Wrench,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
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
  limparBusca,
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
import { enderecoDePredios } from "@/modulos/predios/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useDuasFormas } from "@/ui/use-estreito";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import { criarVez } from "./[tipo]/vez";
import { type DasJanelas, useAcoesDoItem } from "./acoes-do-item";
import { DialogoDeServico } from "./dialogos";
import {
  ABAS,
  buscaParaOEndereco,
  buscaVemPorAcao,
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
// página, busca) mora no endereço, e é o servidor que filtra e fatia. A busca
// só é escrita no endereço quando a pessoa a confirma (Enter, ou ao sair do
// campo); enquanto ela digita, e sempre que o texto traz um CPF, a lista vem
// por ação, uma página de cada vez, e nada do que foi digitado vai ao endereço.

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
// Abaixo de 1024 a coluna Tipo não cabe: o tipo desce para a segunda linha da
// célula do código, e continua à vista.
const ATE_1024 = "@5xl/equipamentos:hidden";

// O campo de busca da barra de filtros: como o Campo, sem o rótulo em cima
// (quem não vê lê o `aria-label`). Os seletores ao lado são a `Selecao` com
// `semRotulo`.
const CONTROLE =
  "min-h-comando min-w-0 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 placeholder:text-discreto hover:border-apoio";

// A casa de cada seletor na linha de ferramentas: encolhe e estica junto com
// a busca, sem teto, para a fileira fechar na borda (a regra de toda barra de
// filtros: nada de buraco à direita dos controles).
const CASA = "flex min-w-0 flex-1 basis-28 flex-col";

// Em painel estreito (até 64rem, do tablet para cima) a linha de ferramentas
// vira uma grade de duas fileiras cheias: busca e "Marcar os N" em cima, os
// seletores embaixo, de borda a borda. Para isso as duas caixas de dentro
// somem como caixa (`contents`) e os filhos delas entram direto na grade. Só
// fora da seleção em lote: lá a contagem toma o lugar dos filtros na mesma
// célula, e a caixa precisa existir.
const GRADE_ESTREITA =
  "md:@max-5xl/equipamentos:grid md:@max-5xl/equipamentos:grid-cols-[minmax(0,1fr)_auto]";
const SEM_CAIXA = "md:@max-5xl/equipamentos:contents";

/** "Extintor", "Luminária": o tipo de UM equipamento, na coluna. */
const nomeDoTipo = (tipo: Tipo) => {
  const { um } = DA_TELA[tipo];
  return um.charAt(0).toLocaleUpperCase("pt-BR") + um.slice(1);
};

/** O tipo e o que é próprio dele: "Extintor · CO₂, 6 kg". */
const tipoPorExtenso = (item: Linha) =>
  [nomeDoTipo(item.tipo), descrever(item.tipo, item.atributos)]
    .filter(Boolean)
    .join(" · ");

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

/** O ícone que acompanha a etiqueta do prazo, com o nome na dica. */
function MarcaAoLado({
  nome,
  icone: Icone,
}: {
  nome: string;
  icone: LucideIcon;
}) {
  return (
    <span title={nome} className="flex shrink-0 text-apoio">
      <Icone className="size-4" aria-hidden="true" />
      <span className="sr-only">{nome}</span>
    </span>
  );
}

/**
 * A situação da linha: a do pior prazo e, junto, a do próprio equipamento.
 * Retirado nunca traz prazo: o servidor zera a situação do prazo dele.
 */
function SituacaoDaLinha({
  item,
  porExtenso = false,
}: {
  item: Linha;
  /**
   * Na lista do celular: "Manutenção" escrito, e não só o ícone, porque
   * ali não há dica para dizer o que o ícone quer dizer. Fica embaixo da
   * etiqueta do prazo, sempre: lado a lado as duas pedem até 248 e a linha
   * de um celular de 360 tem 227, então umas caberiam e outras não.
   */
  porExtenso?: boolean;
}) {
  const prazo = item.prazos.find((p) => p.situacao === item.pior);
  return (
    <span
      className={cn(
        "flex min-w-0 gap-1",
        porExtenso ? "flex-col items-start" : "items-center",
      )}
    >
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
        (item.pior && !porExtenso ? (
          // Na tabela, ao lado da etiqueta do prazo só cabe o ícone, e solto,
          // sem a caixa de etiqueta: com ela, "Sem data" e o ícone pediam 149
          // e a célula tem 136, e a etiqueta do prazo quebrava em duas
          // linhas. A palavra vai na dica e para o leitor de tela.
          <MarcaAoLado nome="Em manutenção" icone={Wrench} />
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
      {/* A margem negativa alinha o TEXTO do botão com o texto da célula. Ela
          põe 8 do botão para fora da área de texto, e por isso o limite de
          largura é a célula mais 8: com `max-w-full` o nome perdia esses 8 e
          ganhava reticências antes da hora. */}
      <button
        type="button"
        data-ordena={coluna}
        onClick={() => aoOrdenar(coluna)}
        className={cn(
          "inline-flex h-8 max-w-[calc(100%+0.5rem)] items-center gap-1 rounded-md px-2 align-middle hover:text-tinta",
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
  base,
  predioFixo,
  ...janelas
}: DasJanelas & {
  /**
   * O endereço em que a lista mora, quando não é `/equipamentos`: a aba
   * Equipamentos da ficha do prédio. Pode já ter busca (`?aba=…`); os filtros
   * entram depois. Sem ela, nada muda na tela de Equipamentos.
   */
  base?: string;
  /**
   * A lista é de um prédio só (o da ficha). Some o que é da página: cabeçalho
   * e ações de topo. Some o filtro Prédio; o de Local, que é de dentro do
   * prédio, fica. O prédio não vai ao endereço: quem o fixa é o servidor, que
   * lê o estado e força este prédio antes de consultar. "Limpar filtros" e as
   * buscas continuam nele, porque o `estado` que chega já o traz.
   */
  predioFixo?: string;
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
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  const fixo = predioFixo ?? null;
  /** O endereço de um estado, na base desta lista e sem o prédio fixo. */
  const montar = (e: Partial<EstadoDaLista>) =>
    enderecoDaLista(
      fixo ? { ...e, unidadeId: null, edificacaoId: null } : e,
      base,
    );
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

  // A BUSCA. Enquanto a pessoa digita, a lista vem por ação e o endereço não
  // muda: escrever a cada pausa mandaria ao endereço (e aos registros do
  // servidor) o começo de um CPF antes de dar para saber que é um. A busca só
  // vai ao endereço quando é confirmada, no Enter ou ao sair do campo, e aí
  // passa por `buscaVaiAoEndereco`: com CPF, continua só na tela. Confirmada,
  // o link e o recarregar a guardam, e quem filtra é o servidor.
  const [busca, setBusca] = useState(estado.busca);
  const [buscaLida, setBuscaLida] = useState(estado.busca);
  /** A busca que esta tela mandou ao endereço e ainda não voltou. */
  const buscaPedida = useRef<string | null>(null);
  if (buscaLida !== estado.busca) {
    setBuscaLida(estado.busca);
    // O endereço mudou sem ser por aqui (voltar, avançar, limpar): o campo o
    // segue. Se foi por aqui, o campo já tem o que a pessoa escreveu.
    if (buscaPedida.current !== estado.busca) setBusca(estado.busca);
    buscaPedida.current = null;
  }
  const [paginaDaBusca, setPaginaDaBusca] = useState(0);
  const [trazida, setTrazida] = useState<
    Dados & { busca: string; pagina: number }
  >();
  const [procurando, setProcurando] = useState(false);
  const [falha, setFalha] = useState<string>();
  const [tentativa, setTentativa] = useState(0);
  // A mesma limpeza do leitor: o que vai ao endereço volta igual.
  const texto = limparBusca(busca);
  // O servidor já filtrou por este texto? Senão, a lista vem por ação.
  const porAcao = buscaVemPorAcao(texto, estado.busca);
  // O que muda a lista sem contar a página: troca disto recomeça a seleção.
  // A busca fica de fora, como sempre ficou: procurar não desmarca ninguém.
  const chaveDosFiltros = montar({
    ...estado,
    busca: "",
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

  /** O estado de agora, já com a busca que está a caminho do endereço. */
  const agora = (): EstadoDaLista => ({
    ...atual.current,
    busca: buscaPedida.current ?? atual.current.busca,
  });
  /** Escreve a busca no endereço, trocando a entrada e voltando à página 1. */
  const escreverBusca = (nova: string) => {
    if (nova === agora().busca) return;
    buscaPedida.current = nova;
    transicao(() =>
      router.replace(
        montar({
          ...atual.current,
          busca: nova,
          pagina: 0,
          item: null,
        }),
        { scroll: false },
      ),
    );
  };
  /** Enter ou saída do campo: só agora a busca pode ir ao endereço. */
  const confirmarBusca = () => escreverBusca(buscaParaOEndereco(texto));
  // Campo esvaziado: a busca sai do endereço na hora (não há o que vazar), ou
  // a lista continuaria filtrada pelo que não está mais escrito.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando o texto ou o endereço mudam
  useEffect(() => {
    if (texto === "" && estado.busca !== "") escreverBusca("");
  }, [texto, estado.busca]);

  /** Muda a lista: vai ao servidor. Filtro, aba ou ordem voltam à página 1. */
  const ir = (muda: Partial<EstadoDaLista>) =>
    transicao(() => {
      if ("aba" in muda) verAba(muda.aba ?? "todos");
      router.push(
        montar({
          ...agora(),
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
  //
  // Quem está aberto mora no estado da tela, e o endereço acompanha: abrir
  // empurra uma entrada no histórico, e fechar VOLTA a ela (não deixa uma
  // entrada sem efeito a cada equipamento aberto). O "voltar" e o "avançar" do
  // navegador chegam pelo endereço que o servidor leu, e a tela os segue.
  const [naJanela, verNaJanela] = useState(estado.item);
  const [doEndereco, setDoEndereco] = useState(estado.item);
  const [navegando, transicaoDaJanela] = useTransition();
  const origem = useRef<HTMLElement | null>(null);
  /** Para onde a navegação da própria tela vai; `undefined`: nenhuma no ar. */
  const esperada = useRef<string | null | undefined>(undefined);
  /** A entrada do histórico em que estamos foi posta pelo clique na linha. */
  const pelaTela = useRef(false);
  /** A lista como chegou junto com a janela: se for relida, algo mudou. */
  const daAbertura = useRef<Resultado | null>(null);
  if (doEndereco !== estado.item) {
    setDoEndereco(estado.item);
    if (esperada.current === undefined) {
      // Voltar ou avançar do navegador: a tela segue o endereço.
      pelaTela.current = false;
      verNaJanela(estado.item);
    } else if (esperada.current === estado.item) {
      esperada.current = undefined;
      daAbertura.current = resultado;
    }
    // Senão é o passo do meio de quem abriu e fechou depressa: a janela fica
    // como a pessoa a deixou.
  }
  // A navegação acabou sem mudar o endereço (foi trocada por outra): nada mais
  // está no ar, e o próximo "voltar" do navegador volta a ser seguido.
  useEffect(() => {
    if (!navegando) esperada.current = undefined;
  }, [navegando]);
  const enderecoDoItem = (item: Linha) => montar({ ...estado, item: item.id });
  const abrirItem = (item: Linha, foco: HTMLElement | null) => {
    origem.current = foco;
    esperada.current = item.id;
    // Com a busca ainda a caminho do endereço (a pessoa saiu do campo clicando
    // na linha), a entrada de trás não tem a busca: fechar troca a entrada, em
    // vez de voltar, para a busca não se perder.
    pelaTela.current = buscaPedida.current === null;
    verNaJanela(item.id);
    transicaoDaJanela(() => {
      router.push(montar({ ...agora(), item: item.id }), {
        scroll: false,
      });
    });
  };
  const fecharJanela = () => {
    // Voltar só vale se a entrada de agora é a que o clique pôs, já com este
    // item no endereço, e se a lista não foi relida com a janela aberta: o
    // "voltar" mostra a lista guardada, que estaria velha depois de um serviço
    // registrado ou de uma retirada.
    const noEndereco = new URLSearchParams(window.location.search).get("item");
    const voltar =
      pelaTela.current &&
      noEndereco !== null &&
      noEndereco === naJanela &&
      daAbertura.current === resultado;
    pelaTela.current = false;
    esperada.current = null;
    verNaJanela(null);
    if (voltar) return router.back();
    // Quem chegou pelo link (ou mudou algo): troca a entrada, sem empilhar.
    transicaoDaJanela(() => {
      router.replace(montar({ ...agora(), item: null }), {
        scroll: false,
      });
    });
  };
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
    // A busca sai do endereço junto com os filtros, numa navegação só.
    buscaPedida.current = "";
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

  // A lista é de um prédio só: na ficha do prédio, ou com o filtro de prédio.
  const umPredio = Boolean(fixo || estado.edificacaoId);
  // O prédio fixo não é filtro da pessoa: não conta nem acende o "Limpar".
  const ligados = filtrosLigados(
    fixo ? { ...estado, unidadeId: null, edificacaoId: null } : estado,
  );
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

  // Dentro da ficha do prédio o cabeçalho é o da ficha.
  const cabecalho = fixo ? null : (
    <CabecalhoDaPagina
      titulo="Equipamentos"
      // No celular o "Ler QR" já está na barra de baixo, e três botões no
      // cabeçalho quebravam o título em duas linhas.
      secundario={
        mesa ? <BotaoLerQr noCabecalho className={soNaMesa} /> : undefined
      }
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
                <Link href={enderecoDePredios()} className={classesDoBotao()}>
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
    6 + Number(temMarcavel) + Number(veRondas) + Number(temAcoes);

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

        {/* A linha de ferramentas. Com linhas marcadas, a contagem e as ações
            tomam o lugar dos filtros, na mesma célula (a tabela não anda), e a
            linha prende abaixo da barra de cima. */}
        <div
          data-ferramentas
          className={cn(
            "flex flex-wrap items-center gap-2",
            !emLote && GRADE_ESTREITA,
            emLote &&
              "self-start bg-tela [@media(height>=34rem)_and_(width>=20rem)]:sticky [@media(height>=34rem)_and_(width>=20rem)]:top-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] [@media(height>=34rem)_and_(width>=20rem)]:z-10 [@media(height>=34rem)_and_(width>=20rem)]:py-2 [@media(height>=34rem)_and_(width>=20rem)]:-my-2",
          )}
        >
          <div
            className={cn(
              "grid min-w-0 flex-1 basis-full *:[grid-area:1/1] md:basis-96",
              !emLote && SEM_CAIXA,
            )}
          >
            <div
              data-filtros
              className={cn(
                "flex flex-wrap content-center items-center gap-2",
                emLote ? "invisible" : SEM_CAIXA,
              )}
            >
              <input
                type="search"
                name="busca"
                aria-label="Buscar por código, ponto de referência ou selo"
                placeholder="Buscar código ou referência"
                autoComplete="off"
                value={busca}
                onBlur={confirmarBusca}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    confirmarBusca();
                  }
                }}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPaginaDaBusca(0);
                  limparSelecao();
                }}
                // No celular a busca leva a linha inteira; os botões vão abaixo.
                // No computador ela e os filtros repartem a linha, ao lado do
                // "Marcar os N" (a busca parte de um pouco mais que um seletor).
                // Em painel estreito não cabem sem cortar o texto: a busca
                // fica em cima, com o "Marcar os N", e os seletores embaixo.
                // Sem o "Marcar os N" (lista vazia), ela leva as duas colunas
                // da grade estreita, até a borda.
                className={cn(
                  CONTROLE,
                  "w-full md:flex-1 md:basis-40",
                  !temMarcavel && "md:@max-5xl/equipamentos:col-span-2",
                )}
              />
              {celular && (
                // No celular os filtros vão para uma folha, atrás deste botão.
                // Ele e o vizinho crescem a partir do próprio texto até fechar
                // a linha, sem quebrar o texto: se os dois não cabem lado a
                // lado (tela de 360, letra grande), cada um leva uma linha.
                <Botao
                  variante="secundario"
                  className={cn("whitespace-nowrap max-md:grow", soNoCelular)}
                  onClick={() => setFiltrando(true)}
                >
                  <ListFilter aria-hidden="true" />
                  Filtros{ligados > 0 ? ` (${ligados})` : ""}
                </Botao>
              )}
              {mesa && (
                // No computador esta caixa não existe (`contents`): os
                // seletores são vizinhos da busca. Em painel estreito ela é a
                // fileira de baixo, de borda a borda.
                <div
                  className={cn(
                    "contents items-center gap-2 md:@max-5xl/equipamentos:order-2 md:@max-5xl/equipamentos:col-span-2 md:@max-5xl/equipamentos:flex md:@max-5xl/equipamentos:w-full",
                    soNaMesa,
                  )}
                >
                  <span className={CASA}>
                    <Selecao
                      semRotulo
                      rotulo="Tipo"
                      value={estado.tipo ?? ""}
                      onChange={(e) => mudarTipo(e.target.value)}
                    >
                      {opcoesDeTipo}
                    </Selecao>
                  </span>
                  {doFiltro.length > 1 && !fixo && (
                    <span className={CASA}>
                      <Selecao
                        semRotulo
                        rotulo="Prédio"
                        value={lugarDe(estado)}
                        onChange={(e) => filtrar(lerLugar(e.target.value))}
                      >
                        {opcoesDeLugar}
                      </Selecao>
                    </span>
                  )}
                  {/* O local é de um prédio: só aparece com o prédio escolhido. */}
                  {estado.edificacaoId && (
                    <span className={CASA}>
                      <Selecao
                        semRotulo
                        rotulo="Local"
                        disabled={!locais.prontos}
                        value={valorDoLocal}
                        onChange={(e) => mudarLocal(e.target.value)}
                      >
                        {opcoesDeLocal}
                      </Selecao>
                    </span>
                  )}
                  <span className={CASA}>
                    <Selecao
                      semRotulo
                      rotulo="Situação"
                      value={estado.situacao ?? ""}
                      onChange={(e) => mudarSituacao(e.target.value)}
                    >
                      {opcoesDeSituacao}
                    </Selecao>
                  </span>
                  {comFiltro && (
                    <Botao variante="discreto" onClick={limparFiltros}>
                      Limpar
                    </Botao>
                  )}
                </div>
              )}
              {temMarcavel && celular && !selecionando && (
                <Botao
                  variante="secundario"
                  data-seleciona
                  className={cn("whitespace-nowrap max-md:grow", soNoCelular)}
                  onClick={() => setSelecionando(true)}
                >
                  Selecionar vários
                </Botao>
              )}
            </div>
            {emLote && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.22 }}
                data-lote
                // No celular os botões repartem cada linha, de borda a borda.
                className="flex flex-wrap content-center items-center gap-2 bg-tela max-md:[&>button]:grow"
              >
                <output className="mr-2 text-leitura max-md:w-full md:@max-5xl/equipamentos:flex md:@max-5xl/equipamentos:min-h-comando md:@max-5xl/equipamentos:w-full md:@max-5xl/equipamentos:flex-col md:@max-5xl/equipamentos:justify-center">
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
                        Não entram{" "}
                        {doFiltroTodo.naLista - doFiltroTodo.marcaveis}: estão
                        retirados ou você não pode editar nem imprimir a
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
                      Registrar serviço vale para um tipo por vez: filtre pelo
                      tipo e marque de novo.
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
          </div>
          {temMarcavel && (mesa || selecionando) && (
            <Botao
              variante="secundario"
              data-seleciona
              className={cn(
                "whitespace-nowrap max-md:grow md:ml-auto md:@max-5xl/equipamentos:order-1 md:@max-5xl/equipamentos:self-start",
                !selecionando && soNaMesa,
              )}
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
            // `relative`: a moldura corta também o texto só para leitor de
            // tela, que é absoluto. Sem isto ele escapava do corte e, no
            // instante em que a tabela aparece no celular, alargava a
            // página; a janela aberta pelo endereço travava a rolagem aí.
            "relative overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
            ocupado && "opacity-60",
          )}
        >
          {celular &&
            (itens.length === 0 ? (
              <p
                className={cn(
                  "flex min-h-24 items-center justify-center px-4 text-center text-apoio",
                  soNoCelular,
                )}
              >
                <span>{vazio}</span>
              </p>
            ) : (
              // Código, tipo e situação em cima; o que é próprio do tipo
              // ("CO₂, 6 kg") no meio, quando há; prédio e local embaixo. O
              // prazo está na ficha, a um toque.
              <ul aria-label="Equipamentos" className={soNoCelular}>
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
                        "grid min-h-16 min-w-0 flex-1 grid-cols-1 content-center py-2 pr-4 hover:bg-recuado",
                        selecionando ? "pl-0" : "pl-4",
                      )}
                    >
                      <span className="truncate font-medium">
                        {item.codigo} · {nomeDoTipo(item.tipo)}
                      </span>
                      {/* A etiqueta fica na última linha, sozinha (`order-last`): ao
                          lado do nome, com a letra de 16, ela tomava a largura e
                          o nome ficava cortado no celular. */}
                      <span className="order-last mt-1 justify-self-start">
                        <SituacaoDaLinha item={item} porExtenso />
                      </span>
                      {descrever(item.tipo, item.atributos) && (
                        <span className="truncate text-leitura">
                          {descrever(item.tipo, item.atributos)}
                        </span>
                      )}
                      <span className="truncate text-leitura text-apoio">
                        {/* O local primeiro: o nome do prédio é comprido e,
                            na frente, não deixava o andar aparecer. Em lista
                            de um prédio só, o nome dele não se repete. */}
                        {umPredio && localDe(item)
                          ? localDe(item)
                          : [localDe(item), item.edificacao.nome]
                              .filter(Boolean)
                              .join(" · ")}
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
            ))}
          {mesa && (
            <table className={cn(TABELA, soNaMesa)}>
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
                    className="w-52 @5xl/equipamentos:w-28"
                  >
                    Código
                  </Ordenavel>
                  <Ordenavel
                    coluna="tipo"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    className={cn(DE_1024, "w-50 @7xl/equipamentos:w-54")}
                  >
                    Tipo
                  </Ordenavel>
                  <th scope="col" className={TH}>
                    Local
                  </th>
                  {/* Em lista de um prédio só a coluna repetiria o mesmo
                      nome em todas as linhas: a largura dela fica para o
                      Local. */}
                  {!umPredio && (
                    <Ordenavel
                      coluna="predio"
                      ordem={estado.ordem}
                      aoOrdenar={ordenar}
                      className={cn(DE_1280, "w-48")}
                    >
                      Prédio
                    </Ordenavel>
                  )}
                  {/* 168: o selo mais largo sozinho na célula ("Manutenção",
                      133 na letra de 16) cabe com folga. Os 24 a mais saem
                      da coluna Tipo, e não de Local, que está no limite. */}
                  <th scope="col" className={cn(TH, "w-42")}>
                    Situação
                  </th>
                  <Ordenavel
                    coluna="prazo"
                    ordem={estado.ordem}
                    aoOrdenar={ordenar}
                    direita
                    // 152 aqui e 164 em "Última inspeção": o nome da coluna na
                    // letra de 16 cabe sem reticências (eram 144 e 160). Os 12
                    // a mais saem da coluna Local; por isso a coluna Tipo
                    // é mais estreita (200; 216 em @7xl).
                    className="w-38"
                  >
                    Próximo prazo
                  </Ordenavel>
                  {veRondas && (
                    <Ordenavel
                      coluna="inspecao"
                      ordem={estado.ordem}
                      aoOrdenar={ordenar}
                      direita
                      className={cn(DE_1024, "w-41")}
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
                    const descricao = descrever(item.tipo, item.atributos);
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
                          <span
                            className={cn(
                              ATE_1024,
                              "block truncate pb-1.5 text-leitura text-apoio",
                            )}
                          >
                            {tipoPorExtenso(item)}
                          </span>
                        </td>
                        <td
                          className={cn(TD, DE_1024, "truncate")}
                          title={tipoPorExtenso(item)}
                        >
                          {nomeDoTipo(item.tipo)}
                          {descricao && (
                            <span className="text-apoio"> · {descricao}</span>
                          )}
                        </td>
                        <td
                          className={cn(TD, "truncate")}
                          title={[item.edificacao.nome, local]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {/* O andar, o setor e a referência vêm na primeira
                              linha: é o que a pessoa lê para achar o
                              equipamento. Sem a coluna Prédio, o prédio desce
                              para a segunda linha; na frente, o nome dele
                              tomava a célula e o andar nunca aparecia. Com
                              duas linhas, 4 de respiro em cima e embaixo.
                              Em lista de um prédio só, a segunda linha
                              repetiria o mesmo nome em todas: fica só o
                              local, e a fileira volta a ter uma linha. */}
                          {umPredio ? (
                            local || <Traco quer="sem local detalhado" />
                          ) : (
                            <>
                              {local ? (
                                <span className="block truncate pt-1 @7xl/equipamentos:pt-0">
                                  {local}
                                </span>
                              ) : (
                                <span className="hidden @7xl/equipamentos:inline">
                                  <Traco quer="sem local detalhado" />
                                </span>
                              )}
                              <span
                                className={cn(
                                  "block truncate @7xl/equipamentos:hidden",
                                  local && "pb-1 text-apoio",
                                )}
                              >
                                {item.edificacao.nome}
                              </span>
                            </>
                          )}
                        </td>
                        {!umPredio && (
                          <td className={cn(TD, DE_1280, "truncate")}>
                            {item.edificacao.nome}
                          </td>
                        )}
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
            className="flex items-center justify-between gap-4 border-t border-borda px-4 py-2 text-leitura"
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
          {doFiltro.length > 1 && !fixo && (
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
