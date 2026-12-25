"use client";

import {
  Building2,
  FireExtinguisher,
  ListFilter,
  Plus,
  Printer,
  SearchX,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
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
import type { Filtros, Item } from "@/modulos/equipamentos/consulta";
import {
  CADASTRO_POR_VEZ,
  DO_PRAZO,
  DO_TIPO,
  SELECAO_POR_VEZ,
  SITUACOES_DE_PRAZO,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { medirBarra } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useFocoSalvo } from "../../empresa/estrutura/foco";
import { MaisAcoes } from "../../empresa/estrutura/mais-acoes";
import { type DasJanelas, useAcoesDoItem } from "../acoes-do-item";
import { DialogoDeServico } from "../dialogos";
import { EtiquetaDePrazo } from "../etiqueta-de-prazo";
import {
  ENDERECO_DOS_ESCOLHIDOS,
  guardarEscolhidos,
} from "../etiquetas/escolhidos";
import { enderecoComFiltros } from "../filtros";
import { type EdificacaoDoFiltro, FiltrosDeLugar } from "../lugar";
import { esquecerNovos, lerNovos } from "../memoria";
import { DialogoDeMover } from "../mover";
import { contagemDePrazo, SITUACOES_NA_TELA, textoDoPrazo } from "../textos";
import {
  contar,
  DA_TELA,
  descrever,
  enderecoDe,
  nomeCurto,
  temPrazo,
} from "../tipos";
import { criarVez } from "./vez";

type Pagina = {
  itens: Item[];
  total: number;
  temMais: boolean;
  contagens: { vencido: number; breve: number; sem_data: number };
};

const SEM_REDE =
  "Não deu para falar com o sistema. Confira a internet e tente de novo.";

const NOME_DO_PRAZO = {
  vencido: "Vencidos",
  breve: "Vencem em breve",
  sem_data: "Sem data",
  em_dia: "Em dia",
} as const;

/** O prazo que dá a etiqueta da linha: o primeiro na pior situação. */
const piorPrazo = (item: Item) =>
  item.prazos.find((p) => p.situacao === item.pior);

/** Filtro Local: os locais do prédio escolhido, com recuo pelo nível. */
function FiltroDeLocal({
  edificacaoId,
  valor,
  aoMudar,
}: {
  edificacaoId?: string;
  valor?: string;
  aoMudar: (localId: string | undefined) => void;
}) {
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
  const prontos = locais && locais.de === edificacaoId;

  return (
    <Selecao
      rotulo="Local"
      disabled={!edificacaoId || !prontos}
      value={prontos ? (valor ?? "") : ""}
      onChange={(e) => aoMudar(e.target.value || undefined)}
    >
      <option value="">
        {edificacaoId ? "Todos" : "Escolha a edificação"}
      </option>
      {prontos && plano(locais.arvore, 0)}
    </Selecao>
  );
}

const medirPai = (marca: HTMLElement | null) =>
  medirBarra(marca?.parentElement ?? null);

export function Lista({
  tipo,
  filtros,
  primeira,
  quantos,
  estruturaPronta,
  podeAdicionar,
  podeMontar,
  podeEtiquetar,
  doFiltro,
  ...janelas
}: DasJanelas & {
  tipo: Tipo;
  filtros: Filtros;
  primeira: Pagina;
  quantos: { emUso: number; manutencao: number; retirados: number };
  estruturaPronta: boolean;
  podeAdicionar: boolean;
  podeMontar: boolean;
  podeEtiquetar: boolean;
  doFiltro: EdificacaoDoFiltro[];
}) {
  const router = useRouter();
  const doTipo = DA_TELA[tipo];
  const nome = DO_TIPO[tipo].nome;
  const lista = enderecoDe(tipo);
  const comPrazo = temPrazo(tipo);
  const [trocando, iniciar] = useTransition();

  // Os recém-criados sobem e acendem, só nesta abertura.
  const [novos, setNovos] = useState(() => new Set<string>());
  useLayoutEffect(() => {
    const chegaram = lerNovos();
    if (chegaram.size > 0) setNovos(chegaram);
    const depois = setTimeout(esquecerNovos, 500);
    return () => clearTimeout(depois);
  }, []);

  // Busca e "Mostrar mais" vêm por ação; o resto, da própria página.
  const [busca, setBusca] = useState("");
  const [paginas, setPaginas] = useState(1);
  const [trazida, setTrazida] = useState<Pagina & { busca: string }>();
  const [procurando, setProcurando] = useState(false);
  const [falha, setFalha] = useState<string>();
  const [tentativa, setTentativa] = useState(0);
  const texto = busca.trim();
  const porAcao = texto !== "" || paginas > 1;
  const chaveDosFiltros = enderecoComFiltros("", filtros);
  const focarEm = useRef<number>(undefined);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `primeira` muda depois de uma ação, e a busca precisa ser refeita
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
        const partes = await Promise.all(
          Array.from({ length: paginas }, (_, n) =>
            listarMaisEquipamentos(tipo, { ...filtros, busca: texto }, n),
          ),
        );
        if (!vale) return;
        const boas = partes.filter((p) => p !== null);
        const ultima = boas.at(-1);
        if (ultima) {
          setTrazida({
            ...ultima,
            itens: boas.flatMap((p) => p.itens),
            busca: texto,
          });
        }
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
  }, [texto, paginas, chaveDosFiltros, primeira, tentativa]);

  const dados = porAcao && trazida?.busca === texto ? trazida : primeira;
  // Os novos podem estar fora dos 50 da página: vêm pelos ids.
  const [recentes, setRecentes] = useState<Item[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `primeira` muda depois de uma ação, e eles podem ter mudado
  useEffect(() => {
    if (novos.size === 0) return setRecentes([]);
    let vale = true;
    equipamentosPorIds(tipo, [...novos]).then(
      (lista) => vale && setRecentes(lista),
      () => {},
    );
    return () => {
      vale = false;
    };
  }, [tipo, novos, primeira]);
  // Na busca, só o que foi procurado.
  const noAlto = texto
    ? []
    : recentes.length > 0
      ? recentes
      : dados.itens.filter((i) => novos.has(i.id));
  const itens = [
    ...noAlto,
    ...dados.itens.filter((i) => !noAlto.some((n) => n.id === i.id)),
  ];

  const acoes = useAcoesDoItem(janelas, itens);
  // Retirar ou registrar serviço pode tirar a linha, e o "⋯" junto.
  useFocoSalvo(dados);

  // Depois de "Mostrar mais", o foco vai ao primeiro que chegou.
  useEffect(() => {
    if (focarEm.current === undefined || itens.length <= focarEm.current)
      return;
    document
      .querySelectorAll<HTMLElement>("[data-codigo]")
      [focarEm.current]?.focus();
    focarEm.current = undefined;
  }, [itens.length]);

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
  const [folha, setFolha] = useState<HTMLElement>();
  const titulo = useRef<HTMLDivElement>(null);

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
  // Também no Voltar do navegador, que troca o filtro sem passar por aqui.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando o filtro muda
  useEffect(limparSelecao, [chaveDosFiltros]);
  // A barra some com a seleção: o foco vai para o botão que a abre de novo.
  const botaoSelecionar = useRef<HTMLDivElement>(null);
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
  const depoisDoLote = () => {
    devolverFoco.current = true;
    limparSelecao();
  };
  const filtrar = (novos: Filtros) => {
    limparSelecao();
    setPaginas(1);
    // Filtrou: a lista volta à ordem dela.
    setNovos(new Set());
    iniciar(() =>
      router.replace(enderecoComFiltros(lista, novos), { scroll: false }),
    );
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
  // Só depois de a barra sair da tela: numa ação que grava, a limpeza aparece
  // junto com a resposta do servidor, e o botão ainda não existiria.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `marcados` muda a cada limpeza
  useEffect(() => {
    if (emLote || !devolverFoco.current) return;
    const espera = setTimeout(() => {
      devolverFoco.current = false;
      // O "Selecionar vários" só existe no celular: o primeiro que se vê.
      const botao = [
        ...(botaoSelecionar.current?.querySelectorAll("button") ?? []),
      ].find((b) => b.offsetParent);
      if (botao) return botao.focus();
      const h1 = titulo.current?.querySelector("h1");
      h1?.setAttribute("tabindex", "-1");
      h1?.focus();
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
      partes.push(equipamentosPorIds(tipo, ids.slice(n, n + CADASTRO_POR_VEZ)));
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
      const resposta = await marcarDoFiltro(tipo, {
        ...filtros,
        busca: texto,
      });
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

  const recado = useRecado();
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

  const comServico = editaveis.filter((i) => i.prazos.length > 0);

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

  const extras = [
    filtros.unidadeId,
    filtros.edificacaoId,
    filtros.localId,
    filtros.situacao,
    filtros.prazo,
  ].filter(Boolean).length;
  const comFiltro = extras > 0 || texto !== "";
  const tipoVazio =
    quantos.emUso + quantos.manutencao + quantos.retirados === 0;

  const cabecalho = (
    <>
      <CabecalhoDaPagina
        titulo={nome}
        caminho={[
          {
            href: enderecoComFiltros("/equipamentos", {
              unidadeId: filtros.unidadeId,
              edificacaoId: filtros.edificacaoId,
            }),
            rotulo: "Equipamentos",
          },
        ]}
        mais={
          podeEtiquetar && !tipoVazio
            ? [
                {
                  rotulo: "Imprimir etiquetas",
                  icone: <Printer aria-hidden="true" />,
                  href: `/equipamentos/etiquetas?${new URLSearchParams({
                    tipo,
                    ...(filtros.unidadeId && { unidade: filtros.unidadeId }),
                    ...(filtros.edificacaoId && {
                      edificacao: filtros.edificacaoId,
                    }),
                  })}`,
                },
              ]
            : []
        }
        // Com a seleção aberta, o vermelho é o da barra de baixo.
        secundario={
          emLote &&
          podeAdicionar &&
          !tipoVazio && {
            rotulo: `Adicionar ${nomeCurto(tipo, 1)}`,
            icone: <Plus aria-hidden="true" />,
            cria: true,
            href: `${lista}/novo`,
          }
        }
        primario={
          !emLote &&
          podeAdicionar &&
          !tipoVazio && {
            rotulo: `Adicionar ${nomeCurto(tipo, 1)}`,
            icone: <Plus aria-hidden="true" />,
            cria: true,
            href: `${lista}/novo`,
          }
        }
      />
    </>
  );

  if (tipoVazio) {
    return (
      <>
        {cabecalho}
        <div className="mt-secao">
          {!estruturaPronta ? (
            <EstadoVazio
              icone={Building2}
              titulo="Primeiro, monte a estrutura"
              texto="Todo equipamento precisa de um local."
            >
              {podeMontar ? (
                <Link
                  href="/empresa/estrutura"
                  className={classesDoBotao({ tamanho: "grande" })}
                >
                  Montar estrutura
                </Link>
              ) : (
                <p className="text-corpo">
                  Quem administra a empresa cuida desta parte.
                </p>
              )}
            </EstadoVazio>
          ) : (
            <EstadoVazio
              icone={FireExtinguisher}
              titulo={`${doTipo.feminino ? "Nenhuma" : "Nenhum"} ${doTipo.um} ${doTipo.feminino ? "cadastrada" : "cadastrado"}`}
              texto={
                podeAdicionar
                  ? "Dá para adicionar vários iguais de uma vez."
                  : "Quem cuida dos equipamentos ainda não adicionou nenhum."
              }
            >
              {podeAdicionar && (
                <Link
                  href={`${lista}/novo`}
                  className={classesDoBotao({ tamanho: "grande" })}
                >
                  Adicionar {nomeCurto(tipo, 1)}
                </Link>
              )}
            </EstadoVazio>
          )}
        </div>
      </>
    );
  }

  const demais = (
    <>
      {doFiltro.length > 0 && (
        <FiltrosDeLugar
          edificacoes={doFiltro}
          filtros={filtros}
          aoMudar={filtrar}
        />
      )}
      <FiltroDeLocal
        edificacaoId={filtros.edificacaoId}
        valor={filtros.localId}
        aoMudar={(localId) => filtrar({ ...filtros, localId })}
      />
      <Selecao
        rotulo="Situação"
        value={filtros.situacao ?? ""}
        onChange={(e) =>
          filtrar({
            ...filtros,
            situacao: (e.target.value || undefined) as Filtros["situacao"],
          })
        }
      >
        <option value="">Em uso e em manutenção</option>
        <option value="em_uso">Em uso</option>
        <option value="manutencao">Em manutenção</option>
        <option value="retirado">Retirados</option>
      </Selecao>
      {comPrazo && (
        <Selecao
          rotulo="Prazo"
          value={filtros.prazo ?? ""}
          onChange={(e) =>
            filtrar({
              ...filtros,
              prazo: (e.target.value || undefined) as Filtros["prazo"],
            })
          }
        >
          <option value="">Todos</option>
          {SITUACOES_DE_PRAZO.map((s) => (
            <option key={s} value={s}>
              {NOME_DO_PRAZO[s]}
            </option>
          ))}
        </Selecao>
      )}
    </>
  );
  const limparFiltros = () => {
    setBusca("");
    filtrar({});
  };
  const atalhos = (["vencido", "breve", "sem_data"] as const).filter(
    (s) => dados.contagens[s] > 0 || filtros.prazo === s,
  );
  const ocupado = trocando || procurando;

  return (
    <>
      {/* "contents": um invólucro com caixa soltaria o cabeçalho preso. */}
      <div ref={titulo} className="contents">
        {cabecalho}
      </div>

      <div className="mt-secao grid grid-cols-1 gap-4">
        {comPrazo && atalhos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {atalhos.map((s) => (
              <Botao
                key={s}
                variante="secundario"
                aria-pressed={filtros.prazo === s}
                className="aria-pressed:border-texto aria-pressed:bg-fundo-recuo"
                onClick={() =>
                  filtrar({
                    ...filtros,
                    prazo: filtros.prazo === s ? undefined : s,
                  })
                }
              >
                {contagemDePrazo(s, dados.contagens[s])}
              </Botao>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Campo
            rotulo="Código ou ponto de referência"
            name="busca"
            type="search"
            autoComplete="off"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPaginas(1);
              limparSelecao();
            }}
          />
          <div className="hidden md:contents">{demais}</div>
          <Botao
            variante="secundario"
            tamanho="grande"
            className="md:hidden"
            onClick={(e) => setFolha(e.currentTarget)}
          >
            <ListFilter className="size-5 shrink-0" aria-hidden="true" />
            {extras > 0 ? `Filtrar (${extras})` : "Filtrar"}
          </Botao>
        </div>

        <div
          ref={botaoSelecionar}
          className="flex flex-wrap items-center gap-3"
        >
          <output className="text-corpo text-texto-suave">
            {ocupado ? "Procurando…" : contar(tipo, dados.total)}
            {!ocupado && !comFiltro && quantos.manutencao > 0
              ? `, ${quantos.manutencao} em manutenção`
              : ""}
          </output>
          {temMarcavel && !selecionando && (
            <Botao
              variante="secundario"
              className="md:hidden"
              onClick={() => setSelecionando(true)}
            >
              Selecionar vários
            </Botao>
          )}
          {temMarcavel && (
            <Botao
              variante="secundario"
              className={selecionando ? undefined : "max-md:hidden"}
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

        <AvisoDeErro mensagem={acoes.recusa} resposta={acoes.resposta} />
        {falha && (
          <div className="grid justify-items-start gap-3">
            <AvisoDeErro mensagem={falha} />
            <Botao
              variante="secundario"
              onClick={() => {
                // O botão some com o aviso: o foco vai para a busca antes.
                document
                  .querySelector<HTMLElement>("main input[name=busca]")
                  ?.focus();
                setFalha(undefined);
                setTentativa((t) => t + 1);
              }}
            >
              Tentar de novo
            </Botao>
          </div>
        )}

        {itens.length === 0 ? (
          <EstadoVazio
            icone={SearchX}
            titulo={`${doTipo.feminino ? "Nenhuma" : "Nenhum"} ${doTipo.um} com estes filtros`}
            texto={
              comFiltro
                ? "Tire um filtro ou procure por outro código."
                : "Os retirados aparecem pelo filtro Situação."
            }
          >
            {comFiltro && (
              <Botao
                variante="secundario"
                tamanho="grande"
                onClick={limparFiltros}
              >
                Limpar filtros
              </Botao>
            )}
          </EstadoVazio>
        ) : (
          <div className="@container">
            <ul
              aria-busy={ocupado}
              className={cn(
                "rounded-cartao border border-linha bg-painel shadow-cartao transition-opacity duration-150",
                ocupado && "opacity-60",
              )}
            >
              {itens.map((item) => {
                const prazo = piorPrazo(item);
                const marcado = marcados.has(item.id);
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "flex items-start gap-3 border-b border-linha p-cartao first:rounded-t-cartao last:rounded-b-cartao last:border-b-0",
                      novos.has(item.id) && "animate-acender",
                      marcado && "bg-fundo-recuo",
                    )}
                  >
                    {marcavel(item) ? (
                      <label
                        className={cn(
                          "flex size-toque shrink-0 items-center justify-center",
                          !selecionando && "max-md:hidden",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={marcado}
                          disabled={
                            !marcado && marcados.size >= SELECAO_POR_VEZ
                          }
                          onChange={(e) => marcarUm(item, e.target.checked)}
                          aria-label={`Selecionar ${item.codigo}`}
                          className="size-6 accent-texto"
                        />
                      </label>
                    ) : (
                      // O lugar da caixa fica, para as colunas não andarem.
                      temMarcavel && (
                        <span
                          className={cn(
                            "size-toque shrink-0",
                            !selecionando && "max-md:hidden",
                          )}
                        />
                      )
                    )}
                    <div className="grid min-w-0 flex-1 grid-cols-1 items-start gap-2 text-corpo wrap-anywhere @4xl:grid-cols-[1.2fr_1.6fr_0.8fr_1.2fr] @4xl:gap-4">
                      <div className="min-w-0">
                        <Link
                          href={`${lista}/${item.id}`}
                          data-codigo
                          className="inline-flex min-h-campo items-center text-subtitulo underline underline-offset-4"
                        >
                          {item.codigo}
                        </Link>
                        <p>{descrever(tipo, item.atributos)}</p>
                      </div>
                      <div className="min-w-0">
                        <p>
                          {[item.edificacao.nome, ...item.caminho].join(" › ")}
                        </p>
                        {item.referencia && (
                          <p className="text-texto-suave">{item.referencia}</p>
                        )}
                      </div>
                      <p>{SITUACOES_NA_TELA[item.situacao]}</p>
                      <div className="min-w-0">
                        {item.pior && prazo && (
                          <>
                            <EtiquetaDePrazo situacao={item.pior}>
                              {textoDoPrazo(item.pior, prazo.dias)}
                            </EtiquetaDePrazo>
                            <p className="text-texto-suave">
                              {DO_PRAZO[prazo.tipo].nome}
                            </p>
                          </>
                        )}
                        {item.situacao === "retirado" && (
                          <Etiqueta tom="neutra" icone={FireExtinguisher}>
                            Fora de uso
                          </Etiqueta>
                        )}
                      </div>
                    </div>
                    {/* Uma ação na linha mudaria quem está marcado sem a barra saber. */}
                    {!emLote && (
                      <MaisAcoes de={item.codigo} acoes={acoes.acoesDe(item)} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {dados.temMais && (
          <div className="justify-self-start">
            <Botao
              variante="secundario"
              carregando={procurando}
              onClick={() => {
                focarEm.current = itens.length;
                setPaginas((n) => n + 1);
              }}
            >
              Mostrar mais
            </Botao>
          </div>
        )}
      </div>

      <AnimatePresence>
        {emLote && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.22 }}
            className="sticky bottom-0 z-10 -mx-pagina mt-4 flex flex-wrap items-center gap-3 border-t border-linha bg-fundo px-pagina pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            {/* Mede a barra: o ref do motion.div não devolve a limpeza. */}
            <span hidden ref={medirPai} />
            <output className="w-full text-corpo">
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
            </output>
            {comPrazo && editaveis.length > 0 && (
              <Botao
                disabled={comServico.length === 0}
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

      <Dialogo
        aberto={!!folha}
        aoFechar={() => setFolha(undefined)}
        devolverFocoA={folha}
        titulo="Filtrar"
      >
        <div className="grid grid-cols-1 gap-4">{demais}</div>
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => setFolha(undefined)}>
            Ver {contar(tipo, dados.total)}
          </Botao>
          <Botao variante="secundario" tamanho="grande" onClick={limparFiltros}>
            Limpar filtros
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>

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
    </>
  );
}
