import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import {
  atribuicaoCargo,
  edificacao,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { MUDOU } from "./comum";
import { listarDocumentos, listarProcessos } from "./consulta";
import * as docs from "./operacoes";
import * as processos from "./processos";

vi.mock("server-only", () => ({}));

const usuarios: string[] = [];
const ip = ipAleatorio();
const hoje = hojeEmBrasilia();

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
}, 60_000);

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto.ator;
}

async function conta() {
  const c = await criarContaConfirmada(emailAleatorio(), "senha-bem-longa");
  usuarios.push(c.id);
  return c.id;
}

/** Matriz com Sede e Anexo, dispensados de AVCB, e um processo na Sede. */
async function empresa() {
  const usuarioId = await conta();
  await criarOrganizacao({
    usuarioId,
    nomeDaEmpresa: "Ligar",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(usuarioId);
  const [matriz] = await comContexto(ator, (tx) => tx.select().from(unidade));
  const predio = async (nome: string) =>
    (
      await criarEdificacao(
        ator,
        { unidadeId: matriz.id, nome, pavimentos: ["Térreo"] },
        ip,
      )
    ).id;
  const sede = await predio("Sede");
  const anexo = await predio("Anexo");
  // A falta de AVCB tem os testes dela: aqui só interessa o vínculo.
  await comContexto(ator, (tx) =>
    tx.update(edificacao).set({ avcbDispensadoEm: new Date() }),
  );
  const { id: processoId } = await processos.abrirProcesso(
    ator,
    { chave: randomUUID(), edificacaoId: sede, tipo: "avcb" },
    ip,
  );
  return { ator, unidadeId: matriz.id, sede, anexo, processoId };
}

async function pessoa(
  e: Awaited<ReturnType<typeof empresa>>,
  ...cargos: [permissoes: string[], edificacaoId?: string][]
): Promise<Ator> {
  const usuarioId = await conta();
  const { organizacaoId } = e.ator;
  const [m] = await comContexto(e.ator, (tx) =>
    tx
      .insert(membro)
      .values({ organizacaoId, usuarioId, nome: "Pessoa" })
      .returning(),
  );
  for (const [permissoes, edificacaoId] of cargos) {
    const { id: cargoId } = await criarCargo(
      e.ator,
      {
        nome: `Cargo ${randomUUID().slice(0, 8)}`,
        descricao: "",
        permissoes,
      },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: m.id,
        cargoId,
        unidadeId: edificacaoId ? e.unidadeId : null,
        edificacaoId: edificacaoId ?? null,
      }),
    );
  }
  return atorDe(usuarioId);
}

const recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
};

const registros = (ator: Ator, id: string) =>
  comContexto(ator, (tx) =>
    tx
      .select({ acao: auditoria.acao, dados: auditoria.dados })
      .from(auditoria)
      .where(eq(auditoria.alvoId, id))
      .orderBy(auditoria.criadoEm, auditoria.id),
  );

const concluir = (
  a: Awaited<ReturnType<typeof empresa>>,
  versao = 1,
  situacao = "concluido",
) =>
  processos.atualizarProcesso(a.ator, a.processoId, { versao, situacao }, ip);

const doProcesso = async (ator: Ator) =>
  (await listarProcessos(ator, { situacao: "todos" })).itens[0];

/** Um documento cadastrado sem processo, como os de antes dele. */
const solto = async (
  ator: Ator,
  edificacaoId: string,
  mais: Partial<docs.NovoDocumento> = {},
) =>
  (
    await docs.registrarDocumento(
      ator,
      {
        chave: randomUUID(),
        edificacaoId,
        tipo: "avcb",
        emitidoEm: somarDias(hoje, -900),
        venceEm: somarDias(hoje, 400),
        ...mais,
      },
      ip,
    )
  ).id;

