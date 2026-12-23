import { redirect } from "next/navigation";
import { obterSessao } from "@/modulos/identidade/sessao";

/** Quem já está logado não precisa ver as telas de entrada. */
export async function SeLogadoVaiParaOPainel() {
  const sessao = await obterSessao();
  if (sessao) redirect("/painel");
  return null;
}
