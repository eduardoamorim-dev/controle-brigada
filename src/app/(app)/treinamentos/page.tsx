import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  listarTreinamentos,
  tiposDeTreinamento,
} from "@/modulos/treinamentos/consulta";
import {
  enderecoDeTreinamentos,
  lerEstadoDeTreinamentos,
} from "@/modulos/treinamentos/endereco";
import { TREINAMENTOS_POR_PAGINA } from "@/modulos/treinamentos/regras";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../loading";
import { FiltrosNoEndereco } from "../rondas/filtros";
import { AbaDeVencimentos } from "./aba-vencimentos";
import { TelaDeTreinamentos } from "./tela";
import { SITUACAO_NA_TELA } from "./textos";
import { Turmas } from "./turmas";

export const metadata: Metadata = { title: "Treinamentos" };

type Busca = PageProps<"/treinamentos">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // Sem permissão também entra: cada um vê os próprios treinamentos.
  const { ator } = await exigirContexto();
  const estado = lerEstadoDeTreinamentos(await busca);
  const podeCriar = pode(ator, "brigada.treinamentos");
  // Os tipos são da empresa inteira.
  const editaTipos = pode(ator, "brigada.treinamentos", {});

  // Cada aba lê só o que mostra.
  if (estado.aba === "vencimentos") {
    return (
      <LimparAoSair>
        <TelaDeTreinamentos
          estado={estado}
          podeCriar={podeCriar}
          editaTipos={editaTipos}
          tiposParaEditar={null}
        >
          <AbaDeVencimentos lugar={estado.lugar ?? ""} />
        </TelaDeTreinamentos>
      </LimparAoSair>
    );
  }

  const [{ itens, total, temMais, vejoOutros }, tipos] = await Promise.all([
    listarTreinamentos(ator, {
      tipoId: estado.tipo ?? undefined,
      situacao: estado.situacao ?? undefined,
      meus: estado.meus,
      pagina: estado.pagina,
    }),
    tiposDeTreinamento(ator),
  ]);
  const daPagina = (pagina: number) =>
    enderecoDeTreinamentos({ ...estado, pagina, tipos: false });
  // Além do fim (link antigo, turma que mudou): vai para a última que existe.
  if (total > 0 && itens.length === 0) {
    redirect(daPagina(Math.ceil(total / TREINAMENTOS_POR_PAGINA) - 1));
  }
  const filtrando = Boolean(estado.tipo || estado.situacao || estado.meus);

  return (
    <LimparAoSair>
      <TelaDeTreinamentos
        estado={estado}
        podeCriar={podeCriar}
        editaTipos={editaTipos}
        tiposParaEditar={editaTipos ? tipos : null}
      >
        <FiltrosNoEndereco
          largura="md:max-w-[52rem]"
          filtros={[
            {
              nome: "tipo",
              rotulo: "Tipo",
              valor: estado.tipo ?? "",
              opcoes: [
                { valor: "", rotulo: "Todos" },
                ...tipos.map((t) => ({ valor: t.id, rotulo: t.nome })),
              ],
            },
            {
              nome: "situacao",
              rotulo: "Situação",
              valor: estado.situacao ?? "",
              opcoes: [
                { valor: "", rotulo: "Todas" },
                ...Object.entries(SITUACAO_NA_TELA).map(([valor, rotulo]) => ({
                  valor,
                  rotulo,
                })),
              ],
            },
            ...(vejoOutros
              ? [
                  {
                    nome: "meus",
                    rotulo: "Mostrar",
                    valor: estado.meus ? "1" : "",
                    opcoes: [
                      { valor: "", rotulo: "Todos que posso ver" },
                      { valor: "1", rotulo: "Só os meus" },
                    ],
                  },
                ]
              : []),
          ]}
        />
        <Turmas
          itens={itens}
          total={total}
          pagina={estado.pagina}
          anterior={estado.pagina > 0 ? daPagina(estado.pagina - 1) : null}
          proxima={temMais ? daPagina(estado.pagina + 1) : null}
          filtrando={filtrando}
          podeCriar={podeCriar}
        />
      </TelaDeTreinamentos>
    </LimparAoSair>
  );
}

export default function Pagina({ searchParams }: PageProps<"/treinamentos">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
