"use client";

import { useEffect, useState } from "react";
import {
  contarGuardadas,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";

/**
 * Quem cai na entrada com a sessão encerrada pode ter inspeções feitas sem
 * sinal guardadas neste aparelho. Aqui só se diz quantas são e que elas não
 * se perderam: de quem são e o que dizem, só depois de entrar.
 */
export function GuardadasNoAparelho() {
  const [quantas, setQuantas] = useState(0);
  useEffect(() => {
    if (!temGuarda()) return;
    let vivo = true;
    // Sem conseguir ler o aparelho, não se afirma nada.
    contarGuardadas().then(
      (n) => vivo && setQuantas(n),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, []);
  if (quantas === 0) return null;

  return (
    <output className="mb-5 block rounded-controle border border-linha bg-fundo-recuo px-4 py-3 text-corpo">
      {quantas === 1
        ? "Há 1 inspeção feita sem sinal guardada neste aparelho. Ela continua aqui e é enviada depois que quem a fez entrar."
        : `Há ${quantas} inspeções feitas sem sinal guardadas neste aparelho. Elas continuam aqui e são enviadas depois que quem as fez entrar.`}
    </output>
  );
}
