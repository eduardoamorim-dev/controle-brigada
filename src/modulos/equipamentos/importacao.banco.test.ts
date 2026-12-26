import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { Client } from "pg";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { auditoria } from "@/modulos/auditoria/schema";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { arquivarLocal, criarLocais } from "@/modulos/estrutura/locais";
import { local } from "@/modulos/estrutura/schema";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { conferirImportacao, importarEquipamentos } from "./acoes";
import { adicionarEquipamentos } from "./cadastro";
import { LOCAL_ARQUIVADO, SEM_ESTE_LOCAL } from "./comum";
import { conferirPlanilha, importarPlanilha } from "./importacao";
import { retirarDeUso } from "./operacoes";
import {
  envioDeEquipamentos,
  equipamento,
  equipamentoEvento,
  prazo,
} from "./schema";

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

const SENHA = "uma-senha-bem-longa";
const HOJE = "2026-12-24";
const ip = ipAleatorio();

// Sem limpar no fim: o banco da rodada é apagado inteiro (banco-temporario.ts).
// Apagar 20 mil equipamentos um a um pode passar do prazo quando a estatística
// do banco está velha e ele confere as chaves pelo índice errado.

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

async function novoPredio(ator: Ator, unidadeId: string, nome: string) {
  const { id } = await criarEdificacao(
    ator,
    { unidadeId, nome, pavimentos: ["Térreo"] },
    ip,
  );
  const [terreo] = await comContexto(ator, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, id)),
  );
  return { predio: id, terreo: terreo.id };
}

/** Empresa com dois prédios, cada um com o seu térreo. */
async function empresa() {
  const dona = await criarContaConfirmada(emailAleatorio(), SENHA);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Importação",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const ator = await atorDe(dona.id);
  const [matriz] = await estruturaDaEmpresa(ator);
  const sede = await novoPredio(ator, matriz.id, "Sede");
  const anexo = await novoPredio(ator, matriz.id, "Anexo");
  return { ator, matriz: matriz.id, ...sede, anexo };
}

/** Alguém com um cargo que vale só em uma edificação. */
async function pessoaNoPredio(
  dono: Ator,
  permissoes: string[],
  unidadeId: string,
  edificacaoId: string,
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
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
      unidadeId,
      edificacaoId,
    });
  });
  return atorDe(conta.id);
}

const bytes = (texto: string) => new TextEncoder().encode(texto);
const CABECALHO =
  "Código;Agente;Carga;Referência;Recarga: data;Recarga: vencimento";
const csv = (...linhas: string[]) => bytes([CABECALHO, ...linhas].join("\r\n"));
/** n extintores certos, com o prefixo no código. */
const varios = (prefixo: string, n: number) =>
  csv(...Array.from({ length: n }, (_, i) => `${prefixo}-${i + 1};Água;10;;;`));

const planilha = (localId: string, arquivo: Uint8Array) => ({
  tipo: "extintor",
  localId,
  arquivo,
});
const conferir = (ator: Ator, localId: string, arquivo: Uint8Array) =>
  conferirPlanilha(ator, planilha(localId, arquivo), ip, HOJE);
const importar = (
  ator: Ator,
  localId: string,
  arquivo: Uint8Array,
  chave: string = randomUUID(),
) => importarPlanilha(ator, { ...planilha(localId, arquivo), chave }, ip, HOJE);

async function gravados(ator: Ator) {
  return comContexto(ator, (tx) =>
    tx.select().from(equipamento).orderBy(equipamento.codigoOrdem),
  );
}
const lotes = (ator: Ator) =>
  comContexto(ator, (tx) =>
    tx
      .select()
      .from(auditoria)
      .where(eq(auditoria.acao, "equipamento.importado")),
  );

async function recusa(acao: () => Promise<unknown>) {
  try {
    await acao();
  } catch (erro) {
    const { message, campo } = erro as Error & { campo?: string };
    return campo ? `${campo}: ${message}` : message;
  }
  throw new Error("deveria ter recusado");
}

