"use client";

import {
  Archive,
  ArrowRightLeft,
  Layers,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import type { PrazosDoPredio } from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  reativarEdificacao,
  renomearEdificacao,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao } from "@/modulos/estrutura/consulta";
import {
  type AbaDaFicha,
  enderecoDaFicha,
  enderecoDePredios,
  lerEstadoDaFicha,
} from "@/modulos/predios/endereco";
import { nomeDoDocumento } from "@/modulos/regularizacao/regras";
import { Aba, Abas, ListaDeAbas, PainelDeAba } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { Bloco } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import {
  type AcaoDoCabecalho,
  CabecalhoDaPagina,
} from "@/ui/cabecalho-da-pagina";
import { classesDoBotao, PRINCIPAL_NO_CABECALHO } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Etiqueta } from "@/ui/etiqueta";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { FAIXA_DE_NUMEROS, Numero } from "@/ui/numero";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEstreito } from "@/ui/use-estreito";
import { useEnvio, useRecusa } from "../../use-envio";
import { type Aberta, JanelaDoDocumento } from "../_regularizacao/janela";
import { JanelaDoAvcb } from "../_regularizacao/janela-do-avcb";
import { JanelaDoProcesso } from "../_regularizacao/janelas-do-processo";
import { resumo, vivos } from "../arvore";
import { DialogoArquivar, dadosDe } from "../dialogos";
import { JanelaDeAndares } from "../janela-de-andares";
import type { ControleDoRascunho } from "../janela-de-edificacao";
import { parametrosDaqui, useJanelaNoEndereco } from "../janela-no-endereco";
import {
  MoverDeUnidade,
  RenomearNo,
  textoDeArquivarPredio,
} from "../lista-de-predios";
import {
  dataCurta,
  EtiquetaDoAvcb,
  type Regularizacao,
  textoDaSituacao,
} from "../situacao";
import { Locais, type PedidoDeLocais } from "./locais";

// A FICHA DO PRÉDIO: página com abas. O que cada aba mostra chega pronto do
// servidor (`children`), menos "Andares e locais", que já vem com o prédio.

const NOME_DA_ABA: Record<AbaDaFicha, string> = {
  geral: "Visão geral",
  documentos: "Documentos",
  processos: "Processos",
  exigencias: "Exigências",
  vistorias: "Vistorias",
  equipamentos: "Equipamentos",
  locais: "Andares e locais",
};

type Aberto = {
  o: "renomear" | "mover" | "arquivar";
  foco: HTMLElement | null;
};

