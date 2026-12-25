import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  dadosDaEmpresa,
  EMPRESA_MUDOU,
} from "@/modulos/organizacoes/dados-da-empresa";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FormularioDaEmpresa } from "./formulario";

export const metadata: Metadata = { title: "Dados da empresa" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  // Só na empresa inteira: é a mesma conferência de quem grava.
  if (!pode(ator, "empresa.dados", {})) return <SemAcesso />;
  const dados = await dadosDaEmpresa(ator);
  return (
    <EntradaSuave>
      <CabecalhoDaPagina titulo="Dados da empresa" />
      <LimparAoSair>
        {/* A frase é do servidor: a tela reconhece por ela a recusa que pede
            releitura, sem copiar o texto. */}
        <FormularioDaEmpresa dados={dados} recusaDeMudanca={EMPRESA_MUDOU} />
      </LimparAoSair>
    </EntradaSuave>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
