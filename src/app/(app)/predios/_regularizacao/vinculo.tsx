"use client";

// O vínculo de um documento que já existia com o processo de que ele saiu:
// ligar (escolhendo na lista) e desligar, para consertar engano.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  desligarDocumento,
  type EstadoDaRegularizacao,
  ligarDocumento,
  verDocumentosParaLigar,
} from "@/modulos/regularizacao/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Escolha } from "@/ui/escolha";
import { useRecado } from "@/ui/recado";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useEnvio } from "../../use-envio";

type ParaLigar = Extract<
  Awaited<ReturnType<typeof verDocumentosParaLigar>>,
  { itens: unknown }
>["itens"][number];

const detalhe = (d: ParaLigar) =>
  [
    d.substituido && "Substituído por outro",
    d.emitidoEm && `Emitido em ${dataPorExtenso(d.emitidoEm)}`,
    d.venceEm ? `Vence em ${dataPorExtenso(d.venceEm)}` : "Sem vencimento",
  ]
    .filter(Boolean)
    .join(" · ");

export function LigarDocumento({
  processoId,
  processo,
  foco,
  aoFechar,
}: {
  processoId: string;
  /** "AVCB, Sede", para a pessoa saber onde está gravando. */
  processo: string;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [itens, setItens] = useState<ParaLigar[]>();
  const [naoLeu, setNaoLeu] = useState(false);
  // A leitura respondeu que não dá para ligar: tentar de novo não resolveria.
  const [recusada, setRecusada] = useState<string>();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);
  const pedido = useRef(0);
  const corpo = useRef<HTMLDivElement>(null);

  const ler = useCallback(async () => {
    const este = ++pedido.current;
    try {
      const lidos = await verDocumentosParaLigar(processoId);
      if (este !== pedido.current) return;
      setNaoLeu(false);
      if ("recusa" in lidos) {
        setItens(undefined);
        setRecusada(lidos.recusa);
        // A página está velha: a linha precisa deixar de oferecer "Ligar".
        router.refresh();
        return;
      }
      setRecusada(undefined);
      setItens(lidos.itens);
    } catch {
      if (este !== pedido.current) return;
      setItens(undefined);
      setNaoLeu(true);
    }
  }, [processoId, router]);

  useEffect(() => {
    ler();
  }, [ler]);

  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    ligarDocumento,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      if (r.recusa || r.erro) {
        ler();
        router.refresh();
      }
    },
  );
  // O envio desabilita o botão: o foco fica na janela, junto do aviso.
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    corpo.current?.focus();
  }, [estado]);

  const documento = itens?.find((d) => d.id === escolhido);

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      titulo="Ligar documento que já existe"
      perguntaAoFechar="novo"
      mudou={!!escolhido}
      texto={processo}
      devolverFocoA={foco}
      // Os botões ficam no rodapé da janela, fora do que rola: o aviso de
      // demora sai entre o miolo e eles.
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
          {Boolean(itens?.length) && (
            <Botao
              carregando={enviando}
              onClick={() => {
                setTentou(true);
                if (!documento) return;
                const dados = new FormData();
                dados.set("id", documento.id);
                dados.set("versao", String(documento.versao));
                dados.set("processoId", processoId);
                enviar(dados);
              }}
            >
              Ligar
            </Botao>
          )}
        </>
      }
    >
      <div ref={corpo} tabIndex={-1} className="grid grid-cols-1 gap-4">
        <AvisoDeErro
          mensagem={
            recusada ??
            (estado.recusa === "versao"
              ? "O documento mudou enquanto a janela estava aberta. Já lemos de novo: confira e ligue outra vez."
              : (recusa ??
                (tentou && !documento ? "Escolha o documento." : undefined)))
          }
          resposta={estado}
        />
        {naoLeu ? (
          <div className="grid justify-items-start gap-2">
            <AvisoDeErro mensagem="Não foi possível ler os documentos." />
            <Botao
              variante="secundario"
              onClick={() => {
                corpo.current?.focus();
                ler();
              }}
            >
              Tentar de novo
            </Botao>
          </div>
        ) : recusada ? null : !itens ? (
          <output className="text-corpo text-texto-suave">
            Lendo os documentos…
          </output>
        ) : itens.length === 0 ? (
          <p className="text-corpo">
            Nenhum documento deste prédio e tipo para ligar.
          </p>
        ) : (
          <Escolha
            rotulo="Qual documento saiu deste processo?"
            valor={escolhido}
            aoMudar={setEscolhido}
            opcoes={itens.map((d) => ({
              valor: d.id,
              titulo: d.nome,
              texto: detalhe(d),
            }))}
          />
        )}
      </div>
    </Dialogo>
  );
}

export function DesligarDocumento({
  documento,
  sumiu,
  foco,
  aoFechar,
}: {
  /** Como está na lista agora: a versão vai com o pedido. */
  documento: { id: string; versao: number; nome: string };
  /** Saiu da lista, ou já não tem vínculo. */
  sumiu: boolean;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    desligarDocumento,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      if (r.recusa || r.erro) router.refresh();
    },
  );
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={aoFechar}
      travaNoEnvio
      devolverFocoA={foco}
      titulo="Desligar o documento do processo?"
      texto={`${documento.nome}. O documento continua registrado, só deixa de apontar para o processo. Dá para ligar de novo.`}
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
                dados.set("id", documento.id);
                dados.set("versao", String(documento.versao));
                enviar(dados);
              }}
            >
              Desligar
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
            ? "Este vínculo não está mais na lista, e nada foi feito agora. Volte e confira."
            : estado.recusa === "versao"
              ? "O documento mudou enquanto a janela estava aberta. Já lemos de novo: confira e confirme outra vez."
              : recusa
        }
        resposta={estado}
      />
    </Dialogo>
  );
}
