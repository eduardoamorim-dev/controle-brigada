import type { Metadata } from "next";
import { Suspense } from "react";
import { edificacoesParaEquipamentos } from "@/modulos/equipamentos/consulta";
import {
  estruturaDaEmpresa,
  pessoasSoAqui,
} from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { ListaDaEstrutura } from "./lista";

export const metadata: Metadata = { title: "Estrutura" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  // Ver não tem permissão própria: basta um cargo que alcance o lugar.
  if (ator.concessoes.length === 0) return <SemAcesso />;
  const edita = pode(ator, "empresa.estrutura");
  const daEmpresa = pode(ator, "empresa.estrutura", {});
  const [todas, soAqui, comEquipamentos] = await Promise.all([
    estruturaDaEmpresa(ator, { arquivados: edita }),
    edita ? pessoasSoAqui(ator) : {},
    edificacoesParaEquipamentos(ator, "ver"),
  ]);
  // O servidor já só devolve o arquivado a quem mexe. Os locais ficam aqui:
  // a lista só conta quantos são, e os totais já dizem.
  const unidades = todas.map((u) => ({
    ...u,
    edificacoes: u.edificacoes.map((e) => ({ ...e, locais: [] })),
  }));

  return (
    <LimparAoSair>
      <ListaDaEstrutura
        unidades={unidades}
        soAqui={soAqui}
        // Criar, ordenar e arquivar unidade é de quem cuida da empresa inteira.
        daEmpresa={daEmpresa}
        // "Ver equipamentos" só onde a pessoa os vê.
        veEquipamentos={[
          ...comEquipamentos.map((e) => e.id),
          ...todas
            .filter((u) => pode(ator, "equipamentos.ver", { unidadeId: u.id }))
            .map((u) => u.id),
        ]}
      />
    </LimparAoSair>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo />
    </Suspense>
  );
}
