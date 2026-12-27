import { describe, expect, it } from "vitest";
import {
  CONFIGURACOES_NO_COMECO,
  enderecoDeConfiguracoes,
  enderecoDoCargo,
  enderecoDoNovoCargo,
  enderecoNovoDaAuditoria,
  enderecoNovoDoCargo,
  enderecoNovoDoCargoNovo,
  enderecoNovoDosCargos,
  enderecoNovoDosDados,
  lerEstadoDeConfiguracoes,
} from "./endereco-de-configuracoes";

const ID = "3f8b2c1a-9d4e-4f6a-8b2c-1a9d4e4f6a8b";
const HOJE = "2026-12-27";

const ler = (p: Record<string, string | string[]>) =>
  lerEstadoDeConfiguracoes(p, HOJE);
const daAuditoria = (p: Record<string, string>) =>
  ler({ ...p, aba: "auditoria" }).filtros;

describe("o endereço de Configurações", () => {
  it("sem nada, é a aba Empresa, e o começo não escreve nada", () => {
    expect(ler({})).toEqual(CONFIGURACOES_NO_COMECO);
    expect(ler({ aba: "outra" })).toEqual(CONFIGURACOES_NO_COMECO);
    expect(enderecoDeConfiguracoes()).toBe("/configuracoes");
    expect(enderecoDeConfiguracoes({ aba: "cargos" })).toBe(
      "/configuracoes?aba=cargos",
    );
  });

  it("os filtros da Auditoria vão e voltam", () => {
    const filtros = {
      periodo: "datas",
      de: "2026-12-01",
      ate: "2026-12-20",
      pessoa: ID,
      area: "pessoas",
      acao: "Ata",
    };
    const escrito = enderecoDeConfiguracoes(
      { aba: "auditoria", filtros },
      HOJE,
    );
    const { searchParams } = new URL(escrito, "http://x");
    expect(ler(Object.fromEntries(searchParams))).toEqual({
      aba: "auditoria",
      filtros,
    });
  });

  it("filtros só existem na aba Auditoria", () => {
    expect(ler({ aba: "cargos", area: "pessoas" }).filtros).toEqual({});
    expect(enderecoDeConfiguracoes({ filtros: { area: "pessoas" } })).toBe(
      "/configuracoes",
    );
  });

  it("período: 30 não se escreve, e datas só válidas e em ordem", () => {
    expect(daAuditoria({ periodo: "30" })).toEqual({});
    expect(daAuditoria({ periodo: "7" })).toEqual({ periodo: "7" });
    expect(daAuditoria({ periodo: "ano" })).toEqual({});
    expect(daAuditoria({ periodo: "datas" })).toEqual({});
    expect(daAuditoria({ periodo: "datas", de: "2026-02-31" })).toEqual({});
    expect(
      daAuditoria({ periodo: "datas", de: "2026-12-10", ate: "2026-12-01" }),
    ).toEqual({});
    // Sem "até", vale hoje: um começo no futuro não serve.
    expect(daAuditoria({ periodo: "datas", de: "2026-12-28" })).toEqual({});
    expect(daAuditoria({ periodo: "datas", ate: "2026-12-01" })).toEqual({
      periodo: "datas",
      ate: "2026-12-01",
    });
    // Datas sem o período "datas" não valem.
    expect(daAuditoria({ de: "2026-12-01" })).toEqual({});
  });

  it("área, ação e pessoa de fora das listas somem", () => {
    expect(daAuditoria({ area: "outra", acao: "Ata" })).toEqual({});
    expect(daAuditoria({ acao: "Ata" })).toEqual({});
    expect(daAuditoria({ area: "cargos", acao: "Ata" })).toEqual({
      area: "cargos",
    });
    expect(daAuditoria({ pessoa: "sistema" })).toEqual({ pessoa: "sistema" });
    expect(daAuditoria({ pessoa: "torto" })).toEqual({});
  });

  it("endereços do cargo: id torto não vira pedaço de endereço", () => {
    expect(enderecoDoNovoCargo()).toBe("/configuracoes/cargos/novo");
    expect(enderecoDoNovoCargo(ID)).toBe(`/configuracoes/cargos/novo?de=${ID}`);
    expect(enderecoDoNovoCargo("../x")).toBe("/configuracoes/cargos/novo");
    expect(enderecoDoCargo(ID)).toBe(`/configuracoes/cargos/${ID}`);
    for (const torto of ["../x", "novo", `${ID}?a=1`]) {
      expect(enderecoDoCargo(torto)).toBe("/configuracoes?aba=cargos");
    }
  });

  it("os cinco endereços antigos desviam", () => {
    expect(enderecoNovoDosDados()).toBe("/configuracoes");
    expect(enderecoNovoDosCargos()).toBe("/configuracoes?aba=cargos");
    expect(enderecoNovoDoCargoNovo({ de: ID })).toBe(
      `/configuracoes/cargos/novo?de=${ID}`,
    );
    expect(enderecoNovoDoCargo(ID)).toBe(`/configuracoes/cargos/${ID}`);
    expect(enderecoNovoDaAuditoria({}, HOJE)).toBe(
      "/configuracoes?aba=auditoria",
    );
    expect(
      enderecoNovoDaAuditoria(
        { periodo: "7", area: "nc", aba: "cargos" },
        HOJE,
      ),
    ).toBe("/configuracoes?aba=auditoria&periodo=7&area=nc");
  });
});
