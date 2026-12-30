"use client";

import {
  Archive,
  ArrowRightLeft,
  ArrowUpDown,
  Building2,
  FileCheck,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { PrazosDoPredio } from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  arquivarUnidade,
  criarUnidade,
  type EstadoDaEstrutura,
  moverEdificacao,
  reativarEdificacao,
  reativarUnidade,
  renomearEdificacao,
  renomearUnidade,
  reordenarEdificacoes,
  reordenarUnidades,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao, NoUnidade } from "@/modulos/estrutura/consulta";
import {
  type EstadoDePredios,
  enderecoDaFicha,
  enderecoDePredios,
  type JanelaDeAdicionar,
  lerEstadoDePredios,
} from "@/modulos/predios/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { cn } from "@/ui/cn";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { useItemNovo } from "@/ui/item-novo";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useDuasFormas } from "@/ui/use-estreito";
import { useLargura } from "@/ui/use-largura";
import { useEnvio, useRecusa } from "../use-envio";
import { AbasDePredios } from "./_regularizacao/abas-de-predios";
import { type Aberta, JanelaDoDocumento } from "./_regularizacao/janela";
import { JanelaDoAvcb } from "./_regularizacao/janela-do-avcb";
import { listaDeNomes, quantidades } from "./afetados";
import { plural, resumo } from "./arvore";
import {
  type AcaoDaEstrutura,
  DialogoArquivar,
  DialogoDeFormulario,
  DialogoDeOrdem,
  dadosDe,
} from "./dialogos";
import {
  type ControleDoRascunho,
  JanelaDeEdificacao,
} from "./janela-de-edificacao";
import { parametrosDaqui, useJanelaNoEndereco } from "./janela-no-endereco";
import { avisoDeSoAqui } from "./pessoas-so-aqui";
import {
  dataCurta,
  EtiquetaDoAvcb,
  type Regularizacao,
  TRACO,
} from "./situacao";

// A LISTA DE PRÉDIOS. Agrupada por unidade, sem filtro e sem paginação: a
// lista vem inteira, como na tela antiga da Estrutura. A linha abre a ficha do
// prédio, que é página. Unidade e prédio arquivados ficam na aba "Arquivados",
// só para quem mexe na estrutura.

export type PredioDaLista = NoEdificacao & {
  /** Null: a pessoa não vê a regularização deste prédio. */
  regularizacao: Regularizacao | null;
  /** Null: a pessoa não vê os equipamentos deste prédio. Não é zero. */
  equipamentos: PrazosDoPredio | null;
};
export type UnidadeDaLista = Omit<NoUnidade, "edificacoes"> & {
  edificacoes: PredioDaLista[];
};

type Aberto = { foco: HTMLElement | null } & {
  o: "renomear" | "ordem" | "arquivar" | "mover";
  unidade: UnidadeDaLista;
  /** Sem ela, a ação é sobre a unidade. */
  edificacao?: PredioDaLista;
};

/** A janela que tem endereço: adicionar edificação ou adicionar unidade. */
type Adicionar = { janela: JanelaDeAdicionar; unidadeId: string | null };

const locaisDe = ({ totais }: NoEdificacao) =>
  totais.pavimentos + totais.setoresEAreas;

// Colunas que só aparecem com largura: quem decide é a largura da lista, e
// não a da tela, porque o menu toma um pedaço.
const DE_768 = "hidden @3xl/predios:table-cell";
// Não é `@5xl`: o projeto o redefine para 61 rem em `globals.css`, e o corte
// desta coluna, medido no código, é 64.
const DE_1024 = "hidden @min-[64rem]/predios:table-cell";

type Colunas = {
  regularizacao: boolean;
  equipamentos: boolean;
  /** Quem só lê não ganha a coluna "Ações" vazia. */
  acoes: boolean;
  /**
   * Colunas que só entram na lista larga: "Locais" e as duas de detalhe
   * ("Vence em" e "A vencer"). `null` antes de medir a lista: aí vão todas, e
   * o CSS esconde as que não cabem.
   */
  locais: boolean | null;
  detalhes: boolean | null;
};

/** A classe do CSS só vale enquanto não há medida: depois decide o React. */
const seNaoMediu = (cabe: boolean | null, classe: string) =>
  cabe === null ? classe : undefined;

