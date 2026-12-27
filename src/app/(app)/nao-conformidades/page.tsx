import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  fichaDaNaoConformidade,
  listarNaoConformidades,
  POR_PAGINA,
} from "@/modulos/rondas/consulta";
import {
  enderecoDeNc,
  enderecoDeNcSemCpf,
  lerEstadoDeNc,
} from "@/modulos/rondas/endereco-de-nc";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import { ListaDeNc } from "./lista-de-nc";
import { fichaParaATela, listaParaATela } from "./para-a-tela";

export const metadata: Metadata = { title: "Não-conformidades" };

type Busca = PageProps<"/nao-conformidades">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md): a empresa e quem pede
  // saem dela, nunca do endereço.
  const { ator } = await exigirContexto();
  if (!pode(ator, "nao_conformidades.ver")) return <SemAcesso />;

  // Do endereço sai só o que a lista conhece; a consulta corta de novo pelo
  // alcance da pessoa.
  const parametros = await busca;
  // CPF não fica no endereço (CLAUDE.md): quem chega com um na busca (link
  // colado, histórico) é desviado para o endereço limpo, antes de qualquer
  // leitura do banco.
  const semCpf = enderecoDeNcSemCpf(parametros);
  if (semCpf) redirect(semCpf);
  const estado = lerEstadoDeNc(parametros);
  const filtros = {
    gravidade: estado.gravidade ?? undefined,
    tipo: estado.tipo ?? undefined,
    unidadeId: estado.unidadeId ?? undefined,
    edificacaoId: estado.edificacaoId ?? undefined,
    responsavelId: estado.responsavelId ?? undefined,
    minhas: estado.minhas,
    vencidas: estado.vencidas,
    semResponsavel: estado.semResponsavel,
    busca: estado.busca || undefined,
  };
  // Uma leitura só: a lista já traz o número de cada aba (com os filtros e
  // sem o corte da situação) e quem vê nomes.
  const [resultado, aberta] = await Promise.all([
    listarNaoConformidades(ator, {
      ...filtros,
      situacao: estado.situacao ?? undefined,
      pagina: estado.pagina,
    }),
    // A não-conformidade aberta na janela: o id já passou pela conferência, e
    // a leitura devolve null fora do alcance de quem pede.
    estado.item ? fichaDaNaoConformidade(ator, estado.item) : null,
  ]);

  // Página além do fim (a lista encolheu, ou o endereço é velho): vai para a
  // última que existe, com os mesmos filtros.
  if (estado.pagina > 0 && resultado.itens.length === 0) {
    redirect(
      enderecoDeNc({
        ...estado,
        pagina: Math.max(0, Math.ceil(resultado.total / POR_PAGINA) - 1),
      }),
    );
  }

  return (
    <LimparAoSair>
      <ListaDeNc
        estado={estado}
        // Só o que a tela usa sai do servidor (ver `para-a-tela.ts`).
        resultado={listaParaATela(resultado)}
        porPagina={POR_PAGINA}
        aberta={aberta && fichaParaATela(aberta)}
        hoje={hojeEmBrasilia()}
      />
    </LimparAoSair>
  );
}

function Esperando() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando />
      <div className="mt-4 grid animate-pulse grid-cols-1 gap-4">
        <div className="h-9 w-96 max-w-full rounded-controle bg-recuado" />
        <div className="h-comando w-64 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/nao-conformidades">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
