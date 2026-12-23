"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Uma tira por pessoa, para recortar. Só aparece no papel (ver globals.css) e
 * não leva o CPF.
 */
export function FolhaDeSenhas({
  senhas,
}: {
  senhas: { nome: string; senha: string }[];
}) {
  const [pronta, setPronta] = useState(false);

  // O portal precisa do document, que só existe no navegador.
  useEffect(() => setPronta(true), []);

  if (!pronta) return null;
  return createPortal(
    <div className="folha-de-senhas hidden">
      {senhas.map((s) => (
        <div
          key={s.senha}
          className="break-inside-avoid border-b border-dashed border-texto-suave py-4 text-corpo"
        >
          <p className="font-semibold">{s.nome}</p>
          <p>Abra {window.location.host}</p>
          <p>Entre com o seu CPF e esta senha:</p>
          <p className="font-mono text-secao">{s.senha}</p>
        </div>
      ))}
    </div>,
    document.body,
  );
}
