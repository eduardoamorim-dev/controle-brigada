"use client";

// As vistorias de um processo: marcar, anotar o resultado, editar e arquivar.
// A lista só é lida quando a pessoa a abre.

import {
  CalendarClock,
  CalendarX,
  CircleCheck,
  TriangleAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  arquivarVistoria,
  type EstadoDaRegularizacao,
  editarVistoria,
  marcarVistoria,
  verVistorias,
} from "@/modulos/regularizacao/acoes";
import {
  CHAVES_DAS_VISTORIAS,
  CHAVES_DOS_RESULTADOS,
  MAXIMO_DA_OBSERVACAO_DA_VISTORIA,
  RESULTADOS_DA_VISTORIA,
  type ResultadoDaVistoria,
  TIPOS_DE_VISTORIA,
  type TipoDeVistoria,
} from "@/modulos/regularizacao/regras";
import type { VistoriaNaLista } from "@/modulos/regularizacao/vistorias";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useEnvio } from "../../use-envio";

export type PedidoDeVistoria = { foco: HTMLElement } & (
  | { o: "marcar" }
  // Como estava quando a pessoa pediu: a janela não some com a linha.
  | { o: "editar" | "arquivar"; item: VistoriaNaLista }
);

export const nomeDa = (v: VistoriaNaLista) =>
  `Vistoria: ${CHAVES_DAS_VISTORIAS[v.tipo].toLocaleLowerCase("pt-BR")}, ${dataPorExtenso(v.data)}`;