describe("importar por planilha", () => {
  it("grava como o cadastro da tela: dados, prazos, histórico e um lote na auditoria", async () => {
    const e = await empresa();
    const arquivo = csv(
      "EXT-1;Pó ABC;6;Ao lado da porta;01/02/2026;01/02/2027",
      "EXT-2;CO2;4,5;;;",
    );
    expect(await conferir(e.ator, e.terreo, arquivo)).toEqual({
      total: 2,
      erros: [],
      totalDeErros: 0,
    });
    // Conferir não grava.
    expect(await gravados(e.ator)).toEqual([]);

    const feito = await importar(e.ator, e.terreo, arquivo);
    if ("previa" in feito) throw new Error("deveria ter gravado");
    expect(feito.codigos).toEqual(["EXT-1", "EXT-2"]);

    // O mesmo equipamento, cadastrado pela tela, para comparar.
    await adicionarEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo: "EXT-3",
        localId: e.terreo,
        atributos: { agente: "po_abc", carga: "6" },
        referencia: "Ao lado da porta",
        prazos: { recarga: { feitoEm: "2026-02-01", venceEm: "2027-02-01" } },
      },
      ip,
      HOJE,
    );
    const [um, dois, daTela] = await gravados(e.ator);
    const semOProprio = ({
      id,
      codigo,
      codigoChave,
      codigoOrdem,
      qr,
      criadoEm,
      ...resto
    }: typeof um) => resto;
    expect(semOProprio(um)).toEqual(semOProprio(daTela));
    expect(um.qr).not.toBe(dois.qr);
    expect(dois).toMatchObject({
      codigo: "EXT-2",
      edificacaoId: e.predio,
      localId: e.terreo,
      atributos: { agente: "co2", carga: 4.5, montagem: "portatil" },
    });

    const prazosDe = (id: string) =>
      comContexto(e.ator, async (tx) =>
        (await tx.select().from(prazo).where(eq(prazo.equipamentoId, id)))
          .map((p) => `${p.tipo} ${p.feitoEm} ${p.venceEm}`)
          .sort(),
      );
    expect(await prazosDe(um.id)).toEqual(await prazosDe(daTela.id));
    expect(await prazosDe(um.id)).toEqual([
      "recarga 2026-02-01 2027-02-01",
      "teste_hidrostatico null null",
    ]);
    expect(await prazosDe(dois.id)).toHaveLength(3);

    const historico = await comContexto(e.ator, (tx) =>
      tx
        .select()
        .from(equipamentoEvento)
        .where(inArray(equipamentoEvento.equipamentoId, feito.ids)),
    );
    expect(historico.map((h) => h.acao)).toEqual(["cadastrado", "cadastrado"]);

    const [lote, ...outros] = await lotes(e.ator);
    expect(outros).toEqual([]);
    expect(lote).toMatchObject({
      atorUsuarioId: e.ator.usuarioId,
      alvoTipo: "equipamento",
      alvoId: null,
      ip,
    });
    // Só isto: nada do que foi escrito nas células de texto livre.
    expect(lote.dados).toEqual({
      tipo: "extintor",
      codigos: ["EXT-1", "EXT-2"],
      localId: e.terreo,
      ids: feito.ids,
    });
    // E a trilha sabe ler o lote: quantos, de que tipo e onde.
    const trilha = await listarAuditoria(e.ator, { periodo: "tudo" });
    expect(
      trilha.itens.find((i) => i.acao === "equipamento.importado")?.campos,
    ).toMatchObject({
      quantidade: 2,
      tipo: "extintor",
      onde: "Sede › Térreo",
    });
  });

  it("com uma linha errada não grava nenhuma, e diz todas", async () => {
    const e = await empresa();
    // Erro só de preenchimento, sem nada que o banco recuse: as certas também
    // não entram.
    expect(
      await importar(
        e.ator,
        e.terreo,
        csv("OK-1;Água;10;;;", "OK-2;gás;10;;;"),
      ),
    ).toMatchObject({ previa: { total: 2, totalDeErros: 1 } });
    expect(await gravados(e.ator)).toEqual([]);
    await importar(e.ator, e.terreo, csv("EXT-7;Água;10;;;"));
    const [emUso] = await gravados(e.ator);
    const { ids } = await adicionarEquipamentos(
      e.ator,
      {
        chave: randomUUID(),
        tipo: "hidrante",
        quantidade: 1,
        codigo: "ext-8",
        localId: e.anexo.terreo,
        atributos: { tipo: "parede", mangueiras: "0" },
      },
      ip,
      HOJE,
    );
    await retirarDeUso(
      e.ator,
      ids[0],
      { versao: 1, motivo: "condenado" },
      ip,
      HOJE,
    );

    const arquivo = csv(
      "EXT-1;Água;10;;;",
      "EXT-7;Água;10;;;",
      "EXT-2;gás;10;;;",
      // Em uso (retirado, de outro tipo e de outro prédio) e com outro erro.
      "EXT-8;Água;muito;;;",
    );
    const previa = {
      total: 4,
      totalDeErros: 4,
      erros: [
        {
          linha: 3,
          coluna: "Código",
          mensagem: "Este código já está em uso na empresa.",
        },
        {
          linha: 4,
          coluna: "Agente",
          mensagem: expect.stringMatching(/^Use um destes/),
        },
        {
          linha: 5,
          coluna: "Carga (kg ou L)",
          mensagem: "Informe um número válido.",
        },
        {
          linha: 5,
          coluna: "Código",
          mensagem: "Este código já está em uso na empresa.",
        },
      ],
    };
    expect(await conferir(e.ator, e.terreo, arquivo)).toEqual(previa);
    expect(await importar(e.ator, e.terreo, arquivo)).toEqual({ previa });
    expect((await gravados(e.ator)).map((q) => q.id)).toEqual([
      emUso.id,
      ids[0],
    ]);
    expect(await lotes(e.ator)).toHaveLength(1);
    // Nem o envio ficou guardado: corrigir e mandar com a mesma chave vale.
    expect(
      await comContexto(e.ator, (tx) => tx.$count(envioDeEquipamentos)),
    ).toBe(2);
  });

  it("mostra no máximo 200 erros e conta todos", async () => {
    const e = await empresa();
    const arquivo = csv(
      ...Array.from({ length: 150 }, (_, i) => `E ${i};gás;10;;;`),
    );
    const previa = await conferir(e.ator, e.terreo, arquivo);
    expect(previa.totalDeErros).toBe(300);
    expect(previa.erros).toHaveLength(200);
  });

  it("o reenvio igual devolve o mesmo lote; a chave com outro arquivo recusa", async () => {
    const e = await empresa();
    const chave = randomUUID();
    const primeiro = await importar(e.ator, e.terreo, varios("A", 3), chave);
    expect(await importar(e.ator, e.terreo, varios("A", 3), chave)).toEqual(
      primeiro,
    );
    // O mesmo conteúdo salvo de outro jeito (vírgula, LF, aspas) é o mesmo pedido.
    const deOutroJeito = bytes(
      `\uFEFF"Código","Agente","Carga"\n"A-1","agua","10"\nA-2,Água,"10,0"\nA-3,Água,10\n`,
    );
    expect(await importar(e.ator, e.terreo, deOutroJeito, chave)).toEqual(
      primeiro,
    );
    expect(await gravados(e.ator)).toHaveLength(3);
    expect(await lotes(e.ator)).toHaveLength(1);

    expect(
      await recusa(() => importar(e.ator, e.terreo, varios("B", 3), chave)),
    ).toMatch("O primeiro envio já foi gravado");
    expect(
      await recusa(() =>
        importar(e.ator, e.anexo.terreo, varios("A", 3), chave),
      ),
    ).toMatch("O primeiro envio já foi gravado");
    // A chave é de quem enviou.
    const outra = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    expect(
      await recusa(() => importar(outra, e.terreo, varios("A", 3), chave)),
    ).toBe("Recarregue a página e tente de novo.");
    expect(
      await recusa(() => importar(e.ator, e.terreo, varios("C", 1), "x")),
    ).toBe("Recarregue a página e tente de novo.");
    expect(await gravados(e.ator)).toHaveLength(3);
  });

  it("dois arquivos juntos com um código em comum: um grava, o outro mostra o erro", async () => {
    const e = await empresa();
    const um = csv("J-1;Água;10;;;", "J-2;Água;10;;;");
    const outro = csv("J-3;Água;10;;;", "j-2;Água;10;;;");
    const feitos = await Promise.all([
      importar(e.ator, e.terreo, um),
      importar(e.ator, e.anexo.terreo, outro),
    ]);
    const comErro = feitos.filter((f) => "previa" in f);
    expect(comErro).toHaveLength(1);
    expect(comErro[0]).toMatchObject({
      previa: { totalDeErros: 1, erros: [{ coluna: "Código" }] },
    });
    expect(await gravados(e.ator)).toHaveLength(2);
    expect(await lotes(e.ator)).toHaveLength(1);
  });

  it("o código de outra empresa não atrapalha, e o local dela não existe", async () => {
    const a = await empresa();
    const b = await empresa();
    await importar(a.ator, a.terreo, varios("X", 2));
    const feito = await importar(b.ator, b.terreo, varios("X", 2));
    expect("ids" in feito).toBe(true);
    expect(await gravados(b.ator)).toHaveLength(2);
    expect(await recusa(() => conferir(b.ator, a.terreo, varios("Y", 1)))).toBe(
      `localId: ${SEM_ESTE_LOCAL}`,
    );
    expect(await recusa(() => importar(b.ator, a.terreo, varios("Y", 1)))).toBe(
      `localId: ${SEM_ESTE_LOCAL}`,
    );
    expect(await gravados(a.ator)).toHaveLength(2);
  });
});

