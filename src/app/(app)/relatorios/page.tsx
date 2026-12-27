import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { podeExportarRelatorio } from "@/modulos/relatorios/consulta";
import { RELATORIOS } from "@/modulos/relatorios/tipos";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import { enderecoDeRelatorios, lerRelatorioAberto } from "./endereco";
import { ListaDeRelatorios } from "./lista-de-relatorios";

export const metadata: Metadata = { title: "Relatórios" };

type Busca = PageProps<"/relatorios">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  const quais = RELATORIOS.filter((q) => podeExportarRelatorio(ator, q));
  if (quais.length === 0) return <SemAcesso />;

  // O endereço só diz qual janela abrir. Relatório que não existe e relatório
  // que a pessoa não pode têm o MESMO destino, a lista: o endereço não conta
  // a ninguém quais relatórios há. A janela não é a guarda: cada exportação
  // confere a permissão de novo, na ação.
  const { aberto, torto } = lerRelatorioAberto(await busca);
  if (torto || (aberto && !quais.includes(aberto))) {
    redirect(enderecoDeRelatorios());
  }

  // Exportar vale na empresa inteira: quem abre a página recebe todos os
  // prédios. Os arquivados só vêm para quem pode mexer na estrutura, e vão no
  // fim: dá para pedir as inspeções antigas de um deles.
  const edificacoes = (await estruturaDaEmpresa(ator, { arquivados: true }))
    .flatMap((u) =>
      u.edificacoes.map((e) => {
        const arquivado = u.arquivado || e.arquivado;
        return {
          id: e.id,
          nome: arquivado ? `${e.nome} (arquivado)` : e.nome,
          unidadeId: u.id,
          unidade: u.arquivado ? `${u.nome} (arquivado)` : u.nome,
          arquivado,
        };
      }),
    )
    .sort((a, b) => Number(a.arquivado) - Number(b.arquivado));

  return (
    <LimparAoSair>
      <ListaDeRelatorios
        quais={quais}
        aberto={aberto}
        edificacoes={edificacoes}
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
        <div className="h-6 w-96 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina({ searchParams }: PageProps<"/relatorios">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
