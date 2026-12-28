"use client";

// As exigências que o bombeiro fez num processo: ver, registrar, editar, marcar
// como cumprida e arquivar. A lista só é lida quando a pessoa abre o processo.

import { CircleCheck, Clock, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  arquivarExigencia,
  cumprirExigencia,
  type EstadoDaRegularizacao,
  editarExigencia,
  registrarExigencia,
  verExigencias,
} from "@/modulos/regularizacao/acoes";
import type { ExigenciaNaLista } from "@/modulos/regularizacao/exigencias";
import { MAXIMO_DA_EXIGENCIA } from "@/modulos/regularizacao/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useEnvio } from "../../use-envio";

export type PedidoDeExigencia = { foco: HTMLElement } & (
  | { o: "registrar" }
  // Como estava quando a pessoa pediu: a janela não some com a linha.
  | { o: "editar" | "arquivar"; item: ExigenciaNaLista }
);

const NAO_LEU = "Não foi possível ler as exigências.";

export function JanelaDaExigencia({
  processoId,
  processo,
  editando,
  item,
  foco,
  aoMudar,
  aoFechar,
}: {
  processoId: string;
  /** "AVCB, Sede", para a pessoa saber onde está gravando. */
  processo: string;
  editando?: ExigenciaNaLista;
  /** Ao editar: como a exigência está na lista agora. */
  item?: ExigenciaNaLista;
  foco: HTMLElement | null;
  aoMudar: () => void;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [inicial] = useState(editando);
  // Uma chave por janela aberta: reenviar o mesmo pedido não registra duas.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [texto, setTexto] = useState(inicial?.texto ?? "");
  const [prazo, setPrazo] = useState<string>(inicial?.prazo ?? "");
  const formulario = useRef<HTMLFormElement>(null);

  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    inicial ? editarExigencia : registrarExigencia,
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
    ([campo]) => campo !== "texto" && campo !== "prazo",
  )?.[1];
  const sumiu = Boolean(inicial) && !item;
  const mudouPorFora =
    inicial && item && item.versao !== inicial.versao
      ? [
          item.texto !== inicial.texto && `Exigência: ${item.texto}`,
          item.prazo !== inicial.prazo &&
            `Prazo: ${item.prazo ? dataPorExtenso(item.prazo) : "vazio"}`,
        ].filter(Boolean)
      : [];

  const idDoFormulario = useId();
  return (
    <Dialogo
      aberto
      // Durante o envio a janela não fecha. Se a resposta demorar 15 s, a peça
      // avisa e deixa sair.
      aoFechar={aoFechar}
      titulo={inicial ? "Editar exigência" : "Registrar exigência"}
      perguntaAoFechar={inicial ? "edicao" : "novo"}
      texto={processo}
      devolverFocoA={foco}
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
            {inicial ? "Salvar" : "Registrar"}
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
          dados.set("texto", texto);
          dados.set("prazo", prazo);
          enviar(dados);
        }}
      >
        <AvisoDeErro
          mensagem={
            sumiu
              ? "Esta exigência não está mais na lista. Feche e confira."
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
        <AreaDeTexto
          rotulo="O que foi exigido"
          ajuda="Não escreva CPF, telefone, nome de terceiro nem outro dado de pessoa."
          name="texto"
          rows={4}
          maxLength={MAXIMO_DA_EXIGENCIA}
          value={texto}
          disabled={enviando}
          onChange={(e) => setTexto(e.target.value)}
          erro={erros.texto}
        />
        <Campo
          rotulo="Prazo (opcional)"
          name="prazo"
          type="date"
          value={prazo}
          disabled={enviando}
          onChange={(e) => setPrazo(e.target.value)}
          erro={erros.prazo}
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
  item: ExigenciaNaLista;
  sumiu: boolean;
  foco: HTMLElement | null;
  aoMudar: () => void;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    arquivarExigencia,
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
      titulo="Arquivar a exigência?"
      texto={`${item.texto} Ela sai desta lista e continua no histórico. Não dá para reativar.`}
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
            ? "Esta exigência não está mais na lista, e nada foi feito agora. Volte e confira."
            : estado.recusa === "versao"
              ? "A exigência mudou enquanto a janela estava aberta. Já lemos de novo: confira e confirme outra vez."
              : (estado.erro ?? Object.values(estado.campos ?? {})[0])
        }
        resposta={estado}
      />
    </Dialogo>
  );
}

export function SituacaoDaExigencia({
  x,
  hoje,
  emAberto,
}: {
  x: ExigenciaNaLista;
  hoje: Data;
  emAberto: boolean;
}) {
  if (x.cumpridaEm) {
    return (
      <Etiqueta tom="neutra" icone={CircleCheck}>
        {`Cumprida em ${dataPorExtenso(x.cumpridaEm)}`}
      </Etiqueta>
    );
  }
  // Processo que não anda mais não gera alerta: o prazo fica sem o vermelho.
  if (emAberto && x.prazo && x.prazo < hoje) {
    return (
      <Etiqueta tom="critica" icone={TriangleAlert}>
        {`Vencida em ${dataPorExtenso(x.prazo)}`}
      </Etiqueta>
    );
  }
  return (
    <Etiqueta tom="neutra" icone={Clock}>
      {x.prazo ? `Prazo: ${dataPorExtenso(x.prazo)}` : "Sem prazo"}
    </Etiqueta>
  );
}

