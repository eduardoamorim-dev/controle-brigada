"use client";

// Relatórios no molde novo: a lista dos relatórios que a pessoa pode gerar, na
// largura toda, e o formulário de UM deles numa janela por cima.
//
// Qual relatório está aberto mora no endereço (`?relatorio=`); os filtros,
// não. O clique abre a janela na hora; o endereço acompanha.

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import type { Relatorio } from "@/modulos/relatorios/tipos";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
import { useDuasFormas } from "@/ui/use-estreito";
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
    // Enquanto as duas formas da lista estão na página há dois nomes do
    // mesmo relatório: vale o que está à vista (o escondido não tem caixa e
    // some logo depois; o foco devolvido a ele se perderia).
    const nomes = document.querySelectorAll<HTMLElement>(
      `[data-relatorio-link="${naJanela}"]`,
    );
    setOrigem(
      [...nomes].find((nome) => nome.getClientRects().length > 0) ??
        nomes[0] ??
        null,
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
  const gerar = (qual: Relatorio, classe?: string) => (
    <Botao
      variante="secundario"
      tamanho="pequeno"
      className={classe}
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
          <FormasDaLista
            quais={quais}
            linkDe={linkDe}
            gerar={gerar}
            abrir={abrir}
          />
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

/**
 * A lista nas suas duas formas: linhas com botão no celular, tabela no
 * computador. O servidor não sabe a largura; se desenhasse só a tabela, o
 * celular a receberia espremida (uma letra por linha) até a página responder.
 * Então vêm as duas e o CSS esconde uma; depois sobra só uma.
 *
 * Fica num componente próprio de propósito: quando a largura passa a ser
 * conhecida, só ele é refeito. Com o gancho na `ListaDeRelatorios`, a janela
 * de quem chegou pelo link (`?relatorio=`) era refeita junto, bem na hora em
 * que está montando, e o foco caía sempre na moldura dela em vez do primeiro
 * campo (medido em 1366: 3 de 3; aqui, como numa tela de uma forma só).
 */
function FormasDaLista({
  quais,
  linkDe,
  gerar,
  abrir,
}: {
  quais: Relatorio[];
  linkDe: (qual: Relatorio, classe: string) => ReactNode;
  gerar: (qual: Relatorio, classe?: string) => ReactNode;
  abrir: (qual: Relatorio, foco: HTMLElement | null) => void;
}) {
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  return (
    <>
      {/* Cada forma no seu próprio lugar: a que fica não é refeita
          quando a outra sai (ver `useDuasFormas`). */}
      {celular && (
        // No celular: o título, a descrição e o botão ao lado.
        // Com a letra muito grande a tela fica com menos de 16rem de largura
        // (390 px na letra 26, por exemplo) e o botão ao lado deixava ao
        // nome uma coluna menor que uma palavra: "Equipamentos" partia no
        // meio. Aí o nome e a descrição ficam com a linha inteira e o botão
        // desce, na largura toda. Na letra normal nenhum celular chega a
        // essa medida (16rem são 256 px), e nada muda.
        <ul aria-label="Relatórios" className={soNoCelular}>
          {quais.map((qual) => (
            <li
              key={qual}
              data-linha={qual}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-borda px-4 py-3 last:border-b-0 max-[16rem]:grid-cols-1"
            >
              {linkDe(
                qual,
                "flex min-h-comando items-center rounded-md font-medium",
              )}
              {/* `order-last`: o botão vem antes da descrição no código
                  (o Tab segue nome, botão), mas aqui aparece depois dela. */}
              <span className="row-span-2 max-[16rem]:order-last max-[16rem]:row-span-1 max-[16rem]:mt-2">
                {gerar(qual, "max-[16rem]:w-full")}
              </span>
              <span className="text-apoio wrap-anywhere">
                {RELATORIO[qual].texto}
              </span>
            </li>
          ))}
        </ul>
      )}
      {mesa && (
        <table className={cn(TABELA, soNaMesa)}>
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
                  if ((e.target as HTMLElement).closest("button, a")) return;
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
    </>
  );
}
