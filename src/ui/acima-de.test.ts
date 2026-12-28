import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { acimaDe } from "./acima-de";

/** As rotas que têm página: "(grupo)" e "_pasta" não aparecem no endereço. */
function rotas(pasta: string, rota: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) {
      if (e.name.startsWith("_")) return [];
      const trecho = e.name.startsWith("(") ? "" : `/${e.name}`;
      return rotas(`${pasta}/${e.name}`, rota + trecho);
    }
    return e.name === "page.tsx" ? [rota || "/"] : [];
  });
}

const PAGINAS = rotas(fileURLToPath(new URL("../app", import.meta.url)), "");

/** Um segmento fixo só serve a ele mesmo; o "[id]" não vale por uma palavra. */
const UM_ID = "11111111-1111-4111-8111-111111111111";
const exemplo = (rota: string) =>
  rota.replace("[tipo]", "extintores").replace(/\[[^\]]+\]/g, UM_ID);
const existe = (caminho: string) => PAGINAS.some((p) => exemplo(p) === caminho);

describe("acimaDe", () => {
  it("de toda página, o Voltar da espera leva a uma página que existe", () => {
    for (const pagina of PAGINAS) {
      const destino = acimaDe(exemplo(pagina)).split("?")[0];
      expect([pagina, destino, existe(destino)]).toEqual([
        pagina,
        destino,
        true,
      ]);
    }
  });
});
