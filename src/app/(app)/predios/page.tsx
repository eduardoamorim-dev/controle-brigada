import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { edificacoesParaEquipamentos } from "@/modulos/equipamentos/consulta";
import {
  estruturaDaEmpresa,
  pessoasSoAqui,
} from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { porPredio } from "@/modulos/painel/inicio";
import { podeAbrirPredios } from "@/modulos/predios/abas";
import { lerEstadoDePredios } from "@/modulos/predios/endereco";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { ListaDePredios } from "./lista-de-predios";

export const metadata: Metadata = { title: "Prédios" };

type Props = PageProps<"/predios">;

async function Conteudo({ searchParams }: Props) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md): a empresa e quem pede
  // saem dela, nunca do endereço.
  const { ator } = await exigirContexto();
  // Ver os prédios não tem permissão própria: basta um cargo, como na tela
  // antiga da Estrutura.
  if (!podeAbrirPredios(ator)) return <SemAcesso />;

  const estado = lerEstadoDePredios(await searchParams);
  // As abas Documentos e Processos ainda são a tela de Regularização, que
  // continua no endereço dela até a segunda parte desta tela chegar.
  if (estado.aba !== "predios") {
    redirect(
      estado.edificacaoId
        ? `/regularizacao?edificacaoId=${estado.edificacaoId}`
        : "/regularizacao",
    );
  }

  const edita = pode(ator, "empresa.estrutura");
  const daEmpresa = pode(ator, "empresa.estrutura", {});
  const [todas, resumos, soAqui, comEquipamentos] = await Promise.all([
    estruturaDaEmpresa(ator, { arquivados: edita }),
    // AVCB e prazos, só dos prédios em que a pessoa vê cada assunto.
    porPredio(ator),
    edita ? pessoasSoAqui(ator) : {},
    edificacoesParaEquipamentos(ator, "ver"),
  ]);
  const resumoDe = new Map(resumos.map((p) => [p.id, p]));
  // Os locais ficam no servidor: a lista só conta quantos são, e os totais já
  // dizem. O que a pessoa não vê chega como nulo, e a tela mostra um traço.
  const unidades = todas.map((u) => ({
    ...u,
    edificacoes: u.edificacoes.map((e) => ({
      ...e,
      locais: [],
      regularizacao: resumoDe.get(e.id)?.regularizacao ?? null,
      equipamentos: resumoDe.get(e.id)?.equipamentos ?? null,
    })),
  }));
  const podeCriar = unidades.some((u) => !u.arquivado && u.podeEditar);

  return (
    <LimparAoSair>
      <ListaDePredios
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
        // A janela do endereço só abre para quem pode usá-la; a aba dos
        // arquivados, só para quem mexe na estrutura.
        estado={{
          ...estado,
          arquivados: estado.arquivados && edita,
          adicionar:
            estado.adicionar === "unidade"
              ? daEmpresa
                ? "unidade"
                : null
              : estado.adicionar && podeCriar
                ? "edificacao"
                : null,
        }}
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
