import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { listarCargosParaDar } from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { protegido } from "../../protegido";
import { FormularioDePessoa } from "./formulario";

export const metadata: Metadata = { title: "Adicionar pessoa" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const email = pode(ator, "empresa.convidar", {});
  const cpf = pode(ator, "brigada.cadastrar", {});
  // Basta uma das duas. Sem nenhuma, a recusa é a de cadastrar.
  if (!email) exigir(ator, "brigada.cadastrar", {});
  const cargos = (await listarCargosParaDar(ator)).map((c) => ({
    id: c.id,
    nome: c.nome,
    posso: c.posso,
  }));

  return (
    <LimparAoSair>
      <FormularioDePessoa email={email} cpf={cpf} cargos={cargos} />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
