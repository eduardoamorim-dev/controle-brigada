"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  type AbaDeConfiguracoes,
  enderecoDeConfiguracoes,
} from "@/modulos/organizacoes/endereco-de-configuracoes";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { aoSairDaTela } from "@/ui/segurar-saida";
import { NOME_DA_ABA } from "./nomes-das-abas";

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
  if (abas.length < 2) return null;
  return (
    <div aria-busy={mudando || undefined}>
      <Abas
        valor={atual}
        // Com "Continuar aqui", o foco volta à aba tocada: se o foco bastasse
        // para trocar, a pergunta voltaria sozinha.
        soAoEscolher
        aoMudar={(valor) =>
          // Cada aba começa sem filtro: os filtros são só da Auditoria.
          aoSairDaTela(() =>
            iniciar(() =>
              router.push(
                enderecoDeConfiguracoes({ aba: valor as AbaDeConfiguracoes }),
              ),
            ),
          )
        }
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
