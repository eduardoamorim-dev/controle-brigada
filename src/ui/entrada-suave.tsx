"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

/** O conteúdo sobe alguns pixels e aparece. Usado na abertura de uma tela. */
export function EntradaSuave({
  children,
  atraso = 0,
}: {
  children: ReactNode;
  atraso?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1], delay: atraso }}
    >
      {children}
    </motion.div>
  );
}
