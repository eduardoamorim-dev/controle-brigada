import { describe, expect, it, vi } from "vitest";
import type { Transacao } from "@/db/cliente";
import type { Ator } from "@/modulos/organizacoes/pode";
import { AcessoNegado } from "@/modulos/organizacoes/pode";
import { EDITAR, exigirNasEdificacoes, SEM_ESTE, VER } from "./comum";

vi.mock("server-only", () => ({}));
// Lê o ambiente ao carregar, e este teste não tem banco.
vi.mock("@/modulos/comum/resumo", () => ({ resumoDe: () => "" }));
vi.mock("@/modulos/auditoria/registrar", () => ({
  registrarAuditoria: () => {},
}));
// Sem banco: o prédio tem o próprio nome como id, e a unidade é sempre a mesma.
vi.mock("@/modulos/organizacoes/servico", () => ({
  alcanceDaEdificacao: async (_ator: unknown, id: string) => ({
    unidadeId: "u",
    edificacaoId: id,
  }),
}));

const ator: Ator = {
  usuarioId: "u",
  organizacaoId: "o",
  membroId: "m",
  concessoes: [
    { permissao: EDITAR, unidadeId: "u", edificacaoId: "meu" },
    { permissao: VER, unidadeId: "u", edificacaoId: "so-vejo" },
  ],
};

const conferir = (predios: string[]) =>
  exigirNasEdificacoes({} as Transacao, ator, EDITAR, predios);

describe("vários prédios de uma vez", () => {
  it("um oculto responde que não há, em qualquer ordem", async () => {
    // Se a permissão saísse antes, a resposta diria que o outro item existe.
    for (const predios of [
      ["so-vejo", "oculto"],
      ["oculto", "so-vejo"],
    ]) {
      await expect(conferir(predios)).rejects.toThrow(SEM_ESTE);
    }
  });

  it("todos vistos: sem permissão em um, recusa; com em todos, passa", async () => {
    await expect(conferir(["meu", "so-vejo"])).rejects.toThrow(AcessoNegado);
    await expect(conferir(["meu", "meu"])).resolves.toBeUndefined();
  });
});
