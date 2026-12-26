import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDaAplicacao, urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { editarCargo } from "@/modulos/organizacoes/cargos";
import { chaveDaFila } from "@/modulos/organizacoes/chave-da-fila";
import {
  acessoAEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import {
  atualizarChefe,
  NADA_A_FAZER,
  PERMISSOES_NOVAS,
  SO_SIMULADO,
} from "./cargo-do-chefe";
import { abrirDono } from "./dono";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);
vi.mock(
  "next/navigation",
  async () => (await import("@/db/teste/requisicao")).nextNavigation,
);

const usuarios: string[] = [];
let dono: Client;
let app: Client;
beforeAll(async () => {
  dono = await abrirDono(urlDoDono());
  app = new Client({ connectionString: urlDaAplicacao() });
  await app.connect();
});
afterAll(async () => {
  await aguardarEnvios();
  await dono.end();
  await app.end();
  await apagarUsuarios(usuarios);
}, 60_000);

const ip = ipAleatorio();

/** Uma empresa como as de antes: o Chefe sem as permissões novas. */
async function empresaAntiga() {
  const nome = `Antiga ${randomUUID().slice(0, 8)}`;
  const conta = await criarContaConfirmada(
    emailAleatorio(),
    "senha-de-teste-bem-longa",
  );
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip,
  });
  const acesso = await acessoAEmpresa(conta.id);
  if (acesso.situacao !== "ativa") throw new Error("sem empresa");
  const { ator } = acesso.contexto;
  const chefe = (await listarCargos(ator)).find(
    (c) => c.nome === "Chefe de brigada",
  );
  if (!chefe) throw new Error("sem o cargo de fábrica");
  await dono.query(
    "delete from public.cargo_permissao where cargo_id = $1 and permissao = any($2)",
    [chefe.id, PERMISSOES_NOVAS],
  );
  return { id: ator.organizacaoId, nome, ator, chefe: chefe.id };
}

type Antiga = Awaited<ReturnType<typeof empresaAntiga>>;

async function rodar(empresas: Antiga[], resposta = "") {
  const ditos: string[] = [];
  const ok = await atualizarChefe(
    {
      async perguntar(p: string) {
        ditos.push(p);
        return resposta;
      },
      async perguntarEmSegredo() {
        return "";
      },
      dizer: (r: string) => void ditos.push(r),
    },
    dono,
    async () => empresas.map(({ id, nome }) => ({ id, nome })),
  );
  return { ok, tudo: ditos.join("\n") };
}

const permissoes = async (e: Antiga) =>
  (
    await dono.query<{ permissao: string }>(
      "select permissao from public.cargo_permissao where cargo_id = $1 order by permissao",
      [e.chefe],
    )
  ).rows.map((r) => r.permissao);

const novas = async (e: Antiga) =>
  (await permissoes(e)).filter((p) =>
    (PERMISSOES_NOVAS as readonly string[]).includes(p),
  );

const trilha = async (e: Antiga) =>
  (
    await dono.query(
      "select ator_usuario_id, ip, alvo_id, dados from public.auditoria where organizacao_id = $1 and acao = 'cargo.atualizado_pelo_suporte'",
      [e.id],
    )
  ).rows;

/** Editar pela tela: é o que deixa o rastro de cargo mexido. */
async function editar(e: Antiga, nome = "Chefe de brigada") {
  const atual = (await listarCargos(e.ator)).find((c) => c.id === e.chefe);
  if (!atual) throw new Error("sem cargo");
  await editarCargo(
    e.ator,
    e.chefe,
    {
      nome,
      descricao: "como a gente usa",
      permissoes: atual.permissoes,
      versao: atual.versao,
    },
    ip,
  );
}