function LinhaDoPredio({
  e,
  acoes,
  colunas,
  estreito,
}: {
  e: PredioDaLista;
  acoes: Acao[];
  colunas: Colunas;
  estreito: boolean;
}) {
  const router = useRouter();
  const novo = useItemNovo(e.id);
  const nome = useRef<HTMLAnchorElement>(null);
  const ficha = enderecoDaFicha(e.id);
  const vencidos = e.equipamentos ? String(e.equipamentos.vencido) : TRACO;
  const aVencer = e.equipamentos ? String(e.equipamentos.breve) : TRACO;

  if (estreito) {
    // No celular: prédio e etiqueta do AVCB; embaixo, locais e vencidos.
    return (
      <li
        data-linha={e.id}
        className={cn(
          "flex items-center border-b border-borda last:border-b-0",
          novo && "animate-acender",
        )}
      >
        <Link
          href={ficha}
          data-abre
          className="grid min-h-16 min-w-0 flex-1 grid-cols-1 content-center px-4 py-2 hover:bg-recuado"
        >
          <span className="line-clamp-2 font-medium wrap-anywhere">
            {e.nome}
          </span>
          {/* A etiqueta fica na última linha, sozinha (`order-last`): ao lado
              do nome, com a letra de 16, ela tomava a largura e o nome ficava
              cortado no celular. */}
          {e.regularizacao && (
            <span className="order-last mt-1 justify-self-start">
              <EtiquetaDoAvcb situacao={e.regularizacao.situacao} />
            </span>
          )}
          <span className="text-leitura text-apoio">
            {resumo(e.totais)}
            {e.equipamentos &&
              ` · ${plural(e.equipamentos.vencido, "vencido", "vencidos")}`}
          </span>
        </Link>
        {acoes.length > 0 && (
          <span className="shrink-0 pr-1">
            <MaisAcoes de={e.nome} acoes={acoes} />
          </span>
        )}
      </li>
    );
  }

  return (
    <tr
      data-linha={e.id}
      className={cn(TR, "cursor-pointer", novo && "animate-acender")}
      // A linha inteira abre o prédio; os botões de dentro fazem o que é deles.
      onClick={(evento) => {
        if ((evento.target as HTMLElement).closest("button, a, [role=menu]")) {
          return;
        }
        router.push(ficha);
      }}
    >
      {/* Nome e locais quebram em até duas linhas: cortar escondia o nome. */}
      <td className={cn(TD, "py-1")}>
        <Link
          ref={nome}
          href={ficha}
          data-abre
          className="inline-block max-w-full rounded-md align-middle font-medium"
          title={e.nome}
        >
          <span className="line-clamp-2 whitespace-normal wrap-anywhere">
            {e.nome}
          </span>
        </Link>
      </td>
      {colunas.locais !== false && (
        <td
          className={cn(
            TD,
            seNaoMediu(colunas.locais, DE_1024),
            "py-1 text-apoio",
          )}
        >
          <span className="line-clamp-2 whitespace-normal">
            {resumo(e.totais)}
          </span>
        </td>
      )}
      {colunas.regularizacao && (
        <>
          <td className={TD}>
            {e.regularizacao ? (
              <EtiquetaDoAvcb situacao={e.regularizacao.situacao} />
            ) : (
              <span className="text-apoio">{TRACO}</span>
            )}
          </td>
          {colunas.detalhes !== false && (
            <td
              className={cn(
                TD,
                seNaoMediu(colunas.detalhes, DE_768),
                "text-right text-apoio tabular-nums",
              )}
            >
              {e.regularizacao?.documento?.venceEm
                ? dataCurta(e.regularizacao.documento.venceEm)
                : TRACO}
            </td>
          )}
        </>
      )}
      {colunas.equipamentos && (
        <>
          <td className={cn(TD, "text-right tabular-nums")}>{vencidos}</td>
          {colunas.detalhes !== false && (
            <td
              className={cn(
                TD,
                seNaoMediu(colunas.detalhes, DE_768),
                "text-right tabular-nums",
              )}
            >
              {aVencer}
            </td>
          )}
        </>
      )}
      {colunas.acoes && (
        <td className={cn(TD, "px-1 text-right")}>
          {acoes.length > 0 && <MaisAcoes de={e.nome} acoes={acoes} />}
        </td>
      )}
    </tr>
  );
}

export type Arquivado = {
  id: string;
  nome: string;
  /** Onde ficava. */
  onde: string;
  dentro: string;
  acao: AcaoDaEstrutura;
};