export function JanelaDaVistoria({
  processoId,
  processo,
  editando,
  item,
  hoje,
  foco,
  aoMudar,
  aoFechar,
}: {
  processoId: string;
  /** "AVCB, Sede", para a pessoa saber onde está gravando. */
  processo: string;
  editando?: VistoriaNaLista;
  /** Ao editar: como a vistoria está na lista agora. */
  item?: VistoriaNaLista;
  hoje: Data;
  foco: HTMLElement | null;
  aoMudar: () => void;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [inicial] = useState(editando);
  // Uma chave por janela aberta: reenviar o mesmo pedido não marca duas.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [tipo, setTipo] = useState<TipoDeVistoria | "">(inicial?.tipo ?? "");
  const [data, setData] = useState<string>(inicial?.data ?? "");
  const [resultado, setResultado] = useState<ResultadoDaVistoria | "">(
    inicial?.resultado ?? "",
  );
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const formulario = useRef<HTMLFormElement>(null);

  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    inicial ? editarVistoria : marcarVistoria,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoMudar();
      aoFechar();
    },
    (r) => {
      // O primeiro envio desta chave valeu, e este era outro.
      if (r.recusa === "ja_registrado") setChave(crypto.randomUUID());
      if (r.recusa) {
        aoMudar();
        router.refresh();
      }
    },
  );

  // O envio desabilita o botão: o foco volta ao campo recusado ou a ele.
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);

  const erros = estado.campos ?? {};
  // Recusa em campo que esta janela não mostra vai para o aviso do alto.
  const semLugar = Object.entries(erros).find(
    ([campo]) => !["tipo", "data", "resultado", "observacao"].includes(campo),
  )?.[1];
  const sumiu = Boolean(inicial) && !item;
  // Vistoria que ainda não chegou não tem resultado.
  const futura = data > hoje;
  const mudouPorFora =
    inicial && item && item.versao !== inicial.versao
      ? [
          item.tipo !== inicial.tipo &&
            `Tipo: ${CHAVES_DAS_VISTORIAS[item.tipo]}`,
          item.data !== inicial.data && `Data: ${dataPorExtenso(item.data)}`,
          item.resultado !== inicial.resultado &&
            `Resultado: ${item.resultado ? CHAVES_DOS_RESULTADOS[item.resultado] : "sem resultado"}`,
          item.observacao !== inicial.observacao &&
            `Observação: ${item.observacao ?? "vazia"}`,
        ].filter(Boolean)
      : [];

  const idDoFormulario = useId();
  return (
    <Dialogo
      aberto
      // Durante o envio a janela não fecha. Se a resposta demorar 15 s, a peça
      // avisa e deixa sair.
      aoFechar={aoFechar}
      titulo={inicial ? "Editar vistoria" : "Marcar vistoria"}
      perguntaAoFechar={inicial ? "edicao" : "novo"}
      texto={processo}
      devolverFocoA={foco}
      largura="detalhe"
      // Os botões ficam no rodapé da janela, fora do que rola: o aviso de
      // demora sai entre o miolo e eles. O de enviar acha o formulário pelo id.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            Cancelar
          </BotaoQueFecha>
          <Botao
            type="submit"
            form={idDoFormulario}
            carregando={enviando}
            disabled={sumiu}
          >
            {inicial ? "Salvar" : "Marcar"}
          </Botao>
        </>
      }
    >
      <form
        id={idDoFormulario}
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (sumiu) return;
          const dados = new FormData();
          if (item) {
            dados.set("id", item.id);
            dados.set("versao", String(item.versao));
          } else {
            dados.set("chave", chave);
            dados.set("processoId", processoId);
          }
          dados.set("tipo", tipo);
          dados.set("data", data);
          dados.set("resultado", futura ? "" : resultado);
          dados.set("observacao", observacao);
          enviar(dados);
        }}
      >
        <AvisoDeErro
          mensagem={
            sumiu
              ? "Esta vistoria não está mais na lista. Feche e confira."
              : estado.recusa === "versao"
                ? "Isto mudou enquanto você preenchia. Já lemos de novo: confira e envie outra vez."
                : (estado.erro ?? semLugar)
          }
          resposta={estado}
        />
        {mudouPorFora.length > 0 && (
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere">
            {`Outra pessoa salvou antes de você. Ficou gravado: ${mudouPorFora.join("; ")}. Salvar grava o que está nos campos abaixo por cima.`}
          </output>
        )}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
          <Selecao
            rotulo="Tipo de vistoria"
            value={tipo}
            disabled={enviando}
            onChange={(e) =>
              setTipo(TIPOS_DE_VISTORIA.find((x) => x === e.target.value) ?? "")
            }
            erro={erros.tipo}
          >
            <option value="" disabled>
              Escolha o tipo
            </option>
            {TIPOS_DE_VISTORIA.map((x) => (
              <option key={x} value={x}>
                {CHAVES_DAS_VISTORIAS[x]}
              </option>
            ))}
          </Selecao>
          <Campo
            rotulo="Data"
            name="data"
            type="date"
            value={data}
            disabled={enviando}
            onChange={(e) => setData(e.target.value)}
            erro={erros.data}
          />
          <div className="grid grid-cols-1 gap-2">
            <Selecao
              rotulo="Resultado"
              value={futura ? "" : resultado}
              disabled={enviando || futura}
              onChange={(e) =>
                setResultado(
                  RESULTADOS_DA_VISTORIA.find((x) => x === e.target.value) ??
                    "",
                )
              }
              erro={erros.resultado}
            >
              <option value="">Ainda sem resultado</option>
              {RESULTADOS_DA_VISTORIA.map((x) => (
                <option key={x} value={x}>
                  {CHAVES_DOS_RESULTADOS[x]}
                </option>
              ))}
            </Selecao>
            {futura && (
              <p className="text-corpo text-texto-suave">
                A data ainda não chegou: a vistoria fica sem resultado.
              </p>
            )}
          </div>
        </div>
        <AreaDeTexto
          rotulo="Observação (opcional)"
          ajuda="Não escreva CPF, telefone, nome de terceiro nem outro dado de pessoa."
          name="observacao"
          rows={4}
          maxLength={MAXIMO_DA_OBSERVACAO_DA_VISTORIA}
          value={observacao}
          disabled={enviando}
          onChange={(e) => setObservacao(e.target.value)}
          erro={erros.observacao}
        />
      </form>
    </Dialogo>
  );
}

