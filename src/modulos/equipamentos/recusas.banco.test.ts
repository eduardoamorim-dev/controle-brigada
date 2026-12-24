import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { criarLocais } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { mover, procurarLocais } from "./acoes";
import { adicionarEquipamentos } from "./cadastro";

const sessao = vi.hoisted(() => ({ ator: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/modulos/identidade/sessao", () => ({
  exigirContexto: async () => ({ ator: sessao.ator }),
}));
vi.mock("@/modulos/identidade/ip", () => ({
  ipDaRequisicao: async () => "10.0.0.1",
}));

const ip = ipAleatorio();
const usuarios: string[] = [];
let ator: Ator;
let item: string;
let destino: string;

afterAll(async () => {
  await apagarUsuarios(usuarios);
}, 60_000);

beforeAll(async () => {
  const conta = await criarContaConfirmada(emailAleatorio(), "x".repeat(20));
  usuarios.push(conta.id);
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Recusas",
    nomeDaUnidade: "Filial Centro",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(conta.id);
  if (!contexto) throw new Error("sem empresa");
  ator = contexto.ator;
  sessao.ator = ator;
  const [filial] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const { id } = await criarEdificacao(
    ator,
    { unidadeId: filial.id, nome: "Galpão", pavimentos: ["Térreo"] },
    ip,
  );
  await criarLocais(
    ator,
    { edificacaoId: id, paiId: null, tipo: "pavimento", nomes: ["Mezanino"] },
    ip,
  );
  const locais = await comContexto(ator, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, id)),
  );
  const onde = (nome: string) => locais.find((l) => l.nome === nome)?.id ?? "";
  destino = onde("Mezanino");
  [item] = (
    await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo: "EXT-1",
        localId: onde("Térreo"),
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    )
  ).ids;
}, 60_000);

function pedido(id: string, versao: number) {
  const f = new FormData();
  f.set("chave", randomUUID());
  f.set("item", `${id}:${versao}`);
  f.set("localId", destino);
  return f;
}

describe("o que a tela recebe", () => {
  it("versão velha e item fora do alcance vêm com código e a mesma frase", async () => {
    expect(await mover({}, pedido(item, 99))).toMatchObject({
      recusa: "versao",
      erro: "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.",
    });
    expect(await mover({}, pedido(randomUUID(), 1))).toMatchObject({
      recusa: "indisponivel",
      erro: "Este equipamento não está mais disponível. Recarregue a página.",
    });
    const semPermissao = { ...ator, concessoes: [] };
    sessao.ator = semPermissao;
    const recusada = await mover({}, pedido(item, 1));
    sessao.ator = ator;
    expect(recusada.erro).toBeTruthy();
    expect(recusada.recusa).toBeUndefined();
    const certo = await mover({}, pedido(item, 1));
    expect(certo.erro).toBeUndefined();
    expect(certo.recusa).toBeUndefined();
  });

  it("a busca de local acha pelo nome da unidade, no alcance de quem busca", async () => {
    const achados = async (texto: string) =>
      (await procurarLocais(texto)).locais.map((l) => l.caminho.join("/"));
    expect((await achados("filial")).sort()).toEqual(["Mezanino", "Térreo"]);
    expect(await achados("centro galpao mezanino")).toEqual(["Mezanino"]);
    expect(await achados("matriz")).toEqual([]);
    // Sem prédio no alcance, o nome da unidade não acha nada.
    sessao.ator = {
      ...ator,
      concessoes: [
        {
          permissao: "equipamentos.editar",
          unidadeId: randomUUID(),
          edificacaoId: null,
        },
      ],
    };
    expect(await achados("filial")).toEqual([]);
    sessao.ator = ator;
  });

  it("item visto sem poder mexer: 'permissao'; sem vê-lo: 'indisponivel'", async () => {
    // Uma pessoa de verdade: a gravação relê os cargos no banco.
    const conta = await criarContaConfirmada(emailAleatorio(), "x".repeat(20));
    usuarios.push(conta.id);
    const [filial] = await comContexto(ator, (tx) => tx.select().from(unidade));
    const { id: anexo } = await criarEdificacao(
      ator,
      { unidadeId: filial.id, nome: "Anexo", pavimentos: ["Térreo"] },
      ip,
    );
    const [noAnexo] = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.edificacaoId, anexo)),
    );
    const [{ edificacaoId: galpao }] = await comContexto(ator, (tx) =>
      tx.select().from(local).where(eq(local.id, destino)),
    );
    const { organizacaoId } = ator;
    const cargos: { cargoId: string; edificacaoId: string }[] = [];
    for (const [permissao, edificacaoId] of [
      ["equipamentos.editar", anexo],
      ["equipamentos.ver", galpao],
    ] as const) {
      const { id } = await criarCargo(
        ator,
        { nome: permissao, descricao: "", permissoes: [permissao] },
        ip,
      );
      cargos.push({ cargoId: id, edificacaoId });
    }
    const membroId = await comContexto(ator, async (tx) => {
      const [m] = await tx
        .insert(membro)
        .values({ organizacaoId, usuarioId: conta.id })
        .returning();
      await tx.insert(atribuicaoCargo).values(
        cargos.map((c) => ({
          ...c,
          organizacaoId,
          membroId: m.id,
          unidadeId: filial.id,
        })),
      );
      return m.id;
    });
    const dele = await carregarContextoDaEmpresa(conta.id);
    if (!dele) throw new Error("sem acesso");
    sessao.ator = dele.ator;

    const paraOAnexo = () => {
      const f = pedido(item, 2);
      f.set("localId", noAnexo.id);
      return f;
    };
    const frase = "Você não tem permissão para fazer isso.";
    expect(await mover({}, paraOAnexo())).toMatchObject({
      erro: frase,
      recusa: "permissao",
    });
    // O destino sem permissão não é o caso: não há item para reler.
    const semItem = await mover({}, pedido(randomUUID(), 1));
    expect(semItem.recusa).toBe("indisponivel");
    await comContexto(ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(
          and(
            eq(atribuicaoCargo.membroId, membroId),
            eq(atribuicaoCargo.edificacaoId, galpao),
          ),
        ),
    );
    const invisivel = await mover({}, paraOAnexo());
    expect(invisivel).toMatchObject({
      recusa: "indisponivel",
      erro: "Este equipamento não está mais disponível. Recarregue a página.",
    });
    sessao.ator = ator;
  });
});
