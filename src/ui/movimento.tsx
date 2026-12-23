"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

// Curva e duração padrão das animações, para tudo se mover do mesmo jeito.
export const SUAVE = { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] } as const;

/**
 * Liga o respeito a "reduzir movimento" do sistema para todas as
 * animações: quem pediu menos movimento recebe só esmaecimentos.
 */
export function Movimento({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={SUAVE}>
      {children}
    </MotionConfig>
  );
}
