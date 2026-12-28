"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BarraDeFiltros } from "@/ui/barra-de-filtros";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";

export type Filtro = {
  nome: string;
  rotulo: string;
  valor: string;
  opcoes: { valor: string; rotulo: string }[];
};

/**
 * Os filtros ficam no endereço: voltar e recarregar os mantêm. A linha é a
 * barra de filtros de toda lista: ocupa a largura do conteúdo, com os
 * seletores em casas iguais.
 */
export function FiltrosNoEndereco({
  filtros,
  largura,
}: {
  filtros: Filtro[];
  /** Só para quem põe os filtros dentro de outra linha e precisa de um teto.
      Sem isto (o normal), a barra ocupa a largura toda. */
  largura?: string;
}) {
  const router = useRouter();
  const [mudando, iniciar] = useTransition();
  const recado = useRecado();

  return (
    <div aria-busy={mudando || undefined} className={largura}>
      <BarraDeFiltros>
        {filtros.map((f) => (
          <Selecao
            key={f.nome}
            rotulo={f.rotulo}
            value={f.valor}
            onChange={(e) => {
              // Sem conexão, trocar de endereço derruba a página (o navegador
              // tenta buscar a outra e mostra a tela de erro dele). O filtro
              // fica como está até o sinal voltar.
              if (!navigator.onLine) {
                recado("Sem conexão: o filtro muda quando o sinal voltar.");
                return;
              }
              const busca = new URLSearchParams(window.location.search);
              busca.set(f.nome, e.target.value);
              busca.delete("pagina");
              iniciar(() =>
                router.replace(`${window.location.pathname}?${busca}`, {
                  scroll: false,
                }),
              );
            }}
          >
            {f.opcoes.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </Selecao>
        ))}
      </BarraDeFiltros>
    </div>
  );
}