export function ConfirmarArquivo({
  item,
  sumiu,
  foco,
  aoMudar,
  aoFechar,
}: {
  item: VistoriaNaLista;
  sumiu: boolean;
  foco: HTMLElement | null;
  aoMudar: () => void;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    arquivarVistoria,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      aoMudar();
    },
    (r) => {
      if (r.recusa) {
        aoMudar();
        router.refresh();
      }
    },
  );
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={aoFechar}
      travaNoEnvio
      devolverFocoA={foco}
      titulo="Arquivar a vistoria?"
      texto={`${nomeDa(item)}. Ela sai desta lista e continua no histórico. Não dá para reativar.`}
      // No rodapé da janela: o aviso de demora sai entre o texto e os botões.
      // A caixa de fora dá a largura toda, que a fileira do rodapé não dá.
      rodape={
        <div className="grow">
          <BotoesDoDialogo>
            <Botao
              variante="perigo"
              tamanho="grande"
              carregando={enviando}
              disabled={sumiu}
              onClick={() => {
                const dados = new FormData();
                dados.set("id", item.id);
                dados.set("versao", String(item.versao));
                enviar(dados);
              }}
            >
              Arquivar
            </Botao>
            <BotaoQueFecha
              variante="secundario"
              tamanho="grande"
              disabled={enviando}
              onClick={aoFechar}
            >
              Voltar
            </BotaoQueFecha>
          </BotoesDoDialogo>
        </div>
      }
    >
      <AvisoDeErro
        mensagem={
          sumiu
            ? "Esta vistoria não está mais na lista, e nada foi feito agora. Volte e confira."
            : estado.recusa === "versao"
              ? "A vistoria mudou enquanto a janela estava aberta. Já lemos de novo: confira e confirme outra vez."
              : (estado.erro ?? Object.values(estado.campos ?? {})[0])
        }
        resposta={estado}
      />
    </Dialogo>
  );
}

export function SituacaoDaVistoria({
  x,
  hoje,
  emAberto,
}: {
  x: VistoriaNaLista;
  hoje: Data;
  emAberto: boolean;
}) {
  if (x.resultado) {
    return (
      <Etiqueta
        tom={x.resultado === "reprovada" ? "critica" : "neutra"}
        icone={x.resultado === "aprovada" ? CircleCheck : TriangleAlert}
      >
        {CHAVES_DOS_RESULTADOS[x.resultado]}
      </Etiqueta>
    );
  }
  if (x.data > hoje) {
    return (
      <Etiqueta tom="neutra" icone={CalendarClock}>
        Marcada
      </Etiqueta>
    );
  }
  // Processo que não anda mais não gera alerta: fica sem o vermelho.
  return (
    <Etiqueta
      tom={emAberto && x.data < hoje ? "critica" : "neutra"}
      icone={CalendarX}
    >
      Sem resultado
    </Etiqueta>
  );
}

