"use client";

// Como cada prédio está quanto ao AVCB ou CLCB: falta, dispensado ou tem.

import { CircleCheck, CircleSlash, FileX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  dispensarAvcb,
  type EstadoDaRegularizacao,
  exigirAvcb,
} from "@/modulos/regularizacao/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../use-envio";

type Predio = {
  id: string;
  nome: string;
  avcb: "tem" | "falta" | "dispensado";
  gerir: boolean;
};

type Pedido = {
  predio: Predio;
  o: "dispensar" | "exigir";
  /** O botão que abriu a janela, para o foco voltar a ele. */
  foco: HTMLElement;
};

const PERGUNTA = {
  dispensar: {
    titulo: "Este prédio não precisa de AVCB?",
    texto:
      "Ele deixa de ser cobrado por AVCB ou CLCB nos Alertas e no Painel. Dá para voltar a exigir depois.",
    botao: "Confirmar",
  },
  exigir: {
    titulo: "Voltar a exigir o AVCB?",
    texto:
      "Enquanto não houver AVCB ou CLCB registrado, o prédio volta a aparecer como em falta.",
    botao: "Voltar a exigir",
  },
} as const;

/** A janela nasce a cada pedido: uma recusa antiga não aparece na próxima. */
function Confirmar({
  pedido,
  foco,
  aoFechar,
}: {
  pedido: Pedido;
  /** Para onde o foco volta quando a janela fecha. */
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    (_, dados) =>
      (pedido.o === "exigir" ? exigirAvcb : dispensarAvcb)({}, dados),
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      // O prédio sumiu ou saiu do alcance: a lista nova mostra como ficou.
      if (r.recusa === "indisponivel") router.refresh();
    },
  );
  const p = PERGUNTA[pedido.o];
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={p.titulo}
      texto={`${pedido.predio.nome}. ${p.texto}`}
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
          carregando={enviando}
          onClick={() => {
            const dados = new FormData();
            // `id` é a trava do clique duplo; `edificacaoId`, o que a ação lê.
            dados.set("id", pedido.predio.id);
            dados.set("edificacaoId", pedido.predio.id);
            enviar(dados);
          }}
        >
          {p.botao}
        </Botao>
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Voltar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

export function SituacaoDoAvcb({
  predios,
  umSo,
  aoRegistrar,
  aoAgir,
}: {
  /** Os que a tela mostra agora, já sem os arquivados. */
  predios: Predio[];
  /** Com o filtro em um prédio, ele aparece mesmo quando tem o documento. */
  umSo: boolean;
  aoRegistrar: (predioId: string, foco: HTMLElement) => void;
  /** A linha some quando dá certo: quem chama cuida do foco. */
  aoAgir: () => void;
}) {
  const [pedido, setPedido] = useState<Pedido>();
  // Quem falta primeiro. Os que têm só contam, para a lista não crescer à toa.
  const linhas = [
    ...predios.filter((p) => p.avcb === "falta"),
    ...predios.filter((p) => p.avcb === "dispensado"),
    ...(umSo ? predios.filter((p) => p.avcb === "tem") : []),
  ];
  const comDocumento = predios.filter((p) => p.avcb === "tem").length;

  const pedir = (p: Predio, o: Pedido["o"], foco: HTMLElement) => {
    aoAgir();
    setPedido({ predio: p, o, foco });
  };

  return (
    <>
      {predios.length > 0 && (
        <section
          aria-labelledby="avcb-por-predio"
          className="grid grid-cols-1 gap-2 text-corpo"
        >
          <h2 id="avcb-por-predio" className="text-subtitulo">
            AVCB ou CLCB por prédio
          </h2>
          {!umSo && comDocumento > 0 && (
            <p className="text-texto-suave">
              {comDocumento === 1
                ? "1 prédio tem o documento."
                : `${comDocumento} prédios têm o documento.`}
            </p>
          )}
          {linhas.length > 0 && (
            <ul className="divide-y divide-linha border-y border-linha">
              {linhas.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 wrap-anywhere"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-3">
                    {p.avcb === "falta" ? (
                      <Etiqueta tom="critica" icone={FileX}>
                        Falta
                      </Etiqueta>
                    ) : p.avcb === "dispensado" ? (
                      <Etiqueta tom="neutra" icone={CircleSlash}>
                        Dispensado
                      </Etiqueta>
                    ) : (
                      <Etiqueta tom="neutra" icone={CircleCheck}>
                        Tem
                      </Etiqueta>
                    )}
                    {p.nome}
                  </span>
                  {p.gerir && p.avcb !== "tem" && (
                    <span className="flex flex-wrap gap-3">
                      {p.avcb === "falta" ? (
                        <>
                          <Botao
                            variante="secundario"
                            aria-label={`Registrar documento: ${p.nome}`}
                            onClick={(e) => aoRegistrar(p.id, e.currentTarget)}
                          >
                            Registrar documento
                          </Botao>
                          <Botao
                            variante="secundario"
                            aria-label={`Este prédio não precisa de AVCB: ${p.nome}`}
                            onClick={(e) =>
                              pedir(p, "dispensar", e.currentTarget)
                            }
                          >
                            Este prédio não precisa de AVCB
                          </Botao>
                        </>
                      ) : (
                        <Botao
                          variante="secundario"
                          aria-label={`Voltar a exigir: ${p.nome}`}
                          onClick={(e) => pedir(p, "exigir", e.currentTarget)}
                        >
                          Voltar a exigir
                        </Botao>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {pedido && (
        <Confirmar
          key={`${pedido.predio.id}-${pedido.o}`}
          pedido={pedido}
          // Depois de uma recusa a linha pode ter saído da lista, com o botão:
          // o foco vai ao começo do conteúdo, e não se perde.
          foco={
            predios.some((p) => p.id === pedido.predio.id)
              ? pedido.foco
              : document.querySelector<HTMLElement>("[data-conteudo]")
          }
          aoFechar={() => setPedido(undefined)}
        />
      )}
    </>
  );
}
