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
  // Só o que a pessoa alcança; o servidor corta as linhas de novo.
  const edificacoes = (await estruturaDaEmpresa(ator)).flatMap((u) =>
    u.edificacoes.map((e) => ({
      id: e.id,
      nome: e.nome,
      unidadeId: u.id,
      unidade: u.nome,
    })),
  );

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
