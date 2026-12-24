import type { Metadata } from "next";
import { Suspense } from "react";
import {
  ACOES,
  AREAS,
  areasDe,
  type FiltrosDeAuditoria,
  PERIODOS,
  podeExportarAuditoria,
  podeVerAuditoria,
} from "@/modulos/auditoria/catalogo";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { ehData, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../../sem-acesso";
import { Auditoria } from "./auditoria";

export const metadata: Metadata = { title: "Auditoria" };

type Busca = PageProps<"/empresa/auditoria">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  if (!podeVerAuditoria(ator)) return <SemAcesso />;
  const endereco = await busca;
  const um = (nome: string) => {
    const v = endereco[nome];
    return typeof v === "string" && v ? v : undefined;
  };

  // O que o endereço traz de errado volta ao inicial, sem erro na tela.
  const filtros: FiltrosDeAuditoria = {};
  const periodo = PERIODOS.find((p) => p === um("periodo"));
  if (periodo === "datas") {
    const data = (v?: string) => (v && ehData(v) ? v : undefined);
    const de = data(um("de"));
    const ate = data(um("ate"));
    if ((de || ate) && !(de && de > (ate ?? hojeEmBrasilia()))) {
      Object.assign(filtros, { periodo, de, ate });
    }
  } else if (periodo && periodo !== "30") filtros.periodo = periodo;
  const area = areasDe(ator).visiveis.find((a) => a === um("area"));
  if (area) {
    filtros.area = area;
    filtros.acao = Object.values(ACOES).find(
      (a) => a.area === area && a.filtro === um("acao"),
    )?.filtro;
  }
  // Sem ver os nomes, o filtro Pessoa nem existe (o servidor recusaria).
  const pessoa = um("pessoa");
  if (pessoa && pode(ator, "brigada.ver", {})) filtros.pessoa = pessoa;

  const dados = await listarAuditoria(ator, filtros);
  if (
    filtros.pessoa &&
    filtros.pessoa !== "sistema" &&
    !dados.pessoas?.some((p) => p.id === filtros.pessoa)
  ) {
    delete filtros.pessoa;
  }

  const acoes = filtros.area
    ? [
        ...new Set(
          Object.values(ACOES)
            .filter((a) => a.area === filtros.area)
            .map((a) => a.filtro),
        ),
      ]
    : [];

  return (
    <EntradaSuave>
      <Auditoria
        inicial={dados}
        filtros={filtros}
        acoes={acoes}
        hoje={hojeEmBrasilia()}
        nomeDaArea={filtros.area ? AREAS[area ?? "auditoria"].nome : undefined}
        podeExportar={podeExportarAuditoria(ator)}
        abre={{
          equipamento: pode(ator, "equipamentos.ver"),
          inspecao: pode(ator, "rondas.ver"),
          ronda: pode(ator, "rondas.ver"),
          programacao: pode(ator, "rondas.ver"),
          checklist: pode(ator, "rondas.ver"),
          nc: pode(ator, "nao_conformidades.ver"),
          pessoas: pode(ator, "brigada.ver"),
          unidade: pode(ator, "empresa.estrutura"),
          edificacao: pode(ator, "empresa.estrutura"),
          cargo: pode(ator, "empresa.cargos", {}),
        }}
      />
    </EntradaSuave>
  );
}

function Esperando() {
  return (
    <div className="animate-pulse" aria-hidden="true">
      <CabecalhoEsperando />
      <div className="mt-secao grid gap-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-24 rounded-cartao bg-linha/60 md:h-20" />
        ))}
      </div>
    </div>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/empresa/auditoria">) {
  return (
    <Suspense fallback={<Esperando />}>
      <LimparAoSair>
        <Conteudo busca={searchParams} />
      </LimparAoSair>
    </Suspense>
  );
}
