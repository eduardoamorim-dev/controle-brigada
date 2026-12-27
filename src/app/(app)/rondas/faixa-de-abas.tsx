"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { type AbaDeRondas, enderecoDeRondas } from "@/modulos/rondas/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { useRecado } from "@/ui/recado";
import { NOME_DA_ABA } from "./nomes-das-abas";

/**
 * As abas da tela de Rondas. A aba mora no endereço (`?aba=`): voltar,
 * recarregar e mandar o link abrem a mesma aba. Quem diz quais abas a pessoa
 * vê é o servidor (`abasDeRondas`); aqui chegam só as permitidas. Com uma
 * aba só, não há o que escolher e a faixa não aparece: o título da página
 * passa a ser o nome dela (`tituloDeRondas`).
 */
export function FaixaDeAbas({
  abas,
  atual,
}: {
  abas: AbaDeRondas[];
  atual: AbaDeRondas;
}) {
  const router = useRouter();
  const [mudando, iniciar] = useTransition();
  const recado = useRecado();
  if (abas.length < 2) return null;

  return (
    <div aria-busy={mudando || undefined}>
      <Abas
        valor={atual}
        aoMudar={(valor) => {
          // Sem conexão, trocar de endereço derruba a página (o navegador
          // mostra a tela de erro dele). A aba fica onde está.
          if (!navigator.onLine) {
            recado("Sem conexão: a aba muda quando o sinal voltar.");
            return;
          }
          // Cada aba começa sem filtro: mês e unidade são só da aba Rondas.
          iniciar(() =>
            router.push(enderecoDeRondas({ aba: valor as AbaDeRondas })),
          );
        }}
      >
        <ListaDeAbas rotulo="Partes de Rondas">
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
