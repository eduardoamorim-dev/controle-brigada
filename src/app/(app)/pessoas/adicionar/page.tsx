import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoDePessoas } from "@/modulos/organizacoes/endereco-de-pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import Carregando from "../../loading";
import { protegido } from "../../protegido";

export const metadata: Metadata = { title: "Adicionar pessoa" };

// Adicionar pessoa virou janela por cima da lista. O endereço antigo continua
// valendo: leva à lista com a janela aberta. A recusa é a mesma de antes:
// basta poder convidar ou cadastrar; sem nenhuma das duas, a de cadastrar.
async function Conteudo() {
  const { ator } = await exigirContexto();
  if (!pode(ator, "empresa.convidar", {})) {
    exigir(ator, "brigada.cadastrar", {});
  }
  redirect(enderecoDePessoas({ adicionar: "uma" }));
  return null;
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
