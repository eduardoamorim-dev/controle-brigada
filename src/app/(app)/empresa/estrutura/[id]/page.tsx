import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { edificacoesParaEquipamentos } from "@/modulos/equipamentos/consulta";
import { arvoreDaEdificacao } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { Edificacao } from "./edificacao";

export const metadata: Metadata = { title: "Edificação" };

type Parametros = PageProps<"/empresa/estrutura/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  // O arquivado só volta para quem mexe no prédio: o servidor filtra.
  const achada = await arvoreDaEdificacao(ator, id, { arquivados: true });
  if (!achada) notFound();

  return (
    <LimparAoSair key={id}>
      <Edificacao
        unidade={{
          nome: achada.unidade.nome,
          arquivada: achada.unidade.arquivado,
        }}
        edificacao={achada.edificacao}
        daEmpresa={pode(ator, "empresa.estrutura", {})}
        veEquipamentos={(await edificacoesParaEquipamentos(ator, "ver")).some(
          (e) => e.id === achada.edificacao.id,
        )}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/empresa/estrutura/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
