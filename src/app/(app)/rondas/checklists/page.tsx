import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DO_TIPO } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { listarChecklists } from "@/modulos/rondas/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { apelidoDe } from "./nomes";

export const metadata: Metadata = { title: "Checklists" };

const dia = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

async function Conteudo() {
  const { ator } = await exigirContexto();
  const cartoes = await listarChecklists(ator);
  if (!cartoes) return <SemAcesso />;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Checklists"
        texto="As perguntas feitas em cada inspeção."
        voltar={{ href: "/rondas", rotulo: "Rondas" }}
      />
      <ul className="mt-secao grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-grade">
        {cartoes.map((c) => (
          <li
            key={c.tipo}
            className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
          >
            <div className="flex-1">
              <h2 className="text-subtitulo">{DO_TIPO[c.tipo].nome}</h2>
              <p className="text-corpo">
                {c.itens} {c.itens === 1 ? "item" : "itens"}, {c.criticos}{" "}
                {c.criticos === 1 ? "crítico" : "críticos"}
              </p>
              <p className="text-corpo text-texto-suave">
                {c.padrao
                  ? "Padrão"
                  : [
                      "Mudado",
                      c.publicadoPor && `por ${c.publicadoPor}`,
                      c.publicadoEm && `em ${dia.format(c.publicadoEm)}`,
                    ]
                      .filter(Boolean)
                      .join(" ")}
              </p>
            </div>
            <Link
              href={`/rondas/checklists/${apelidoDe(c.tipo)}`}
              aria-label={`Ver checklist de ${DO_TIPO[c.tipo].nome}`}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Ver checklist
            </Link>
          </li>
        ))}
      </ul>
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
