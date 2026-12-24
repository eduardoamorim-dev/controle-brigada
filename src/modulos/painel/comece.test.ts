import { describe, expect, it } from "vitest";
import {
  comecePorAqui,
  type MinhaRonda,
  type Situacoes,
  semRepetir,
  tipoDePainel,
} from "./comece";

const nada = { total: 0, unico: null };
const vazio: Situacoes = {
  podeEditar: true,
  podeTratar: true,
  rondaFechando: null,
  graveSemResponsavel: nada,
  minhasForaDoPrazo: nada,
  justificativas: { total: 0, rondaId: null },
  vencidos: nada,
  outrasForaDoPrazo: nada,
  minhasRondas: [],
  minhasNoPrazo: { ...nada, ate: null },
  livre: null,
  vencendo: { ...nada, primeiro: null },
  semData: nada,
};
const um = { total: 1, unico: null };
const ronda: MinhaRonda = {
  rondaId: "r1",
  tipo: "extintor",
  unidade: "Matriz",
  edificacoes: ["Sede"],
  pavimentos: ["1º andar"],
  faltam: 12,
  fazerAte: "2026-12-31",
  comecou: false,
};

describe("comece por aqui", () => {
  const tudo: Situacoes = {
    ...vazio,
    rondaFechando: {
      rondaId: "r1",
      tipo: "extintor",
      faltam: 4,
      dias: 1,
      possoInspecionar: true,
    },
    graveSemResponsavel: um,
    minhasForaDoPrazo: um,
    justificativas: { total: 1, rondaId: "r1" },
    vencidos: um,
    outrasForaDoPrazo: um,
    minhasRondas: [ronda],
    minhasNoPrazo: { ...um, ate: "2026-12-26" },
    livre: { rondaId: "r2", tipo: "alarme", pavimento: "3º andar", faltam: 4 },
    vencendo: { ...um, primeiro: null },
    semData: um,
  };

  it("segue a ordem das onze linhas", () => {
    const limpa: Partial<Situacoes>[] = [
      { rondaFechando: null },
      { graveSemResponsavel: nada },
      { minhasForaDoPrazo: nada },
      { justificativas: { total: 0, rondaId: null } },
      { vencidos: nada },
      { outrasForaDoPrazo: nada },
      { minhasRondas: [] },
      { minhasNoPrazo: { ...nada, ate: null } },
      { livre: null },
      { vencendo: { ...nada, primeiro: null } },
      { semData: nada },
    ];
    let s = tudo;
    const ordem = [comecePorAqui(s)?.situacao];
    for (const passo of limpa) {
      s = { ...s, ...passo };
      ordem.push(comecePorAqui(s)?.situacao);
    }
    expect(ordem).toEqual([
      "ronda_fechando",
      "grave_sem_responsavel",
      "minhas_fora_do_prazo",
      "justificativas",
      "vencidos",
      "outras_fora_do_prazo",
      "meus_pavimentos",
      "minhas_no_prazo",
      "pavimentos_livres",
      "vencendo",
      "sem_data",
      undefined,
    ]);
  });

  it("pula o que a pessoa não pode resolver", () => {
    const consulta = {
      ...vazio,
      podeEditar: false,
      podeTratar: false,
      graveSemResponsavel: um,
      vencidos: um,
      outrasForaDoPrazo: um,
      semData: um,
    };
    expect(comecePorAqui(consulta)).toBeNull();
  });

  it("É seu tira só o que já está no cartão do alto", () => {
    const outra = { ...ronda, rondaId: "r2", fazerAte: "2027-01-10" };
    const minhas = { total: 3, foraDoPrazo: 1, ate: "2026-12-26" };
    // O cartão mostra a primeira ronda: a outra continua em "É seu".
    const comece = comecePorAqui({ ...vazio, minhasRondas: [ronda, outra] });
    expect(semRepetir(comece, [ronda, outra], minhas)).toEqual({
      rondas: [outra],
      ncs: minhas,
    });
    // Uma fora do prazo no cartão: as duas no prazo continuam.
    const atrasada = comecePorAqui({
      ...vazio,
      minhasForaDoPrazo: um,
      minhasRondas: [ronda],
    });
    expect(semRepetir(atrasada, [ronda], minhas)).toEqual({
      rondas: [ronda],
      ncs: { total: 2, foraDoPrazo: 0, ate: "2026-12-26" },
    });
    const noPrazo = comecePorAqui({
      ...vazio,
      minhasNoPrazo: { total: 2, unico: null, ate: "2026-12-26" },
    });
    expect(
      semRepetir(noPrazo, [], { total: 2, foraDoPrazo: 0, ate: null }).ncs,
    ).toBeNull();
  });
});

describe("qual painel", () => {
  const com = (...permissoes: string[]) =>
    tipoDePainel({
      usuarioId: "u",
      organizacaoId: "o",
      membroId: "m",
      concessoes: permissoes.map((permissao) => ({
        permissao: permissao as "rondas.ver",
        unidadeId: null,
        edificacaoId: null,
      })),
    });

  it("vai pela permissão, não pelo nome do cargo", () => {
    expect(com()).toBe("sem_cargo");
    expect(com("rondas.inspecionar", "rondas.ver")).toBe("faz");
    expect(com("rondas.inspecionar", "equipamentos.editar")).toBe("cuida");
    // Só consulta, como o Auditor.
    expect(com("equipamentos.ver", "rondas.ver")).toBe("cuida");
  });
});
