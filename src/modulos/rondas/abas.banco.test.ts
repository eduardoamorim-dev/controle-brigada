import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { CARGOS_DE_FABRICA } from "@/modulos/organizacoes/permissoes";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { abasDeRondas } from "./abas";
import { listarChecklists, listarRondas, podeLerChecklist } from "./consulta";
import { ABAS_DE_RONDAS, type AbaDeRondas } from "./endereco";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// `abasDeRondas` diz quais abas de /rondas a pessoa vê. A prova é comparar,
// perfil por perfil, com a condição que cada página de hoje usa para abrir.

const SENHA = "senha-de-teste-bem-longa";
const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

let dono: Ator;
let unidadeId: string;
let sede: string;
const perfis: Record<string, Ator> = {};

/** Uma pessoa com um cargo, na empresa inteira ou num lugar. */
async function pessoa(cargoId: string, unidade?: string, predio?: string) {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: unidade ?? null,
      edificacaoId: predio ?? null,
    });
  });
  return atorDe(conta.id);
}
const cargoCom = async (permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

/** O que cada página de hoje decide para a mesma pessoa. */
async function pelasPaginas(ator: Ator): Promise<AbaDeRondas[]> {
  const abre: Record<AbaDeRondas, boolean> = {
    // src/app/(app)/rondas/page.tsx
    rondas: pode(ator, "rondas.ver"),
    // src/app/(app)/rondas/programacao/page.tsx
    programacao: pode(ator, "rondas.ver") || pode(ator, "rondas.planejar"),
    // src/app/(app)/rondas/checklists/page.tsx
    checklists: (await listarChecklists(ator)) !== null,
  };
  return ABAS_DE_RONDAS.filter((aba) => abre[aba]);
}

beforeAll(async () => {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Abas de Rondas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  dono = await atorDe(conta.id);
  unidadeId = (await estruturaDaEmpresa(dono))[0].id;
  sede = (
    await criarEdificacao(
      dono,
      { unidadeId, nome: "Sede", pavimentos: ["Térreo"] },
      ip,
    )
  ).id;

  perfis.Master = dono;
  // Os cargos que toda empresa recebe, como vieram do banco.
  const deFabrica = (await listarCargos(dono)).filter(
    (c) => c.deFabrica && !c.master,
  );
  expect(deFabrica.map((c) => c.nome).sort()).toEqual(
    CARGOS_DE_FABRICA.map((c) => c.nome).sort(),
  );
  for (const c of deFabrica) perfis[c.nome] = await pessoa(c.id);
  // Chefe só de um prédio.
  const chefe = deFabrica.find((c) => c.nome === "Chefe de brigada");
  if (!chefe) throw new Error("sem o cargo Chefe de brigada");
  perfis["Chefe de brigada só na Sede"] = await pessoa(
    chefe.id,
    unidadeId,
    sede,
  );
  perfis["só vê rondas, num prédio"] = await pessoa(
    await cargoCom(["rondas.ver"]),
    unidadeId,
    sede,
  );
  perfis["só faz ronda"] = await pessoa(
    await cargoCom(["rondas.ver", "rondas.inspecionar"]),
    unidadeId,
    sede,
  );
  perfis["só planeja"] = await pessoa(
    await cargoCom(["rondas.planejar"]),
    unidadeId,
  );
  perfis["só edita checklists"] = await pessoa(
    await cargoCom(["rondas.editar_checklists"]),
  );
  perfis["sem acesso a rondas"] = await pessoa(
    await cargoCom(["equipamentos.ver"]),
  );
}, 240_000);

describe("abasDeRondas", () => {
  it("os perfis montados são os esperados", () => {
    expect(Object.keys(perfis).length).toBe(7 + CARGOS_DE_FABRICA.length);
  });

  it("para cada perfil, as abas são as páginas que hoje abrem para ele", async () => {
    for (const [nome, ator] of Object.entries(perfis)) {
      const { abas, primeira } = abasDeRondas(ator);
      expect([nome, abas]).toEqual([nome, await pelasPaginas(ator)]);
      expect([nome, primeira]).toEqual([nome, abas[0] ?? null]);
    }
  });

  it("os perfis que se conhecem pelo nome", () => {
    const de = (nome: string) => abasDeRondas(perfis[nome]).abas;
    const TODAS = ["rondas", "programacao", "checklists"];
    expect(de("Master")).toEqual(TODAS);
    expect(de("Chefe de brigada")).toEqual(TODAS);
    expect(de("Chefe de brigada só na Sede")).toEqual(TODAS);
    // Quem vê rondas abre a Programação (a página já abria) e lê checklists.
    expect(de("só vê rondas, num prédio")).toEqual(TODAS);
    expect(de("só faz ronda")).toEqual(TODAS);
    expect(de("só planeja")).toEqual(["programacao"]);
    expect(de("só edita checklists")).toEqual(["checklists"]);
    expect(de("sem acesso a rondas")).toEqual([]);
    expect(abasDeRondas(perfis["sem acesso a rondas"]).primeira).toBeNull();
  });

  it("mostrar: a aba pedida se a pessoa a vê; senão a primeira; sem nenhuma, null", () => {
    const planeja = abasDeRondas(perfis["só planeja"]);
    expect(planeja.mostrar("programacao")).toBe("programacao");
    expect(planeja.mostrar("rondas")).toBe("programacao");
    expect(planeja.mostrar("checklists")).toBe("programacao");
    const edita = abasDeRondas(perfis["só edita checklists"]);
    expect(edita.mostrar("rondas")).toBe("checklists");
    const master = abasDeRondas(perfis.Master);
    for (const aba of ABAS_DE_RONDAS) expect(master.mostrar(aba)).toBe(aba);
    const semNada = abasDeRondas(perfis["sem acesso a rondas"]);
    for (const aba of ABAS_DE_RONDAS) expect(semNada.mostrar(aba)).toBeNull();
  });

  it("tem alguma aba quem hoje tem algum dos três itens do menu", () => {
    for (const [nome, ator] of Object.entries(perfis)) {
      // src/app/(app)/itens-do-menu.ts: Rondas, Programação e Checklists.
      const noMenu =
        pode(ator, "rondas.ver") ||
        pode(ator, "rondas.planejar") ||
        podeLerChecklist(ator);
      expect([nome, abasDeRondas(ator).abas.length > 0]).toEqual([
        nome,
        noMenu,
      ]);
    }
  });

  it("a aba Rondas abre para quem a lista de rondas aceita, e só para eles", async () => {
    for (const [nome, ator] of Object.entries(perfis)) {
      const ve = abasDeRondas(ator).abas.includes("rondas");
      const aceita = await listarRondas(ator).then(
        () => true,
        (erro) => {
          if (erro instanceof AcessoNegado) return false;
          throw erro;
        },
      );
      expect([nome, ve]).toEqual([nome, aceita]);
    }
  });
});
