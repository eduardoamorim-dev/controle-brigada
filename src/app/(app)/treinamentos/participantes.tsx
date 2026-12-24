"use client";

import { useState } from "react";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";

export type PessoaDaLista = { id: string; nome: string };

const semAcento = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

/** Busca e marca várias pessoas. A busca não desfaz o que já está marcado. */
export function EscolherPessoas({
  pessoas,
  marcadas,
  aoMudar,
  erro,
}: {
  pessoas: PessoaDaLista[];
  marcadas: Set<string>;
  aoMudar: (marcadas: Set<string>) => void;
  erro?: string;
}) {
  const [busca, setBusca] = useState("");
  const achadas = pessoas.filter((p) =>
    semAcento(p.nome).includes(semAcento(busca.trim())),
  );
  const mudar = (ids: string[], marcar: boolean) => {
    const depois = new Set(marcadas);
    for (const id of ids) {
      if (marcar) depois.add(id);
      else depois.delete(id);
    }
    aoMudar(depois);
  };
  return (
    <fieldset
      aria-invalid={erro ? true : undefined}
      tabIndex={-1}
      className="grid min-w-0 grid-cols-1 gap-3"
    >
      <legend className="mb-2 text-corpo font-medium">
        Participantes: {marcadas.size}
      </legend>
      {erro && <p className="text-corpo text-critico">{erro}</p>}
      <Campo
        rotulo="Procurar pessoa"
        name="procurarPessoa"
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        // Enter aqui não pode gravar o formulário.
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      <div className="flex flex-wrap gap-3">
        <Botao
          variante="secundario"
          disabled={achadas.length === 0}
          onClick={() =>
            mudar(
              achadas.map((p) => p.id),
              true,
            )
          }
        >
          Marcar {busca.trim() ? "os achados" : "todos"} ({achadas.length})
        </Botao>
        <Botao
          variante="secundario"
          disabled={marcadas.size === 0}
          onClick={() => aoMudar(new Set())}
        >
          Desmarcar
        </Botao>
      </div>
      {achadas.length === 0 ? (
        <p className="text-corpo text-texto-suave">Ninguém com esse nome.</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-x-4">
          {achadas.map((p) => (
            <Caixa
              key={p.id}
              rotulo={p.nome}
              marcada={marcadas.has(p.id)}
              aoMudar={(m) => mudar([p.id], m)}
            />
          ))}
        </div>
      )}
    </fieldset>
  );
}
