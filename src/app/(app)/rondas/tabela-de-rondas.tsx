"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SituacaoDaRonda } from "@/modulos/rondas/regras";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { TABELA, TH, TR } from "@/ui/bloco";
import { EtiquetaDaRonda } from "./textos";

// A TABELA DA ABA RONDAS, no computador (de 768 de tela para cima; abaixo
// disso a aba mostra os cartões de sempre). Uma linha por ronda do mês. A
// linha inteira abre a ronda; o link de verdade é o verbo da última coluna
// ("Começar ronda", "Continuar ronda", "Ver ronda"), o mesmo do cartão.

export type LinhaDeRonda = {
  id: string;
  href: string;
  nome: string;
  unidade: string;
  /** "31/12". */
  fazerAte: string;
  resolvidos: number;
  total: number;
  situacao: SituacaoDaRonda;
  dias: number;
  /** "Térreo e 1º andar", ou vazio. */
  seus: string;
  verbo: string;
};

// As células de texto quebram a linha em vez de cortar: nome de unidade e de
// pavimento é o que a pessoa escreveu. Não partem do `TD` do molde, que fixa
// a altura e proíbe a quebra.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

// Unidade só é coluna com a lista de 1024 para cima, e "Seus pavimentos" de
// 1280 para cima (o menu lateral toma um pedaço da tela). Sem as colunas, o
// que elas mostram desce para a segunda linha do tipo: a tabela nunca rola de
// lado, e o tipo fica com a largura que precisa. Na lista estreita o verbo
// da última coluna também sai da vista (fica só a seta; quem ouve o lê).
const DE_1024 = "hidden @5xl/rondas:table-cell";
const DE_1280 = "hidden @7xl/rondas:table-cell";

export function TabelaDeRondas({ linhas }: { linhas: LinhaDeRonda[] }) {
  const router = useRouter();
  const temSeus = linhas.some((l) => l.seus);
  return (
    <div
      data-rondas
      className="@container/rondas overflow-hidden rounded-cartao border border-borda bg-tela"
    >
      <table className={TABELA}>
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Tipo
            </th>
            <th scope="col" className={`${TH} ${DE_1024} w-40`}>
              Unidade
            </th>
            <th scope="col" className={`${TH} w-24`}>
              Fazer até
            </th>
            <th scope="col" className={`${TH} w-36`}>
              Progresso
            </th>
            <th scope="col" className={`${TH} w-48`}>
              Situação
            </th>
            {temSeus && (
              <th scope="col" className={`${TH} ${DE_1280} w-44`}>
                Seus pavimentos
              </th>
            )}
            {/* 176: "Continuar ronda" na letra de 16, a seta e o recuo da
                célula. Com 160 o texto saía 12 px da caixa do link. */}
            <th scope="col" className={`${TH} w-12 @5xl/rondas:w-44`}>
              <span className="sr-only">Abrir</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr
              key={l.id}
              className={`${TR} cursor-pointer`}
              onClick={(e) => {
                // O clique no próprio link já navega (e Ctrl abre outra aba).
                if ((e.target as HTMLElement).closest("a")) return;
                router.push(l.href);
              }}
            >
              <td className={CELULA}>
                <span className="block font-medium">{l.nome}</span>
                <span className="block text-apoio @5xl/rondas:hidden">
                  {l.unidade}
                </span>
                {l.seus && (
                  <span className="block text-apoio @7xl/rondas:hidden">
                    Seus: {l.seus}
                  </span>
                )}
              </td>
              <td className={`${CELULA} ${DE_1024}`}>{l.unidade}</td>
              <td className={`${CELULA} tabular-nums`}>{l.fazerAte}</td>
              <td className={CELULA}>
                <span className="flex items-center gap-2">
                  <BarraDeProgresso
                    feito={l.resolvidos}
                    total={l.total}
                    rotulo={`Ronda de ${l.nome.toLocaleLowerCase("pt-BR")}`}
                  />
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-apoio">
                    {l.resolvidos} de {l.total}
                  </span>
                </span>
              </td>
              <td className={CELULA}>
                <EtiquetaDaRonda
                  situacao={l.situacao}
                  dias={l.dias}
                  faltam={l.total - l.resolvidos}
                />
              </td>
              {temSeus && <td className={`${CELULA} ${DE_1280}`}>{l.seus}</td>}
              <td className={`${CELULA} @max-5xl/rondas:px-2`}>
                <Link
                  href={l.href}
                  aria-label={`${l.verbo}: ${l.nome}, ${l.unidade}`}
                  className="flex min-h-pequeno items-center justify-end gap-1 font-medium text-elo"
                >
                  <span className="whitespace-nowrap @max-5xl/rondas:sr-only">
                    {l.verbo}
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
