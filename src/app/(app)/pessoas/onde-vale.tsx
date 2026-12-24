"use client";

import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import { Selecao } from "@/ui/selecao";
import { avisosDoLugar, type Chave, EMPRESA, opcoesDe } from "./lugar";
import type { CargoDaTela } from "./tipos";

/** Um lugar só, para quem adiciona, convida ou muda o cargo de um convite. */
export function OndeVale({
  cargo,
  lugares,
  valor,
  aoMudar,
  erro,
  disabled,
}: {
  cargo: CargoDaTela;
  lugares: LugaresParaCargo;
  valor: Chave;
  aoMudar: (valor: Chave) => void;
  erro?: string;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 content-start gap-2">
      <Selecao
        rotulo="Onde vale"
        value={valor}
        disabled={disabled}
        erro={erro}
        onChange={(e) => aoMudar(e.target.value)}
      >
        <option value="" disabled>
          Escolha
        </option>
        {opcoesDe(lugares, cargo.ondePosso).map((o) => (
          <option key={o.chave} value={o.chave}>
            {o.nome}
            {o.chave !== EMPRESA && !o.dentroDe && " (unidade toda)"}
          </option>
        ))}
      </Selecao>
      {avisosDoLugar(cargo, [valor], [], lugares).map((aviso) => (
        <p key={aviso} className="text-corpo text-atencao">
          {aviso}
        </p>
      ))}
    </div>
  );
}
