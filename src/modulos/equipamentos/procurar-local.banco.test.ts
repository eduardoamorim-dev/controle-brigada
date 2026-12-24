import "@/db/teste/ambiente";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import {
  arvoreDaEdificacao,
  estruturaDaEmpresa,
} from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { listarEquipamentos, procurarLocais } from "./consulta";

vi.mock("server-only", () => ({}));

const ip = ipAleatorio();
const usuarios: string[] = [];

afterAll(async () => {
  await apagarUsuarios(usuarios);
}, 120_000);

async function empresa(predios: number, pavimentos = ["Térreo"]) {
  const conta = await criarContaConfirmada(emailAleatorio(), "x".repeat(20));
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Procura",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(conta.id);
  if (!contexto) throw new Error("sem empresa");
  const { ator } = contexto;
  const [matriz] = await estruturaDaEmpresa(ator);
  for (let i = 1; i <= predios; i++) {
    await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome: `Prédio ${i}`, pavimentos },
      ip,
    );
  }
  return ator;
}

/** Abaixo de cada pavimento: 6 setores, 7 áreas e 8 subáreas em cada. */
async function encher(ator: Ator) {
  const nivel = (tipo: string, quantos: number, marca: string) =>
    comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`insert into local (organizacao_id, edificacao_id, pai_id,
          tipo, nome, ordem)
        select organizacao_id, edificacao_id, id, ${tipo},
          rpad(${marca}::text || ' número ' || i || ' ', 65, 'ção técnica '), i
          from local, generate_series(1, ${sql.raw(String(quantos))}) i
         where ${
           marca === "Setor"
             ? sql`pai_id is null`
             : sql`nome like ${marca === "Área" ? "Setor%" : "Área%"}`
         }`),
    );
  await nivel("setor", 6, "Setor");
  await nivel("area", 7, "Área");
  await nivel("area", 8, "Subárea");
}

describe("procurar local com a empresa no teto", () => {
  it("30 buscas juntas não param as outras empresas", async () => {
    const grande = await empresa(10, ["1", "2", "3", "4", "5"]);
    await encher(grande);
    const outra = await empresa(1);
    const dono = new (await import("pg")).Client({
      connectionString: urlDoDono(),
    });
    await dono.connect();
    await dono.query("analyze local, edificacao, unidade, equipamento");
    await dono.end();

    const listar = async () => {
      const antes = performance.now();
      await listarEquipamentos(outra, "extintor");
      return performance.now() - antes;
    };
    const sozinha = await listar();
    const antes = performance.now();
    await procurarLocais(grande, "não existe");
    const uma = performance.now() - antes;

    const inicio = performance.now();
    let acabou = false;
    // O que nada acha é o mais caro: desce a árvore inteira.
    const buscas = Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        procurarLocais(grande, i % 2 ? "não existe" : "subarea setor numero 6"),
      ),
    ).finally(() => {
      acabou = true;
    });
    const daOutra = procurarLocais(outra, "");
    const esperas: number[] = [];
    while (!acabou) esperas.push(await listar());
    const todas = await buscas;
    const juntas = performance.now() - inicio;
    console.log(
      `[local] uma ${Math.round(uma)} ms; 30 juntas ${Math.round(juntas)} ms; ` +
        `outra empresa sozinha ${Math.round(sozinha)} ms, no meio até ${Math.round(Math.max(...esperas))} ms (${esperas.length} leituras)`,
    );
    expect(Math.max(...esperas)).toBeLessThan(1_000);
    expect(todas[0].locais).toHaveLength(20);
    expect(todas[1].locais).toEqual([]);
    // Cada empresa só recebe os locais dela, mesmo buscando na mesma hora.
    expect((await daOutra).locais.map((l) => l.caminho)).toEqual([["Térreo"]]);

    // A árvore de um prédio inteiro (quase 2 mil locais), pedida 30 vezes.
    const [matriz] = await estruturaDaEmpresa(grande);
    const predio = matriz.edificacoes[0].id;
    const piores: number[] = [];
    for (let rodada = 0; rodada < 3; rodada++) {
      let pronto = false;
      const arvores = Promise.all(
        Array.from({ length: 30 }, () => arvoreDaEdificacao(grande, predio)),
      ).finally(() => {
        pronto = true;
      });
      const demoras: number[] = [];
      while (!pronto) demoras.push(await listar());
      expect((await arvores)[0]?.edificacao.locais).toHaveLength(5);
      piores.push(Math.round(Math.max(...demoras)));
    }
    console.log(
      `[local] 30 árvores: outra empresa até ${piores.join(", ")} ms`,
    );
    // Sozinho fica perto de 100 ms; sem dividir a leitura, passa de 1 s.
    expect(Math.min(...piores)).toBeLessThan(300);

    // Nada fica guardado: a mudança aparece na busca seguinte.
    await comContexto(contextoDe(outra), (tx) =>
      tx.execute(sql`update local set nome = 'Cobertura'`),
    );
    expect((await procurarLocais(outra)).locais[0].caminho).toEqual([
      "Cobertura",
    ]);
  }, 240_000);
});
