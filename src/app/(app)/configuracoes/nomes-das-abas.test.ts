import { describe, expect, it } from "vitest";
import { NOME_DA_ABA, tituloDeConfiguracoes } from "./nomes-das-abas";

describe("tituloDeConfiguracoes", () => {
  it("com mais de uma aba é o nome da tela", () => {
    expect(tituloDeConfiguracoes(["empresa", "auditoria"])).toBe(
      "Configurações",
    );
  });

  it("com uma aba só é o nome dela, porque a faixa não aparece", () => {
    expect(tituloDeConfiguracoes(["auditoria"])).toBe(NOME_DA_ABA.auditoria);
    expect(tituloDeConfiguracoes(["cargos"])).toBe("Cargos e permissões");
  });
});
