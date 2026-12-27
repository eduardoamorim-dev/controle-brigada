"use client";

// Relatórios no molde novo: a lista dos relatórios que a pessoa pode gerar, na
// largura toda, e o formulário de UM deles numa janela por cima.
//
// Qual relatório está aberto mora no endereço (`?relatorio=`); os filtros,
// não. O clique abre a janela na hora; o endereço acompanha.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Relatorio } from "@/modulos/relatorios/tipos";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
import { useEstreito } from "@/ui/use-estreito";
import { RELATORIO } from "./catalogo";
import { enderecoDeRelatorios } from "./endereco";
import {
  type EdificacaoDoRelatorio,
  JanelaDoRelatorio,
} from "./janela-do-relatorio";

/** A célula da tabela não quebra linha (`TD`): quem quebra é o conteúdo. */
const QUEBRA = "block whitespace-normal wrap-anywhere";

export function ListaDeRelatorios({
  quais,
  aberto,
  edificacoes,
}: {
  /** Os relatórios que a pessoa pode, na ordem do servidor. */
  quais: Relatorio[];
  /** O que o servidor leu do endereço, já conferido com a permissão. */
  aberto: Relatorio | null;
  edificacoes: EdificacaoDoRelatorio[];
}) {
  const router = useRouter();
  const estreito = useEstreito();
  const [, transicao] = useTransition();

  // A JANELA. Abre na hora do clique e empurra uma entrada no histórico;
  // fechar VOLTA a ela. Quem chegou pelo link troca a entrada.
  const [naJanela, verNaJanela] = useState(aberto);
  const [doEndereco, setDoEndereco] = useState(aberto);
  // Cada abertura monta uma janela nova: os filtros, o resultado e a folha
  // de antes não voltam.
  const [abertura, setAbertura] = useState(0);
  // O último relatório mostrado fica enquanto a janela some (160 ms).
  const [mostrado, setMostrado] = useState(aberto);
  // Para onde o foco volta ao fechar: o nome do relatório, na linha dele.
  // Fica em estado (e não em ref) porque a janela precisa recebê-lo ANTES de
  // fechar: enquanto some, ela não recebe mais nada.
  const [origem, setOrigem] = useState<HTMLElement | null>(null);
  // Quem chegou pelo link, ou pelo voltar do navegador, não clicou em linha
  // nenhuma: sem isto o foco cairia no corpo da página.
  useEffect(() => {
    if (!naJanela || origem?.dataset.relatorioLink === naJanela) return;
    setOrigem(
      document.querySelector<HTMLElement>(
        `[data-relatorio-link="${naJanela}"]`,
      ),
    );
  }, [naJanela, origem]);
  const pelaTela = useRef(false);
  if (doEndereco !== aberto) {
    setDoEndereco(aberto);
    // Voltar e avançar do navegador: a janela acompanha o endereço.
    if (aberto !== naJanela) {
      verNaJanela(aberto);
      if (aberto) {
        setMostrado(aberto);
        setAbertura((n) => n + 1);
      }
    }
  }

  const abrir = (qual: Relatorio, foco: HTMLElement | null) => {
    setOrigem(foco);
    pelaTela.current = true;
    verNaJanela(qual);
    setMostrado(qual);
    setAbertura((n) => n + 1);
    transicao(() => {
      router.push(enderecoDeRelatorios(qual), { scroll: false });
    });
  };
  const fechar = () => {
    const noEndereco = new URLSearchParams(window.location.search).get(
      "relatorio",
    );
    const voltar = pelaTela.current && noEndereco === naJanela;
    pelaTela.current = false;
    verNaJanela(null);
    if (voltar) return router.back();
    transicao(() => {
      router.replace(enderecoDeRelatorios(), { scroll: false });
    });
  };

  /** O link abre a janela; com Ctrl, Shift ou o botão do meio, a aba nova. */
  const aoClicar =
    (qual: Relatorio) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
        return;
      e.preventDefault();
      abrir(qual, e.currentTarget);
    };
  const linkDe = (qual: Relatorio, classe: string) => (
    <Link
      href={enderecoDeRelatorios(qual)}
      // Sem busca antecipada: o endereço é o da própria lista.
      prefetch={false}
      scroll={false}
      onClick={aoClicar(qual)}
      data-relatorio-link={qual}
      className={classe}
    >
      <span className="whitespace-normal wrap-anywhere">
        {RELATORIO[qual].titulo}
      </span>
    </Link>
  );
  /** "Gerar" devolve o foco ao nome do relatório, na mesma linha. */
  const gerar = (qual: Relatorio) => (
    <Botao
      variante="secundario"
      tamanho="pequeno"
      aria-label={`Gerar: ${RELATORIO[qual].titulo}`}
      onClick={(e) =>
        abrir(
          qual,
          e.currentTarget
            .closest("[data-linha]")
            ?.querySelector<HTMLElement>("[data-relatorio-link]") ?? null,
        )
      }
    >
      Gerar
    </Botao>
  );

  return (
    <>
      <CabecalhoDaPagina titulo="Relatórios" />
      <div data-relatorios className="mt-4 grid grid-cols-1 gap-4">
        <p className="text-leitura text-apoio">
          Cada relatório sai em um arquivo CSV, que abre no Excel. Fica
          registrado que você exportou.
        </p>
        <div
          data-moldura-da-lista
          className="overflow-hidden rounded-cartao border border-borda bg-tela"
        >
          {estreito ? (
            // No celular: o título, a descrição e o botão.
            <ul aria-label="Relatórios">
              {quais.map((qual) => (
                <li
                  key={qual}
                  data-linha={qual}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-borda px-4 py-3 last:border-b-0"
                >
                  {linkDe(
                    qual,
                    "flex min-h-comando items-center rounded-md font-medium",
                  )}
                  <span className="row-span-2">{gerar(qual)}</span>
                  <span className="text-apoio wrap-anywhere">
                    {RELATORIO[qual].texto}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <table className={TABELA}>
              <caption className="sr-only">Relatórios</caption>
              <thead>
                <tr>
                  <th scope="col" className={cn(TH, "w-72")}>
                    Relatório
                  </th>
                  <th scope="col" className={TH}>
                    O que traz
                  </th>
                  <th scope="col" className={cn(TH, "w-28")}>
                    <span className="sr-only">Ação</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {quais.map((qual) => (
                  <tr
                    key={qual}
                    data-linha={qual}
                    className={cn(TR, "cursor-pointer")}
                    // A linha inteira abre a janela.
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button, a"))
                        return;
                      abrir(
                        qual,
                        e.currentTarget.querySelector<HTMLElement>(
                          "[data-relatorio-link]",
                        ),
                      );
                    }}
                  >
                    <td className={cn(TD, "py-2")}>
                      {linkDe(qual, cn(QUEBRA, "rounded-md font-medium"))}
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>{RELATORIO[qual].texto}</span>
                    </td>
                    <td className={cn(TD, "py-1 text-right")}>{gerar(qual)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {mostrado && (
        <JanelaDoRelatorio
          key={abertura}
          qual={mostrado}
          aberto={naJanela !== null}
          aoFechar={fechar}
          devolverFocoA={origem}
          edificacoes={edificacoes}
        />
      )}
    </>
  );
}
