import type { Metadata } from "next";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  listarDocumentos,
  listarProcessos,
  temRegularizacao,
} from "@/modulos/regularizacao/consulta";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { Documentos } from "./documentos";

export const metadata: Metadata = { title: "Regularização" };

type Busca = PageProps<"/regularizacao">["searchParams"];

const um = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : "";

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  // Ver ou cuidar, em algum lugar; a consulta corta pelos prédios da pessoa.
  if (!temRegularizacao(ator)) return <SemAcesso />;
  const b = await busca;
  const filtros = {
    edificacaoId: um(b.edificacaoId),
    tipo: um(b.tipo),
    situacao: um(b.situacao),
  };
  const hoje = hojeEmBrasilia();
  // Os processos seguem o filtro do prédio; os arquivados entram junto com
  // "Todos, com os antigos".
  const doProcesso = {
    edificacaoId: filtros.edificacaoId,
    situacao: filtros.situacao === "todos" ? "todos" : undefined,
  };
  const [lista, processos] = await Promise.all([
    listarDocumentos(ator, filtros, hoje),
    listarProcessos(ator, doProcesso),
  ]);
  return (
    <EntradaSuave>
      <LimparAoSair>
        <Documentos
          {...lista}
          processos={{ ...processos, filtros: doProcesso }}
          filtros={filtros}
          hoje={hoje}
        />
      </LimparAoSair>
    </EntradaSuave>
  );
}

export default function Pagina({ searchParams }: PageProps<"/regularizacao">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