/** Outro processo de AVCB concluído na Sede. */
async function outroConcluido(a: Awaited<ReturnType<typeof empresa>>) {
  const { id } = await processos.abrirProcesso(
    a.ator,
    { chave: randomUUID(), edificacaoId: a.sede, tipo: "avcb" },
    ip,
  );
  await processos.atualizarProcesso(
    a.ator,
    id,
    { versao: 1, situacao: "concluido" },
    ip,
  );
  return id;
}

/** A lista, quando o processo ainda aceita; falha o teste se vier recusa. */
const lista = async (ator: Ator, processoId: string) => {
  const r = await docs.documentosParaLigar(ator, processoId);
  if ("recusa" in r) throw new Error(r.recusa);
  return r.itens;
};

const candidatos = async (ator: Ator, processoId: string) =>
  (await lista(ator, processoId)).map((d) => d.id).sort();

/** A resposta inteira de quando não há lista. */
const semLista = (ator: Ator, processoId: string) =>
  docs.documentosParaLigar(ator, processoId);

const ligar = (ator: Ator, id: string, processoId: string, versao = 1) =>
  recusa(() => docs.ligarDocumento(ator, id, { versao, processoId }, ip));

describe("ligar documento que já existia", () => {
  it("lista, liga, não repete, desliga e liga de novo; audita com o processo", async () => {
    const a = await empresa();
    const id = await solto(a.ator, a.sede, { numero: "7" });
    // Em aberto ainda não se oferece.
    expect((await doProcesso(a.ator)).podeLigarDocumento).toBe(false);
    await concluir(a);
    expect((await doProcesso(a.ator)).podeLigarDocumento).toBe(true);
    expect(await lista(a.ator, a.processoId)).toEqual([
      {
        id,
        versao: 1,
        nome: "AVCB nº 7",
        emitidoEm: somarDias(hoje, -900),
        venceEm: somarDias(hoje, 400),
        substituido: false,
      },
    ]);
    const dados = { versao: 1, processoId: a.processoId };
    expect(await docs.ligarDocumento(a.ator, id, dados, ip)).toEqual({
      mudou: true,
    });
    expect(await docs.ligarDocumento(a.ator, id, dados, ip)).toEqual({
      mudou: false,
    });
    expect(await doProcesso(a.ator)).toMatchObject({
      documento: { id, versao: 2, nome: "AVCB nº 7" },
      podeLigarDocumento: false,
      podeDesligarDocumento: true,
    });
    expect((await listarDocumentos(a.ator)).itens[0].processo?.id).toBe(
      a.processoId,
    );
    expect(
      await recusa(() => docs.desligarDocumento(a.ator, id, { versao: 1 }, ip)),
    ).toBe(MUDOU);
    expect(await docs.desligarDocumento(a.ator, id, { versao: 2 }, ip)).toEqual(
      { mudou: true },
    );
    expect(await docs.desligarDocumento(a.ator, id, { versao: 2 }, ip)).toEqual(
      { mudou: false },
    );
    expect(await ligar(a.ator, id, a.processoId, 2)).toBe(MUDOU);
    expect(await ligar(a.ator, id, a.processoId, 3)).toBe("ok");
    const trilha = await registros(a.ator, id);
    expect(trilha.map((r) => r.acao)).toEqual([
      "documento.registrado",
      "documento.ligado",
      "documento.desligado",
      "documento.ligado",
    ]);
    for (const r of trilha.slice(1)) {
      expect(r.dados).toEqual({
        tipo: "avcb",
        edificacaoId: a.sede,
        processoId: a.processoId,
      });
    }
    const { itens } = await listarAuditoria(a.ator, { area: "regularizacao" });
    expect(itens[0]).toMatchObject({
      acao: "documento.ligado",
      campos: { onde: "Sede" },
    });
  });

  it("pedido forjado: outro prédio, outro tipo, arquivado, outra empresa", async () => {
    const a = await empresa();
    const outra = await empresa();
    const certo = await solto(a.ator, a.sede);
    const doAnexo = await solto(a.ator, a.anexo);
    const laudo = await solto(a.ator, a.sede, { tipo: "laudo" });
    const guardado = await solto(a.ator, a.sede, {
      substituiId: certo,
      substituiVersao: 1,
    });
    await docs.arquivarDocumento(a.ator, guardado, { versao: 1 }, ip);
    const alheio = await solto(outra.ator, outra.sede);
    expect(await ligar(a.ator, certo, a.processoId, 3)).toMatch(/concluído/);
    await concluir(a);
    await concluir(outra);
    expect(await candidatos(a.ator, a.processoId)).toEqual([certo]);
    expect(await ligar(a.ator, doAnexo, a.processoId)).toBe(
      processos.SEM_ESTE_PROCESSO,
    );
    expect(await ligar(a.ator, laudo, a.processoId)).toMatch(/mesmo tipo/);
    expect(await ligar(a.ator, guardado, a.processoId, 2)).toMatch(/arquivado/);
    expect(await ligar(a.ator, alheio, a.processoId)).not.toBe("ok");
    expect(await ligar(a.ator, certo, outra.processoId, 3)).toBe(
      processos.SEM_ESTE_PROCESSO,
    );
    expect(await ligar(a.ator, certo, "torto", 3)).toBe(
      processos.SEM_ESTE_PROCESSO,
    );
    expect(
      await recusa(() =>
        docs.desligarDocumento(outra.ator, certo, { versao: 3 }, ip),
      ),
    ).not.toBe("ok");
    expect((await doProcesso(a.ator)).documento).toBeNull();
  });

  it("um documento num processo só, e um processo com um documento só", async () => {
    const a = await empresa();
    const um = await solto(a.ator, a.sede);
    const dois = await solto(a.ator, a.sede, {
      substituiId: um,
      substituiVersao: 1,
    });
    await concluir(a);
    const outro = await outroConcluido(a);
    // O substituído também se liga, e a lista diz que é.
    expect(
      (await lista(a.ator, outro)).map((d) => [d.id, d.substituido]),
    ).toContainEqual([um, true]);
    expect(await ligar(a.ator, um, a.processoId, 2)).toBe("ok");
    expect(await ligar(a.ator, um, outro, 3)).toMatch(/outro processo/);
    expect(await ligar(a.ator, dois, a.processoId)).toMatch(
      /já tem o documento/,
    );
    expect(await candidatos(a.ator, outro)).toEqual([dois]);
    expect(await semLista(a.ator, a.processoId)).toEqual({
      recusa: expect.stringMatching(/já tem o documento/),
    });
  });

  it("dois ao mesmo tempo: um liga, o outro ouve a frase", async () => {
    const a = await empresa();
    const um = await solto(a.ator, a.sede);
    const dois = await solto(a.ator, a.sede, {
      substituiId: um,
      substituiVersao: 1,
    });
    await concluir(a);
    const outro = await outroConcluido(a);
    const mesmoProcesso = await Promise.all([
      ligar(a.ator, um, a.processoId, 2),
      ligar(a.ator, dois, a.processoId),
    ]);
    expect(mesmoProcesso.filter((r) => r === "ok")).toHaveLength(1);
    expect(mesmoProcesso.find((r) => r !== "ok")).toMatch(/já tem o documento/);

    const b = await empresa();
    const so = await solto(b.ator, b.sede);
    await concluir(b);
    const segundo = await outroConcluido(b);
    const mesmoDocumento = await Promise.all([
      ligar(b.ator, so, b.processoId),
      ligar(b.ator, so, segundo),
    ]);
    expect(mesmoDocumento.filter((r) => r === "ok")).toHaveLength(1);
    expect(mesmoDocumento.find((r) => r !== "ok")).toBe(MUDOU);
    expect(outro).not.toBe(a.processoId);
  });

  it("quem pode: cuidar do prédio; de fora, não existe", async () => {
    const a = await empresa();
    const id = await solto(a.ator, a.sede);
    await concluir(a);
    const soVe = await pessoa(
      a,
      [["regularizacao.ver"]],
      [["regularizacao.gerir"], a.anexo],
    );
    expect((await doProcesso(soVe)).podeLigarDocumento).toBe(false);
    const jaLigado = await empresa();
    const dele = await solto(jaLigado.ator, jaLigado.sede);
    await concluir(jaLigado);
    await ligar(jaLigado.ator, dele, jaLigado.processoId);
    const leitor = await pessoa(jaLigado, [["regularizacao.ver"]]);
    expect((await doProcesso(leitor)).podeDesligarDocumento).toBe(false);
    const semPermissao = { recusa: "Você não tem permissão para fazer isso." };
    expect(await semLista(soVe, a.processoId)).toEqual(semPermissao);
    // Quem perdeu tudo com a página aberta recebe a mesma frase.
    const nada = await pessoa(a, [["equipamentos.ver"]]);
    expect(await semLista(nada, a.processoId)).toEqual(semPermissao);
    for (const f of [
      () =>
        docs.ligarDocumento(
          soVe,
          id,
          { versao: 1, processoId: a.processoId },
          ip,
        ),
      () => docs.desligarDocumento(soVe, id, { versao: 1 }, ip),
    ]) {
      await expect(f()).rejects.toMatchObject({ name: "AcessoNegado" });
    }
    const doAnexo = await pessoa(a, [["regularizacao.gerir"], a.anexo]);
    expect(await semLista(doAnexo, a.processoId)).toEqual({
      recusa: processos.SEM_ESTE_PROCESSO,
    });
    expect(await ligar(doAnexo, id, a.processoId)).not.toBe("ok");
  });

  it("arquivado ou reativado continua com frase; prédio arquivado vale", async () => {
    const a = await empresa();
    const id = await solto(a.ator, a.sede);
    await concluir(a);
    await arquivarEdificacao(a.ator, a.sede, true, ip);
    expect((await doProcesso(a.ator)).podeLigarDocumento).toBe(true);
    expect(await ligar(a.ator, id, a.processoId)).toBe("ok");
    expect(await docs.desligarDocumento(a.ator, id, { versao: 2 }, ip)).toEqual(
      { mudou: true },
    );
    await arquivarEdificacao(a.ator, a.sede, false, ip);
    expect(await ligar(a.ator, id, a.processoId, 3)).toBe("ok");
    await docs.arquivarDocumento(a.ator, id, { versao: 4 }, ip);
    const novo = await solto(a.ator, a.sede);
    expect(await ligar(a.ator, novo, a.processoId)).toBe("ok");
    // Num tipo de um só em vigor, fala primeiro a frase do tipo.
    expect(
      await recusa(() => docs.reativarDocumento(a.ator, id, { versao: 5 }, ip)),
    ).toMatch(/em vigor/);
    // Desligar vale também com o processo reaberto ou arquivado.
    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 2 }, ip);
    expect(
      await docs.desligarDocumento(a.ator, novo, { versao: 2 }, ip),
    ).toEqual({ mudou: true });
    expect((await doProcesso(a.ator)).podeLigarDocumento).toBe(false);
    expect(await ligar(a.ator, novo, a.processoId, 3)).toBe(
      "Este processo está arquivado.",
    );
  });

  it("a lista recusa com a frase quando o processo deixou de aceitar", async () => {
    const a = await empresa();
    await solto(a.ator, a.sede);
    const frase = async (id: string) => {
      const r = await semLista(a.ator, id);
      return "recusa" in r ? r.recusa : "veio lista";
    };
    // Falha de verdade não vira frase na tela.
    await expect(
      semLista({ ...a.ator, organizacaoId: "torto" }, a.processoId),
    ).rejects.toThrow();
    expect(await frase("torto")).toBe(processos.SEM_ESTE_PROCESSO);
    expect(await frase(randomUUID())).toBe(processos.SEM_ESTE_PROCESSO);
    expect(await frase(a.processoId)).toMatch(/concluído/);
    await concluir(a);
    expect(await frase(a.processoId)).toBe("veio lista");
    await processos.arquivarProcesso(a.ator, a.processoId, { versao: 2 }, ip);
    expect(await frase(a.processoId)).toBe("Este processo está arquivado.");
  });
});
