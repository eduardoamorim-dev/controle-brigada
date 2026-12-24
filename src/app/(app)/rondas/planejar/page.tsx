import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { programacoes } from "@/modulos/rondas/consulta";
import { hojeDasRondas } from "@/modulos/rondas/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FormularioDeRonda } from "./formulario";
import { lugaresParaPlanejar } from "./lugares";

export const metadata: Metadata = { title: "Planejar rondas" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  if (!pode(ator, "rondas.planejar")) return <SemAcesso />;
  const [unidades, programadas] = await Promise.all([
    lugaresParaPlanejar(ator),
    programacoes(ator),
  ]);
  if (unidades.length === 0) return <SemAcesso />;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Planejar rondas"
        texto="Escolha o que inspecionar. A ronda de cada mês é criada sozinha."
        voltar={{ href: "/rondas", rotulo: "Rondas" }}
      />
      <LimparAoSair>
        <FormularioDeRonda
          unidades={unidades}
          programados={programadas.map((p) => `${p.unidadeId}:${p.tipo}`)}
          hoje={hojeDasRondas()}
        />
      </LimparAoSair>
    </>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
