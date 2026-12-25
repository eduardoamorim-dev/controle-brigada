import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { edificacoesParaEquipamentos } from "@/modulos/equipamentos/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { tipoDoEndereco } from "../tipos";
import { Importacao } from "./importacao";

export const metadata: Metadata = { title: "Importar planilha" };

type Busca = PageProps<"/equipamentos/importar">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  // A mesma permissão do cadastro, em algum lugar; o servidor confere de novo
  // no local escolhido.
  if (!pode(ator, "equipamentos.editar")) return <SemAcesso />;
  const [edificacoes, { tipo }] = await Promise.all([
    edificacoesParaEquipamentos(ator),
    busca,
  ]);
  const cabecalho = (
    <CabecalhoDaPagina
      titulo="Importar planilha"
      caminho={[{ href: "/equipamentos", rotulo: "Equipamentos" }]}
    />
  );
  if (edificacoes.length === 0) {
    return (
      <EntradaSuave>
        {cabecalho}
        <EstadoVazio
          icone={Building2}
          titulo="Ainda não há onde pôr os equipamentos"
          texto="Antes de importar, a empresa precisa ter pelo menos um prédio com um local."
        />
      </EntradaSuave>
    );
  }
  return (
    <EntradaSuave>
      {cabecalho}
      <LimparAoSair>
        <Importacao
          tipoInicial={
            (typeof tipo === "string" && tipoDoEndereco(tipo)) || "extintor"
          }
          comUnidade={new Set(edificacoes.map((e) => e.unidadeId)).size > 1}
        />
      </LimparAoSair>
    </EntradaSuave>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/equipamentos/importar">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
