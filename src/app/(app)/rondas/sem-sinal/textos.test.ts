import { describe, expect, it } from "vitest";
import {
  avisoDeFechar,
  avisoDoModo,
  ENDERECO_SEM_SINAL,
  oQueFalta,
} from "./textos";

describe("o que falta numa pergunta", () => {
  it("sem resposta, falta a resposta", () => {
    expect(oQueFalta(undefined, false)).toBe("resposta");
  });

  it("não se aplica em item crítico pede o motivo, de 3 letras ou mais", () => {
    for (const porque of [undefined, "", "  ab  "]) {
      expect(oQueFalta({ resposta: "nao_se_aplica", porque }, true)).toBe(
        "porque",
      );
    }
    expect(
      oQueFalta({ resposta: "nao_se_aplica", porque: "não há" }, true),
    ).toBeUndefined();
  });

  it("respondida não falta nada", () => {
    expect(oQueFalta({ resposta: "conforme" }, true)).toBeUndefined();
    expect(oQueFalta({ resposta: "nao_se_aplica" }, false)).toBeUndefined();
  });
});

describe("o que a janela sem sinal diz", () => {
  it("na página sem sessão nunca afirma que há ou não há conexão", () => {
    for (const conectado of [true, false]) {
      const texto = avisoDoModo({ semSessao: true, conectado });
      expect(texto).not.toMatch(/conexão|sinal voltar/i);
      expect(texto).toContain("confirmar");
    }
    expect(avisoDoModo({ semSessao: true, conectado: true })).toBe(
      avisoDoModo({ semSessao: true, conectado: false }),
    );
  });

  it("na página da ronda diz o que o navegador informa", () => {
    expect(avisoDoModo({ semSessao: false, conectado: true })).toContain(
      "Há conexão agora",
    );
    expect(avisoDoModo({ semSessao: false, conectado: false })).toContain(
      "Sem conexão",
    );
  });

  it("sem a página guardada no aparelho, avisa que ela não abre de novo", () => {
    for (const semSessao of [true, false]) {
      expect(avisoDeFechar({ semSessao, abreSemRede: false })).toContain(
        "não abre de novo sem internet",
      );
    }
  });

  it("com a página guardada, não diz mais que ela não abre", () => {
    for (const semSessao of [true, false]) {
      expect(avisoDeFechar({ semSessao, abreSemRede: true })).not.toContain(
        "não abre de novo",
      );
    }
    expect(avisoDeFechar({ semSessao: false, abreSemRede: true })).toContain(
      ENDERECO_SEM_SINAL,
    );
    expect(avisoDeFechar({ semSessao: true, abreSemRede: true })).toContain(
      "pela metade se perdem",
    );
  });
});
