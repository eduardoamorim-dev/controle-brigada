"use client";

import { Fragment, type ReactNode, useLayoutEffect, useState } from "react";

/**
 * Com `cacheComponents` o Next esconde a página em vez de desmontar, e o que
 * estava no formulário volta. Aqui ele recomeça do zero, o que também apaga a
 * senha provisória que estivesse na memória.
 */
export function LimparAoSair({ children }: { children: ReactNode }) {
  const [vez, setVez] = useState(0);
  useLayoutEffect(() => () => setVez((v) => v + 1), []);
  return <Fragment key={vez}>{children}</Fragment>;
}
