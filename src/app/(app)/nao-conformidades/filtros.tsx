"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import type { Filtro } from "../rondas/filtros";
import { FiltrosNoEndereco } from "../rondas/filtros";

/** Busca à vista; o resto, no celular, atrás de "Filtrar". */
export function FiltrosDasNc({
  busca,
  filtros,
  ativos,
}: {
  busca: string;
  filtros: Filtro[];
  ativos: number;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [aberto, setAberto] = useState(false);
  const painel = useId();

  return (
    <div className="grid grid-cols-1 gap-3">
      <search>
        <form
          className="flex flex-wrap items-end gap-3 md:max-w-[35rem]"
          onSubmit={(e) => {
            e.preventDefault();
            const texto = String(new FormData(e.currentTarget).get("busca"));
            const endereco = new URLSearchParams(window.location.search);
            if (texto.trim()) endereco.set("busca", texto.trim());
            else endereco.delete("busca");
            endereco.delete("pagina");
            iniciar(() =>
              router.replace(`${window.location.pathname}?${endereco}`, {
                scroll: false,
              }),
            );
          }}
        >
          <div className="min-w-0 flex-1">
            <Campo
              key={busca}
              rotulo="Buscar por número, código ou problema"
              name="busca"
              type="search"
              defaultValue={busca}
              enterKeyHint="search"
            />
          </div>
          <Botao type="submit" variante="secundario" tamanho="grande">
            Buscar
          </Botao>
        </form>
      </search>
      <div className="md:hidden">
        <Botao
          variante="secundario"
          tamanho="grande"
          aria-expanded={aberto}
          aria-controls={painel}
          onClick={() => setAberto((a) => !a)}
          className="w-full"
        >
          <SlidersHorizontal className="size-5 shrink-0" aria-hidden="true" />
          Filtrar{ativos > 0 ? ` (${ativos})` : ""}
        </Botao>
      </div>
      <div id={painel} className={aberto ? "" : "max-md:hidden"}>
        <FiltrosNoEndereco filtros={filtros} />
      </div>
    </div>
  );
}
