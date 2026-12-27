"use client";

import { Archive, ArrowRightLeft, Layers, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { PrazosDoPredio } from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import {
  arquivarEdificacao,
  reativarEdificacao,
  renomearEdificacao,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao } from "@/modulos/estrutura/consulta";
import {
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
import { classesDoBotao } from "@/ui/classes-botao";
import { Etiqueta } from "@/ui/etiqueta";
import { FAIXA_DE_NUMEROS, Numero } from "@/ui/numero";
import { useRecado } from "@/ui/recado";
import { useFocoSalvo } from "../../empresa/estrutura/foco";
import { useEnvio, useRecusa } from "../../use-envio";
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
import { enderecoDaRegularizacao } from "../regularizacao-de-hoje";
import {
  dataCurta,
  EtiquetaDoAvcb,
  type Regularizacao,
  textoDaSituacao,
} from "../situacao";
import { Locais, type PedidoDeLocais } from "./locais";

// A FICHA DO PRÉDIO: página com abas. Nesta primeira parte, "Visão geral" e
// "Andares e locais" (a árvore da tela antiga da Estrutura). Documentos,
// processos, exigências, vistorias e equipamentos entram como abas depois;
// até lá, a Visão geral aponta para a Regularização e para a lista de
// Equipamentos, já com o prédio escolhido.

type AbaDaqui = "geral" | "locais";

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
  aba: abaDoEndereco,
  andares: andaresDoEndereco,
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
  aba: AbaDaqui;
  andares: boolean;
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

  // A aba. As duas já vieram com a página: trocar só acerta o endereço, sem
  // empilhar histórico.
  const [aba, setAba] = useState<AbaDaqui>(abaDoEndereco);
  const trocarDeAba = (nova: AbaDaqui) => {
    setAba(nova);
    window.history.replaceState(
      null,
      "",
      enderecoDaFicha(edificacao.id, { aba: nova }),
    );
  };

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
  const criarAndares = (foco: HTMLElement | null) => {
    // A janela mora na aba dos locais: o endereço dela já diz isso.
    setAba("locais");
    andares.abrir(true, foco);
  };

  // "Adicionar locais" mora na árvore; o botão do cabeçalho só pede.
  const [pedido, setPedido] = useState<PedidoDeLocais>();

  const mais: (AcaoDoCabecalho | false)[] = [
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

  // O principal muda com a aba. Na Visão geral, por enquanto, não há: o
  // "Registrar documento" chega com as abas da regularização.
  const nosLocais = aba === "locais" && edita && raiz.length > 0;

  const documento = regularizacao?.documento;

  return (
    <>
      <CabecalhoDaPagina
        titulo={edificacao.nome}
        caminho={[{ href: enderecoDePredios(), rotulo: "Prédios" }]}
        nomeDoMenu={`Mais ações de ${edificacao.nome}`}
        mais={mais.filter((a) => a !== false)}
        primario={
          nosLocais && {
            rotulo: "Adicionar locais",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            fazer: (foco) => setPedido({ onde: "", foco }),
          }
        }
        secundario={
          nosLocais && {
            rotulo: "Criar vários andares",
            icone: <Layers aria-hidden="true" />,
            fazer: criarAndares,
          }
        }
      />

      <div className="@container/main flex flex-col gap-4 pt-4 md:gap-6 md:pt-6">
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
                  className={classesDoBotao({})}
                >
                  Ver a unidade
                </Link>
              ) : (
                <Botao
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

        {/* Os prazos dos equipamentos do prédio. Cada número leva à lista de
            Equipamentos já com o prédio e a situação escolhidos. */}
        {equipamentos && (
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
                href={enderecoDaLista({
                  edificacaoId: edificacao.id,
                  aba: grupo,
                })}
              />
            ))}
          </div>
        )}

        <Abas valor={aba} aoMudar={(v) => trocarDeAba(v as AbaDaqui)}>
          <ListaDeAbas rotulo="Partes da ficha do prédio">
            <Aba valor="geral">Visão geral</Aba>
            <Aba valor="locais">Andares e locais</Aba>
          </ListaDeAbas>

          <PainelDeAba valor="geral">
            <Bloco
              titulo="Dados do prédio"
              acao={
                pode.verRegularizacao && (
                  <Link
                    href={enderecoDaRegularizacao(edificacao.id)}
                    className="link-sublinhado inline-flex min-h-comando shrink-0 items-center text-sm"
                  >
                    Abrir a regularização
                  </Link>
                )
              }
            >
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
          </PainelDeAba>

          <PainelDeAba valor="locais">
            <Locais
              edificacao={edificacao}
              edita={edita}
              veEquipamentos={pode.verEquipamentos}
              pedido={pedido}
              aoAtender={() => setPedido(undefined)}
              aoCriarAndares={criarAndares}
            />
          </PainelDeAba>
        </Abas>
      </div>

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
      <dt className="text-sm text-apoio">{rotulo}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}
