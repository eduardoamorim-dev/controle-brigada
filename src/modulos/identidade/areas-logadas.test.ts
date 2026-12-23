import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RENOVAM_O_APARELHO } from "./cookie-de-sessao";

const APP = fileURLToPath(new URL("../../app", import.meta.url));

describe("RENOVAM_O_APARELHO", () => {
  it("tem toda pasta de src/app/(app)", () => {
    const areas = readdirSync(`${APP}/(app)`, { withFileTypes: true })
      // "_pasta" é privada e "(grupo)" não aparece no endereço.
      .filter((e) => e.isDirectory() && !/^[_(@]/.test(e.name))
      .map((e) => `/${e.name}`);
    expect(areas.length).toBeGreaterThan(0);
    for (const area of areas) expect(RENOVAM_O_APARELHO).toContain(area);
  });

  it("não lista rota que não existe", () => {
    for (const rota of RENOVAM_O_APARELHO) {
      const existe = ["(app)", "(acesso)"].some((grupo) =>
        existsSync(`${APP}/${grupo}${rota}`),
      );
      expect(existe, rota).toBe(true);
    }
  });
});
