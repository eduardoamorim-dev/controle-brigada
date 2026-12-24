import type { Metadata } from "next";
import { Suspense } from "react";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { FormularioDaEdificacao } from "./formulario";

export const metadata: Metadata = { title: "Adicionar edificação" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  if (!pode(ator, "empresa.estrutura")) return <SemAcesso />;
  // Só as unidades em que dá para criar.
  const unidades = (await estruturaDaEmpresa(ator))
    .filter((u) => u.podeEditar)
    .map(({ id, nome }) => ({ id, nome }));
  if (unidades.length === 0) return <SemAcesso />;

  return (
    <LimparAoSair>
      <FormularioDaEdificacao unidades={unidades} />
    </LimparAoSair>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
