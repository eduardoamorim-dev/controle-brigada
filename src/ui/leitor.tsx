"use client";

// A câmera que lê QR Code (qr-code.md, seções 5.2 e 7). Só devolve o texto
// lido. A leitura é no aparelho: nenhuma imagem é guardada nem enviada.

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Botao } from "./botao";

type Situacao = "abrindo" | "lendo" | "negada" | "indisponivel";

export function Leitor({
  aoLer,
  aoDigitar,
}: {
  aoLer: (texto: string) => void;
  aoDigitar: () => void;
}) {
  const [situacao, setSituacao] = useState<Situacao>("abrindo");
  const [tentativa, setTentativa] = useState(0);
  // Com a tela atrás de outra, a câmera desliga.
  const [visivel, setVisivel] = useState(true);
  const [demorou, setDemorou] = useState(false);
  const [temLanterna, setTemLanterna] = useState(false);
  const [lanterna, setLanterna] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const trilha = useRef<MediaStreamTrack>(null);
  const entregar = useRef(aoLer);
  entregar.current = aoLer;

  useEffect(() => {
    const mudou = () => setVisivel(document.visibilityState === "visible");
    mudou();
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` abre de novo.
  useEffect(() => {
    if (!visivel) return;
    let vale = true;
    let fluxo: MediaStream | undefined;
    let proximo: ReturnType<typeof setTimeout> | undefined;
    let dica: ReturnType<typeof setTimeout> | undefined;
    const desligar = () => {
      for (const t of fluxo?.getTracks() ?? []) t.stop();
    };
    setSituacao("abrindo");
    setDemorou(false);
    setTemLanterna(false);
    setLanterna(false);
    (async () => {
      try {
        const [{ default: jsQR }, aberto] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({
            // Sem pedir, o navegador costuma entregar 640x480, e a etiqueta só
            // se lê de muito perto. `ideal`: a câmera que não tiver dá o que tem.
            video: { facingMode: "environment", width: { ideal: 1280 } },
          }),
        ]);
        fluxo = aberto;
        const e = video.current;
        if (!vale || !e) return desligar();
        e.srcObject = aberto;
        await e.play();
        if (!vale) return;
        trilha.current = aberto.getVideoTracks()[0];
        const pode = trilha.current.getCapabilities?.() as
          | { torch?: boolean }
          | undefined;
        setTemLanterna(Boolean(pode?.torch));
        setSituacao("lendo");
        dica = setTimeout(() => setDemorou(true), 15_000);
        const tela = document.createElement("canvas");
        const pincel = tela.getContext("2d", { willReadFrequently: true });
        const olhar = () => {
          if (!vale || !pincel) return;
          const { videoWidth: l, videoHeight: a } = e;
          if (l && a) {
            // O teto poupa o aparelho; mais baixo, desfaz o que se pediu à câmera.
            const escala = Math.min(1, 1080 / Math.max(l, a));
            tela.width = Math.round(l * escala);
            tela.height = Math.round(a * escala);
            pincel.drawImage(e, 0, 0, tela.width, tela.height);
            const { data } = pincel.getImageData(0, 0, tela.width, tela.height);
            const achado = jsQR(data, tela.width, tela.height, {
              inversionAttempts: "dontInvert",
            });
            if (achado?.data) {
              vale = false;
              desligar();
              navigator.vibrate?.(60);
              entregar.current(achado.data);
              return;
            }
          }
          proximo = setTimeout(olhar, 150);
        };
        olhar();
      } catch (erro) {
        desligar();
        if (!vale) return;
        const nome = (erro as { name?: string })?.name;
        setSituacao(
          nome === "NotAllowedError" || nome === "SecurityError"
            ? "negada"
            : "indisponivel",
        );
      }
    })();
    return () => {
      vale = false;
      clearTimeout(proximo);
      clearTimeout(dica);
      trilha.current = null;
      desligar();
    };
  }, [visivel, tentativa]);

  if (situacao === "negada" || situacao === "indisponivel") {
    const negada = situacao === "negada";
    return (
      <div role="alert" className="grid grid-cols-1 gap-3">
        <p className="text-subtitulo">
          {negada
            ? "O navegador não liberou a câmera"
            : "Não foi possível abrir a câmera"}
        </p>
        <p className="text-corpo">
          {negada
            ? "Libere nas configurações do site, ou digite o código da etiqueta."
            : "Digite o código que está escrito na etiqueta."}
        </p>
        <Botao tamanho="grande" onClick={aoDigitar}>
          Digitar o código
        </Botao>
        {negada && (
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setTentativa((t) => t + 1)}
          >
            Tentar de novo
          </Botao>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="relative aspect-square max-h-[55dvh] w-full overflow-hidden rounded-cartao bg-fundo-recuo">
        <video
          ref={video}
          muted
          playsInline
          aria-label="Imagem da câmera"
          className="size-full object-cover"
        />
        {situacao === "lendo" ? (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-[18%] rounded-cartao border-4 border-painel outline-2 outline-texto"
          />
        ) : (
          <output className="absolute inset-0 flex items-center justify-center text-corpo">
            Abrindo a câmera
          </output>
        )}
      </div>
      <output className="block text-corpo">
        {demorou
          ? "Chegue mais perto, ou digite o código que está escrito."
          : "Aponte para a etiqueta do equipamento."}
      </output>
      <Botao variante="secundario" tamanho="grande" onClick={aoDigitar}>
        Digitar o código
      </Botao>
      {temLanterna && (
        <Botao
          variante="secundario"
          tamanho="grande"
          aria-pressed={lanterna}
          onClick={async () => {
            try {
              await trilha.current?.applyConstraints({
                advanced: [{ torch: !lanterna } as MediaTrackConstraintSet],
              });
              setLanterna(!lanterna);
            } catch {
              setTemLanterna(false);
            }
          }}
        >
          {lanterna ? "Desligar a lanterna" : "Ligar a lanterna"}
        </Botao>
      )}
    </div>
  );
}
