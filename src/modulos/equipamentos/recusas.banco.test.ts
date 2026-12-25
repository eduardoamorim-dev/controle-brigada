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
import { mover, procurarLocais, registrarServico } from "./acoes";
import { adicionarEquipamentos, editarEquipamento } from "./cadastro";
import { Retirado } from "./comum";
import { equipamentosParaMarcar } from "./consulta";
import {
  corrigirData,
  enviarParaManutencao,
  retirarDeUso,
  voltarAoUso,
  voltarDaManutencao,
} from "./operacoes";
import { equipamento } from "./schema";

const sessao = vi.hoisted(() => ({ ator: null as unknown }));

vi.mock("server-only", () => ({}));
// `io` é o que a leitura da sessão espera antes de ir ao banco: fora do
// Next resolve na hora.
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  io: async () => {},
}));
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
  it("lote com um retirado: diz qual, e a releitura o deixa fora", async () => {
    const [{ localId }] = await comContexto(ator, (tx) =>
      tx.select().from(equipamento).where(eq(equipamento.id, item)),
    );
    const { ids } = await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 3,
        codigo: "LOTE-1",
        localId,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
    const servico = (marcados: string[]) => {
      const f = new FormData();
      f.set("chave", randomUUID());
      for (const id of marcados) f.append("id", id);
      f.set("feitoEm", "2026-01-10");
      f.set("servico", "recarga");
      f.set("recarga.venceEm", "2027-01-10");
      f.set("empresa", "");
      return f;
    };
    const retira = (id: string) =>
      retirarDeUso(ator, id, { versao: 1, motivo: "condenado" }, ip);
    await retira(ids[1]);
    expect(await registrarServico({}, servico(ids))).toMatchObject({
      recusa: "indisponivel",
      erro: "LOTE-2 foi retirado de uso. Tire-o da seleção para continuar.",
    });
    // Sozinho, não precisa dizer qual.
    expect(await registrarServico({}, servico([ids[1]]))).toMatchObject({
      recusa: "indisponivel",
      erro: "Este equipamento foi retirado de uso. Volte ao uso antes de mudar.",
    });
    // Mover usa a mesma conferência.
    const f = new FormData();
    f.set("chave", randomUUID());
    for (const id of ids) f.append("item", `${id}:${id === ids[1] ? 2 : 1}`);
    f.set("localId", destino);
    expect(await mover({}, f)).toMatchObject({
      recusa: "indisponivel",
      erro: "LOTE-2 foi retirado de uso. Tire-o da seleção para continuar.",
    });
    await retira(ids[2]);
    expect((await registrarServico({}, servico(ids))).erro).toBe(
      "LOTE-2 e mais 1 foram retirados de uso. Tire-os da seleção para continuar.",
    );
    // O que a tela relê para remontar o lote não traz os retirados.
    const marcaveis = (await equipamentosParaMarcar(ator, null)).itens.map(
      (i) => i.id,
    );
    expect(marcaveis).toContain(ids[0]);
    expect(marcaveis).not.toContain(ids[1]);
    expect(marcaveis).not.toContain(ids[2]);
    const certo = await registrarServico(
      {},
      servico(ids.filter((id) => marcaveis.includes(id))),
    );
    expect([certo.erro, certo.recusa]).toEqual([undefined, undefined]);
  });

  it("retirado por outra pessoa: a tela com a versão velha ouve que foi retirado", async () => {
    const [{ localId }] = await comContexto(ator, (tx) =>
      tx.select().from(equipamento).where(eq(equipamento.id, item)),
    );
    const { ids } = await adicionarEquipamentos(
      ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 2,
        codigo: "TARDE-1",
        localId,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
    const [saiu, ficou] = ids;
    // A tela leu a versão 1; outra pessoa retirou, e a versão foi a 2.
    await retirarDeUso(ator, saiu, { versao: 1, motivo: "condenado" }, ip);
    const RETIRADO =
      "Este equipamento foi retirado de uso. Volte ao uso antes de mudar.";
    const MUDOU =
      "Isto mudou enquanto você editava. Recarregue a página para ver como ficou.";
    const frase = async (acao: () => Promise<unknown>) => {
      try {
        await acao();
      } catch (erro) {
        return [(erro as Error).message, erro instanceof Retirado];
      }
      return null;
    };
    for (const versao of [1, 2]) {
      expect(await mover({}, pedido(saiu, versao))).toMatchObject({
        recusa: "indisponivel",
        erro: RETIRADO,
      });
      const tentativas = [
        () =>
          corrigirData(
            ator,
            saiu,
            { prazo: "recarga", venceEm: "2027-01-10", versao },
            ip,
          ),
        () => enviarParaManutencao(ator, saiu, { versao }, ip),
        () => voltarDaManutencao(ator, saiu, { versao }, ip),
        () =>
          editarEquipamento(
            ator,
            saiu,
            {
              versao,
              codigo: "TARDE-1",
              atributos: { agente: "po_abc", carga: "6" },
            },
            ip,
          ),
      ];
      for (const tentativa of tentativas) {
        expect(await frase(tentativa)).toEqual([RETIRADO, true]);
      }
    }
    // No lote, diz qual saiu, mesmo com a versão velha dele.
    const f = new FormData();
    f.set("chave", randomUUID());
    f.append("item", `${saiu}:1`);
    f.append("item", `${ficou}:1`);
    f.set("localId", destino);
    expect(await mover({}, f)).toMatchObject({
      recusa: "indisponivel",
      erro: "TARDE-1 foi retirado de uso. Tire-o da seleção para continuar.",
    });
    // Versão velha de quem NÃO foi retirado continua "isto mudou".
    expect(await mover({}, pedido(ficou, 9))).toMatchObject({
      recusa: "versao",
      erro: MUDOU,
    });
    expect(
      await frase(() => enviarParaManutencao(ator, ficou, { versao: 9 }, ip)),
    ).toEqual([MUDOU, false]);
    // E quem quer voltar ao uso com a versão velha também: o retirado é o
    // que ela espera ali.
    expect(
      await frase(() => voltarAoUso(ator, saiu, { versao: 1 }, ip)),
    ).toEqual([MUDOU, false]);
    expect(
      await frase(() =>
        retirarDeUso(ator, saiu, { versao: 1, motivo: "condenado" }, ip),
      ),
    ).toEqual([MUDOU, false]);
  });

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
    // Local de prédio que a pessoa não vê e local que não existe: a mesma
    // resposta, no mesmo campo.
    const [doAnexo] = (
      await adicionarEquipamentos(
        ator,
        {
          chave: randomUUID(),
          tipo: "extintor",
          quantidade: 1,
          codigo: "ANX-1",
          localId: noAnexo.id,
          atributos: { agente: "po_abc", carga: "6" },
        },
        ip,
      )
    ).ids;
    const daqui = (localId: string) => {
      const f = pedido(doAnexo, 1);
      f.set("localId", localId);
      return f;
    };
    // `destino` fica no Galpão, que ela deixou de ver.
    const oculto = await mover({}, daqui(destino));
    const inexistente = await mover({}, daqui(randomUUID()));
    expect(oculto.campos?.localId).toBeTruthy();
    expect([oculto.campos, oculto.erro, oculto.recusa]).toEqual([
      inexistente.campos,
      inexistente.erro,
      inexistente.recusa,
    ]);
    expect(oculto.erro).toBeUndefined();
    const invisivel = await mover({}, paraOAnexo());
    expect(invisivel).toMatchObject({
      recusa: "indisponivel",
      erro: "Este equipamento não está mais disponível. Recarregue a página.",
    });
    sessao.ator = ator;
  });
});
