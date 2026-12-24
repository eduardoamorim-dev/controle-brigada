"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "./cn";

/** A marca que se desenha nas conclusões. */
export function MarcaDesenhada({ className }: { className?: string }) {
  const semMovimento = useReducedMotion();
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-16 text-ok", className)}
      aria-hidden="true"
    >
      <motion.path
        d="M4 12.5l5 5L20 6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: semMovimento ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.6 }}
      />
    </svg>
  );
}