describe("importar: quem pode e onde", () => {
  it("prédio que a pessoa não vê responde como local que não existe, e antes de qualquer código", async () => {
    const e = await empresa();
    await importar(e.ator, e.anexo.terreo, varios("EM-USO", 1));
    const pessoa = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    // O arquivo traz um código em uso: no lugar proibido, nem isso se diz.
    const arquivo = csv("EM-USO-1;Água;10;;;");
    for (const lugar of [e.anexo.terreo, randomUUID()]) {
      expect(await recusa(() => conferir(pessoa, lugar, arquivo))).toBe(
        `localId: ${SEM_ESTE_LOCAL}`,
      );
      expect(await recusa(() => importar(pessoa, lugar, arquivo))).toBe(
        `localId: ${SEM_ESTE_LOCAL}`,
      );
    }
    // No prédio dela funciona.
    const feito = await importar(pessoa, e.terreo, varios("P", 2));
    expect("ids" in feito).toBe(true);
    expect(await gravados(e.ator)).toHaveLength(3);
  });

  it("quem vê o prédio mas só edita em outro não importa nele", async () => {
    const e = await empresa();
    const pessoa = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    const { organizacaoId } = e.ator;
    const { id: cargoId } = await criarCargo(
      e.ator,
      { nome: "Só vê", descricao: "", permissoes: ["equipamentos.ver"] },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx.insert(atribuicaoCargo).values({
        organizacaoId,
        membroId: pessoa.membroId,
        cargoId,
        unidadeId: e.matriz,
        edificacaoId: e.anexo.predio,
      }),
    );
    const atual = await atorDe(pessoa.usuarioId);
    await expect(
      conferir(atual, e.anexo.terreo, varios("N", 1)),
    ).rejects.toThrow();
    await expect(
      importar(atual, e.anexo.terreo, varios("N", 1)),
    ).rejects.toThrow();
    expect(await gravados(e.ator)).toEqual([]);
  });

  it("sem a permissão em lugar nenhum, recusa antes de ler o arquivo", async () => {
    const e = await empresa();
    const pessoa = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver"],
      e.matriz,
      e.predio,
    );
    const lixo = new Uint8Array([0xff, 0xfe, 0x00]);
    for (const acao of [
      () => conferir(pessoa, e.terreo, lixo),
      () => importar(pessoa, e.terreo, lixo),
    ]) {
      expect(await recusa(acao)).not.toMatch(/UTF-8|arquivo/);
    }
  });

  it("local arquivado recusa; tipo e arquivo ruins voltam no campo", async () => {
    const e = await empresa();
    await criarLocais(
      e.ator,
      {
        edificacaoId: e.predio,
        paiId: e.terreo,
        tipo: "setor",
        nomes: ["Depósito"],
      },
      ip,
    );
    const [deposito] = await comContexto(e.ator, (tx) =>
      tx.select().from(local).where(eq(local.nome, "Depósito")),
    );
    await arquivarLocal(e.ator, deposito.id, true, ip);
    expect(
      await recusa(() => importar(e.ator, deposito.id, varios("L", 1))),
    ).toBe(`localId: ${LOCAL_ARQUIVADO}`);
    expect(
      await recusa(() =>
        conferirPlanilha(
          e.ator,
          { ...planilha(e.terreo, varios("L", 1)), tipo: "foguete" },
          ip,
          HOJE,
        ),
      ),
    ).toBe("tipo: Escolha o tipo.");
    expect(await recusa(() => conferir(e.ator, "nada", varios("L", 1)))).toBe(
      "localId: Escolha o local.",
    );
    expect(
      await recusa(() =>
        importar(e.ator, e.terreo, bytes("Código;Local\nA;B")),
      ),
    ).toMatch(/^arquivo: A coluna "Local"/);
    expect(
      await recusa(() =>
        conferir(e.ator, e.terreo, new Uint8Array([0x43, 0xe7])),
      ),
    ).toMatch(/^arquivo: O arquivo não está em UTF-8/);
    expect(await gravados(e.ator)).toEqual([]);
  });
});

