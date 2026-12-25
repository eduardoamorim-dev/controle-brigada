"use client";

// O aviso da fila mora no layout da área logada, que numa empresa suspensa
// redireciona para cá: sem isto a pessoa não saberia do que ficou guardado no
// aparelho. Nada daqui envia; a leitura faz a limpeza de sempre do que venceu.

import { useEffect, useState } from "react";
import {
  resumoDoAparelho,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";
import { quando } from "../../(app)/rondas/sem-sinal/modo-sem-sinal";
import { textoDasGuardadas } from "./texto";

export function Guardadas({ chaveLocal }: { chaveLocal: string }) {
  const [texto, setTexto] = useState<string>();
  useEffect(() => {
    if (!temGuarda()) return;
    let vivo = true;
    resumoDoAparelho(chaveLocal)
      .then(({ quantas, ate }) => {
        if (vivo && quantas > 0) {
          setTexto(textoDasGuardadas(quantas, ate && quando(ate)));
        }
      })
      // O aparelho não deixou ler: a tela segue sem o aviso.
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [chaveLocal]);

  if (!texto) return null;
  return (
    <output className="mb-6 block rounded-cartao border border-linha bg-atencao-suave p-4 text-corpo text-atencao text-pretty">
      {texto}
    </output>
  );
}
