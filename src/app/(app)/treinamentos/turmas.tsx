"use client";

import { ChevronLeft, ChevronRight, GraduationCap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { listarTreinamentos } from "@/modulos/treinamentos/consulta";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useLargura } from "@/ui/use-largura";
import { dataPorExtenso } from "../equipamentos/textos";
import { ConfirmarPresenca } from "./confirmar";
import {
  aparece,
  FocoAoChegar,
  LinkDePagina,
  nomeDaTurma,
  pedirFoco,
} from "./foco";
import { EtiquetaDoTreinamento, horas } from "./textos";

type Turma = Awaited<ReturnType<typeof listarTreinamentos>>["itens"][number];

/**
 * As colunas fixas somam 50rem: abaixo disto o nome fica sem espaço e a lista
 * passa a duas linhas. Em `rem` porque as colunas crescem com a letra do
 * navegador. É o mesmo corte das classes `@min-[58rem]/turmas`.
 */
const REM_DA_TABELA = 58;

/** A célula da tabela não quebra linha (`TD`): quem quebra é o conteúdo. */
const QUEBRA = "block whitespace-normal wrap-anywhere";

const lugarDe = (t: Turma) => t.lugar ?? "Empresa inteira";

const presenca = (t: Turma) =>
  t.participantes === null
    ? null
    : `${t.presentes} ${t.presentes === 1 ? "presente" : "presentes"} de ${t.participantes}`;

const voce = (t: Turma) =>
  !t.participo
    ? null
    : t.minhaPresenca === "presente"
      ? "Sua presença está marcada"
      : t.minhaPresenca === "ausente"
        ? "Sua falta está marcada"
        : "Você está na lista";