describe("importar: os tetos", () => {
  it("1.000 por pessoa por dia, também com dois arquivos juntos", async () => {
    const e = await empresa();
    for (const lote of ["A", "B", "C", "D"]) {
      await importar(e.ator, e.terreo, varios(lote, 200));
    }
    // Faltam 200: dois de 150 juntos, só um cabe.
    const juntos = await Promise.allSettled([
      importar(e.ator, e.terreo, varios("E", 150)),
      importar(e.ator, e.terreo, varios("F", 150)),
    ]);
    expect(juntos.map((j) => j.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await gravados(e.ator)).toHaveLength(950);
    const frase =
      "Você já importou 950 equipamentos hoje, e o limite é de 1.000 por dia. Importe os outros amanhã.";
    expect(
      await recusa(() => importar(e.ator, e.terreo, varios("G", 51))),
    ).toBe(frase);
    expect(
      await recusa(() => conferir(e.ator, e.terreo, varios("G", 51))),
    ).toBe(frase);
    // O limite é da pessoa: outra importa no mesmo dia.
    const outra = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    expect("ids" in (await importar(outra, e.terreo, varios("H", 51)))).toBe(
      true,
    );
    // E é do dia: o lote de ontem não conta.
    // A auditoria não se altera pelo sistema: só o dono do banco de teste.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    await dono.query(
      "update auditoria set criado_em = criado_em - interval '1 day' where acao = 'equipamento.importado' and dados -> 'codigos' ->> 0 = 'A-1'",
    );
    expect("ids" in (await importar(e.ator, e.terreo, varios("G", 51)))).toBe(
      true,
    );
    // Lote de um só não guarda a lista, e conta 1.
    expect("ids" in (await importar(e.ator, e.terreo, varios("I", 1)))).toBe(
      true,
    );
    expect(
      await recusa(() => importar(e.ator, e.terreo, varios("K", 199))),
    ).toMatch("Você já importou 802 equipamentos hoje");
  }, 120_000);

  it("20.000 por empresa, e o tempo de conferir e importar 200 com a empresa cheia", async () => {
    const e = await empresa();
    const org = e.ator.organizacaoId;
    await comContexto(e.ator, (tx) =>
      tx.execute(sql`insert into equipamento
        (organizacao_id, edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select ${org}, ${e.predio}, ${e.terreo}, 'rota', 'T-' || n, 'T-' || n, 'T-' || n, '{}', ${org} || n
          from generate_series(1, 19800) n`),
    );
    // Como em produção, onde a estatística acompanha a tabela: sem isto, a
    // conferência das chaves estrangeiras usa o plano da tabela vazia e a
    // medida sai 6 vezes maior.
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    await dono.query("analyze equipamento");
    const cheio = bytes(
      [
        "Código;Agente;Carga;Montagem;Capacidade extintora;Selo;Referência;Recarga: data;Recarga: vencimento;Teste hidrostático: data;Teste hidrostático: vencimento;Observação",
        ...Array.from(
          { length: 200 },
          (_, i) =>
            `M-${i + 1};Pó ABC;6;Portátil;2-A:20-B:C;${1000 + i};Corredor ${i};10/01/2026;10/01/2027;10/01/2026;10/01/2031;${"x".repeat(200)}`,
        ),
      ].join("\r\n"),
    );
    const medir = async <T>(nome: string, fn: () => Promise<T>) => {
      const inicio = performance.now();
      const r = await fn();
      console.log(
        `[importar] ${nome}: ${Math.round(performance.now() - inicio)} ms`,
      );
      return r;
    };
    console.log(`[importar] arquivo de ${cheio.length} bytes`);
    const previa = await medir("conferir 200", () =>
      conferir(e.ator, e.terreo, cheio),
    );
    expect(previa.totalDeErros).toBe(0);
    expect(
      await recusa(() => importar(e.ator, e.terreo, varios("N", 201))),
    ).toMatch(/^arquivo: A planilha tem mais de 200 linhas/);
    const feito = await medir("importar 200", () =>
      importar(e.ator, e.terreo, cheio),
    );
    expect("ids" in feito).toBe(true);
    const frase =
      "A empresa pode ter até 20.000 equipamentos, contando os retirados.";
    expect(await recusa(() => conferir(e.ator, e.terreo, varios("N", 1)))).toBe(
      frase,
    );
    expect(await recusa(() => importar(e.ator, e.terreo, varios("N", 1)))).toBe(
      frase,
    );
    expect(await comContexto(e.ator, (tx) => tx.$count(equipamento))).toBe(
      20_000,
    );
  }, 120_000);
});

