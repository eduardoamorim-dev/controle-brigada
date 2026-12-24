import type { Metadata } from "next";
import { Suspense } from "react";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { podeExportarRelatorio } from "@/modulos/relatorios/consulta";
import { RELATORIOS } from "@/modulos/relatorios/tipos";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { CartaoDoRelatorio } from "./cartao";

export const metadata: Metadata = { title: "Relatórios" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const quais = RELATORIOS.filter((q) => podeExportarRelatorio(ator, q));
  if (quais.length === 0) return <SemAcesso />;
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
      <CabecalhoDaPagina titulo="Relatórios" />
      <p className="mt-secao text-corpo text-texto-suave">
        Cada relatório sai em um arquivo CSV, que abre no Excel. Fica registrado
        que você exportou.
      </p>
      <div className="mt-6 grid grid-cols-1 gap-grade lg:grid-cols-2">
        {quais.map((qual) => (
          <CartaoDoRelatorio key={qual} qual={qual} edificacoes={edificacoes} />
        ))}
      </div>
    </LimparAoSair>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
