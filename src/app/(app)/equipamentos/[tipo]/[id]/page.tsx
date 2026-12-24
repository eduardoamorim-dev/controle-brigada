import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  fichaDoEquipamento,
  historicoDoEquipamento,
  ultimaEmpresa,
} from "@/modulos/equipamentos/consulta";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { tipoDoEndereco } from "../../tipos";
import { Ficha } from "./ficha";

export const metadata: Metadata = { title: "Equipamento" };

type Parametros = PageProps<"/equipamentos/[tipo]/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { tipo, id } = await parametros;
  if (!pode(ator, "equipamentos.ver")) return <SemAcesso />;
  const qual = tipoDoEndereco(tipo);
  if (!qual) notFound();
  const hoje = hojeEmBrasilia();
  const ficha = await fichaDoEquipamento(ator, id, hoje);
  if (!ficha || ficha.tipo !== qual) notFound();
  const [historico, empresa, edificacoes] = await Promise.all([
    historicoDoEquipamento(ator, id),
    ultimaEmpresa(ator),
    // Para mover, ou para voltar ao uso em outro lugar.
    edificacoesParaEquipamentos(
      ator,
      ficha.situacao === "retirado" ? "excluir" : "editar",
    ),
  ]);

  return (
    <LimparAoSair key={id}>
      <Ficha
        ficha={ficha}
        historico={historico ?? { eventos: [], temMais: false }}
        hoje={hoje}
        empresaAnterior={empresa ?? ""}
        edificacoes={edificacoes}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
}: PageProps<"/equipamentos/[tipo]/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
