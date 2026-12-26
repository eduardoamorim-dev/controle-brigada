import "@/db/teste/ambiente";
import { randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { apagarEmpresas, apagarUsuarios, cpfAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { formatarCpf, mascararCpf } from "@/modulos/identidade/cpf";
import { rodarComoDono } from "../../../scripts/terminal-do-dono";
import { lerAuditoriaDaPlataforma } from "./comandos";
import { abrirDono, type Dono } from "./dono";
import {
  exportarEmpresa,
  INTERROMPIDA,
  PASTA_EM_REPOSITORIO,
  PASTA_INVALIDA,
  PEDIDO_INVALIDO,
} from "./exportacao";
import {
  COLUNA_DA_EMPRESA,
  EXPORTADAS,
  FORA_INTEIRAS,
} from "./exportacao-lista";
import { NADA_FEITO } from "./suspensao";

vi.mock("server-only", () => ({}));

let dono: Client;
const raiz = mkdtempSync(path.join(tmpdir(), "exportacao-"));
beforeAll(async () => {
  dono = await abrirDono(urlDoDono());
});
afterAll(async () => {
  // O banco temporário é o mesmo dos outros arquivos: nada fica nele.
  const empresas = [a?.id, b?.id].filter(Boolean);
  await dono.query("delete from auditoria where alvo_id = any($1)", [empresas]);
  await apagarEmpresas(empresas);
  await apagarUsuarios(contas);
  await dono.end();
  rmSync(raiz, { recursive: true, force: true });
});

const linhasDe = async <T = Record<string, string>>(
  sql: string,
  v: unknown[] = [],
) => (await dono.query(sql, v)).rows as T[];

// ------------------------------------------------------------- a semeadura

// Os dois formatos de id de conta que existem: o da biblioteca (32 letras e
// números) e o uuid, de quem entrou por convite ou por CPF.
const idDaBiblioteca = () =>
  `U${randomBytes(24).toString("base64url").replace(/[-_]/g, "x")}`.slice(
    0,
    32,
  );

let colunasDeTexto: Record<string, string[]>;

/**
 * Insere dando a TODA coluna de texto não informada uma marca única, com a
 * empresa, a tabela e a coluna.
 */
function semeador(sigla: "MA" | "MB", organizacaoId: string) {
  return async (tabela: string, valores: Record<string, unknown>) => {
    const linha: Record<string, unknown> = { ...valores };
    for (const c of colunasDeTexto[tabela] ?? []) {
      if (!(c in linha)) {
        linha[c] = `${sigla}_${tabela}_${c}_${randomBytes(3).toString("hex")}`;
      }
    }
    if (tabela !== "organizacao") linha.organizacao_id ??= organizacaoId;
    const nomes = Object.keys(linha);
    await dono.query(
      `insert into "${tabela}" (${nomes.map((n) => `"${n}"`).join(",")})
       values (${nomes.map((_, i) => `$${i + 1}`).join(",")})`,
      nomes.map((n) => linha[n]),
    );
    return linha;
  };
}

const contas: string[] = [];

async function conta(nome: string, email?: string, cpf?: string) {
  const id = contas.length % 2 ? idDaBiblioteca() : randomUUID();
  contas.push(id);
  await dono.query(
    `insert into "user" (id, name, email, email_verified, tipo_conta, username)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      id,
      nome,
      cpf ? `${id}@interno.invalid` : email,
      !cpf,
      cpf ? "cpf" : "email",
      cpf ?? null,
    ],
  );
  return { id, email: email ?? "", nome };
}

type Conta = Awaited<ReturnType<typeof conta>>;

async function semear(
  sigla: "MA" | "MB",
  pessoas: {
    master: Conta;
    porCpf: Conta;
    nasDuas: Conta;
    /** Autor de coisas aqui, sem vínculo nesta empresa. */
    saiu: Conta;
  },
) {
  const org = randomUUID();
  const s = semeador(sigla, org);
  const ids: string[] = [org];
  const novo = () => {
    const id = randomUUID();
    ids.push(id);
    return id;
  };
  const eu = pessoas.master.id;
  const fora = pessoas.saiu.id;
  const agora = "2026-03-10T12:00:00Z";
  const nome = `${sigla}_Empresa ${org.slice(0, 8)}`;
  await s("organizacao", { id: org, nome, suspensa_desde: agora });
  const unidade = novo();
  await s("unidade", { id: unidade, arquivado_em: agora });
  const edificacao = novo();
  await s("edificacao", {
    id: edificacao,
    unidade_id: unidade,
    arquivado_em: agora,
    avcb_dispensado_em: agora,
    avcb_dispensado_por: eu,
  });
  const pavimento = novo();
  await s("local", {
    id: pavimento,
    edificacao_id: edificacao,
    tipo: "pavimento",
    pai_id: null,
    arquivado_em: agora,
  });
  const setor = novo();
  await s("local", {
    id: setor,
    edificacao_id: edificacao,
    pai_id: pavimento,
    tipo: "setor",
  });
  const membro = async (c: Conta, extra: Record<string, unknown> = {}) => {
    const id = novo();
    await s("membro", {
      id,
      usuario_id: c.id,
      situacao: "ativo",
      situacao_anterior: null,
      ...extra,
    });
    return id;
  };
  const mMaster = await membro(pessoas.master);
  // Sem nome no vínculo: sai o da conta.
  const mCpf = await membro(pessoas.porCpf, { nome: null });
  const mDuas = await membro(pessoas.nasDuas);
  const cargo = novo();
  await s("cargo", { id: cargo, master: true, de_fabrica: true });
  await s("cargo_permissao", { cargo_id: cargo });
  await s("atribuicao_cargo", {
    id: novo(),
    membro_id: mMaster,
    cargo_id: cargo,
  });
  // Um cargo comum: quem o tem não é mostrado como Master.
  const comum = novo();
  await s("cargo", { id: comum });
  for (const membro_id of [mCpf, mDuas]) {
    await s("atribuicao_cargo", {
      id: novo(),
      membro_id,
      cargo_id: comum,
      unidade_id: unidade,
      edificacao_id: edificacao,
    });
  }
  await s("permissao_avulsa", {
    id: novo(),
    membro_id: mCpf,
    unidade_id: unidade,
    edificacao_id: edificacao,
  });
  await s("convite", {
    id: novo(),
    cargo_id: cargo,
    unidade_id: unidade,
    edificacao_id: edificacao,
    expira_em: agora,
    envio_falhou: true,
    criado_por: eu,
  });
  const equipamento = novo();
  await s("equipamento", {
    id: equipamento,
    edificacao_id: edificacao,
    local_id: pavimento,
    tipo: "extintor",
    situacao: "retirado",
    atributos: JSON.stringify({
      agente: `${sigla}_agente`,
      carga: 6,
      chaveNova: `${sigla}_chave_nova_de_atributo`,
    }),
    etiqueta_impressa_em: agora,
    manutencao_desde: "2026-03-01",
    retirado_em: "2026-03-02",
  });
  await s("equipamento_evento", {
    id: novo(),
    equipamento_id: equipamento,
    ator_usuario_id: eu,
    dados: JSON.stringify({ x: `${sigla}_dados_do_evento` }),
  });
  await s("prazo", {
    equipamento_id: equipamento,
    tipo: "recarga",
    feito_em: "2026-01-02",
    vence_em: "2027-01-02",
    ativo: true,
  });
  const programacao = novo();
  await s("programacao", {
    id: programacao,
    unidade_id: unidade,
    tipo: "extintor",
    edificacao_ids: JSON.stringify([edificacao]),
    repeticao: 1,
    dia: 5,
    mes_inicial: "2026-01",
    conferida_ate: "2026-02",
    parada_em: agora,
  });
  const ronda = novo();
  await s("ronda", {
    id: ronda,
    programacao_id: programacao,
    unidade_id: unidade,
    tipo: "extintor",
    mes: "2026-03",
    fazer_ate: "2026-03-31",
    edificacao_ids: JSON.stringify([edificacao]),
    fechada_em: agora,
  });
  await s("ronda_pavimento", {
    ronda_id: ronda,
    pavimento_id: pavimento,
    edificacao_id: edificacao,
    definido: true,
    membro_ids: JSON.stringify([mCpf]),
  });
  await s("ronda_item_fechado", {
    ronda_id: ronda,
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    caminho: JSON.stringify([`${sigla}_caminho`]),
    lugar_incerto: true,
  });
  await s("checklist", {
    tipo: "extintor",
    versao: 2,
    publicado_por: eu,
    itens: JSON.stringify([
      {
        id: "i1",
        pergunta: `${sigla}_pergunta`,
        segredo: `${sigla}_chave_nova_de_item`,
      },
    ]),
  });
  const inspecao = novo();
  await s("inspecao", {
    id: inspecao,
    ronda_id: ronda,
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    pavimento_id: pavimento,
    checklist_versao: 2,
    respostas: JSON.stringify([
      {
        itemId: "i1",
        resposta: "conforme",
        observacao: `${sigla}_resposta`,
        usuarioId: eu,
      },
    ]),
    nao_conformes: 0,
    ator_usuario_id: eu,
    comecou_em: agora,
    criado_em: agora,
    feita_em: agora,
    origem: "fila",
    substituida_por: novo(),
  });
  await s("justificativa", {
    id: novo(),
    ronda_id: ronda,
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    motivo: "outro",
    por_usuario_id: fora,
    respondida_por: eu,
    respondida_em: agora,
  });
  await s("justificativa", {
    id: novo(),
    ronda_id: ronda,
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    motivo: "porta_trancada",
    por_usuario_id: eu,
    criado_em: "2030-01-01T00:00:00Z",
  });
  await s("falha_dispensada", {
    inspecao_id: inspecao,
    por_usuario_id: eu,
  });
  const nc = novo();
  await s("foto", {
    id: novo(),
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    enviada_por: eu,
    bytes: 10,
    da_galeria: true,
    usada_em: agora,
    inspecao_id: inspecao,
    justificativa_id: novo(),
    nao_conformidade_id: nc,
    descartada_em: agora,
  });
  await s("nao_conformidade", {
    id: nc,
    numero: 1,
    equipamento_id: equipamento,
    edificacao_id: edificacao,
    responsavel_id: mMaster,
    prazo: "2026-04-01",
    inspecao_id: inspecao,
    ronda_id: ronda,
    aberta_por: eu,
    concluida_em: agora,
  });
  await s("nc_andamento", {
    id: novo(),
    nao_conformidade_id: nc,
    ator_usuario_id: eu,
    dados: JSON.stringify({ x: `${sigla}_dados_do_andamento` }),
  });
  const tipo = novo();
  await s("tipo_de_treinamento", {
    id: tipo,
    validade_meses: 12,
    arquivado_em: agora,
  });
  const treinamento = novo();
  const base = {
    tipo_id: tipo,
    data: "2026-02-03",
    carga_horaria: 4,
    validade_meses: 12,
    situacao: "fechado",
    unidade_id: unidade,
    edificacao_id: edificacao,
  };
  await s("treinamento", {
    ...base,
    id: treinamento,
    chave: novo(),
    instrutor_id: mMaster,
    instrutor_nome: null,
  });
  await s("treinamento", { ...base, id: novo(), chave: novo() });
  await s("participacao", {
    treinamento_id: treinamento,
    membro_id: mCpf,
    presenca: "presente",
    marcada_por: eu,
    marcada_em: agora,
  });
  const ata = novo();
  await s("ata", {
    id: ata,
    numero: 1,
    data: "2026-02-04",
    unidade_id: unidade,
    edificacao_id: edificacao,
    situacao: "publicada",
    versao_do_texto: 1,
    publicada_em: agora,
    cancelada_em: agora,
    criado_por: eu,
    chave: novo(),
  });
  await s("ata_versao", { ata_id: ata, versao: 1, criado_por: eu });
  await s("ata_participante", { ata_id: ata, membro_id: mMaster });
  await s("ata_assinatura", {
    ata_id: ata,
    membro_id: mMaster,
    versao_do_texto: 1,
    assinado_em: agora,
  });
  await s("ata_deliberacao", {
    id: novo(),
    ata_id: ata,
    ordem: 1,
    responsavel_id: mCpf,
    prazo: "2026-05-01",
    situacao: "concluida",
    concluida_em: agora,
    concluida_por: eu,
  });
  const aviso = novo();
  await s("aviso", {
    id: aviso,
    prioridade: "normal",
    vale_de: "2026-01-01",
    vale_ate: "2026-02-01",
    unidade_id: unidade,
    edificacao_id: edificacao,
    arquivado_em: agora,
    publicado_por: eu,
    chave: novo(),
  });
  await s("leitura_de_aviso", { aviso_id: aviso, membro_id: mCpf, versao: 1 });
  const processo = novo();
  await s("processo_de_regularizacao", {
    id: processo,
    edificacao_id: edificacao,
    tipo: "avcb",
    protocolado_em: "2025-01-02",
    situacao: "concluido",
    arquivado_em: agora,
    chave: novo(),
  });
  const antigo = novo();
  const atual = novo();
  for (const [id, substituido_por] of [
    [atual, null],
    [antigo, atual],
  ]) {
    await s("documento_de_regularizacao", {
      id,
      processo_id: processo,
      edificacao_id: edificacao,
      tipo: "avcb",
      emitido_em: "2025-01-01",
      vence_em: "2028-01-01",
      substituido_por,
      arquivado_em: agora,
      chave: novo(),
    });
  }
  await s("exigencia_do_processo", {
    id: novo(),
    processo_id: processo,
    prazo: "2025-02-01",
    cumprida_em: "2025-02-02",
    arquivado_em: agora,
    chave: novo(),
  });
  await s("vistoria_do_processo", {
    id: novo(),
    processo_id: processo,
    data: "2025-02-03",
    tipo: "bombeiros",
    resultado: "aprovada",
    arquivado_em: agora,
    chave: novo(),
  });
  // As tabelas que não saem também levam marca.
  await s("checklist_rascunho", {
    tipo: "hidrante",
    alterado_por: eu,
    itens: JSON.stringify([{ x: `${sigla}_rascunho` }]),
  });
  await s("envio_de_equipamentos", {
    chave: novo(),
    ator_usuario_id: eu,
    ids: JSON.stringify([`${sigla}_envio`]),
    codigos: JSON.stringify([]),
  });
  const auditar = (extra: Record<string, unknown>) =>
    s("auditoria", {
      id: novo(),
      dados: JSON.stringify({ x: `${sigla}_dados_da_auditoria` }),
      ...extra,
    });
  await auditar({
    acao: "equipamento.criado",
    ator_usuario_id: eu,
    alvo_tipo: "equipamento",
    alvo_id: equipamento,
  });
  await auditar({
    acao: "empresa.suspensa",
    ator_usuario_id: null,
    alvo_tipo: "organizacao",
    alvo_id: org,
  });
  await auditar({
    acao: "membro.suspenso",
    ator_usuario_id: fora,
    alvo_tipo: "usuario",
    alvo_id: fora,
  });
  // Conta como alvo de um tipo que não é "usuario", nos dois formatos.
  for (const alvo_id of [pessoas.porCpf.id, pessoas.master.id]) {
    await auditar({
      acao: "membro.suspenso",
      ator_usuario_id: eu,
      alvo_tipo: "membro",
      alvo_id,
    });
  }
  // A linha da plataforma, sem empresa: é onde mora o motivo da suspensão.
  await dono.query(
    `insert into auditoria (organizacao_id, acao, alvo_tipo, alvo_id, dados)
     values (null, 'plataforma.empresa_suspensa', 'organizacao', $1, $2::jsonb)`,
    [org, JSON.stringify({ motivo: `${sigla}_motivo_da_suspensao` })],
  );
  return { id: org, nome, ids, mMaster };
}

type Empresa = Awaited<ReturnType<typeof semear>>;

let a: Empresa;
let b: Empresa;
let cpf: string;
let pessoas: { master: Conta; porCpf: Conta; nasDuas: Conta; saiu: Conta };
let deB: typeof pessoas;

beforeAll(async () => {
  const colunas = await linhasDe<{ t: string; c: string }>(
    `select table_name as t, column_name as c from information_schema.columns
      where table_schema = 'public' and data_type = 'text'`,
  );
  colunasDeTexto = {};
  for (const { t, c } of colunas) {
    colunasDeTexto[t] ??= [];
    colunasDeTexto[t].push(c);
  }
  const marca = () => randomBytes(4).toString("hex");
  cpf = cpfAleatorio().replace(/\D/g, "");
  const nova = async (sigla: string) => ({
    master: await conta(`${sigla}_master`, `${sigla}-${marca()}@exemplo.test`),
    porCpf: await conta(
      `${sigla}_por_cpf`,
      undefined,
      sigla === "MA" ? cpf : cpfAleatorio().replace(/\D/g, ""),
    ),
    nasDuas: await conta(`duas_${marca()}`, `duas-${marca()}@exemplo.test`),
    saiu: await conta(`${sigla}_saiu`, `saiu-${marca()}@exemplo.test`),
  });
  pessoas = await nova("MA");
  deB = await nova("MB");
  // Uma pessoa vinculada às duas. E a que assinou coisas em A sem vínculo
  // (`saiu`) é o Master de B.
  deB.nasDuas = pessoas.nasDuas;
  a = await semear("MA", pessoas);
  b = await semear("MB", { ...deB, master: pessoas.saiu });
  // Mais de um bloco de leitura numa tabela, para a escrita aos poucos.
  await dono.query(
    `insert into equipamento_evento (id, organizacao_id, equipamento_id, acao)
     select gen_random_uuid(), $1, e.id, 'MA_bloco'
       from equipamento e, generate_series(1, 2500) where e.organizacao_id = $1`,
    [a.id],
  );
}, 60_000);

// --------------------------------------------------------------- o comando

function terminal(respostas: string[]) {
  const ditos: string[] = [];
  return {
    ditos,
    t: {
      async perguntar(pergunta: string) {
        ditos.push(pergunta);
        return respostas.shift() ?? "";
      },
      async perguntarEmSegredo() {
        return "";
      },
      dizer: (recado: string) => void ditos.push(recado),
    },
  };
}

const pasta = () => mkdtempSync(path.join(raiz, "destino-"));
const respostas = (e: Empresa, destino: string) => [e.id, "1", destino, e.nome];

async function exportar(e: Empresa, com: Dono = dono) {
  const destino = pasta();
  const { t, ditos } = terminal(respostas(e, destino));
  expect(await exportarEmpresa(t, com), ditos.join("\n")).toBe(true);
  const [nome, ...resto] = readdirSync(destino);
  expect(resto).toEqual([]);
  expect(nome).toMatch(new RegExp(`^exportacao-${e.id}-\\d{8}-\\d{6}$`));
  const onde = path.join(destino, nome);
  const arquivos = Object.fromEntries(
    readdirSync(onde).map((f) => [f, readFileSync(path.join(onde, f), "utf8")]),
  );
  return { destino, onde, arquivos, ditos };
}

/** Lê um CSV de `;` com aspas. */
function ler(texto: string): Record<string, string>[] {
  const linhas: string[][] = [[""]];
  let dentro = false;
  const t = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const linha = linhas[linhas.length - 1];
    if (dentro) {
      if (t[i] !== '"') linha[linha.length - 1] += t[i];
      else if (t[i + 1] === '"') linha[linha.length - 1] += t[++i];
      else dentro = false;
    } else if (t[i] === '"') dentro = true;
    else if (t[i] === ";") linha.push("");
    else if (t[i] === "\n") linhas.push([""]);
    else if (t[i] !== "\r") linha[linha.length - 1] += t[i];
  }
  linhas.pop();
  const [cabecalho, ...corpo] = linhas;
  return corpo.map((l) =>
    Object.fromEntries(cabecalho.map((c, i) => [c, l[i]])),
  );
}

const trilha = (e: Empresa) =>
  linhasDe<{ organizacao_id: string | null; acao: string; dados: unknown }>(
    `select organizacao_id, acao, dados from auditoria
      where alvo_id = $1
        and acao in ('empresa.dados_exportados', 'plataforma.dados_exportados')
      order by organizacao_id nulls last`,
    [e.id],
  );

describe("a lista fechada contra o banco", () => {
  // Tabela ou coluna nova falha aqui até alguém decidir se entra.
  it("toda tabela e toda coluna do banco está decidida", async () => {
    const colunas = await linhasDe<{ t: string; c: string }>(
      `select table_name as t, column_name as c from information_schema.columns
        where table_schema = 'public'`,
    );
    const noBanco = colunas
      .filter(
        ({ t, c }) =>
          !Object.hasOwn(FORA_INTEIRAS, t) &&
          !(c === COLUNA_DA_EMPRESA && t !== "organizacao"),
      )
      .map(({ t, c }) => `${t}.${c}`);
    const naLista = EXPORTADAS.flatMap((t) =>
      [
        ...t.colunas,
        ...Object.keys(t.autores ?? {}),
        ...Object.keys(t.dentro ?? {}),
        ...(t.calculadas ?? []),
        ...Object.keys(t.fora ?? {}).filter((c) => c !== COLUNA_DA_EMPRESA),
      ].map((c) => `${t.tabela}.${c}`),
    );
    expect(naLista.sort()).toEqual(noBanco.sort());
  });
});

describe("empresas:exportar", () => {
  it("leva tudo o que está na lista, preenchido, e nada do que não está", async () => {
    const { arquivos, ditos } = await exportar(a);
    expect(Object.keys(arquivos).sort()).toEqual(
      ["LEIAME.txt", ...EXPORTADAS.map((t) => `${t.tabela}.csv`)].sort(),
    );
    // Lida em blocos: todas as linhas, e a marca só no começo de cada arquivo.
    expect(ler(arquivos["equipamento_evento.csv"])).toHaveLength(2501);
    for (const t of EXPORTADAS) {
      expect(arquivos[`${t.tabela}.csv`].split("\uFEFF")).toHaveLength(2);
    }

    // O contrário do vazamento: nenhuma coluna sai sempre vazia.
    for (const t of EXPORTADAS) {
      const linhas = ler(arquivos[`${t.tabela}.csv`]);
      expect(linhas.length, t.tabela).toBeGreaterThan(0);
      for (const coluna of Object.keys(linhas[0])) {
        expect(
          linhas.some((l) => l[coluna] !== ""),
          `${t.tabela}.${coluna}`,
        ).toBe(true);
      }
    }

    const tudo = Object.values(arquivos).join("\n");
    // Nada da outra empresa: marca, id ou pessoa.
    expect(tudo.match(/MB_[\w-]+/g)).toBeNull();
    for (const id of b.ids) expect(tudo).not.toContain(id);
    expect(tudo).not.toContain(deB.porCpf.nome);
    // Nenhum id de conta, de quem quer que seja.
    for (const p of [...Object.values(pessoas), ...Object.values(deB)]) {
      expect(tudo).not.toContain(p.id);
    }
    // Quem saiu não é reconhecido.
    expect(tudo).not.toContain(pessoas.saiu.nome);
    expect(tudo).not.toContain(pessoas.saiu.email);
    expect(tudo).not.toContain(cpf);
    expect(tudo).not.toContain(formatarCpf(cpf));
    expect(tudo).not.toContain("interno.invalid");
    // As colunas de fora, pela marca de cada uma.
    for (const t of EXPORTADAS) {
      for (const coluna of Object.keys(t.fora ?? {})) {
        // Com o sorteio no fim: `ata.versao` não casa com `ata_versao.titulo`.
        expect(tudo).not.toMatch(
          new RegExp(`MA_${t.tabela}_${coluna}_[0-9a-f]{6}`),
        );
      }
    }
    for (const resto of [
      "MA_dados_",
      "MA_chave_nova_",
      "MA_motivo_da_suspensao",
      "MA_rascunho",
      "MA_envio",
    ]) {
      expect(tudo).not.toContain(resto);
    }
    // E o que está dentro dos JSON, na lista, veio.
    for (const vem of [
      "MA_agente",
      "MA_caminho",
      "MA_pergunta",
      "MA_resposta",
    ]) {
      expect(tudo).toContain(vem);
    }

    const membros = ler(arquivos["membro.csv"]);
    const porCpf = membros.find((m) => m.tipo_conta === "cpf");
    expect(porCpf).toMatchObject({
      nome: pessoas.porCpf.nome,
      email: "",
      cpf: mascararCpf(cpf),
    });
    expect(
      ler(arquivos["justificativa.csv"]).map((j) => [
        j.por_membro_id,
        j.por_nome,
        j.respondida_por_membro_id,
      ]),
    ).toEqual([
      ["", "saiu ou suporte", a.mMaster],
      [a.mMaster, expect.stringMatching(/^MA_membro_nome_/), ""],
    ]);
    const auditoria = ler(arquivos["auditoria.csv"]);
    expect(auditoria.find((l) => l.acao === "empresa.suspensa")).toMatchObject({
      autor_nome: "sistema ou suporte",
      acao_nome: "Empresa suspensa",
      alvo_id: a.id,
    });
    // Alvo que é uma conta sai em branco, seja qual for o tipo dito.
    expect(
      auditoria
        .filter((l) => l.acao === "membro.suspenso")
        .map((l) => l.alvo_id),
    ).toEqual(["", "", ""]);

    // O LEIAME confere com os arquivos.
    const { createHash } = await import("node:crypto");
    for (const t of EXPORTADAS) {
      const nome = `${t.tabela}.csv`;
      const sha = createHash("sha256").update(arquivos[nome]).digest("hex");
      expect(arquivos["LEIAME.txt"]).toContain(
        `${nome}  ${ler(arquivos[nome]).length}  ${sha}`,
      );
    }

    // A tela do comando só fala dos Masters.
    const tela = ditos.join("\n");
    expect(tela).toContain(pessoas.master.email);
    expect(tela).not.toContain(pessoas.nasDuas.email);
    expect(tela).not.toContain(pessoas.porCpf.nome);
    expect(tela).not.toContain(deB.master.email || "@nada");

    // As duas linhas do rastro, com o hash do LEIAME.
    const linhas = await trilha(a);
    expect(linhas).toEqual([
      { organizacao_id: a.id, acao: "empresa.dados_exportados", dados: null },
      {
        organizacao_id: null,
        acao: "plataforma.dados_exportados",
        dados: expect.objectContaining({
          motivo: expect.stringContaining(
            `LEIAME sha256 ${createHash("sha256").update(arquivos["LEIAME.txt"]).digest("hex")}`,
          ),
        }),
      },
    ]);
    expect(JSON.stringify(linhas)).toContain("pedido por um Master da empresa");
    // Como o dono a lê: o hash inteiro, sem corte.
    const leitura = terminal(["1", "", ""]);
    await lerAuditoriaDaPlataforma(leitura.t, dono);
    expect(
      leitura.ditos.find(
        (l) => l.includes(a.id) && l.includes("dados_exportados"),
      ),
    ).toMatch(/pedido por um Master.*LEIAME sha256 [0-9a-f]{64}"/);
  }, 60_000);

  it("com um dono que NÃO é superusuário, o arquivo é o mesmo", async () => {
    const comSuper = await exportar(b);
    const papel = `sonda_${randomUUID().replaceAll("-", "")}`;
    const sonda = new Client({ connectionString: urlDoDono() });
    await sonda.connect();
    const semPoder: Dono = {
      query: <T>(sql: string, valores?: unknown[]) =>
        (sonda as Dono).query<T>(
          sql.startsWith("begin")
            ? "savepoint comando"
            : sql === "commit"
              ? "release savepoint comando"
              : sql === "rollback"
                ? "rollback to savepoint comando"
                : sql,
          valores,
        ),
    };
    try {
      await sonda.query("begin");
      await sonda.query(
        `create role ${papel} nosuperuser nobypassrls nologin in role brigada_dono`,
      );
      await sonda.query(`set local role ${papel}`);
      const semSuper = await exportar(b, semPoder);
      for (const t of EXPORTADAS) {
        const nome = `${t.tabela}.csv`;
        // A auditoria ganhou a linha da primeira exportação.
        if (t.tabela === "auditoria") continue;
        expect(semSuper.arquivos[nome], nome).toBe(comSuper.arquivos[nome]);
      }
      const auditoria = semSuper.arquivos["auditoria.csv"];
      expect(auditoria).toContain("empresa.suspensa");
      expect(auditoria).not.toContain("plataforma.");
      expect(Object.values(semSuper.arquivos).join()).not.toContain("MA_");
    } finally {
      await sonda.query("rollback");
      await sonda.end();
    }
  }, 60_000);

  it("lê numa transação que não grava e vê um instante só", async () => {
    let visto: unknown;
    const espiao: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (!visto && sql.startsWith("fetch")) {
          [visto] = await linhasDe(
            "select current_setting('transaction_read_only') as so_le, current_setting('transaction_isolation') as isolamento",
          );
        }
        return (dono as Dono).query<T>(sql, valores);
      },
    };
    await exportar(a, espiao);
    expect(visto).toEqual({ so_le: "on", isolamento: "repeatable read" });
  }, 60_000);

  it("a trilha vem antes do nome final", async () => {
    const destino = pasta();
    let naHora: string[] = [];
    const espiao: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (sql.includes("'empresa.dados_exportados'")) {
          naHora = readdirSync(destino);
        }
        return (dono as Dono).query<T>(sql, valores);
      },
    };
    const { t } = terminal(respostas(a, destino));
    expect(await exportarEmpresa(t, espiao)).toBe(true);
    expect(naHora).toEqual([expect.stringMatching(/\.incompleta$/)]);
    expect(readdirSync(destino)[0]).not.toContain(".incompleta");
  }, 60_000);

  it.each([
    ["na leitura", "declare exportacao"],
    ["na trilha", "insert into public.auditoria"],
  ])("falha %s: não sobra pasta nem trilha", async (_onde, comeco) => {
    const destino = pasta();
    const antes = await trilha(a);
    const quebrado: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (sql.trimStart().startsWith(comeco)) {
          throw Object.assign(
            new Error("linha com dado: fulano@exemplo.test"),
            {
              code: "58030",
            },
          );
        }
        return (dono as Dono).query<T>(sql, valores);
      },
    };
    const { t, ditos } = terminal(respostas(a, destino));
    // Pelo caminho do comando de verdade: o que chega ao terminal é a frase,
    // com a tabela e o código, e nada da mensagem do banco.
    const avisos: string[] = [];
    const codigo = await rodarComoDono(
      (tt) => exportarEmpresa(tt, quebrado),
      t,
      async () => ({ query: quebrado.query, end: async () => {} }),
      (frase) => avisos.push(frase),
    );
    expect(codigo).toBe(1);
    expect(avisos).toEqual([
      comeco.startsWith("declare")
        ? "Falhou na tabela organizacao (58030). Nada foi exportado."
        : "Falhou (58030). Nada foi exportado.",
    ]);
    expect(readdirSync(destino)).toEqual([]);
    expect(await trilha(a)).toEqual(antes);
    expect([...ditos, ...avisos].join()).not.toContain("fulano");
  });

  // O banco confirmou e a resposta se perdeu: a frase não pode dizer que nada
  // aconteceu.
  it("resposta do commit perdida: apaga a pasta e manda conferir a trilha", async () => {
    const destino = pasta();
    const antes = await trilha(a);
    let registrando = false;
    const perdida: Dono = {
      async query<T>(sql: string, valores?: unknown[]) {
        if (sql.includes("'empresa.dados_exportados'")) registrando = true;
        const resposta = await (dono as Dono).query<T>(sql, valores);
        if (registrando && sql === "commit") {
          registrando = false;
          throw Object.assign(new Error("conexão caiu"), { code: "08006" });
        }
        return resposta;
      },
    };
    const { t } = terminal(respostas(a, destino));
    await expect(exportarEmpresa(t, perdida)).rejects.toThrow(
      "Falhou ao confirmar o registro (08006). A pasta foi apagada e nada foi entregue, mas o registro da exportação pode ter sido gravado: confira com pnpm auditoria:plataforma.",
    );
    expect(readdirSync(destino)).toEqual([]);
    // Ficaram as duas linhas: é o que a frase manda conferir.
    expect((await trilha(a)).length).toBe(antes.length + 2);
  }, 60_000);

  // Se apagar também falha, nenhuma frase pode dizer que a pasta saiu.
  it.each([
    ["na leitura", "Falhou na tabela organizacao (58030). A pasta"],
    ["na trilha", "Falhou (58030). A pasta"],
    ["no commit", "Falhou ao confirmar o registro (58030). A pasta"],
    ["interrompida", "Interrompido. A pasta"],
  ])(
    "sem conseguir apagar, %s: diz que a pasta ficou",
    async (onde, comeco) => {
      const destino = pasta();
      let registrando = false;
      const quebrado: Dono = {
        async query<T>(sql: string, valores?: unknown[]) {
          if (sql.includes("'empresa.dados_exportados'")) registrando = true;
          const caiu =
            (onde === "na leitura" && sql.startsWith("declare")) ||
            (onde === "na trilha" &&
              sql.includes("insert into public.auditoria")) ||
            (onde === "no commit" && registrando && sql === "commit");
          const resposta = caiu
            ? undefined
            : await (dono as Dono).query<T>(sql, valores);
          if (!resposta) {
            registrando = false;
            throw Object.assign(new Error("caiu"), { code: "58030" });
          }
          return resposta;
        },
      };
      const { t, ditos } = terminal(respostas(a, destino));
      const remover = vi.fn(async () => {
        throw new Error("arquivo em uso");
      });
      const erro = await exportarEmpresa(
        t,
        quebrado,
        () => onde === "interrompida",
        remover,
      ).then(
        () => ditos.at(-1) ?? "",
        (x: Error) => x.message,
      );
      const [sobrou] = readdirSync(destino);
      const caminho = path.join(destino, sobrou);
      expect(erro.startsWith(comeco), erro).toBe(true);
      expect(erro).toContain(`CONTINUA no disco: apague ${caminho}`);
      expect(erro).not.toMatch(/foi apagada|Nada foi exportado/);
      expect(ditos).toContain(`Não consegui apagar. Apague à mão: ${caminho}`);
    },
    60_000,
  );

  it("interrompida no meio: apaga o que fez e não registra", async () => {
    const destino = pasta();
    const antes = await trilha(a);
    let blocos = 0;
    const { t, ditos } = terminal(respostas(a, destino));
    expect(await exportarEmpresa(t, dono, () => ++blocos > 5)).toBe(false);
    expect(ditos.at(-1)).toBe(INTERROMPIDA);
    expect(readdirSync(destino)).toEqual([]);
    expect(await trilha(a)).toEqual(antes);
    // A conexão continua boa.
    await exportar(a);
  }, 60_000);

  it("sem pedido, pasta e nome certos, nada é gravado", async () => {
    const destino = pasta();
    const antes = await trilha(a);
    const repo = pasta();
    mkdirSync(path.join(repo, "dentro", "mais"), { recursive: true });
    writeFileSync(path.join(repo, ".git"), "gitdir: em outro lugar");
    const atalho = path.join(pasta(), "atalho");
    symlinkSync(path.join(repo, "dentro"), atalho, "junction");
    for (const [resp, frase] of [
      [[a.id, "9"], PEDIDO_INVALIDO],
      [[a.id, "1", ""], PASTA_INVALIDA],
      [[a.id, "1", path.join(destino, "nao-existe")], PASTA_INVALIDA],
      [[a.id, "1", path.join(repo, "dentro", "mais")], PASTA_EM_REPOSITORIO],
      [[a.id, "1", atalho], PASTA_EM_REPOSITORIO],
      [[a.id, "1", destino, "outro nome"], NADA_FEITO],
    ] as const) {
      const { t, ditos } = terminal([...resp]);
      expect(await exportarEmpresa(t, dono), frase).toBe(false);
      expect(ditos.at(-1)).toBe(frase);
    }
    expect(readdirSync(destino)).toEqual([]);
    expect(await trilha(a)).toEqual(antes);
  });

  it("lembra das exportações antigas da pasta, sem apagar nada", async () => {
    const destino = pasta();
    const sobra = `exportacao-${a.id}-20260101-000000.incompleta`;
    mkdirSync(path.join(destino, sobra));
    writeFileSync(path.join(destino, "outra-coisa.txt"), "x");
    const { t, ditos } = terminal([a.id, "1", destino, "não"]);
    await exportarEmpresa(t, dono);
    expect(ditos).toContain(`  ${path.join(destino, sobra)}`);
    expect(ditos.join("\n")).not.toContain("outra-coisa");
    expect(existsSync(path.join(destino, sobra))).toBe(true);
  });

  // No Windows o modo não vale (README).
  it.skipIf(process.platform === "win32")(
    "a pasta e os arquivos são só do dono do processo",
    async () => {
      const { onde } = await exportar(a);
      expect(statSync(onde).mode & 0o777).toBe(0o700);
      for (const f of readdirSync(onde)) {
        expect(statSync(path.join(onde, f)).mode & 0o777).toBe(0o600);
      }
    },
  );
});