export function Turmas({
  itens,
  total,
  pagina,
  anterior,
  proxima,
  filtrando,
  podeCriar,
}: {
  itens: Turma[];
  total: number;
  pagina: number;
  /** O endereço da página anterior e o da próxima, quando existem. */
  anterior: string | null;
  proxima: string | null;
  filtrando: boolean;
  podeCriar: boolean;
}) {
  // Se a lista comporta a tabela, pela largura dela e não pela da tela (o menu
  // lateral muda uma sem mudar a outra). Sem medida ainda, `null`.
  const [largura, medir] = useLargura();
  const cabe = largura === null ? null : largura >= REM_DA_TABELA;
  const router = useRouter();
  // A lista tem duas formas, e trocar de uma para a outra tira da página a
  // linha que tinha o foco: ele caía no corpo, e quem usa teclado voltava ao
  // começo. Acontece ao confirmar a presença com a janela quase da altura da
  // página: o botão some, a altura muda, a barra de rolagem entra ou sai e a
  // largura cruza o corte da tabela. Então a lista guarda em que turma o foco
  // está e, depois de trocar, devolve-o à mesma turma na forma nova: ao botão,
  // se estava nele e ele continua lá, ou ao nome.
  // `aVista`: se o que tem o foco aparecia na tela. Quem confirmou uma
  // presença e rolou a lista para longe deixou o foco lá atrás, e devolvê-lo
  // do jeito comum traria a página de volta ao começo ao girar o tablet.
  const foco = useRef<{ id: string; noBotao: boolean; aVista: boolean } | null>(
    null,
  );
  useEffect(() => {
    const entrou = ({ target }: FocusEvent) => {
      const alvo = target as HTMLElement;
      const id = alvo.closest<HTMLElement>("[data-turma]")?.dataset.turma;
      foco.current = id
        ? { id, noBotao: alvo.matches("button"), aVista: aparece(alvo) }
        : null;
    };
    // Quem sai por conta própria (clique fora, Tab para fora da página)
    // deixa de ser lembrado; a linha que a troca de forma tirou da página
    // continua lembrada, e é a que o efeito abaixo devolve. A conferência
    // fica para logo depois do aviso: quando ele chega, a linha que está
    // saindo ainda consta como ligada à página, e não daria para distinguir.
    const saiu = ({ target }: FocusEvent) => {
      const no = target as Node;
      queueMicrotask(() => {
        const agora = document.activeElement;
        if (no.isConnected && !agora?.closest("[data-turma]")) {
          foco.current = null;
        }
      });
    };
    // Rolar muda o que aparece. Só a rolagem, e não a mudança da janela:
    // quando esse aviso chega a página já tem a largura nova e a lista ainda
    // não trocou de forma; a tabela espremida fica bem mais alta, e a turma
    // que estava acima da tela contava como à vista (o tablet girado de
    // deitado para em pé voltava ao começo). O preço: se só a altura da
    // janela tirar a turma da vista e depois a forma trocar sem ninguém
    // rolar, a página acompanha a turma.
    const moveu = () => {
      const alvo = document.activeElement;
      if (foco.current && alvo?.closest("[data-turma]")) {
        foco.current.aVista = aparece(alvo);
      }
    };
    document.addEventListener("focusin", entrou);
    document.addEventListener("focusout", saiu);
    window.addEventListener("scroll", moveu, { passive: true });
    return () => {
      document.removeEventListener("focusin", entrou);
      document.removeEventListener("focusout", saiu);
      window.removeEventListener("scroll", moveu);
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada troca de forma
  useLayoutEffect(() => {
    const onde = foco.current;
    // Só se o foco se perdeu: quem já foi para outro lugar fica onde está.
    if (!onde || document.activeElement !== document.body) return;
    const nome = nomeDaTurma(onde.id);
    const botao =
      onde.noBotao &&
      nome?.closest("[data-turma]")?.querySelector<HTMLElement>("button");
    // Fora da vista antes da troca: o foco volta sem mover a página. À
    // vista: o navegador rola só se a troca a tiver empurrado para fora,
    // porque quem usa teclado precisa ver onde está.
    (botao || nome)?.focus({ preventScroll: !onde.aVista });
  }, [cabe]);
  if (itens.length === 0) {
    return (
      <EstadoVazio
        icone={GraduationCap}
        titulo={
          filtrando
            ? "Nenhum treinamento com estes filtros"
            : "Nenhum treinamento ainda"
        }
        texto={
          filtrando
            ? "Mude os filtros."
            : podeCriar
              ? "Crie o primeiro em Novo treinamento."
              : "Os treinamentos em que você entrar aparecem aqui."
        }
      />
    );
  }
  // Coluna que ninguém desta página tem não aparece.
  const comPresenca = itens.some((t) => t.participantes !== null);
  const comVoce = itens.some((t) => t.participo);
  // Com o botão, a coluna "Você" precisa caber o nome dele numa linha.
  const comBotao = itens.some((t) => t.podeConfirmar);

  const link = (t: Turma, classe?: string) => (
    <Link
      href={`/treinamentos/${t.id}`}
      data-turma-link
      onNavigate={() => pedirFoco("titulo")}
      className={cn("font-medium wrap-anywhere", classe)}
    >
      {t.tipo}
      <span className="sr-only">, {dataPorExtenso(t.data)}</span>
    </Link>
  );
  const pagina_ = classesDoBotao({ variante: "secundario" });

  return (
    <div ref={medir} className="@container/turmas">
      <FocoAoChegar key={pagina} onde="lista" />
      <div
        data-moldura-da-lista
        className="overflow-hidden rounded-cartao border border-borda bg-tela"
      >
        {/* Antes de medir (no servidor) vão as duas, e o CSS mostra uma. */}
        {cabe !== true && (
          <ul
            aria-label="Treinamentos"
            // Depois de medir quem decide é só o React: se o CSS também
            // escondesse e os dois discordassem, a lista sumiria.
            className={cn(cabe === null && "@min-[58rem]/turmas:hidden")}
          >
            {itens.map((t) => (
              <li
                key={t.id}
                data-turma={t.id}
                className="border-b border-borda px-4 py-3 last:border-b-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {link(t, "link-sublinhado min-w-0")}
                  <EtiquetaDoTreinamento situacao={t.situacao} />
                </div>
                <p className="text-leitura text-apoio wrap-anywhere">
                  {[
                    dataPorExtenso(t.data),
                    lugarDe(t),
                    horas(t.cargaHoraria),
                    presenca(t),
                    voce(t),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {t.podeConfirmar && (
                  <div className="mt-2 grid md:justify-items-start">
                    <ConfirmarPresenca id={t.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {cabe !== false && (
          <table
            className={cn(
              TABELA,
              cabe === null && "hidden @min-[58rem]/turmas:table",
            )}
          >
            <caption className="sr-only">Treinamentos</caption>
            <thead>
              <tr>
                <th className={TH}>Treinamento</th>
                <th className={cn(TH, "w-28")}>Data</th>
                <th className={cn(TH, "w-40")}>Onde</th>
                <th className={cn(TH, "hidden w-24 @5xl/turmas:table-cell")}>
                  Carga
                </th>
                {comPresenca && <th className={cn(TH, "w-36")}>Presença</th>}
                {comVoce && (
                  <th className={cn(TH, comBotao ? "w-60" : "w-48")}>Você</th>
                )}
                {/* 160: "Cancelado" na letra de 16 pede 120 e cabe inteiro. */}
                <th className={cn(TH, "w-40")}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((t) => (
                <tr
                  key={t.id}
                  data-turma={t.id}
                  className={cn(TR, "cursor-pointer")}
                  onClick={(e) => {
                    const alvo = e.target as HTMLElement;
                    if (alvo.closest("button, a")) return;
                    pedirFoco("titulo");
                    router.push(`/treinamentos/${t.id}`);
                  }}
                >
                  <td className={cn(TD, "py-1")}>
                    {link(t, QUEBRA)}
                    <span className="block text-apoio @5xl/turmas:hidden">
                      {horas(t.cargaHoraria)}
                    </span>
                  </td>
                  <td className={cn(TD, "tabular-nums")}>
                    {dataPorExtenso(t.data)}
                  </td>
                  <td className={cn(TD, "py-1 text-apoio")}>
                    <span className={QUEBRA}>{lugarDe(t)}</span>
                  </td>
                  <td className={cn(TD, "hidden @5xl/turmas:table-cell")}>
                    {horas(t.cargaHoraria)}
                  </td>
                  {comPresenca && (
                    <td className={cn(TD, "py-1")}>
                      <span className={QUEBRA}>{presenca(t) ?? "—"}</span>
                    </td>
                  )}
                  {comVoce && (
                    <td className={cn(TD, "py-1")}>
                      <span className={QUEBRA}>{voce(t) ?? "—"}</span>
                      {t.podeConfirmar && (
                        // A recusa aparece aqui e quebra linha na coluna.
                        <div className="my-1 whitespace-normal">
                          <ConfirmarPresenca id={t.id} />
                        </div>
                      )}
                    </td>
                  )}
                  <td className={TD}>
                    <EtiquetaDoTreinamento situacao={t.situacao} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-borda px-4 py-2">
          <span className="text-leitura text-apoio">
            {total === 1 ? "1 treinamento" : `${total} treinamentos`}
          </span>
          {(anterior || proxima) && (
            <nav aria-label="Páginas" className="ml-auto flex gap-3">
              {anterior && (
                <LinkDePagina href={anterior} className={pagina_}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Anteriores
                </LinkDePagina>
              )}
              {proxima && (
                <LinkDePagina href={proxima} className={pagina_}>
                  Próximos
                  <ChevronRight className="size-4" aria-hidden="true" />
                </LinkDePagina>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
