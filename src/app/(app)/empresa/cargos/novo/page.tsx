import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { TODAS_AS_PERMISSOES } from "@/modulos/organizacoes/permissoes";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { protegido } from "../../../protegido";
import { FormularioDoCargo } from "../formulario-do-cargo";

export const metadata: Metadata = { title: "Criar cargo" };

type Busca = PageProps<"/empresa/cargos/novo">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  exigir(ator, "empresa.cargos", {});
  const { de } = await busca;
  const origem = de
    ? (await listarCargos(ator)).find((c) => c.id === de && !c.master)
    : undefined;
  const minhas = TODAS_AS_PERMISSOES.filter((p) => pode(ator, p, {}));

  return (
    <LimparAoSair key={origem?.id ?? "novo"}>
      <FormularioDoCargo
        titulo="Criar cargo"
        texto={
          origem
            ? `Começamos com as permissões de "${origem.nome}". Mude o que precisar.`
            : "Dê um nome e marque o que a pessoa vai poder fazer."
        }
        nome={origem ? `${origem.nome.slice(0, 52)} (cópia)` : ""}
        descricao={origem?.descricao ?? ""}
        // Cargo novo só leva o que quem cria pode dar.
        marcadas={origem?.permissoes.filter((p) => minhas.includes(p)) ?? []}
        minhas={minhas}
      />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina({
  searchParams,
}: PageProps<"/empresa/cargos/novo">) {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoProtegido busca={searchParams} />
    </Suspense>
  );
}