describe("levar as permissões novas ao Chefe das empresas que já existem", () => {
  it("simula sem gravar, aplica com a palavra, e repetir não muda nada", async () => {
    const a = await empresaAntiga();
    const antes = await permissoes(a);
    for (const resposta of ["", "aplicar", "s"]) {
      const r = await rodar([a], resposta);
      expect(r.tudo).toContain(`Acrescentar  ${a.id}  ${a.nome}`);
      expect(r.tudo).toContain(SO_SIMULADO);
    }
    expect(await permissoes(a)).toEqual(antes);
    expect(await trilha(a)).toEqual([]);

    expect((await rodar([a], "APLICAR")).tudo).toContain("1 atualizadas.");
    expect(await permissoes(a)).toEqual([...antes, ...PERMISSOES_NOVAS].sort());
    const linhas = await trilha(a);
    expect(linhas).toEqual([
      {
        ator_usuario_id: null,
        ip: null,
        alvo_id: a.chefe,
        dados: {
          antes: { nome: "Chefe de brigada", permissoes: antes },
          depois: {
            nome: "Chefe de brigada",
            permissoes: [...antes, ...PERMISSOES_NOVAS],
          },
        },
      },
    ]);
    const { itens } = await listarAuditoria(a.ator, { area: "cargos" });
    expect(itens[0]).toMatchObject({
      acao: "cargo.atualizado_pelo_suporte",
      autor: { tipo: "suporte" },
      campos: { alvo: "Chefe de brigada", mais: 4, menos: 0 },
    });

    const repetido = await rodar([a], "APLICAR");
    expect(repetido.tudo).toContain(NADA_A_FAZER);
    expect(await trilha(a)).toHaveLength(1);
  });

  it("cargo editado ou renomeado pela empresa não é mexido, e é listado", async () => {
    const editado = await empresaAntiga();
    const renomeado = await empresaAntiga();
    const intacto = await empresaAntiga();
    await editar(editado);
    await editar(renomeado, "Líder de turno");
    const r = await rodar([editado, renomeado, intacto], "APLICAR");
    expect(r.tudo).toContain(`Editado  ${editado.id}`);
    expect(r.tudo).toContain(`Editado  ${renomeado.id}`);
    expect(r.tudo).toContain("cargo Líder de turno: equipamentos.excluir");
    expect(r.tudo).toContain("1 para atualizar, 2 editados");
    for (const e of [editado, renomeado]) {
      expect(await novas(e)).toEqual([]);
      expect(await trilha(e)).toEqual([]);
    }
    expect(await novas(intacto)).toHaveLength(4);
  });

  it("só toca na empresa da lista, e só no cargo de fábrica", async () => {
    const a = await empresaAntiga();
    const b = await empresaAntiga();
    const outrosDe = async () =>
      (
        await dono.query(
          "select c.nome, p.permissao from public.cargo c join public.cargo_permissao p on p.cargo_id = c.id where c.organizacao_id = $1 and c.id <> $2 order by 1, 2",
          [a.id, a.chefe],
        )
      ).rows;
    const antes = await outrosDe();
    await rodar([a], "APLICAR");
    expect(await novas(a)).toHaveLength(4);
    expect(await novas(b)).toEqual([]);
    expect(await trilha(b)).toEqual([]);
    expect(await outrosDe()).toEqual(antes);
    // Cargo da empresa com o mesmo nome não é o de fábrica.
    await dono.query(
      "update public.cargo set de_fabrica = false where id = $1",
      [b.chefe],
    );
    expect((await rodar([b], "APLICAR")).tudo).toContain(
      "1 sem o cargo de fábrica",
    );
    expect(await novas(b)).toEqual([]);
  });

  it("editado entre a simulação e a confirmação fica de fora", async () => {
    const a = await empresaAntiga();
    const ditos: string[] = [];
    await atualizarChefe(
      {
        async perguntar() {
          await editar(a);
          return "APLICAR";
        },
        async perguntarEmSegredo() {
          return "";
        },
        dizer: (r: string) => void ditos.push(r),
      },
      dono,
      async () => [{ id: a.id, nome: a.nome }],
    );
    expect(ditos.join("\n")).toContain(`Mudou no meio, ficou de fora: ${a.id}`);
    expect(await novas(a)).toEqual([]);
  });

  it("empresa gravando: espera a fila, desiste nela e faz as outras", async () => {
    const presa = await empresaAntiga();
    const livre = await empresaAntiga();
    await app.query("begin");
    await app.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      chaveDaFila(presa.id),
    ]);
    try {
      const r = await rodar([presa, livre], "APLICAR");
      expect(r.ok).toBe(false);
      expect(r.tudo).toContain(`FALHOU ${presa.id}`);
      expect(await novas(presa)).toEqual([]);
      expect(await novas(livre)).toHaveLength(4);
    } finally {
      await app.query("rollback");
    }
  }, 30_000);

  it("sem lista de fora, enxerga as empresas do banco (só simula)", async () => {
    const a = await empresaAntiga();
    const ditos: string[] = [];
    await atualizarChefe(
      {
        perguntar: async () => "",
        perguntarEmSegredo: async () => "",
        dizer: (r: string) => void ditos.push(r),
      },
      dono,
    );
    expect(ditos.join("\n")).toContain(`Acrescentar  ${a.id}`);
    expect(await novas(a)).toEqual([]);
  }, 60_000);
});
