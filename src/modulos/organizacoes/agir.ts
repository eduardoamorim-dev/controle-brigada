import "server-only";
import { revalidatePath } from "next/cache";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { AcessoNegado, type Ator } from "./pode";
import { RegraDeNegocio } from "./regra";

// O que os arquivos de ações têm em comum. Fica fora deles porque num arquivo
// "use server" tudo o que se exporta vira endereço público.

export function texto(formulario: FormData, nome: string): string {
  const valor = formulario.get(nome);
  return typeof valor === "string" ? valor : "";
}

export const textos = (formulario: FormData, nome: string) =>
  formulario.getAll(nome).filter((v): v is string => typeof v === "string");

/**
 * O que revalidar: o endereço de uma tela, ou um layout (e tudo o que está
 * dentro dele). No layout vai o caminho do arquivo em `src/app`, com o grupo:
 * `{ layout: "/(app)" }`.
 */
export type Revalidar = string | { layout: string };

/** Tira a empresa da sessão e traduz a recusa esperada para a tela. */
export async function agir<Estado extends EstadoDoFormulario>(
  /** O endereço da tela que mostra o que mudou; mais de um, em lista. */
  pagina: string | readonly Revalidar[],
  operacao: (ator: Ator, ip: string) => Promise<Estado>,
  valores?: Record<string, string>,
): Promise<Estado> {
  // Fora do try: o redirect de quem não está logado funciona lançando.
  const { ator } = await exigirContexto();
  const ip = await ipDaRequisicao();
  try {
    const resposta = await operacao(ator, ip);
    for (const p of typeof pagina === "string" ? [pagina] : pagina) {
      if (typeof p === "string") revalidatePath(p);
      else revalidatePath(p.layout, "layout");
    }
    return resposta;
  } catch (erro) {
    if (erro instanceof RegraDeNegocio && erro.campo) {
      return { campos: { [erro.campo]: erro.message }, valores } as Estado;
    }
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return { erro: erro.message, valores } as Estado;
    }
    throw erro;
  }
}
