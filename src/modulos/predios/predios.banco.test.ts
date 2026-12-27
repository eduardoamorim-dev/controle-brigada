import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { apagarUsuarios, emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { adicionarEquipamentos } from "@/modulos/equipamentos/cadastro";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import {
  arvoreDaEdificacao,
  estruturaDaEmpresa,
} from "@/modulos/estrutura/consulta";
import {
  arquivarEdificacao,
  criarEdificacao,
} from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { CARGOS_DE_FABRICA } from "@/modulos/organizacoes/permissoes";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "@/modulos/organizacoes/servico";
import { porPredio } from "@/modulos/painel/inicio";
import { gereEm, veEm } from "@/modulos/regularizacao/comum";
import {
  documentoPeloId,
  listarDocumentos,
  listarProcessos,
  processoPeloId,
  regularizacaoDosPredios,
} from "@/modulos/regularizacao/consulta";
import {
  exigenciasDoPredio,
  vistoriasDoPredio,
} from "@/modulos/regularizacao/do-predio";
import {
  listarExigencias,
  registrarExigencia,
} from "@/modulos/regularizacao/exigencias";
import * as regularizacao from "@/modulos/regularizacao/operacoes";
import {
  abrirProcesso,
  arquivarProcesso,
} from "@/modulos/regularizacao/processos";
import {
  listarVistorias,
  marcarVistoria,
} from "@/modulos/regularizacao/vistorias";
import { abasDePredios, podeAbrirPredios, vePrediosNoMenu } from "./abas";
import { ABAS_DA_FICHA } from "./endereco";
import { fichaDoPredio } from "./ficha";

vi.mock("server-only", () => ({}));
vi.mock(
  "next/headers",
  async () => (await import("@/db/teste/requisicao")).nextHeaders,
);

// O servidor da tela de Prédios junta o que a Estrutura, a Regularização e o
// Início já decidem. A prova é comparar, pessoa por pessoa e prédio por prédio,
// com o que cada uma dessas leituras entrega hoje à mesma pessoa.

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
let outra: Ator;
let semCargo: Ator;
let matriz: string;
let filial: string;
// Os prédios em uso, pelo nome.
const predios: Record<string, string> = {};
// Os arquivados.
let velho: string;
let vazio: string;
const perfis: Record<string, Ator> = {};

async function novaConta() {
  const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
  usuarios.push(conta.id);
  return conta.id;
}

/** Uma pessoa da empresa, com um cargo (ou sem nenhum). */
async function pessoa(
  cargoId: string | null,
  unidade?: string,
  predio?: string,
  // Um segundo cargo. Entra antes de ler o ator, que é carregado uma vez.
  outro?: { cargoId: string; unidade: string; predio: string },
) {
  const usuarioId = await novaConta();
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId })
      .returning();
    if (!cargoId) return;
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: unidade ?? null,
      edificacaoId: predio ?? null,
    });
    if (!outro) return;
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId: outro.cargoId,
      unidadeId: outro.unidade,
      edificacaoId: outro.predio,
    });
  });
  return atorDe(usuarioId);
}
const cargoCom = async (permissoes: string[]) =>
  (
    await criarCargo(
      dono,
      { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
      ip,
    )
  ).id;

async function novoPredio(unidadeId: string, nome: string) {
  const { id } = await criarEdificacao(
    dono,
    { unidadeId, nome, pavimentos: ["Térreo", "1º andar"] },
    ip,
  );
  return id;
}

async function extintores(edificacaoId: string, quantos: number) {
  const [terreo] = await comContexto(dono, (tx) =>
    tx.select().from(local).where(eq(local.edificacaoId, edificacaoId)),
  );
  for (let n = 1; n <= quantos; n++) {
    await adicionarEquipamentos(
      dono,
      {
        chave: randomUUID(),
        tipo: "extintor",
        quantidade: 1,
        codigo: `EXT-${edificacaoId.slice(0, 4)}-${n}`,
        localId: terreo.id,
        atributos: { agente: "po_abc", carga: "6" },
      },
      ip,
    );
  }
}

const DAQUI_A_DOIS_ANOS = `${new Date().getUTCFullYear() + 2}-06-30`;
const avcb = (edificacaoId: string) =>
  regularizacao.registrarDocumento(
    dono,
    {
      chave: randomUUID(),
      edificacaoId,
      tipo: "avcb",
      numero: "12/2026",
      orgao: "CBMGO",
      emitidoEm: "2026-01-10",
      venceEm: DAQUI_A_DOIS_ANOS,
    },
    ip,
  );

/** Aceita ou recusa por permissão; outro erro é defeito. */
const aceita = (f: () => Promise<unknown>) =>
  f().then(
    () => true,
    (erro) => {
      if (erro instanceof AcessoNegado) return false;
      throw erro;
    },
  );

beforeAll(async () => {
  const contaDoDono = await novaConta();
  await criarOrganizacao({
    usuarioId: contaDoDono,
    nomeDaEmpresa: "Prédios A",
    nomeDaUnidade: "Matriz",
    ip,
  });
  dono = await atorDe(contaDoDono);
  matriz = (await estruturaDaEmpresa(dono))[0].id;
  filial = (await criarUnidade(dono, "Filial", ip)).id;

  // Sede: AVCB em dia e dois extintores. Anexo: dispensado, sem equipamento.
  // Galpão: sem documento, um extintor. Loja: outra unidade, nada.
  predios.Sede = await novoPredio(matriz, "Sede");
  predios.Anexo = await novoPredio(matriz, "Anexo");
  predios.Galpão = await novoPredio(matriz, "Galpão");
  predios.Loja = await novoPredio(filial, "Loja");
  await avcb(predios.Sede);
  await extintores(predios.Sede, 2);
  await regularizacao.dispensarAvcb(dono, predios.Anexo, ip);
  await extintores(predios.Galpão, 1);
  // Dois arquivados: um com AVCB, um sem nada.
  velho = await novoPredio(matriz, "Velho");
  await avcb(velho);
  await arquivarEdificacao(dono, velho, true, ip);
  vazio = await novoPredio(matriz, "Vazio");
  await arquivarEdificacao(dono, vazio, true, ip);

  const contaDaOutra = await novaConta();
  await criarOrganizacao({
    usuarioId: contaDaOutra,
    nomeDaEmpresa: "Prédios B",
    nomeDaUnidade: "Matriz",
    ip,
  });
  outra = await atorDe(contaDaOutra);

  perfis.Master = dono;
  // Os cargos que toda empresa recebe, como vieram do banco.
  const deFabrica = (await listarCargos(dono)).filter(
    (c) => c.deFabrica && !c.master,
  );
  expect(deFabrica.map((c) => c.nome).sort()).toEqual(
    CARGOS_DE_FABRICA.map((c) => c.nome).sort(),
  );
  for (const c of deFabrica) perfis[c.nome] = await pessoa(c.id);
  const chefe = deFabrica.find((c) => c.nome === "Chefe de brigada");
  if (!chefe) throw new Error("sem o cargo Chefe de brigada");
  perfis["Chefe só na Sede"] = await pessoa(chefe.id, matriz, predios.Sede);
  perfis["só vê regularização, na Sede"] = await pessoa(
    await cargoCom(["regularizacao.ver"]),
    matriz,
    predios.Sede,
  );
  perfis["cuida da regularização, na Matriz"] = await pessoa(
    await cargoCom(["regularizacao.gerir"]),
    matriz,
  );
  perfis["só vê equipamentos, no Galpão"] = await pessoa(
    await cargoCom(["equipamentos.ver"]),
    matriz,
    predios.Galpão,
  );
  // Alcança a Sede pela estrutura e vê equipamentos só no Galpão.
  perfis["edita a Sede, vê equipamentos no Galpão"] = await pessoa(
    await cargoCom(["empresa.estrutura"]),
    matriz,
    predios.Sede,
    {
      cargoId: await cargoCom(["equipamentos.ver"]),
      unidade: matriz,
      predio: predios.Galpão,
    },
  );
  perfis["só edita a estrutura, na Sede"] = await pessoa(
    await cargoCom(["empresa.estrutura"]),
    matriz,
    predios.Sede,
  );
  perfis["só faz ronda, na Filial"] = await pessoa(
    await cargoCom(["rondas.ver", "rondas.inspecionar"]),
    filial,
  );
  semCargo = await pessoa(null);
}, 300_000);

describe("quem abre /predios e as abas da lista", () => {
  it("abre para quem tem algum cargo, como a Estrutura de hoje", () => {
    for (const [nome, ator] of Object.entries(perfis)) {
      // src/app/(app)/empresa/estrutura/page.tsx
      expect([nome, podeAbrirPredios(ator)]).toEqual([
        nome,
        ator.concessoes.length > 0,
      ]);
      expect([nome, podeAbrirPredios(ator)]).toEqual([nome, true]);
    }
    expect(semCargo.concessoes).toEqual([]);
    expect(podeAbrirPredios(semCargo)).toBe(false);
    expect(abasDePredios(semCargo)).toMatchObject({ abas: [], primeira: null });
    expect(abasDePredios(semCargo).mostrar("predios")).toBeNull();
  });

  it("Documentos e Processos, só para quem as listas de hoje aceitam", async () => {
    const vistas: Record<string, string> = {};
    for (const [nome, ator] of Object.entries({ ...perfis, semCargo })) {
      const { abas } = abasDePredios(ator);
      expect([nome, abas.includes("documentos")]).toEqual([
        nome,
        await aceita(() => listarDocumentos(ator)),
      ]);
      expect([nome, abas.includes("processos")]).toEqual([
        nome,
        await aceita(() => listarProcessos(ator)),
      ]);
      vistas[nome] = abas.join(" ");
    }
    // Os perfis de mão, por extenso.
    expect(vistas).toMatchObject({
      Master: "predios documentos processos",
      "Chefe só na Sede": "predios documentos processos",
      "só vê regularização, na Sede": "predios documentos processos",
      "cuida da regularização, na Matriz": "predios documentos processos",
      "só vê equipamentos, no Galpão": "predios",
      "só edita a estrutura, na Sede": "predios",
      "só faz ronda, na Filial": "predios",
      semCargo: "",
    });
  });

  it("o item do menu aparece só para quem via Estrutura ou Regularização no menu", () => {
    const noMenu: Record<string, boolean> = {};
    for (const [nome, ator] of Object.entries({ ...perfis, semCargo })) {
      // As duas condições de src/app/(app)/itens-do-menu.ts, como estão lá.
      const estrutura = pode(ator, "empresa.estrutura");
      const regularizacao =
        pode(ator, "regularizacao.ver") || pode(ator, "regularizacao.gerir");
      expect([nome, vePrediosNoMenu(ator)]).toEqual([
        nome,
        estrutura || regularizacao,
      ]);
      // Quem tem o item abre a página; o contrário não vale.
      if (vePrediosNoMenu(ator)) expect(podeAbrirPredios(ator)).toBe(true);
      noMenu[nome] = vePrediosNoMenu(ator);
    }
    // Os perfis de mão, por extenso.
    expect(noMenu).toMatchObject({
      Master: true,
      "Chefe só na Sede": true,
      "só edita a estrutura, na Sede": true,
      "só vê regularização, na Sede": true,
      "cuida da regularização, na Matriz": true,
      // Abrem a página pelo endereço, e não ganham item de menu.
      "só vê equipamentos, no Galpão": false,
      "só faz ronda, na Filial": false,
      semCargo: false,
    });
    expect(podeAbrirPredios(perfis["só faz ronda, na Filial"])).toBe(true);
    // O brigadista de fábrica: o que o cargo dele dá hoje.
    const brigadista = perfis.Brigadista;
    if (!brigadista) throw new Error("sem o cargo Brigadista");
    expect(podeAbrirPredios(brigadista)).toBe(true);
  });

  it("mostra a aba pedida a quem a vê, e a primeira a quem não vê", () => {
    const master = abasDePredios(dono);
    expect(master.primeira).toBe("predios");
    expect(master.mostrar("processos")).toBe("processos");
    const semRegularizacao = abasDePredios(
      perfis["só vê equipamentos, no Galpão"],
    );
    expect(semRegularizacao.mostrar("documentos")).toBe("predios");
    expect(semRegularizacao.mostrar("predios")).toBe("predios");
  });
});

describe("fichaDoPredio", () => {
  it("é o que a Estrutura, o Início e a Regularização já dão, pessoa por pessoa", async () => {
    let conferidas = 0;
    let abertas = 0;
    for (const [nome, ator] of Object.entries({ ...perfis, semCargo, outra })) {
      const linhas = new Map((await porPredio(ator)).map((p) => [p.id, p]));
      for (const [predio, id] of Object.entries(predios)) {
        const onde = `${nome} / ${predio}`;
        const ficha = await fichaDoPredio(ator, id);
        const arvore = await arvoreDaEdificacao(ator, id, { arquivados: true });
        conferidas++;
        // Abre para quem a página da edificação de hoje abre.
        expect([onde, ficha === null]).toEqual([onde, arvore === null]);
        if (!ficha || !arvore) continue;
        abertas++;
        expect(ficha.unidade, onde).toEqual(arvore.unidade);
        expect(ficha.edificacao, onde).toEqual(arvore.edificacao);
        expect(ficha.edificacao.locais.length, onde).toBeGreaterThan(0);

        // Os dois resumos são a linha do "Por prédio" do Início.
        const linha = linhas.get(id);
        expect(ficha.regularizacao, onde).toEqual(linha?.regularizacao ?? null);
        expect(ficha.equipamentos, onde).toEqual(linha?.equipamentos ?? null);

        // O que pode ali, pelas funções de cada área.
        const ali = { unidadeId: arvore.unidade.id, edificacaoId: id };
        expect(ficha.pode, onde).toEqual({
          editar: arvore.edificacao.podeEditar,
          verRegularizacao: veEm(ator, ali),
          gerirRegularizacao: gereEm(ator, ali),
          verEquipamentos: linha?.equipamentos != null,
        });
        expect(ficha.dispensado === null, onde).toBe(!veEm(ator, ali));

        // As abas saem do que pode.
        const { verRegularizacao, verEquipamentos } = ficha.pode;
        expect(ficha.abas, onde).toEqual(
          ABAS_DA_FICHA.filter((aba) =>
            aba === "geral" || aba === "locais"
              ? true
              : aba === "equipamentos"
                ? verEquipamentos
                : verRegularizacao,
          ),
        );
      }
    }
    // Para o teste não passar vazio.
    expect(conferidas).toBeGreaterThan(40);
    expect(abertas).toBeGreaterThan(15);
  });

  it("os números do Master, por extenso", async () => {
    const sede = await fichaDoPredio(dono, predios.Sede);
    expect(sede).toMatchObject({
      unidade: { id: matriz, nome: "Matriz", arquivado: false },
      edificacao: { id: predios.Sede, nome: "Sede", arquivado: false },
      pode: {
        editar: true,
        verRegularizacao: true,
        gerirRegularizacao: true,
        verEquipamentos: true,
      },
      abas: [...ABAS_DA_FICHA],
      regularizacao: {
        situacao: "em_dia",
        documento: {
          tipo: "avcb",
          numero: "12/2026",
          venceEm: DAQUI_A_DOIS_ANOS,
        },
      },
      dispensado: false,
      equipamentos: { total: 2 },
    });
    expect(sede?.edificacao.locais.map((l) => l.nome)).toEqual([
      "Térreo",
      "1º andar",
    ]);
    const anexo = await fichaDoPredio(dono, predios.Anexo);
    expect(anexo?.regularizacao).toEqual({
      situacao: "dispensado",
      documento: null,
    });
    expect(anexo?.dispensado).toBe(true);
    // Vê os equipamentos e não há nenhum: zero, não null.
    expect(anexo?.equipamentos).toMatchObject({ total: 0, vencido: 0 });
    const galpao = await fichaDoPredio(dono, predios.Galpão);
    expect(galpao?.regularizacao).toEqual({
      situacao: "sem_documento",
      documento: null,
    });
    expect(galpao?.dispensado).toBe(false);
    expect(galpao?.equipamentos?.total).toBe(1);
  });

  it("quem vê só uma parte recebe null na outra, não zero", async () => {
    const soEquipamentos = await fichaDoPredio(
      perfis["só vê equipamentos, no Galpão"],
      predios.Galpão,
    );
    expect(soEquipamentos).toMatchObject({
      pode: {
        editar: false,
        verRegularizacao: false,
        gerirRegularizacao: false,
        verEquipamentos: true,
      },
      abas: ["geral", "equipamentos", "locais"],
      regularizacao: null,
      dispensado: null,
      equipamentos: { total: 1 },
    });
    const soRegularizacao = await fichaDoPredio(
      perfis["só vê regularização, na Sede"],
      predios.Sede,
    );
    expect(soRegularizacao).toMatchObject({
      pode: {
        editar: false,
        verRegularizacao: true,
        gerirRegularizacao: false,
        verEquipamentos: false,
      },
      abas: [
        "geral",
        "documentos",
        "processos",
        "exigencias",
        "vistorias",
        "locais",
      ],
      regularizacao: { situacao: "em_dia" },
      dispensado: false,
      equipamentos: null,
    });
    const soEstrutura = await fichaDoPredio(
      perfis["só edita a estrutura, na Sede"],
      predios.Sede,
    );
    expect(soEstrutura).toMatchObject({
      pode: {
        editar: true,
        verRegularizacao: false,
        gerirRegularizacao: false,
        verEquipamentos: false,
      },
      abas: ["geral", "locais"],
      regularizacao: null,
      dispensado: null,
      equipamentos: null,
    });
  });

  it("ver equipamentos em outro prédio não abre a aba neste", async () => {
    const ator = perfis["edita a Sede, vê equipamentos no Galpão"];
    // A Sede tem dois extintores, e a pessoa abre a ficha dela.
    const sede = await fichaDoPredio(ator, predios.Sede);
    expect(sede).not.toBeNull();
    expect(sede).toMatchObject({
      pode: { verEquipamentos: false },
      abas: ["geral", "locais"],
      equipamentos: null,
    });
    const galpao = await fichaDoPredio(ator, predios.Galpão);
    expect(galpao).toMatchObject({
      pode: { verEquipamentos: true },
      abas: ["geral", "equipamentos", "locais"],
      equipamentos: { total: 1 },
    });
  });

  it("não abre o que a pessoa não alcança, e não diz por quê", async () => {
    const chefe = perfis["Chefe só na Sede"];
    expect(await fichaDoPredio(chefe, predios.Sede)).not.toBeNull();
    for (const [quem, id] of [
      // Prédio vizinho, na mesma unidade.
      [chefe, predios.Galpão],
      // Outra unidade.
      [chefe, predios.Loja],
      [perfis["só faz ronda, na Filial"], predios.Sede],
      // Sem cargo.
      [semCargo, predios.Sede],
      // Outra empresa.
      [outra, predios.Sede],
      [outra, velho],
      // Não existe, e id torto.
      [dono, randomUUID()],
      [dono, "torto"],
      [dono, ""],
      [dono, `${predios.Sede}x`],
    ] as const) {
      expect(await fichaDoPredio(quem, id)).toBeNull();
    }
    // A caixa do id não muda a resposta.
    expect(
      (await fichaDoPredio(dono, predios.Sede.toUpperCase()))?.edificacao.id,
    ).toBe(predios.Sede);
  });

  it("o arquivado só vem da regularização para quem pede", async () => {
    // As listas chamam sem a opção; só a ficha pede os arquivados.
    const ids = async (opcoes?: { arquivados: boolean }) =>
      (
        await comContexto(contextoDe(dono), (tx) =>
          regularizacaoDosPredios(
            tx,
            dono,
            undefined,
            hojeEmBrasilia(),
            opcoes,
          ),
        )
      ).map((p) => p.id);
    const semPedir = await ids();
    expect(semPedir).toContain(predios.Sede);
    expect(semPedir).not.toContain(velho);
    expect(semPedir).not.toContain(vazio);
    const pedindo = await ids({ arquivados: true });
    expect(pedindo).toEqual(
      expect.arrayContaining([predios.Sede, velho, vazio]),
    );
  });

  it("o prédio arquivado abre para quem edita ali, com a regularização", async () => {
    // O "Por prédio" do Início não traz arquivado: a ficha traz.
    const noInicio = (await porPredio(dono)).map((p) => p.id);
    expect(noInicio).not.toContain(velho);
    expect(noInicio).not.toContain(vazio);

    const comAvcb = await fichaDoPredio(dono, velho);
    expect(comAvcb).toMatchObject({
      edificacao: { id: velho, arquivado: true },
      regularizacao: {
        situacao: "em_dia",
        documento: { tipo: "avcb", venceEm: DAQUI_A_DOIS_ANOS },
      },
      dispensado: false,
    });
    const semNada = await fichaDoPredio(dono, vazio);
    expect(semNada).toMatchObject({
      edificacao: { id: vazio, arquivado: true },
      regularizacao: { situacao: "sem_documento", documento: null },
    });
    // O documento do arquivado já aparecia na lista de documentos de hoje.
    const documentos = await listarDocumentos(dono, { edificacaoId: velho });
    expect(documentos.total).toBe(1);

    // Quem não edita ali não abre arquivado, mesmo vendo a regularização.
    for (const nome of [
      "cuida da regularização, na Matriz",
      "só vê regularização, na Sede",
      "só vê equipamentos, no Galpão",
      "só edita a estrutura, na Sede",
    ]) {
      expect([nome, await fichaDoPredio(perfis[nome], velho)]).toEqual([
        nome,
        null,
      ]);
    }
  });
});

describe("o que as abas de regularização da tela leem", () => {
  // Na Sede: um processo com exigências e vistoria, um sem nada e um
  // arquivado. No Galpão, um com uma exigência.
  const processos: Record<string, string> = {};

  beforeAll(async () => {
    const abrir = async (edificacaoId: string, tipo: string) =>
      (
        await abrirProcesso(
          dono,
          { chave: randomUUID(), edificacaoId, tipo },
          ip,
        )
      ).id;
    processos.cheio = await abrir(predios.Sede, "avcb");
    processos.vazio = await abrir(predios.Sede, "pscip");
    processos.guardado = await abrir(predios.Sede, "clcb");
    await arquivarProcesso(dono, processos.guardado, { versao: 1 }, ip);
    processos.doGalpao = await abrir(predios.Galpão, "avcb");
    for (const [processoId, texto, prazo] of [
      [processos.cheio, "Sinalizar a saída", "2099-05-01"],
      [processos.cheio, "Trocar a mangueira", "2099-01-01"],
      [processos.doGalpao, "Do galpão", ""],
    ]) {
      await registrarExigencia(
        dono,
        { chave: randomUUID(), processoId, texto, prazo },
        ip,
      );
    }
    await marcarVistoria(
      dono,
      {
        chave: randomUUID(),
        processoId: processos.cheio,
        data: "2099-02-01",
        tipo: "bombeiros",
      },
      ip,
    );
  }, 60_000);

  it("um documento ou processo pelo id é a linha da lista, para quem a vê", async () => {
    const todos = await listarDocumentos(dono, { situacao: "todos" });
    const doProcessos = await listarProcessos(dono, { situacao: "todos" });
    expect(todos.total).toBe(2);
    expect(doProcessos.total).toBe(4);
    for (const [nome, ator] of Object.entries({ ...perfis, semCargo, outra })) {
      const ve = abasDePredios(ator).abas.includes("documentos");
      const documentos = ve
        ? (await listarDocumentos(ator, { situacao: "todos" })).itens
        : [];
      for (const d of todos.itens) {
        expect([nome, await documentoPeloId(ator, d.id)]).toEqual([
          nome,
          documentos.find((x) => x.id === d.id) ?? null,
        ]);
      }
      const dela = ve
        ? (await listarProcessos(ator, { situacao: "todos" })).itens
        : [];
      for (const p of doProcessos.itens) {
        expect([nome, await processoPeloId(ator, p.id)]).toEqual([
          nome,
          dela.find((x) => x.id === p.id) ?? null,
        ]);
      }
    }
    for (const torto of [randomUUID(), "torto", ""]) {
      expect(await documentoPeloId(dono, torto)).toBeNull();
      expect(await processoPeloId(dono, torto)).toBeNull();
    }
  });

  it("exigências e vistorias do prédio são as dos processos, juntas", async () => {
    const exigencias = await exigenciasDoPredio(dono, predios.Sede);
    const vistorias = await vistoriasDoPredio(dono, predios.Sede);
    // Em aberto primeiro, o mais novo na frente; o arquivado vem por último e
    // o sem item também vem.
    const ordem = [processos.vazio, processos.cheio, processos.guardado];
    expect(exigencias?.grupos.map((g) => g.processo.id)).toEqual(ordem);
    expect(vistorias?.grupos.map((g) => g.processo.id)).toEqual(ordem);
    expect(exigencias?.grupos.map((g) => g.processo.arquivado)).toEqual([
      false,
      false,
      true,
    ]);
    expect(exigencias?.grupos[1].itens.map((i) => i.texto)).toEqual([
      "Trocar a mangueira",
      "Sinalizar a saída",
    ]);
    expect(vistorias?.grupos[1].itens).toHaveLength(1);
    for (const g of exigencias?.grupos ?? []) {
      const um = await listarExigencias(dono, g.processo.id);
      expect([g.itens, exigencias?.gerir]).toEqual([um.itens, um.gerir]);
    }
    for (const g of vistorias?.grupos ?? []) {
      const um = await listarVistorias(dono, g.processo.id);
      expect([g.itens, vistorias?.gerir]).toEqual([um.itens, um.gerir]);
    }

    // Abre para quem vê a regularização do prédio, e só.
    for (const [nome, ator] of Object.entries({ ...perfis, semCargo, outra })) {
      for (const [predio, id] of Object.entries(predios)) {
        const onde = `${nome} / ${predio}`;
        const ficha = await fichaDoPredio(ator, id);
        const ve = ficha?.pode.verRegularizacao;
        for (const ler of [exigenciasDoPredio, vistoriasDoPredio]) {
          const lido = await ler(ator, id);
          // Quem não alcança a ficha pela estrutura também não é quem vê a
          // regularização aqui.
          expect([onde, lido !== null]).toEqual([onde, ve === true]);
          if (lido) {
            expect(lido.gerir, onde).toBe(ficha?.pode.gerirRegularizacao);
          }
        }
      }
    }
    for (const torto of [randomUUID(), "torto", ""]) {
      expect(await exigenciasDoPredio(dono, torto)).toBeNull();
    }
  });
});
