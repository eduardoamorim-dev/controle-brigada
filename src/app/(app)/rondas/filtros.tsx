"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Selecao } from "@/ui/selecao";

export type Filtro = {
  nome: string;
  rotulo: string;
  valor: string;
  opcoes: { valor: string; rotulo: string }[];
};

/** Os filtros ficam no endereço: voltar e recarregar os mantêm. */
export function FiltrosNoEndereco({
  filtros,
  largura = "md:max-w-[35rem]",
}: {
  filtros: Filtro[];
  /** Nas etiquetas, os filtros acompanham o corpo de formulário. */
  largura?: string;
}) {
  const router = useRouter();
  const [mudando, iniciar] = useTransition();

  return (
    <div
      aria-busy={mudando || undefined}
      className={`grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3 ${largura}`}
    >
      {filtros.map((f) => (
        <Selecao
          key={f.nome}
          rotulo={f.rotulo}
          value={f.valor}
          onChange={(e) => {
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
    </div>
  );
}
