import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  listarEquipamentos,
  resumoPorTipo,
  ultimaEmpresa,
} from "@/modulos/equipamentos/consulta";
import { DO_TIPO, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { estruturaPronta } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { filtrosDe } from "../filtros";
import { tipoDoEndereco } from "../tipos";
import { Lista } from "./lista";

type Props = PageProps<"/equipamentos/[tipo]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tipo = tipoDoEndereco((await params).tipo);
  return { title: tipo ? DO_TIPO[tipo].nome : "Equipamentos" };
}

async function Conteudo({ params, searchParams }: Props) {
  const { ator } = await exigirContexto();
  const { tipo } = await params;
  if (!pode(ator, "equipamentos.ver")) return <SemAcesso />;
  const qual = tipoDoEndereco(tipo);
  if (!qual) notFound();
  const filtros = filtrosDe(await searchParams);
  const hoje = hojeEmBrasilia();
  const [pagina, doFiltro, doCadastro, empresa, montada, resumo] =
    await Promise.all([
      listarEquipamentos(ator, qual, filtros, { hoje }),
      edificacoesParaEquipamentos(ator, "ver"),
      edificacoesParaEquipamentos(ator, "editar"),
      ultimaEmpresa(ator),
      estruturaPronta(ator),
      // Os números do título são do tipo todo, sem os filtros.
      resumoPorTipo(ator, {}, hoje),
    ]);
  const { emUso = 0, manutencao = 0 } =
    resumo.find((r) => r.tipo === qual) ?? {};
  // Só importa para dizer se o tipo está vazio ou só tem retirados.
  const retirados =
    emUso + manutencao > 0
      ? 0
      : (
          await listarEquipamentos(
            ator,
            qual,
            { situacao: "retirado" },
            { hoje },
          )
        ).total;

  return (
    <LimparAoSair key={qual}>
      <Lista
        tipo={qual}
        filtros={filtros}
        primeira={pagina}
        quantos={{ emUso, manutencao, retirados }}
        estruturaPronta={montada}
        podeAdicionar={doCadastro.length > 0}
        podeMontar={pode(ator, "empresa.estrutura")}
        podeEtiquetar={pode(ator, "equipamentos.etiquetas")}
        doFiltro={doFiltro}
        edificacoes={doCadastro}
        hoje={hoje}
        empresaAnterior={empresa ?? ""}
      />
    </LimparAoSair>
  );
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
