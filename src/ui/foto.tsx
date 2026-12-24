"use client";

import {
  Camera,
  CircleAlert,
  CircleCheck,
  Images,
  LoaderCircle,
  RotateCw,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { AvisoDeErro } from "./aviso";
import { Botao } from "./botao";

export type FotoNaTela = {
  chave: string;
  url: string;
  situacao: "enviando" | "enviada" | "falhou";
  erro?: string;
};

/** A imagem de uma foto, com o que dizer quando ela não abre. */
export function ImagemDaFoto({
  url,
  descricao,
  miniatura = false,
}: {
  url: string;
  descricao: string;
  miniatura?: boolean;
}) {
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const forma = miniatura ? "size-16 shrink-0" : "aspect-[4/3] w-full";
  if (falhou) {
    return (
      <div
        className={`${forma} flex flex-col items-center justify-center gap-2 rounded-controle bg-fundo-recuo text-center`}
      >
        {miniatura ? (
          <>
            <CircleAlert className="size-6 text-critico" aria-hidden="true" />
            <span className="sr-only">Não foi possível abrir a foto.</span>
          </>
        ) : (
          <>
            <p className="px-3 text-corpo">Não foi possível abrir a foto.</p>
            <Botao
              variante="secundario"
              onClick={() => {
                setFalhou(false);
                setVez((v) => v + 1);
              }}
            >
              Tentar de novo
            </Botao>
          </>
        )}
      </div>
    );
  }
  return (
    // A foto é privada e não passa pelo otimizador do Next.
    // biome-ignore lint/performance/noImgElement: ver acima
    <img
      key={vez}
      src={url}
      alt={descricao}
      onError={() => setFalhou(true)}
      className={`${forma} rounded-controle bg-fundo-recuo object-contain`}
    />
  );
}

/** Botão que abre a câmera ou a galeria do aparelho. */
export function EscolherFoto({
  rotulo,
  daGaleria = false,
  variante = daGaleria ? "secundario" : "primario",
  ocupado = false,
  aoEscolher,
}: {
  rotulo: string;
  daGaleria?: boolean;
  variante?: "primario" | "secundario";
  ocupado?: boolean;
  aoEscolher: (arquivo: File, daGaleria: boolean) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const Icone = daGaleria ? Images : Camera;
  return (
    <>
      <Botao
        variante={variante}
        tamanho="grande"
        carregando={ocupado}
        onClick={() => entrada.current?.click()}
      >
        {!ocupado && <Icone className="size-5 shrink-0" aria-hidden="true" />}
        {rotulo}
      </Botao>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        // Sem `capture`, o aparelho oferece a galeria.
        capture={daGaleria ? undefined : "environment"}
        hidden
        data-foto={daGaleria ? "galeria" : "camera"}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          // O mesmo arquivo pode ser escolhido de novo depois de removido.
          e.target.value = "";
          if (arquivo) aoEscolher(arquivo, daGaleria);
        }}
      />
    </>
  );
}

/** As fotos já escolhidas, cada uma com a situação do envio. */
export function ListaDeFotos({
  fotos,
  descricao,
  aoRemover,
  aoTentar,
}: {
  fotos: FotoNaTela[];
  descricao: string;
  aoRemover: (chave: string) => void;
  aoTentar: (chave: string) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-4">
      {fotos.map((f, i) => (
        <li key={f.chave} className="grid grid-cols-1 gap-2">
          <ImagemDaFoto
            url={f.url}
            descricao={
              fotos.length > 1 ? `${descricao}, foto ${i + 1}` : descricao
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <output className="flex min-w-0 items-center gap-2 text-corpo">
              {f.situacao === "enviando" && (
                <>
                  <LoaderCircle
                    className="size-5 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                  Enviando
                </>
              )}
              {f.situacao === "enviada" && (
                <>
                  <CircleCheck
                    className="size-5 shrink-0 text-ok"
                    aria-hidden="true"
                  />
                  Foto enviada
                </>
              )}
            </output>
            <Botao variante="discreto" onClick={() => aoRemover(f.chave)}>
              <Trash2 className="size-5 shrink-0" aria-hidden="true" />
              Remover
            </Botao>
          </div>
          {f.situacao === "falhou" && (
            <>
              <AvisoDeErro
                mensagem={`A foto não foi enviada.${f.erro ? ` ${f.erro}` : ""}`}
              />
              <Botao variante="secundario" onClick={() => aoTentar(f.chave)}>
                <RotateCw className="size-5 shrink-0" aria-hidden="true" />
                Tentar de novo
              </Botao>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