describe("o freio de conferir", () => {
  const conferencias = (ator: Ator) =>
    comContexto(ator, (tx) =>
      tx
        .select()
        .from(auditoria)
        .where(eq(auditoria.acao, "equipamento.planilha_conferida")),
    );
  const CHEIO =
    "Você já conferiu 60 planilhas hoje. O limite é por dia: confira as próximas amanhã.";

  it("60 por pessoa por dia, uma linha leve por conferência, também com duas juntas", async () => {
    const e = await empresa();
    const arquivo = csv("F-1;Água;10;segredo da célula;;");
    await conferir(e.ator, e.terreo, arquivo);
    const [linha, ...outras] = await conferencias(e.ator);
    expect(outras).toEqual([]);
    expect(linha).toMatchObject({
      atorUsuarioId: e.ator.usuarioId,
      alvoId: null,
      ip,
    });
    // Só isto: nada do que está escrito no arquivo.
    expect(linha.dados).toEqual({
      tipo: "extintor",
      localId: e.terreo,
      linhas: 1,
    });
    const trilha = await listarAuditoria(e.ator, { periodo: "tudo" });
    expect(
      trilha.itens.find((i) => i.acao === "equipamento.planilha_conferida")
        ?.campos,
    ).toMatchObject({ tipo: "extintor", onde: "Sede › Térreo" });

    // O que não chega a responder pelo banco não conta: lugar e arquivo ruins.
    await recusa(() => conferir(e.ator, randomUUID(), arquivo));
    await recusa(() => conferir(e.ator, e.terreo, bytes("Código;Local\nA;B")));
    expect(await conferencias(e.ator)).toHaveLength(1);

    for (let i = 0; i < 57; i++) await conferir(e.ator, e.terreo, arquivo);
    // Faltam 2: três juntas, só duas passam.
    const juntas = await Promise.allSettled([
      conferir(e.ator, e.terreo, arquivo),
      conferir(e.ator, e.anexo.terreo, arquivo),
      conferir(e.ator, e.terreo, arquivo),
    ]);
    expect(juntas.filter((j) => j.status === "fulfilled")).toHaveLength(2);
    expect(await conferencias(e.ator)).toHaveLength(60);
    expect(await recusa(() => conferir(e.ator, e.terreo, arquivo))).toBe(CHEIO);

    // Importar com erro diz o mesmo que conferir: recusa igual, sem prévia.
    await importar(e.ator, e.terreo, csv("USADO-1;Água;10;;;"));
    const comErro = csv("USADO-1;Água;10;;;", "F-2;gás;10;;;");
    expect(await recusa(() => importar(e.ator, e.terreo, comErro))).toBe(CHEIO);
    // Mas importar arquivo certo não depende deste limite.
    expect(
      "ids" in (await importar(e.ator, e.terreo, csv("F-3;Água;10;;;"))),
    ).toBe(true);
    expect(await conferencias(e.ator)).toHaveLength(60);

    // O limite é da pessoa, e é do dia.
    const outra = await pessoaNoPredio(
      e.ator,
      ["equipamentos.ver", "equipamentos.editar"],
      e.matriz,
      e.predio,
    );
    await conferir(outra, e.terreo, arquivo);
    const dono = new Client({ connectionString: urlDoDono() });
    await dono.connect();
    onTestFinished(() => dono.end());
    await dono.query(
      "update auditoria set criado_em = criado_em - interval '1 day' where id = $1",
      [linha.id],
    );
    await conferir(e.ator, e.terreo, arquivo);
    expect(await recusa(() => conferir(e.ator, e.terreo, arquivo))).toBe(CHEIO);
  }, 60_000);

  it("importar com erro conta como conferência", async () => {
    const e = await empresa();
    const comErro = csv("G-1;Água;10;;;", "G-2;gás;10;;;");
    expect(await importar(e.ator, e.terreo, comErro)).toMatchObject({
      previa: { totalDeErros: 1 },
    });
    expect(await conferencias(e.ator)).toHaveLength(1);
    // O que grava não conta.
    await importar(e.ator, e.terreo, csv("G-1;Água;10;;;"));
    expect(await conferencias(e.ator)).toHaveLength(1);
  });
});

