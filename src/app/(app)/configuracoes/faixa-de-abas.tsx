"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import {
  type AbaDeConfiguracoes,
  enderecoDeConfiguracoes,
} from "@/modulos/organizacoes/endereco-de-configuracoes";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { aoSairDaTela } from "@/ui/segurar-saida";
import { NOME_DA_ABA } from "./nomes-das-abas";

// A aba para a qual a pessoa trocou com o foco na faixa. Mora fora do
// componente porque a faixa nem sempre sobrevive à troca: em Auditoria ela é
// desenhada dentro de outro componente, e ao entrar ou sair de lá o React a
// desmonta e monta outra. O foco, que estava na aba tocada, caía no corpo da
// página, e as setas paravam de andar pelas abas. A faixa nova lê isto ao
// nascer e devolve o foco.
let devolverFocoA: AbaDeConfiguracoes | null = null;
// E se o foco estava com o anel à vista (veio do teclado). Quem trocou por
// toque ou mouse recebe o foco de volta sem anel, como num clique comum.
let comAnel = false;

// A janela de "há alterações não salvas" leva este tempo para fechar e soltar
// o foco.
const ESPERA_DA_JANELA = 400;

/**
 * As abas de Configurações. A aba mora no endereço (`?aba=`): voltar,
 * recarregar e mandar o link abrem a mesma aba. Quem diz quais abas a pessoa
 * vê é o servidor (`abasDeConfiguracoes`); aqui chegam só as permitidas. Com
 * uma aba só não há o que escolher e a faixa não aparece: o título da página
 * passa a ser o nome dela (`tituloDeConfiguracoes`).
 */
export function FaixaDeAbas({
  abas,
  atual,
}: {
  abas: AbaDeConfiguracoes[];
  atual: AbaDeConfiguracoes;
}) {
  const router = useRouter();
  const [mudando, iniciar] = useTransition();
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const destino = devolverFocoA;
    devolverFocoA = null;
    if (destino !== atual) return;
    const devolver = () => {
      // Só quando o foco se perdeu (está no corpo da página). Se a faixa
      // sobreviveu, ele ainda está na aba; se a pessoa já foi para outro
      // lugar, fica onde ela pôs.
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body) return;
      // Sem rolar a página: quem trocou de aba por toque ou mouse, com a
      // faixa já fora da vista, não é levado de volta ao topo.
      caixa.current
        ?.querySelector<HTMLElement>("[role=tab][data-state=active]")
        // `focusVisible` ainda não está nos tipos do DOM; o navegador que
        // não o conhece mostra o anel, e só.
        ?.focus({ preventScroll: true, focusVisible: comAnel } as FocusOptions);
    };
    // Vindo da janela de confirmação, o foco ainda está nela: espera fechar.
    if (document.activeElement?.closest("[role=dialog],[role=alertdialog]")) {
      const espera = setTimeout(devolver, ESPERA_DA_JANELA);
      return () => clearTimeout(espera);
    }
    devolver();
  }, [atual]);
  if (abas.length < 2) return null;
  return (
    <div ref={caixa} aria-busy={mudando || undefined}>
      <Abas
        valor={atual}
        // Com "Continuar aqui", o foco volta à aba tocada: se o foco bastasse
        // para trocar, a pergunta voltaria sozinha.
        soAoEscolher
        aoMudar={(valor) => {
          const aba = valor as AbaDeConfiguracoes;
          // Lido agora, antes de uma possível janela de confirmação tomar o
          // foco: a troca saiu da faixa (teclado, toque ou mouse)?
          const ativo = document.activeElement;
          const daFaixa = !!caixa.current?.contains(ativo);
          const anel = !!ativo?.matches(":focus-visible");
          // Cada aba começa sem filtro: os filtros são só da Auditoria.
          aoSairDaTela(() => {
            devolverFocoA = daFaixa ? aba : null;
            comAnel = anel;
            iniciar(() => router.push(enderecoDeConfiguracoes({ aba })));
          });
        }}
      >
        <ListaDeAbas rotulo="Partes de Configurações">
          {abas.map((aba) => (
            <Aba key={aba} valor={aba}>
              {NOME_DA_ABA[aba]}
            </Aba>
          ))}
        </ListaDeAbas>
      </Abas>
    </div>
  );
}
