"use client";

import { useEffect } from "react";
import { apagarRascunhosVencidos } from "./rascunho";

export function LimparRascunhosVencidos() {
  useEffect(apagarRascunhosVencidos, []);
  return null;
}
