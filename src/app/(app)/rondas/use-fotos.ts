"use client";

import { useRef, useState } from "react";
import { enviarFoto } from "@/modulos/rondas/acoes";
import { BYTES_DA_FOTO } from "@/modulos/rondas/regras";
import type { FotoNaTela } from "@/ui/foto";
import { FotoRecusada, reduzirFoto } from "@/ui/reduzir-foto";
import { semCair } from "../../(acesso)/sem-rede";
import type { FotoGuardada } from "./rascunho";

export type Foto = FotoNaTela & {
  /** A que se liga: o item do checklist, ou o motivo. */
  grupo: string;
  id?: string;
  daGaleria: boolean;
  blob?: Blob;
};

export const urlDaFoto = (id: string) => `/rondas/fotos/${id}`;

/**
 * As fotos de uma tela: reduz, envia e acompanha cada uma. Ficam aqui, e não
 * no passo que as mostra, para o envio continuar depois de "Continuar".
 */
export function useFotos(equipamentoId: string) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [recusa, setRecusa] = useState<{ grupo: string; mensagem: string }>();
  const [preparando, setPreparando] = useState<string>();
  const vez = useRef(0);
  // Quantas estão sendo reduzidas no aparelho: ainda não estão na lista, e
  // quem salva precisa esperar por todas.
  const [emPreparo, setEmPreparo] = useState(0);

  const mudar = (chave: string, mais: Partial<Foto>) =>
    setFotos((todas) =>
      todas.map((f) => (f.chave === chave ? { ...f, ...mais } : f)),
    );

  const enviar = async (chave: string, blob: Blob, daGaleria: boolean) => {
    mudar(chave, { situacao: "enviando", erro: undefined });
    const formulario = new FormData();
    formulario.set("equipamentoId", equipamentoId);
    formulario.set("foto", new File([blob], "foto.jpg", { type: blob.type }));
    formulario.set("daGaleria", daGaleria ? "sim" : "nao");
    const resposta = await semCair(() => enviarFoto(formulario));
    const id = "feito" in resposta ? resposta.feito?.id : undefined;
    if (id) mudar(chave, { situacao: "enviada", id });
    else {
      mudar(chave, {
        situacao: "falhou",
        erro: resposta.erro ?? Object.values(resposta.campos ?? {})[0],
      });
    }
  };

  return {
    fotos,
    recusa,
    preparando,
    preparandoAlguma: emPreparo > 0,
    limparRecusa: () => setRecusa(undefined),
    async adicionar(grupo: string, arquivo: File, daGaleria: boolean) {
      setRecusa(undefined);
      setPreparando(grupo);
      setEmPreparo((n) => n + 1);
      try {
        const blob = await reduzirFoto(arquivo, BYTES_DA_FOTO);
        vez.current += 1;
        const chave = `foto-${Date.now()}-${vez.current}`;
        setFotos((todas) => [
          ...todas,
          {
            chave,
            grupo,
            daGaleria,
            blob,
            url: URL.createObjectURL(blob),
            situacao: "enviando",
          },
        ]);
        void enviar(chave, blob, daGaleria);
      } catch (erro) {
        if (!(erro instanceof FotoRecusada)) throw erro;
        setRecusa({ grupo, mensagem: erro.message });
      } finally {
        setEmPreparo((n) => n - 1);
        setPreparando(undefined);
      }
    },
    tentar(chave: string) {
      const foto = fotos.find((f) => f.chave === chave);
      if (foto?.blob) void enviar(chave, foto.blob, foto.daGaleria);
    },
    remover(chave: string) {
      const foto = fotos.find((f) => f.chave === chave);
      if (foto?.blob) URL.revokeObjectURL(foto.url);
      setFotos((todas) => todas.filter((f) => f.chave !== chave));
    },
    /** As do rascunho, que já estão no servidor. */
    restaurar(guardadas: FotoGuardada[]) {
      setFotos(
        guardadas.map((f) => ({
          chave: f.id,
          grupo: f.itemId,
          id: f.id,
          daGaleria: f.daGaleria,
          url: urlDaFoto(f.id),
          situacao: "enviada",
        })),
      );
    },
  };
}
