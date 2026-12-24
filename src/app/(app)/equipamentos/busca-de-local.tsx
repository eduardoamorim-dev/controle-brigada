"use client";

import { useEffect, useId, useState } from "react";
import { procurarLocais } from "@/modulos/equipamentos/acoes";
import type { LocalAchado } from "@/modulos/equipamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import type { LocalEscolhido } from "../escolher-local";

/**
 * Procurar o local por texto em todos os prédios em que a pessoa pode cadastrar:
 * até 20, com o caminho inteiro. Sem texto, os primeiros da estrutura.
 */
export function BuscaDeLocal({
  comUnidade,
  valor,
  aoMudar,
}: {
  /** Mais de uma unidade: prédios podem ter o mesmo nome. */
  comUnidade: boolean;
  valor: LocalEscolhido | null;
  aoMudar: (valor: LocalEscolhido) => void;
}) {
  const grupo = useId();
  const [texto, setTexto] = useState("");
  const [achados, setAchados] = useState<{
    locais: LocalAchado[];
    temMais: boolean;
  }>();
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `vez` pede de novo
  useEffect(() => {
    let vale = true;
    const espera = setTimeout(
      () => {
        procurarLocais(texto, "editar").then(
          (r) => {
            if (!vale) return;
            setAchados(r);
            setFalhou(false);
          },
          () => vale && setFalhou(true),
        );
      },
      texto ? 300 : 0,
    );
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [texto, vez]);

  const caminhoDe = (l: LocalAchado) =>
    [...(comUnidade ? [l.unidade] : []), l.edificacao, ...l.caminho].join(
      " › ",
    );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <Campo
        rotulo="Procurar o local"
        name="procurarLocal"
        type="search"
        autoComplete="off"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        // Enter aqui não move: a janela inteira é um formulário.
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      <p className="text-corpo wrap-anywhere">
        {valor ? `Vai para: ${valor.caminho}` : "Nenhum local escolhido."}
      </p>
      {falhou ? (
        <div className="grid justify-items-start gap-2">
          <AvisoDeErro mensagem="Não foi possível procurar." />
          <Botao variante="secundario" onClick={() => setVez((v) => v + 1)}>
            Tentar de novo
          </Botao>
        </div>
      ) : !achados ? (
        <output className="text-corpo text-texto-suave">Procurando…</output>
      ) : achados.locais.length === 0 ? (
        <output className="text-corpo text-texto-suave">
          Nenhum local encontrado.
        </output>
      ) : (
        <fieldset className="min-w-0">
          <legend className="sr-only">Locais encontrados</legend>
          <div className="max-h-64 overflow-y-auto rounded-controle border border-linha">
            {achados.locais.map((l) => (
              <label
                key={l.id}
                className="flex min-h-toque items-center gap-3 border-b border-linha px-3 py-2 text-corpo wrap-anywhere last:border-b-0 has-checked:bg-fundo-recuo"
              >
                <input
                  type="radio"
                  name={grupo}
                  checked={valor?.localId === l.id}
                  onChange={() =>
                    aoMudar({
                      edificacaoId: l.edificacaoId,
                      localId: l.id,
                      caminho: caminhoDe(l),
                    })
                  }
                  className="size-5 shrink-0 accent-texto"
                />
                <span className="min-w-0">{caminhoDe(l)}</span>
              </label>
            ))}
          </div>
          {achados.temMais && (
            <p className="text-corpo text-texto-suave">
              Há mais locais. Escreva mais para achar.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