export function Vistorias({
  id,
  processoId,
  processo,
  versaoDoProcesso,
  emAberto,
  somenteVer,
  hoje,
  aoSaber,
  aoPedir,
}: {
  id: string;
  processoId: string;
  processo: string;
  /** Mudou o processo, lê de novo. */
  versaoDoProcesso: number;
  /** Processo que ainda anda: só nele entra vistoria nova e há atraso. */
  emAberto: boolean;
  /** Processo arquivado, ou quem só vê. */
  somenteVer: boolean;
  hoje: Data;
  /** A cada leitura: ainda há o que esperar? A marca da linha segue daqui. */
  aoSaber: (pendente: boolean) => void;
  /** Quem já está numa janela recebe o pedido e abre o formulário no lugar
      dela: nunca há janela sobre janela. */
  aoPedir?: (j: PedidoDeVistoria) => void;
}) {
  const [dados, setDados] =
    useState<Awaited<ReturnType<typeof verVistorias>>>();
  const [falhou, setFalhou] = useState(false);
  const [janela, setJanela] = useState<PedidoDeVistoria>();
  const painel = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);
  // Para onde o foco volta se a releitura tirar ou mover o botão usado.
  const voltarA = useRef<HTMLElement | null>(null);

  const ler = useCallback(async () => {
    const este = ++pedido.current;
    try {
      const lidos = await verVistorias(processoId);
      if (este !== pedido.current) return;
      setDados(lidos);
      setFalhou(false);
    } catch {
      if (este !== pedido.current) return;
      // Sem leitura, a lista antiga (e os botões dela) não fica na tela.
      setDados(undefined);
      setFalhou(true);
    }
  }, [processoId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relê quando o processo muda
  useEffect(() => {
    ler();
  }, [ler, versaoDoProcesso]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por leitura
  useEffect(() => {
    if (dados) aoSaber(dados.itens.some((x) => !x.resultado));
  }, [dados]);

  // Arquivar tira a linha, e salvar pode mudá-la de lugar.
  useEffect(() => {
    if (!dados) return;
    // Depois de a janela devolver o foco dela.
    const espera = setTimeout(() => {
      const alvo = voltarA.current;
      if (!alvo || document.activeElement !== document.body) return;
      (alvo.isConnected ? alvo : painel.current)?.focus();
    }, 250);
    return () => clearTimeout(espera);
  }, [dados]);

  const podeAgir = Boolean(dados?.gerir) && !somenteVer;
  const pedir = (j: PedidoDeVistoria) => {
    voltarA.current = j.foco;
    if (aoPedir) aoPedir(j);
    else setJanela(j);
  };
  // O da lista de agora; sem ele, a vistoria saiu dela.
  const escolhido =
    janela && janela.o !== "marcar"
      ? dados?.itens.find((x) => x.id === janela.item.id)
      : undefined;
  const foco = () =>
    janela && (janela.o === "marcar" || escolhido)
      ? janela.foco
      : painel.current;
  const fechar = () => setJanela(undefined);

  return (
    <div
      id={id}
      ref={painel}
      tabIndex={-1}
      className="grid basis-full grid-cols-1 gap-3 border-linha border-l-4 pl-3"
    >
      <h3 className="font-medium">Vistorias</h3>
      {falhou ? (
        <div className="grid justify-items-start gap-2">
          <AvisoDeErro mensagem="Não foi possível ler as vistorias." />
          <Botao
            variante="secundario"
            onClick={() => {
              // O botão sai da tela na releitura: o foco fica na área.
              painel.current?.focus();
              ler();
            }}
          >
            Tentar de novo
          </Botao>
        </div>
      ) : !dados ? (
        <output className="text-texto-suave">Lendo as vistorias…</output>
      ) : dados.itens.length === 0 ? (
        <p className="text-texto-suave">Nenhuma vistoria marcada.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {dados.itens.map((x) => {
            // Passou o dia e falta o resultado: é o que há para fazer.
            const acao =
              x.resultado || x.data > hoje ? "Editar" : "Anotar resultado";
            return (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
                  <p>{nomeDa(x)}</p>
                  {x.observacao && (
                    <p className="whitespace-pre-wrap text-texto-suave">
                      {x.observacao}
                    </p>
                  )}
                </div>
                <SituacaoDaVistoria x={x} hoje={hoje} emAberto={emAberto} />
                {podeAgir && (
                  <span className="flex flex-wrap gap-3">
                    <Botao
                      variante="secundario"
                      aria-label={`${acao}: ${nomeDa(x)}`}
                      onClick={(e) =>
                        pedir({ o: "editar", item: x, foco: e.currentTarget })
                      }
                    >
                      {acao}
                    </Botao>
                    <Botao
                      variante="secundario"
                      aria-label={`Arquivar: ${nomeDa(x)}`}
                      onClick={(e) =>
                        pedir({ o: "arquivar", item: x, foco: e.currentTarget })
                      }
                    >
                      Arquivar
                    </Botao>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {podeAgir && emAberto && (
        <div className="grid justify-items-start">
          <Botao
            variante="secundario"
            onClick={(e) => pedir({ o: "marcar", foco: e.currentTarget })}
          >
            Marcar vistoria
          </Botao>
        </div>
      )}
      {janela && janela.o !== "arquivar" && (
        <JanelaDaVistoria
          processoId={processoId}
          processo={processo}
          editando={janela.o === "editar" ? janela.item : undefined}
          item={escolhido}
          hoje={hoje}
          foco={foco()}
          aoMudar={ler}
          aoFechar={fechar}
        />
      )}
      {janela?.o === "arquivar" && (
        <ConfirmarArquivo
          item={escolhido ?? janela.item}
          sumiu={Boolean(dados) && !escolhido}
          foco={foco()}
          aoMudar={ler}
          aoFechar={fechar}
        />
      )}
    </div>
  );
}