export function FichaDoPredio({
  unidade,
  edificacao,
  pode,
  regularizacao,
  equipamentos,
  destinos,
  soAqui,
  daEmpresa,
  abas,
  aba: abaDoEndereco,
  andares: andaresDoEndereco,
  hoje,
  children,
}: {
  unidade: { id: string; nome: string; arquivada: boolean };
  /** Com os locais em árvore. */
  edificacao: NoEdificacao;
  pode: {
    editar: boolean;
    verRegularizacao: boolean;
    gerirRegularizacao: boolean;
    verEquipamentos: boolean;
  };
  /** Null: a pessoa não vê a regularização deste prédio. */
  regularizacao: Regularizacao | null;
  /** Null: a pessoa não vê os equipamentos deste prédio. Não é zero. */
  equipamentos: PrazosDoPredio | null;
  /** As outras unidades para onde a pessoa pode levar o prédio. */
  destinos: { id: string; nome: string }[];
  /** Quantas pessoas têm cargo só neste prédio. */
  soAqui: number;
  daEmpresa: boolean;
  /** As abas que a pessoa vê, na ordem. */
  abas: AbaDaFicha[];
  aba: AbaDaFicha;
  andares: boolean;
  hoje: Data;
  /** O conteúdo da aba, lido no servidor. Vazio em "Andares e locais". */
  children: ReactNode;
}) {
  const recado = useRecado();
  const foraDoAr = unidade.arquivada || edificacao.arquivado;
  const edita = pode.editar && !foraDoAr;
  const raiz = vivos(edificacao.locais);
  const [aberto, setAberto] = useState<Aberto>();
  const fechar = () => setAberto(undefined);
  useFocoSalvo(edificacao);

  const reativar = useEnvio(reativarEdificacao, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  const antesDeReativar = useRecusa(reativar);

  // A aba. Cada uma tem dados do servidor: trocar navega, sem empilhar
  // histórico. A marca troca no clique; o conteúdo chega em seguida.
  const router = useRouter();
  const estreito = useEstreito();
  const [indo, transicao] = useTransition();
  const [aba, verAba] = useOptimistic(abaDoEndereco);
  // Enquanto a aba nova não chega, o corpo vira a linha "Carregando…". Sem
  // segurar a altura que ele tinha, a página encolhia até caber na janela e
  // o navegador levava a rolagem ao topo. A altura guardada só vale durante
  // a espera: quando o conteúdo chega, o corpo volta ao tamanho dele.
  const corpoDaAba = useRef<HTMLDivElement>(null);
  const [alturaDeAntes, setAlturaDeAntes] = useState<number>();
  const trocarDeAba = (nova: AbaDaFicha) => {
    setAlturaDeAntes(corpoDaAba.current?.offsetHeight);
    transicao(() => {
      verAba(nova);
      router.replace(enderecoDaFicha(edificacao.id, { aba: nova }), {
        scroll: false,
      });
    });
  };

  // As janelas de registrar documento e abrir processo, do cabeçalho.
  const gerir = pode.gerirRegularizacao && !foraDoAr;
  const aqui = [{ id: edificacao.id, nome: edificacao.nome }];
  const [documentoNovo, setDocumentoNovo] = useState<Aberta>();
  const [processoNovo, setProcessoNovo] = useState<{
    foco: HTMLElement | null;
  }>();
  const [avcb, setAvcb] = useState<{
    o: "dispensar" | "exigir";
    foco: HTMLElement | null;
  }>();

  // A JANELA "CRIAR VÁRIOS ANDARES", com endereço próprio na aba dos locais.
  const controle: ControleDoRascunho = useRef({
    sujo: false,
    perguntar: () => {},
  });
  const andares = useJanelaNoEndereco<true>({
    doEndereco: andaresDoEndereco && edita ? true : null,
    ler: () => (lerEstadoDaFicha(parametrosDaqui()).andares ? true : null),
    endereco: (valor) =>
      enderecoDaFicha(edificacao.id, { aba: "locais", andares: !!valor }),
    rascunho: () => controle.current.sujo,
    aoSegurar: () => controle.current.perguntar(),
  });
  // Só a aba dos locais oferece o botão.
  const criarAndares = (foco: HTMLElement | null) => andares.abrir(true, foco);

  // "Adicionar locais" mora na árvore; o botão do cabeçalho só pede.
  const [pedido, setPedido] = useState<PedidoDeLocais>();

  const mais: (AcaoDoCabecalho | false)[] = [
    gerir &&
      regularizacao?.situacao === "sem_documento" && {
        rotulo: "Este prédio não precisa de AVCB",
        icone: <ShieldOff aria-hidden="true" />,
        fazer: (foco) => setAvcb({ o: "dispensar", foco }),
      },
    gerir &&
      regularizacao?.situacao === "dispensado" && {
        rotulo: "Voltar a exigir",
        icone: <ShieldCheck aria-hidden="true" />,
        fazer: (foco) => setAvcb({ o: "exigir", foco }),
      },
    edita && {
      rotulo: "Renomear",
      icone: <Pencil aria-hidden="true" />,
      fazer: (foco) => setAberto({ o: "renomear", foco }),
    },
    edita &&
      destinos.length > 0 && {
        rotulo: "Mudar de unidade",
        icone: <ArrowRightLeft aria-hidden="true" />,
        fazer: (foco) => setAberto({ o: "mover", foco }),
      },
    edita && {
      rotulo: "Arquivar",
      icone: <Archive aria-hidden="true" />,
      perigo: true,
      fazer: (foco) => setAberto({ o: "arquivar", foco }),
    },
  ];

  // O principal muda com a aba.
  const nosLocais = aba === "locais" && edita && raiz.length > 0;
  const registrar =
    gerir && (aba === "geral" || aba === "documentos")
      ? {
          rotulo: "Registrar documento",
          icone: <Plus aria-hidden="true" />,
          cria: true,
          fazer: (foco: HTMLElement | null) =>
            setDocumentoNovo({
              o: "registrar",
              foco: foco as HTMLElement,
              edificacaoId: edificacao.id,
            }),
        }
      : gerir && ["processos", "exigencias", "vistorias"].includes(aba)
        ? {
            rotulo: "Abrir processo",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            fazer: (foco: HTMLElement | null) => setProcessoNovo({ foco }),
          }
        : false;

  const documento = regularizacao?.documento;
  const principal = nosLocais
    ? {
        rotulo: "Adicionar locais",
        icone: <Plus aria-hidden="true" />,
        cria: true,
        fazer: (foco: HTMLElement | null) => setPedido({ onde: "", foco }),
      }
    : registrar;

  return (
    <>
      <CabecalhoDaPagina
        titulo={edificacao.nome}
        caminho={[{ href: enderecoDePredios(), rotulo: "Prédios" }]}
        nomeDoMenu={`Mais ações de ${edificacao.nome}`}
        mais={mais.filter((a) => a !== false)}
        // No celular ele sai daqui e vai para baixo das abas (ver o corpo).
        primario={
          principal && (
            <Principal
              acao={principal}
              className={cn(PRINCIPAL_NO_CABECALHO, "max-md:hidden")}
            />
          )
        }
        secundario={
          nosLocais && {
            rotulo: "Criar vários andares",
            icone: <Layers aria-hidden="true" />,
            fazer: criarAndares,
          }
        }
      />
      <div className="@container/main flex flex-col gap-4 md:gap-6">
        {/* Onde fica e como está: unidade, AVCB e, se for o caso, arquivada. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-apoio wrap-anywhere">
            {unidade.nome} · {resumo(edificacao.totais)}
          </p>
          {regularizacao && (
            <EtiquetaDoAvcb situacao={regularizacao.situacao} />
          )}
          {foraDoAr && (
            <Etiqueta tom="neutra" icone={Archive}>
              {unidade.arquivada ? "Unidade arquivada" : "Arquivada"}
            </Etiqueta>
          )}
        </div>

        {foraDoAr && (
          <div className="grid grid-cols-1 justify-items-start gap-3">
            <AvisoDeErro
              mensagem={reativar.recusa}
              resposta={reativar.estado}
            />
            {/* Só quem cuida da empresa inteira reativa a unidade. */}
            {(unidade.arquivada ? daEmpresa : pode.editar) &&
              (unidade.arquivada ? (
                <Link
                  href={enderecoDePredios({ arquivados: true })}
                  className={classesDoBotao({
                    className: "max-md:justify-self-stretch",
                  })}
                >
                  Ver a unidade
                </Link>
              ) : (
                <Botao
                  className="max-md:justify-self-stretch"
                  carregando={reativar.enviando}
                  onClick={(e) => {
                    antesDeReativar(e.currentTarget);
                    reativar.enviar(dadosDe({ id: edificacao.id }));
                  }}
                >
                  Reativar edificação
                </Botao>
              ))}
          </div>
        )}

        {(() => {
          // No celular, mais de quatro abas viram um seletor. As duas formas
          // são desenhadas e o CSS esconde uma: o servidor não sabe a largura,
          // e trocar uma pela outra depois de carregar empurrava o que vem
          // embaixo, fechava a lista já aberta e refazia o corpo da aba.
          const muitas = abas.length > 4;
          // O principal muda com a aba: no celular fica logo abaixo das abas,
          // e assim elas não sobem nem descem quando ele some ou aparece.
          // Quem escolhe qual dos dois aparece é o CSS: o servidor não sabe a
          // largura, e o botão nascia em cima e pulava para baixo.
          const doCelular = principal && (
            <Principal acao={principal} className="min-h-12 w-full md:hidden" />
          );
          const corpo = (
            <div
              ref={corpoDaAba}
              aria-busy={indo || undefined}
              className="flex flex-col gap-4 md:gap-6"
              style={
                aba !== abaDoEndereco ? { minHeight: alturaDeAntes } : undefined
              }
            >
              {/* Os prazos dos equipamentos do prédio, a primeira coisa da Visão
                  geral. Cada número leva à lista de Equipamentos já com o
                  prédio e a situação escolhidos. Fora das abas, as outras
                  começavam abaixo deles. */}
              {aba === "geral" && equipamentos && (
                <div data-faixa-de-numeros className={FAIXA_DE_NUMEROS}>
                  {(
                    [
                      ["vencido", "Vencidos"],
                      ["breve", "A vencer"],
                      ["sem_data", "Sem data"],
                      ["em_dia", "Em dia"],
                    ] as const
                  ).map(([grupo, rotulo]) => (
                    <Numero
                      key={grupo}
                      rotulo={rotulo}
                      valor={String(equipamentos[grupo])}
                      href={enderecoDaLista(
                        { aba: grupo },
                        enderecoDaFicha(edificacao.id, { aba: "equipamentos" }),
                      )}
                    />
                  ))}
                </div>
              )}
              {aba === "geral" && (
                <Bloco titulo="Dados do prédio">
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-4 sm:grid-cols-2">
                    <Par rotulo="Unidade">{unidade.nome}</Par>
                    <Par rotulo="Locais">{resumo(edificacao.totais)}</Par>
                    {regularizacao && (
                      <Par rotulo="AVCB ou CLCB em vigor">
                        {documento
                          ? `${nomeDoDocumento(documento)}${
                              documento.venceEm
                                ? `, vence em ${dataCurta(documento.venceEm)}`
                                : ", sem vencimento"
                            }`
                          : regularizacao.situacao === "dispensado"
                            ? "Dispensado"
                            : textoDaSituacao(regularizacao.situacao)}
                      </Par>
                    )}
                    <Par rotulo="Situação">
                      {unidade.arquivada
                        ? "Unidade arquivada"
                        : edificacao.arquivado
                          ? "Arquivada"
                          : "Em uso"}
                    </Par>
                  </dl>
                </Bloco>
              )}
              {aba !== abaDoEndereco ? (
                <output className="text-apoio">Carregando…</output>
              ) : aba === "locais" ? (
                <Locais
                  edificacao={edificacao}
                  edita={edita}
                  veEquipamentos={pode.verEquipamentos}
                  pedido={pedido}
                  aoAtender={() => setPedido(undefined)}
                  aoCriarAndares={criarAndares}
                />
              ) : (
                children
              )}
            </div>
          );
          return (
            <Abas valor={aba} aoMudar={(v) => trocarDeAba(v as AbaDaFicha)}>
              {muitas && (
                <div className="md:hidden">
                  <Selecao
                    rotulo="Parte da ficha"
                    value={aba}
                    onChange={(e) => trocarDeAba(e.target.value as AbaDaFicha)}
                  >
                    {abas.map((a) => (
                      <option key={a} value={a}>
                        {NOME_DA_ABA[a]}
                      </option>
                    ))}
                  </Selecao>
                </div>
              )}
              <div className={cn(muitas && "max-md:hidden")}>
                <ListaDeAbas rotulo="Partes da ficha do prédio">
                  {abas.map((a) => (
                    <Aba key={a} valor={a}>
                      {NOME_DA_ABA[a]}
                    </Aba>
                  ))}
                </ListaDeAbas>
              </div>
              <PainelDeAba valor={aba} semPapel={muitas && estreito}>
                {doCelular}
                {corpo}
              </PainelDeAba>
            </Abas>
          );
        })()}
      </div>
      {documentoNovo && (
        <JanelaDoDocumento
          aberta={documentoNovo}
          documento={undefined}
          ondeGerir={aqui}
          hoje={hoje}
          aoFechar={() => setDocumentoNovo(undefined)}
        />
      )}
      {processoNovo && (
        <JanelaDoProcesso
          processo={undefined}
          ondeGerir={aqui}
          edificacaoInicial={edificacao.id}
          hoje={hoje}
          foco={processoNovo.foco}
          aoFechar={() => setProcessoNovo(undefined)}
        />
      )}
      {avcb && (
        <JanelaDoAvcb
          o={avcb.o}
          predio={{ id: edificacao.id, nome: edificacao.nome }}
          foco={avcb.foco}
          aoFechar={() => setAvcb(undefined)}
        />
      )}
      {andares.valor && edita && (
        <JanelaDeAndares
          edificacao={{ id: edificacao.id, nome: edificacao.nome }}
          existentes={edificacao.locais.map((l) => l.nome)}
          controle={controle}
          foco={andares.foco}
          aoFechar={andares.fechar}
        />
      )}
      {aberto?.o === "renomear" && (
        <RenomearNo
          no={edificacao}
          acao={renomearEdificacao}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "mover" && (
        <MoverDeUnidade
          unidade={unidade}
          edificacao={edificacao}
          destinos={destinos}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "arquivar" && (
        <DialogoArquivar
          titulo={`Arquivar ${edificacao.nome}?`}
          texto={textoDeArquivarPredio(edificacao, soAqui)}
          acao={arquivarEdificacao}
          id={edificacao.id}
          nome={edificacao.nome}
          ver={
            pode.verEquipamentos
              ? enderecoDaLista({ edificacaoId: edificacao.id })
              : undefined
          }
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
    </>
  );
}

/**
 * O principal existe duas vezes, e o CSS mostra um. Quem abriu uma janela por
 * um deles e girou o aparelho volta, ao fechar, a um botão escondido, que não
 * recebe foco: aqui o pedido passa para o par que está à vista.
 */
function devolverFocoAoQueAparece(botao: HTMLButtonElement | null) {
  if (!botao) return;
  botao.focus = (opcoes) => {
    const aVista = [
      ...document.querySelectorAll<HTMLElement>("[data-principal]"),
    ].find((b) => b.getClientRects().length > 0);
    HTMLElement.prototype.focus.call(aVista ?? botao, opcoes);
  };
}

/**
 * O botão principal da ficha, o mesmo que o cabeçalho desenharia, num dos
 * dois lugares em que ele fica.
 */
function Principal({
  acao,
  className,
}: {
  acao: {
    rotulo: string;
    icone: ReactNode;
    fazer: (foco: HTMLElement | null) => void;
  };
  className: string;
}) {
  return (
    <button
      type="button"
      data-principal
      ref={devolverFocoAoQueAparece}
      className={classesDoBotao({
        variante: "primario",
        tamanho: "medio",
        className,
      })}
      onClick={(e) => acao.fazer(e.currentTarget)}
    >
      <span className="contents [&>svg]:size-5 [&>svg]:shrink-0">
        {acao.icone}
      </span>
      <span>{acao.rotulo}</span>
    </button>
  );
}

/** Um par de rótulo e valor dos dados do prédio. */
function Par({
  rotulo,
  children,
}: {
  rotulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-leitura text-apoio">{rotulo}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}
