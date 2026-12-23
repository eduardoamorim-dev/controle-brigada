import type { ReactNode } from "react";

/**
 * O conteúdo sobe alguns pixels e aparece. Usado na abertura de uma tela.
 * A animação é só CSS: no HTML do servidor o conteúdo já é visível, com o
 * JavaScript atrasado, quebrado ou desligado.
 */
export function EntradaSuave({
  children,
  atraso = 0,
}: {
  children: ReactNode;
  atraso?: number;
}) {
  return (
    <div
      className="entrada-suave"
      style={atraso ? { animationDelay: `${atraso}s` } : undefined}
    >
      {children}
    </div>
  );
}