export function Exigencias({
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
  /** Processo que ainda anda: só nele entra exigência nova e há atraso. */
  emAberto: boolean;
  /** Processo arquivado: só se lê. */
  somenteVer: boolean;
  hoje: Data;
  /** A cada leitura: ainda há o que esperar? A marca da linha segue daqui. */
  aoSaber: (pendente: boolean) => void;
  /** Quem já está numa janela recebe o pedido e abre o formulário no lugar
      dela: nunca há janela sobre janela. */
  aoPedir?: (j: PedidoDeExigencia) => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [dados, setDados] =
    useState<Awaited<ReturnType<typeof verExigencias>>>();
  const [falhou, setFalhou] = useState(false);
  const [janela, setJanela] = useState<PedidoDeExigencia>();
  const painel = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);
  // Para onde o foco volta se a releitura tirar ou mover o botão usado.
  const voltarA = useRef<HTMLElement | null>(null);

  const ler = useCallback(async () => {
    const este = ++pedido.current;
    try {
      const lidos = await verExigencias(processoId);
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
    if (dados) aoSaber(dados.itens.some((x) => !x.cumpridaEm));
  }, [dados]);

  // Arquivar tira a linha, e cumprir a muda de lugar: o foco cairia no corpo.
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

  const marcar = useEnvio<EstadoDaRegularizacao>(
    cumprirExigencia,
    (r) => {
      if (r.aviso) recado(r.aviso);
      ler();
    },
    (r) => {
      ler();
      if (r.recusa) router.refresh();
    },
  );
  const semMarcar =
    marcar.estado.recusa === "versao"
      ? "Isto mudou antes do seu toque. Já lemos de novo: confira e tente outra vez."
      : marcar.recusa;

  const podeAgir = Boolean(dados?.gerir) && !somenteVer;
  const pedir = (j: PedidoDeExigencia) => {
    // A recusa de um toque anterior não vale para o que vem agora.
    marcar.limpar();
    voltarA.current = j.foco;
    if (aoPedir) aoPedir(j);
    else setJanela(j);
  };
  // O da lista de agora; sem ele, a exigência saiu dela.
  const escolhido =
    janela && janela.o !== "registrar"
      ? dados?.itens.find((x) => x.id === janela.item.id)
      : undefined;
  const foco = () =>
    janela && (janela.o === "registrar" || escolhido)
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
      <h3 className="font-medium">Exigências</h3>
      {falhou ? (
        <div className="grid justify-items-start gap-2">
          <AvisoDeErro mensagem={NAO_LEU} />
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
        <output className="text-texto-suave">Lendo as exigências…</output>
      ) : dados.itens.length === 0 ? (
        <p className="text-texto-suave">Nenhuma exigência registrada.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {dados.itens.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <p className="min-w-0 flex-1 basis-64 whitespace-pre-wrap wrap-anywhere">
                {x.texto}
              </p>
              <SituacaoDaExigencia x={x} hoje={hoje} emAberto={emAberto} />
              {podeAgir && (
                <span className="flex flex-wrap gap-3">
                  <Botao
                    variante="secundario"
                    disabled={marcar.enviando}
                    aria-label={`${x.cumpridaEm ? "Reabrir" : "Marcar cumprida"}: ${x.texto}`}
                    onClick={(e) => {
                      voltarA.current = e.currentTarget;
                      const f = new FormData();
                      f.set("id", x.id);
                      f.set("versao", String(x.versao));
                      f.set("cumprida", x.cumpridaEm ? "nao" : "sim");
                      marcar.enviar(f);
                    }}
                  >
                    {x.cumpridaEm ? "Reabrir" : "Marcar cumprida"}
                  </Botao>
                  <Botao
                    variante="secundario"
                    aria-label={`Editar: ${x.texto}`}
                    onClick={(e) =>
                      pedir({ o: "editar", item: x, foco: e.currentTarget })
                    }
                  >
                    Editar
                  </Botao>
                  <Botao
                    variante="secundario"
                    aria-label={`Arquivar: ${x.texto}`}
                    onClick={(e) =>
                      pedir({ o: "arquivar", item: x, foco: e.currentTarget })
                    }
                  >
                    Arquivar
                  </Botao>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <AvisoDeErro mensagem={semMarcar} resposta={marcar.estado} />
      {podeAgir && emAberto && (
        <div className="grid justify-items-start">
          <Botao
            variante="secundario"
            onClick={(e) => pedir({ o: "registrar", foco: e.currentTarget })}
          >
            Registrar exigência
          </Botao>
        </div>
      )}
      {janela && janela.o !== "arquivar" && (
        <JanelaDaExigencia
          processoId={processoId}
          processo={processo}
          editando={janela.o === "editar" ? janela.item : undefined}
          item={escolhido}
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