/** Uma linha da aba "Arquivados": o nome, onde ficava e o "Reativar". */
export function LinhaArquivada({
  item,
  aoRecusar,
}: {
  item: Arquivado;
  aoRecusar: (erro?: string) => void;
}) {
  const recado = useRecado();
  const envio = useEnvio<EstadoDaEstrutura>(item.acao, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  // A recusa aparece acima da lista.
  const antesDeEnviar = useRecusa(envio, aoRecusar);
  return (
    <li
      data-arquivado={item.id}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-borda px-4 py-2 last:border-b-0"
    >
      <div className="min-w-[min(12rem,100%)] flex-1 wrap-anywhere">
        <p className="font-medium">{item.nome}</p>
        <p className="text-leitura text-apoio">
          {[item.onde, item.dentro].filter(Boolean).join(" · ")}
        </p>
      </div>
      <Botao
        variante="secundario"
        carregando={envio.enviando}
        aria-label={`Reativar ${item.nome}`}
        onClick={(e) => {
          antesDeEnviar(e.currentTarget);
          envio.enviar(dadosDe({ id: item.id }));
        }}
      >
        Reativar
      </Botao>
    </li>
  );
}

export function ListaDePredios({
  unidades,
  soAqui,
  daEmpresa,
  veEquipamentos,
  estado,
  hoje,
  comRegularizacao,
  gere,
}: {
  unidades: UnidadeDaLista[];
  soAqui: Record<string, number>;
  daEmpresa: boolean;
  /** Ids das unidades e edificações em que a pessoa vê os equipamentos. */
  veEquipamentos: string[];
  estado: EstadoDePredios;
  hoje: Data;
  /** Vê ou cuida da regularização em algum lugar: há as três abas. */
  comRegularizacao: boolean;
  /** Ids dos prédios em uso em que a pessoa cuida da regularização. */
  gere: string[];
}) {
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  // A largura da lista (48 e 64 rem, os mesmos cortes de `DE_768` e `DE_1024`).
  const [largura, medir] = useLargura();
  const [aberto, setAberto] = useState<Aberto>();
  const fechar = () => setAberto(undefined);
  const [recusa, setRecusa] = useState<string>();
  useFocoSalvo(unidades);

  const ativas = unidades.filter((u) => !u.arquivado);
  const edificacoesDe = (u: UnidadeDaLista) =>
    u.edificacoes.filter((e) => !e.arquivado);
  const editaveis = ativas.filter((u) => u.podeEditar);
  const edita = editaveis.length > 0;
  const semNenhuma = ativas.every((u) => edificacoesDe(u).length === 0);
  const todos = ativas.flatMap(edificacoesDe);
  // Quem não vê o assunto em prédio nenhum não ganha uma coluna de traços.
  const colunas: Colunas = {
    // Editar um prédio ou cuidar da regularização dele dá o que fazer.
    acoes: todos.some((e) => e.podeEditar || gere.includes(e.id)),
    regularizacao: todos.some((e) => e.regularizacao),
    equipamentos: todos.some((e) => e.equipamentos),
    locais: largura === null ? null : largura >= 64,
    detalhes: largura === null ? null : largura >= 48,
  };
  // A faixa da unidade atravessa só as colunas que estão na tela. Contando
  // também as escondidas, o navegador criava colunas vazias, que tomavam a
  // largura do nome do prédio.
  const assuntos = Number(colunas.regularizacao) + Number(colunas.equipamentos);
  const fixas = 1 + Number(colunas.acoes);
  const spans = {
    estreita: fixas + assuntos,
    media: fixas + 2 * assuntos,
    larga: fixas + 2 * assuntos + 1,
  };
  const conta: keyof typeof spans =
    assuntos && !colunas.detalhes
      ? "estreita"
      : colunas.locais
        ? "larga"
        : "media";
  // A chave da faixa medida é a da primeira medida, e não muda mais: ao cruzar
  // um corte muda só o `colSpan`. Com outra chave o React refazia a linha, o
  // menu "⋯" aberto sumia e o foco caía no corpo da página.
  const [nascida, setNascida] = useState<keyof typeof spans>();
  if (largura !== null && !nascida) setNascida(conta);
  // Antes de medir (no servidor e até a página responder) quem sabe a largura
  // é só o CSS, e ele não muda `colSpan`: vai uma faixa para cada conta, e os
  // mesmos cortes das colunas deixam uma à vista. Medida a largura, fica só a
  // que estava à vista, que assim não é refeita.
  const faixas: {
    chave: keyof typeof spans;
    colSpan: number;
    classe?: string;
  }[] =
    largura === null
      ? [
          // Sem regularização nem equipamentos, a estreita é igual à média.
          ...(assuntos
            ? [
                {
                  chave: "estreita" as const,
                  colSpan: spans.estreita,
                  classe: "@3xl/predios:hidden",
                },
                {
                  chave: "media" as const,
                  colSpan: spans.media,
                  classe:
                    "hidden @3xl/predios:table-row @min-[64rem]/predios:hidden",
                },
              ]
            : [
                {
                  chave: "media" as const,
                  colSpan: spans.media,
                  classe: "@min-[64rem]/predios:hidden",
                },
              ]),
          {
            chave: "larga",
            colSpan: spans.larga,
            classe: "hidden @min-[64rem]/predios:table-row",
          },
        ]
      : [{ chave: nascida ?? conta, colSpan: spans[conta] }];

  const arquivados: Arquivado[] = [
    ...unidades
      .filter((u) => u.arquivado && daEmpresa)
      .map((u) => ({
        id: u.id,
        nome: u.nome,
        onde: "Unidade",
        dentro: u.edificacoes.length
          ? `com ${plural(u.edificacoes.length, "edificação", "edificações")} dentro`
          : "",
        acao: reativarUnidade,
      })),
    ...ativas.flatMap((u) =>
      u.edificacoes
        .filter((e) => e.arquivado && e.podeEditar)
        .map((e) => ({
          id: e.id,
          nome: e.nome,
          onde: u.nome,
          dentro: locaisDe(e)
            ? `com ${plural(locaisDe(e), "local", "locais")} dentro`
            : "",
          acao: reativarEdificacao,
        })),
    ),
  ];

  // "Em uso" ou "Arquivados". Os dois já vieram com a página: trocar só
  // acerta o endereço, sem empilhar histórico.
  const [verArquivados, setVerArquivados] = useState(
    estado.arquivados && arquivados.length > 0,
  );
  const naAba = useRef(verArquivados);
  naAba.current = verArquivados;
  const trocarDeAba = (arquivadosAgora: boolean) => {
    setVerArquivados(arquivadosAgora);
    setRecusa(undefined);
    window.history.replaceState(
      null,
      "",
      enderecoDePredios({ arquivados: arquivadosAgora }),
    );
  };
  // Reativou o último: não há mais aba de arquivados para mostrar.
  const mostraArquivados = verArquivados && arquivados.length > 0;

  // AS JANELAS COM ENDEREÇO: adicionar edificação e adicionar unidade.
  const controle: ControleDoRascunho = useRef({
    sujo: false,
    perguntar: () => {},
  });
  const adicionar = useJanelaNoEndereco<Adicionar>({
    doEndereco: estado.adicionar
      ? { janela: estado.adicionar, unidadeId: estado.unidadeId }
      : null,
    ler: () => {
      const lido = lerEstadoDePredios(parametrosDaqui());
      return lido.adicionar
        ? { janela: lido.adicionar, unidadeId: lido.unidadeId }
        : null;
    },
    endereco: (valor) =>
      enderecoDePredios({
        arquivados: naAba.current,
        adicionar: valor?.janela ?? null,
        unidadeId: valor?.unidadeId ?? null,
      }),
    rascunho: () => controle.current.sujo,
    aoSegurar: () => controle.current.perguntar(),
  });
  const novaEdificacao = (foco: HTMLElement | null, unidadeId?: string) =>
    adicionar.abrir(
      { janela: "edificacao", unidadeId: unidadeId ?? null },
      foco,
    );
  // O endereço pode pedir uma janela que a pessoa não pode usar.
  const janela =
    adicionar.valor?.janela === "edificacao"
      ? edita
        ? adicionar.valor
        : null
      : adicionar.valor && daEmpresa
        ? adicionar.valor
        : null;

  const daUnidade = (u: UnidadeDaLista): Acao[] => {
    const acoes: (Acao | false)[] = [
      u.podeEditar && {
        rotulo: "Adicionar edificação",
        icone: Plus,
        fazer: (foco) => novaEdificacao(foco, u.id),
      },
      u.podeEditar && {
        rotulo: "Renomear",
        icone: Pencil,
        fazer: (foco) => setAberto({ o: "renomear", unidade: u, foco }),
      },
      daEmpresa &&
        ativas.length > 1 && {
          rotulo: "Mudar a ordem",
          icone: ArrowUpDown,
          fazer: (foco) => setAberto({ o: "ordem", unidade: u, foco }),
        },
      daEmpresa &&
        ativas.length > 1 && {
          rotulo: "Arquivar",
          icone: Archive,
          perigo: true,
          fazer: (foco) => setAberto({ o: "arquivar", unidade: u, foco }),
        },
    ];
    return acoes.filter((a) => a !== false);
  };

  // As janelas da regularização pedidas pela linha.
  const [documento, setDocumento] = useState<Aberta>();
  const [avcb, setAvcb] = useState<{
    o: "dispensar" | "exigir";
    predio: { id: string; nome: string };
    foco: HTMLElement | null;
  }>();

  const daRegularizacao = (e: PredioDaLista): Acao[] => {
    if (!gere.includes(e.id)) return [];
    const predio = { id: e.id, nome: e.nome };
    const situacao = e.regularizacao?.situacao;
    const acoes: (Acao | false)[] = [
      {
        rotulo: "Registrar documento",
        icone: FileCheck,
        fazer: (foco) =>
          setDocumento({
            o: "registrar",
            foco: foco as HTMLElement,
            edificacaoId: e.id,
          }),
      },
      situacao === "sem_documento" && {
        rotulo: "Este prédio não precisa de AVCB",
        icone: ShieldOff,
        fazer: (foco) => setAvcb({ o: "dispensar", predio, foco }),
      },
      situacao === "dispensado" && {
        rotulo: "Voltar a exigir",
        icone: ShieldCheck,
        fazer: (foco) => setAvcb({ o: "exigir", predio, foco }),
      },
    ];
    return acoes.filter((a) => a !== false);
  };

  const daEdificacao = (u: UnidadeDaLista, e: PredioDaLista): Acao[] => {
    if (!e.podeEditar) return daRegularizacao(e);
    const em = { unidade: u, edificacao: e };
    const acoes: (Acao | false)[] = [
      ...daRegularizacao(e),
      {
        rotulo: "Renomear",
        icone: Pencil,
        fazer: (foco) => setAberto({ o: "renomear", ...em, foco }),
      },
      u.podeEditar &&
        edificacoesDe(u).length > 1 && {
          rotulo: "Mudar a ordem",
          icone: ArrowUpDown,
          fazer: (foco) => setAberto({ o: "ordem", ...em, foco }),
        },
      editaveis.length > 1 &&
        u.podeEditar && {
          rotulo: "Mudar de unidade",
          icone: ArrowRightLeft,
          fazer: (foco) => setAberto({ o: "mover", ...em, foco }),
        },
      {
        rotulo: "Arquivar",
        icone: Archive,
        perigo: true,
        fazer: (foco) => setAberto({ o: "arquivar", ...em, foco }),
      },
    ];
    return acoes.filter((a) => a !== false);
  };

  /** O título do grupo: a unidade, quantos prédios e o "⋯" dela. */
  const tituloDaUnidade = (u: UnidadeDaLista) => (
    <div className="flex min-h-fileira items-center gap-2 bg-recuado pr-1 pl-4">
      <span className="min-w-0 truncate font-medium">{u.nome}</span>
      <span className="shrink-0 text-leitura text-apoio tabular-nums">
        {plural(edificacoesDe(u).length, "prédio", "prédios")}
      </span>
      <span className="ml-auto shrink-0">
        <MaisAcoes de={u.nome} acoes={daUnidade(u)} />
      </span>
    </div>
  );

  /** Unidade sem prédio: a frase na linha, e o atalho de quem pode criar. */
  const semEdificacao = (u: UnidadeDaLista) => (
    <div className="flex min-h-fileira flex-wrap items-center gap-x-3 px-4 text-apoio">
      <span>Nenhuma edificação nesta unidade.</span>
      {u.podeEditar && (
        <Botao
          variante="discreto"
          onClick={(e) => novaEdificacao(e.currentTarget, u.id)}
        >
          Adicionar edificação
        </Botao>
      )}
    </div>
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Prédios"
        primario={
          edita && {
            rotulo: "Adicionar edificação",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            fazer: (foco) => novaEdificacao(foco),
          }
        }
        secundario={
          daEmpresa && {
            rotulo: "Adicionar unidade",
            icone: <Building2 aria-hidden="true" />,
            fazer: (foco) =>
              adicionar.abrir({ janela: "unidade", unidadeId: null }, foco),
          }
        }
      />

      <div
        ref={medir}
        className="@container/predios flex flex-col gap-4 pt-4 md:pt-6"
      >
        {(() => {
          const miolo = (
            <>
              {arquivados.length > 0 && (
                <Abas
                  valor={mostraArquivados ? "arquivados" : "uso"}
                  aoMudar={(v) => trocarDeAba(v === "arquivados")}
                >
                  <ListaDeAbas rotulo="Prédios em uso ou arquivados">
                    <Aba valor="uso">Em uso</Aba>
                    <Aba valor="arquivados" conta={arquivados.length}>
                      Arquivados
                    </Aba>
                  </ListaDeAbas>
                </Abas>
              )}

              <AvisoDeErro mensagem={recusa} />

              {mostraArquivados ? (
                <div
                  data-moldura-da-lista
                  className="overflow-hidden rounded-cartao border border-borda bg-tela"
                >
                  <ul aria-label="Arquivados">
                    {arquivados.map((item) => (
                      <LinhaArquivada
                        key={item.id}
                        item={item}
                        aoRecusar={setRecusa}
                      />
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  {/* Sem prédio nenhum: o convite a criar o primeiro. As unidades
                continuam embaixo, com o "⋯" de cada uma. */}
                  {semNenhuma && (
                    <EstadoVazio
                      icone={Building2}
                      titulo={
                        edita
                          ? "Comece pelo primeiro prédio"
                          : "Ainda não há edificações"
                      }
                      texto={
                        edita
                          ? "Crie a edificação com todos os andares de uma vez."
                          : "Quem administra a empresa cuida desta parte."
                      }
                    >
                      {edita ? (
                        <Botao onClick={(e) => novaEdificacao(e.currentTarget)}>
                          <Plus aria-hidden="true" />
                          Adicionar edificação
                        </Botao>
                      ) : undefined}
                    </EstadoVazio>
                  )}
                  <div
                    data-moldura-da-lista
                    className="overflow-hidden rounded-cartao border border-borda bg-tela"
                  >
                    {celular &&
                      ativas.map((u) => (
                        <section
                          key={u.id}
                          aria-label={u.nome}
                          // `last-of-type`: a tabela pode vir depois, escondida.
                          className={cn(
                            "border-b border-borda last-of-type:border-b-0",
                            soNoCelular,
                          )}
                        >
                          <h2 className="border-b border-borda text-leitura">
                            {tituloDaUnidade(u)}
                          </h2>
                          {edificacoesDe(u).length > 0 ? (
                            <ul>
                              {edificacoesDe(u).map((e) => (
                                <LinhaDoPredio
                                  key={e.id}
                                  e={e}
                                  acoes={daEdificacao(u, e)}
                                  colunas={colunas}
                                  estreito
                                />
                              ))}
                            </ul>
                          ) : (
                            semEdificacao(u)
                          )}
                        </section>
                      ))}
                    {mesa && (
                      <table className={cn(TABELA, soNaMesa)}>
                        <caption className="sr-only">
                          Prédios, por unidade
                        </caption>
                        <thead>
                          <tr>
                            <th className={TH}>Prédio</th>
                            {colunas.locais !== false && (
                              <th
                                className={cn(
                                  TH,
                                  seNaoMediu(colunas.locais, DE_1024),
                                  "w-52",
                                )}
                              >
                                Locais
                              </th>
                            )}
                            {colunas.regularizacao && (
                              <>
                                {/* 208: a etiqueta mais longa ("Sem
                                    vencimento"), na letra de 16, cabe numa
                                    linha. */}
                                <th className={cn(TH, "w-52")}>AVCB ou CLCB</th>
                                {colunas.detalhes !== false && (
                                  <th
                                    className={cn(
                                      TH,
                                      seNaoMediu(colunas.detalhes, DE_768),
                                      // 128: a data ("15/12/2027") cabe sem entrar no recuo.
                                      "w-32 text-right",
                                    )}
                                  >
                                    Vence em
                                  </th>
                                )}
                              </>
                            )}
                            {colunas.equipamentos && (
                              <>
                                <th className={cn(TH, "w-24 text-right")}>
                                  Vencidos
                                </th>
                                {colunas.detalhes !== false && (
                                  <th
                                    className={cn(
                                      TH,
                                      seNaoMediu(colunas.detalhes, DE_768),
                                      "w-24 text-right",
                                    )}
                                  >
                                    A vencer
                                  </th>
                                )}
                              </>
                            )}
                            {colunas.acoes && (
                              <th className={cn(TH, "w-14 px-1")}>
                                <span className="sr-only">Ações</span>
                              </th>
                            )}
                          </tr>
                        </thead>
                        {ativas.map((u) => (
                          <tbody key={u.id} data-unidade={u.id}>
                            {faixas.map((f) => (
                              <tr key={f.chave} className={f.classe}>
                                <th
                                  scope="rowgroup"
                                  colSpan={f.colSpan}
                                  className="border-b border-borda p-0 text-left font-normal"
                                >
                                  {tituloDaUnidade(u)}
                                </th>
                              </tr>
                            ))}
                            {edificacoesDe(u).length > 0
                              ? edificacoesDe(u).map((e) => (
                                  <LinhaDoPredio
                                    key={e.id}
                                    e={e}
                                    acoes={daEdificacao(u, e)}
                                    colunas={colunas}
                                    estreito={false}
                                  />
                                ))
                              : faixas.map((f) => (
                                  <tr key={f.chave} className={f.classe}>
                                    <td
                                      colSpan={f.colSpan}
                                      className="border-b border-borda p-0"
                                    >
                                      {semEdificacao(u)}
                                    </td>
                                  </tr>
                                ))}
                          </tbody>
                        ))}
                      </table>
                    )}
                  </div>
                </>
              )}
            </>
          );
          return comRegularizacao ? (
            <AbasDePredios aba="predios">{miolo}</AbasDePredios>
          ) : (
            miolo
          );
        })()}
      </div>

      {documento && (
        <JanelaDoDocumento
          aberta={documento}
          documento={undefined}
          ondeGerir={todos
            .filter((e) => gere.includes(e.id))
            .map(({ id, nome }) => ({ id, nome }))}
          hoje={hoje}
          aoFechar={() => setDocumento(undefined)}
        />
      )}
      {avcb && (
        <JanelaDoAvcb
          o={avcb.o}
          predio={avcb.predio}
          foco={avcb.foco}
          aoFechar={() => setAvcb(undefined)}
        />
      )}

      {janela?.janela === "edificacao" && (
        <JanelaDeEdificacao
          unidades={editaveis.map(({ id, nome }) => ({ id, nome }))}
          unidadePedida={janela.unidadeId}
          controle={controle}
          foco={adicionar.foco}
          aoFechar={adicionar.fechar}
        />
      )}
      {janela?.janela === "unidade" && (
        <NomeDaUnidade foco={adicionar.foco} aoFechar={adicionar.fechar} />
      )}
      {aberto?.o === "renomear" && (
        <Renomear aberto={aberto} aoFechar={fechar} />
      )}
      {aberto?.o === "ordem" &&
        (aberto.edificacao ? (
          <DialogoDeOrdem
            itens={edificacoesDe(aberto.unidade)}
            escolhido={aberto.edificacao.id}
            acao={reordenarEdificacoes}
            campos={{ unidadeId: aberto.unidade.id }}
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ) : (
          <DialogoDeOrdem
            itens={ativas}
            escolhido={aberto.unidade.id}
            acao={reordenarUnidades}
            campos={{}}
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ))}
      {aberto?.o === "arquivar" &&
        (aberto.edificacao ? (
          <DialogoArquivar
            titulo={`Arquivar ${aberto.edificacao.nome}?`}
            texto={textoDeArquivarPredio(
              aberto.edificacao,
              soAqui[aberto.edificacao.id],
            )}
            acao={arquivarEdificacao}
            id={aberto.edificacao.id}
            nome={aberto.edificacao.nome}
            ver={
              veEquipamentos.includes(aberto.edificacao.id)
                ? enderecoDaLista({ edificacaoId: aberto.edificacao.id })
                : undefined
            }
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ) : (
          <DialogoArquivar
            titulo={`Arquivar ${aberto.unidade.nome}?`}
            texto={`${textoDaUnidade(edificacoesDe(aberto.unidade))}${avisoDeSoAqui(soAqui[aberto.unidade.id])}`}
            acao={arquivarUnidade}
            id={aberto.unidade.id}
            nome={aberto.unidade.nome}
            ver={
              veEquipamentos.includes(aberto.unidade.id)
                ? enderecoDaLista({ unidadeId: aberto.unidade.id })
                : undefined
            }
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ))}
      {aberto?.o === "mover" && aberto.edificacao && (
        <MoverDeUnidade
          unidade={aberto.unidade}
          edificacao={aberto.edificacao}
          destinos={editaveis.filter((u) => u.id !== aberto.unidade.id)}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
    </>
  );
}

/** O texto do "Arquivar" de um prédio, com quem fica sem acesso. */
export function textoDeArquivarPredio(e: NoEdificacao, soAqui?: number) {
  const locais = locaisDe(e);
  const base = locais
    ? `${locais === 1 ? "O local dela também sai" : `Os ${locais} locais dela também saem`} das listas. Você pode reativar tudo depois.`
    : "Sai das listas. Você pode reativar quando quiser.";
  return `${base}${avisoDeSoAqui(soAqui)}`;
}

function textoDaUnidade(edificacoes: NoEdificacao[]) {
  if (edificacoes.length === 0) {
    return "Sai das listas. Você pode reativar quando quiser.";
  }
  const locais = edificacoes.reduce((n, e) => n + locaisDe(e), 0);
  const quantos = plural(locais, "local", "locais");
  const quem =
    edificacoes.length === 1
      ? `A edificação dela, com ${quantos}, também sai`
      : `As ${edificacoes.length} edificações dela, com ${quantos}, também saem`;
  return `${quem} das listas. Você pode reativar tudo depois.`;
}

function NomeDaUnidade({
  foco,
  aoFechar,
}: {
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [nome, setNome] = useState("");
  return (
    <DialogoDeFormulario
      titulo="Adicionar unidade"
      botao="Adicionar unidade"
      acao={criarUnidade}
      campos={() => ({ nome })}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <Campo
          rotulo="Nome da unidade"
          name="nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={120}
          autoComplete="off"
          ajuda="Exemplo: Matriz, Filial Contagem."
          erro={estado.campos?.nome}
        />
      )}
    </DialogoDeFormulario>
  );
}

function Renomear({
  aberto,
  aoFechar,
}: {
  aberto: Aberto;
  aoFechar: () => void;
}) {
  const predio = aberto.edificacao;
  const no = predio ?? aberto.unidade;
  return (
    <RenomearNo
      no={no}
      acao={predio ? renomearEdificacao : renomearUnidade}
      foco={aberto.foco}
      aoFechar={aoFechar}
    />
  );
}

/** Renomear uma unidade ou um prédio. A ficha do prédio usa a mesma janela. */
export function RenomearNo({
  no,
  acao,
  foco,
  aoFechar,
}: {
  no: { id: string; nome: string; versao: string };
  acao: AcaoDaEstrutura;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [nome, setNome] = useState(no.nome);
  return (
    <DialogoDeFormulario
      titulo={`Renomear ${no.nome}`}
      botao="Salvar nome"
      acao={acao}
      campos={() => ({ id: no.id, versao: no.versao, nome })}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <Campo
          rotulo="Nome"
          name="nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onFocus={(e) => e.target.select()}
          maxLength={120}
          autoComplete="off"
          erro={estado.campos?.nome}
        />
      )}
    </DialogoDeFormulario>
  );
}

/**
 * Mudar um prédio de unidade. Quando isso muda o que alguém alcança, o
 * servidor pede um sim antes, dizendo quem perde e quem ganha acesso.
 */
export function MoverDeUnidade({
  unidade,
  edificacao,
  destinos,
  foco,
  aoFechar,
}: {
  unidade: { nome: string };
  edificacao: { id: string; nome: string; versao: string };
  destinos: { id: string; nome: string }[];
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [destino, setDestino] = useState(destinos[0]?.id ?? "");
  const [confirmacao, setConfirmacao] = useState("");
  return (
    <DialogoDeFormulario
      titulo={`Mudar ${edificacao.nome} de unidade`}
      texto={`Hoje está em: ${unidade.nome}. Os locais vão junto.`}
      botao="Mudar de unidade"
      acao={async (anterior, dados) => {
        const resposta = await moverEdificacao(anterior, dados);
        setConfirmacao(resposta.confirmar?.confirmacao ?? "");
        return resposta;
      }}
      campos={() => ({
        id: edificacao.id,
        versao: edificacao.versao,
        unidadeId: destino,
        confirmacao,
      })}
      mudou={destino !== (destinos[0]?.id ?? "")}
      confirmacao={{
        titulo: `Isto muda quem cuida de ${edificacao.nome}`,
        aoVoltar: () => setConfirmacao(""),
      }}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado, limpar) => {
        const afetados = estado.confirmar;
        if (!afetados) {
          return (
            <Selecao
              rotulo="Nova unidade"
              value={destino}
              onChange={(e) => {
                setDestino(e.target.value);
                setConfirmacao("");
                limpar();
              }}
              erro={estado.campos?.unidadeId}
            >
              {destinos.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </Selecao>
          );
        }
        const { perdem, ganham, quantosPerdem, quantosGanham } = afetados;
        // Os nomes só chegam a quem já vê a equipe nas duas unidades.
        const semNomes = perdem.length + ganham.length === 0;
        return (
          <div className="grid gap-2 text-leitura wrap-anywhere">
            {semNomes && <p>{quantidades(quantosPerdem, quantosGanham)}</p>}
            {perdem.length > 0 && <p>Perdem acesso: {listaDeNomes(perdem)}.</p>}
            {ganham.length > 0 && <p>Ganham acesso: {listaDeNomes(ganham)}.</p>}
          </div>
        );
      }}
    </DialogoDeFormulario>
  );
}
