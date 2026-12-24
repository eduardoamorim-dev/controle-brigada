import { locaisDaEdificacao } from "@/modulos/equipamentos/acoes";
import type { CarregarLocais } from "../escolher-local";

const carregar =
  (para: "ver" | "editar" | "excluir"): CarregarLocais =>
  async (edificacaoId) => {
    const locais = await locaisDaEdificacao(edificacaoId, para);
    if (!locais) throw new Error("sem acesso");
    return locais;
  };

export const locaisParaVer = carregar("ver");
export const locaisParaEditar = carregar("editar");
export const locaisParaVoltar = carregar("excluir");