describe("as ações da importação", () => {
  const formulario = (campos: Record<string, string | Blob>) => {
    const f = new FormData();
    for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
    return f;
  };
  const arquivo = (conteudo: Uint8Array) => new Blob([conteudo as BlobPart]);

  it("conferem, gravam com recado e respondem o reenvio", async () => {
    const e = await empresa();
    sessao.ator = e.ator;
    const base = { tipo: "extintor", localId: e.terreo };
    expect(
      await conferirImportacao(
        {},
        formulario({ ...base, arquivo: arquivo(varios("Z", 3)) }),
      ),
    ).toEqual({ previa: { total: 3, erros: [], totalDeErros: 0 } });

    const chave = randomUUID();
    const feito = await importarEquipamentos(
      {},
      formulario({ ...base, chave, arquivo: arquivo(varios("Z", 3)) }),
    );
    expect(feito).toMatchObject({
      aviso: "3 extintores importados.",
      codigos: ["Z-1", "Z-2", "Z-3"],
    });
    expect(
      await importarEquipamentos(
        {},
        formulario({ ...base, chave, arquivo: arquivo(varios("Z", 3)) }),
      ),
    ).toEqual(feito);
    expect(
      await importarEquipamentos(
        {},
        formulario({ ...base, chave, arquivo: arquivo(varios("W", 3)) }),
      ),
    ).toMatchObject({ jaGravado: true });
    // O código já em uso volta como prévia, sem gravar.
    expect(
      await importarEquipamentos(
        {},
        formulario({
          ...base,
          chave: randomUUID(),
          arquivo: arquivo(varios("Z", 1)),
        }),
      ),
    ).toMatchObject({ previa: { totalDeErros: 1 } });
    expect(await gravados(e.ator)).toHaveLength(3);
  });

  it("recusam sem arquivo, com arquivo grande e com o local errado, cada um no seu campo", async () => {
    const e = await empresa();
    sessao.ator = e.ator;
    const base = { tipo: "extintor", localId: e.terreo };
    const grande = new Blob([new Uint8Array(1_000_001)]);
    for (const acao of [conferirImportacao, importarEquipamentos]) {
      const chave = randomUUID();
      expect(await acao({}, formulario({ ...base, chave }))).toMatchObject({
        campos: { arquivo: "Escolha o arquivo da planilha." },
      });
      expect(
        await acao({}, formulario({ ...base, chave, arquivo: "texto" })),
      ).toMatchObject({
        campos: { arquivo: "Escolha o arquivo da planilha." },
      });
      expect(
        await acao({}, formulario({ ...base, chave, arquivo: grande })),
      ).toMatchObject({
        campos: {
          arquivo:
            "O arquivo passa de 1 MB. Divida a planilha em arquivos menores.",
        },
      });
      expect(
        await acao(
          {},
          formulario({
            ...base,
            chave,
            localId: randomUUID(),
            arquivo: arquivo(varios("Q", 1)),
          }),
        ),
      ).toMatchObject({ campos: { localId: SEM_ESTE_LOCAL } });
    }
    expect(await gravados(e.ator)).toEqual([]);
  });
});
