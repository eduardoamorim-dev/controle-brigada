"use client";

import { useRef, useState } from "react";
import {
  abrirDaInspecao,
  dispensarFalha,
  responderJustificativa,
} from "@/modulos/rondas/acoes";
import type { esperandoVoce } from "@/modulos/rondas/consulta";
import {
  MOTIVOS_SEM_ACESSO,
  type MotivoSemAcesso,
} from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { ImagemDaFoto } from "@/ui/foto";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../../(acesso)/sem-rede";
import { urlDaFoto } from "../use-fotos";

type Espera = Awaited<ReturnType<typeof esperandoVoce>>;
type Justificativa = Espera["justificativas"][number];
type Falha = Espera["falhas"][number];

const quando = (data: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(data);

function Fotos({ ids, descricao }: { ids: string[]; descricao: string }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-2">
      {ids.map((id) => (
        <ImagemDaFoto key={id} url={urlDaFoto(id)} descricao={descricao} />
      ))}
    </div>
  );
}

/** O que só o chefe resolve: justificativas e problemas não críticos. */
export function EsperamVoce({ justificativas, falhas }: Espera) {
  const total = justificativas.length + falhas.length;
  if (total === 0) return null;
  return (
    <section aria-labelledby="esperam" className="grid grid-cols-1 gap-3">
      <h2 id="esperam" className="text-subtitulo">
        Esperam você ({total})
      </h2>
      {/* No computador, duas colunas iguais; no celular, uma. */}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-grade md:grid-cols-2">
        {justificativas.map((j) => (
          <Justificada key={j.id} j={j} />
        ))}
        {falhas.map((f) => (
          <Falhou key={`${f.inspecaoId}:${f.itemId}`} f={f} />
        ))}
      </ul>
    </section>
  );
}

const CARTAO =
  "flex min-w-0 flex-col gap-3 rounded-cartao border border-borda bg-tela p-cartao shadow-cartao wrap-anywhere";

/** Envia e devolve a recusa, quando houver. */
function useResposta() {
  const [enviando, setEnviando] = useState<string>();
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();
  const ocupado = useRef(false);
  // O sucesso do envio no ar não apaga a recusa de quem chegou no meio.
  const recusouNoMeio = useRef(false);
  const recusar = (texto: string) =>
    setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
  const enviar = async (
    qual: string,
    acao: () => Promise<{ erro?: string; campos?: Record<string, string> }>,
  ) => {
    if (ocupado.current) {
      recusouNoMeio.current = true;
      recusar("A ação anterior ainda está sendo gravada. Tente de novo.");
      return false;
    }
    ocupado.current = true;
    recusouNoMeio.current = false;
    setEnviando(qual);
    const r = await semCair(acao).finally(() => {
      ocupado.current = false;
    });
    setEnviando(undefined);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) recusar(texto);
    else if (!recusouNoMeio.current) setFalha(undefined);
    return !texto;
  };
  return { enviando, falha, enviar, limpar: () => setFalha(undefined) };
}

function Justificada({ j }: { j: Justificativa }) {
  const recado = useRecado();
  const { enviando, falha, enviar, limpar } = useResposta();
  const [janela, setJanela] = useState<"aceitar" | "recusar">();
  const [texto, setTexto] = useState("");
  const fechar = () => {
    setJanela(undefined);
    limpar();
  };
  const responder = async (aceitar: boolean) => {
    const enviada = janela;
    const deu = await enviar(aceitar ? "aceitar" : "recusar", () =>
      responderJustificativa({ id: j.id, aceitar, recado: texto }),
    );
    if (!deu) return;
    // Só fecha a janela que enviou.
    setJanela((atual) => (atual === enviada ? undefined : atual));
    recado(
      aceitar
        ? `Justificativa de ${j.codigo} aceita.`
        : `${j.codigo} voltou para a ronda.`,
    );
  };

  return (
    <li className={CARTAO}>
      <h3 className="text-subtitulo">{j.codigo}</h3>
      <p className="text-leitura">
        {MOTIVOS_SEM_ACESSO[j.motivo as MotivoSemAcesso]}
        {j.observacao ? `: ${j.observacao}` : ""}
      </p>
      <p className="text-leitura text-apoio">
        {j.autor ? `${j.autor}, ` : ""}
        {quando(j.em)}
      </p>
      <Fotos ids={j.fotos} descricao={`Foto do lugar de ${j.codigo}`} />
      <div className="mt-auto grid grid-cols-2 gap-3">
        <Botao
          variante="secundario"
          tamanho="grande"
          onClick={() => setJanela("aceitar")}
        >
          Aceitar
        </Botao>
        <Botao
          variante="secundario"
          tamanho="grande"
          onClick={() => setJanela("recusar")}
        >
          Recusar
        </Botao>
      </div>

      <Dialogo
        travaNoEnvio
        alerta
        aberto={janela === "aceitar"}
        aoFechar={fechar}
        titulo={`Aceitar a justificativa de ${j.codigo}?`}
        texto="Ele conta como resolvido nesta ronda, sem inspeção."
      >
        <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            carregando={enviando === "aceitar"}
            onClick={() => responder(true)}
          >
            Aceitar
          </Botao>
          <BotaoQueFecha
            variante="secundario"
            tamanho="grande"
            disabled={enviando === "aceitar"}
            onClick={fechar}
          >
            Voltar
          </BotaoQueFecha>
        </BotoesDoDialogo>
      </Dialogo>

      <Dialogo
        aberto={janela === "recusar"}
        aoFechar={fechar}
        perguntaAoFechar="edicao"
        titulo={`Recusar a justificativa de ${j.codigo}?`}
        texto="O equipamento volta a faltar, com o seu recado."
        // Os botões ficam no rodapé da janela, fora do que rola.
        rodape={
          <>
            <BotaoQueFecha
              variante="secundario"
              disabled={enviando === "recusar"}
              data-fechar
              onClick={fechar}
            >
              Voltar
            </BotaoQueFecha>
            <Botao
              carregando={enviando === "recusar"}
              onClick={() => responder(false)}
            >
              Recusar
            </Botao>
          </>
        }
      >
        <AreaDeTexto
          rotulo="O que falta fazer?"
          rows={3}
          maxLength={300}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
      </Dialogo>
    </li>
  );
}

function Falhou({ f }: { f: Falha }) {
  const recado = useRecado();
  const { enviando, falha, enviar } = useResposta();
  const pedido = { inspecaoId: f.inspecaoId, itemId: f.itemId };

  return (
    <li className={CARTAO}>
      <h3 className="text-subtitulo">{f.problema}</h3>
      <p className="text-leitura">
        {f.codigo}
        {f.observacao ? ` · ${f.observacao}` : ""}
      </p>
      <Fotos ids={f.fotos} descricao={`Foto de ${f.codigo}: ${f.problema}`} />
      <div className="mt-auto grid grid-cols-1 gap-3">
        <Botao
          variante="secundario"
          tamanho="grande"
          carregando={enviando === "abrir"}
          onClick={async () => {
            if (await enviar("abrir", () => abrirDaInspecao(pedido))) {
              recado("Não-conformidade aberta.");
            }
          }}
        >
          Abrir não-conformidade
        </Botao>
        <Botao
          variante="discreto"
          tamanho="grande"
          carregando={enviando === "dispensar"}
          onClick={async () => {
            if (await enviar("dispensar", () => dispensarFalha(pedido))) {
              recado("Ficou só registrado.");
            }
          }}
        >
          Deixar só registrado
        </Botao>
      </div>
      <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
    </li>
  );
}
