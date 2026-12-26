import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { requisicao } from "@/db/teste/requisicao";
import { auditoria } from "@/modulos/auditoria/schema";
import {
  aceitarConvite,
  entrar,
  trocarSenha,
} from "@/modulos/identidade/acoes";
import * as limite from "@/modulos/identidade/limite";
import {
  account,
  session,
  tentativaEntrada,
  user,
} from "@/modulos/identidade/schema";
import { aguardarEnvios, enviador } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import { criarCargo, editarCargo, excluirCargo } from "./cargos";
import {
  aceitarConvite as aceitarNoServico,
  cancelarConvite,
  convidar as convidarNoServico,
  lerConvite,
  mudarCargoDoConvite,
  reenviarConvite,
} from "./convites";
import {
  adicionarVarias as adicionarNoServico,
  CPF_PAUSADO,
  CPF_SEM_SENHA,
  criarAcessoPorCpf as criarAcessoNoServico,
  definirCargos,
  gerarNovaSenha,
  listarCargosParaDar,
  listarEquipe,
} from "./pessoas";
import {
  atribuicaoCargo,
  convite,
  edificacao,
  membro,
  unidade,
} from "./schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "./servico";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const usuarios: string[] = [];

// Adicionar alguém exige um cargo. Quando o teste não liga para qual é, vai o
// Brigadista da empresa.
const basicos = new Map<string, string>();
type Quem = Parameters<typeof criarAcessoNoServico>[0];
const comBasico = <T extends object>(ator: Quem, dados: T) => ({
  cargoId: basicos.get(ator.organizacaoId),
  ...dados,
});
const criarAcessoPorCpf = (
  ator: Quem,
  dados: Parameters<typeof criarAcessoNoServico>[1],
  ip: string,
) => criarAcessoNoServico(ator, comBasico(ator, dados), ip);
const convidar = (
  ator: Quem,
  dados: Parameters<typeof convidarNoServico>[1],
  ip: string,
) => convidarNoServico(ator, comBasico(ator, dados), ip);
const adicionarVarias = (
  ator: Quem,
  dados: Parameters<typeof adicionarNoServico>[1],
  ip: string,
) => adicionarNoServico(ator, comBasico(ator, dados), ip);
let saida: string[] = [];
let ip = "";

beforeEach(async () => {
  await aguardarEnvios();
  vi.restoreAllMocks();
  ip = ipAleatorio();
  requisicao.ip = ip;
  requisicao.cookie = "";
  requisicao.gravados.clear();
  caixaDeSaida.length = 0;
  saida = [];
  for (const nivel of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, nivel).mockImplementation((...args) => {
      saida.push(args.map((a) => inspect(a, { depth: null })).join(" "));
    });
  }
});

afterAll(async () => {
  await aguardarEnvios();
  // As contas criadas pelas empresas de teste saem junto com elas.
  const criadas: string[] = [];
  for (const id of usuarios) {
    const contexto = await carregarContextoDaEmpresa(id);
    if (!contexto) continue;
    const linhas = await comContexto(
      { usuarioId: id, organizacaoId: contexto.organizacao.id },
      (tx) => tx.select({ id: membro.usuarioId }).from(membro),
    );
    criadas.push(...linhas.map((l) => l.id));
  }
  await apagarUsuarios([...new Set([...usuarios, ...criadas])]);
});

/** Uma empresa nova, com o ator master dela. */
async function empresa() {
  const id = randomUUID();
  usuarios.push(id);
  await db.insert(user).values({
    id,
    name: "Dona",
    email: emailAleatorio(),
    emailVerified: true,
  });
  await criarOrganizacao({
    usuarioId: id,
    nomeDaEmpresa: "Empresa de teste",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(id);
  if (!contexto) throw new Error("sem empresa");
  const cargos = await listarCargos(contexto.ator);
  const cargo = (nome: string) => {
    const achado = cargos.find((c) => c.nome === nome);
    if (!achado) throw new Error(`sem o cargo ${nome}`);
    return achado.id;
  };
  basicos.set(contexto.ator.organizacaoId, cargo("Brigadista"));
  return { ator: contexto.ator, cargo };
}

const versaoDe = async (ator: Quem, id: string) =>
  (await listarCargos(ator)).find((c) => c.id === id)?.versao ?? "";

async function atorDoMembro(organizacaoId: string, membroId: string) {
  const [linha] = await comContexto(
    { usuarioId: "teste", organizacaoId },
    (tx) => tx.select().from(membro).where(eq(membro.id, membroId)),
  );
  const contexto = await carregarContextoDaEmpresa(linha.usuarioId);
  if (!contexto) throw new Error("não está ativo");
  return contexto.ator;
}

/** Chefe de brigada já ativo (o primeiro acesso é pulado aqui). */
async function chefeDe(e: Awaited<ReturnType<typeof empresa>>) {
  const { membroId } = await criarAcessoPorCpf(
    e.ator,
    {
      nome: "Chefe",
      cpf: cpfAleatorio(),
      cargoId: e.cargo("Chefe de brigada"),
    },
    ip,
  );
  await comContexto(e.ator, (tx) =>
    tx.update(membro).set({ situacao: "ativo" }).where(eq(membro.id, membroId)),
  );
  return atorDoMembro(e.ator.organizacaoId, membroId);
}

const auditoriaDe = (ator: { usuarioId: string; organizacaoId: string }) =>
  comContexto(ator, (tx) => tx.select().from(auditoria));

async function tentar(operacao: () => Promise<unknown>) {
  try {
    await operacao();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
}

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
};
const logar = (identificador: string, senha: string) =>
  tentar(async () => {
    const r = await entrar({}, form({ identificador, senha }));
    if (r.erro) throw new Error(r.erro);
  });

describe("cargos", () => {
  const dados = (nome: string, ...permissoes: string[]) => ({
    nome,
    descricao: "",
    permissoes,
  });

  it("cria, edita com a versão certa, exclui e audita", async () => {
    const e = await empresa();
    const { id } = await criarCargo(e.ator, dados("Noturno", "rondas.ver"), ip);
    const versao = await versaoDe(e.ator, id);
    await editarCargo(
      e.ator,
      id,
      { ...dados("Turno da noite", "rondas.inspecionar"), versao },
      ip,
    );
    expect(
      await tentar(() =>
        editarCargo(
          e.ator,
          id,
          { ...dados("Outro", "rondas.ver"), versao },
          ip,
        ),
      ),
    ).toMatch("mudou enquanto");
    await excluirCargo(e.ator, id, ip);
    const acoes = (await auditoriaDe(e.ator)).map((a) => a.acao);
    expect(acoes).toEqual(
      expect.arrayContaining([
        "cargo.criado",
        "cargo.editado",
        "cargo.excluido",
      ]),
    );
  });

  it("recusa nome repetido, Master, cargo em uso e nada marcado", async () => {
    const e = await empresa();
    expect(
      await tentar(() =>
        criarCargo(e.ator, dados("auditor", "rondas.ver"), ip),
      ),
    ).toMatch("Já existe");
    expect(await tentar(() => criarCargo(e.ator, dados("Vazio"), ip))).toMatch(
      "pelo menos uma",
    );
    for (const operacao of [
      () => excluirCargo(e.ator, e.cargo("Master"), ip),
      () =>
        editarCargo(
          e.ator,
          e.cargo("Master"),
          { ...dados("X1", "rondas.ver"), versao: "x" },
          ip,
        ),
    ]) {
      expect(await tentar(operacao)).toMatch("Master não pode");
    }
    await chefeDe(e);
    expect(
      await tentar(() => excluirCargo(e.ator, e.cargo("Chefe de brigada"), ip)),
    ).toMatch("1 pessoa tem");
  });

  it("quem edita cargos não dá a si mesmo o que não tem", async () => {
    const e = await empresa();
    const { id } = await criarCargo(
      e.ator,
      dados("Editor", "empresa.cargos"),
      ip,
    );
    const { membroId } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Editor", cpf: cpfAleatorio(), cargoId: id },
      ip,
    );
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "ativo" })
        .where(eq(membro.id, membroId)),
    );
    const editor = await atorDoMembro(e.ator.organizacaoId, membroId);
    const versao = await versaoDe(e.ator, id);
    expect(
      await tentar(() =>
        editarCargo(
          editor,
          id,
          { ...dados("Editor", "empresa.cargos", "empresa.atribuir"), versao },
          ip,
        ),
      ),
    ).toMatch("não tem");
    expect(
      await tentar(() =>
        criarCargo(editor, dados("Atalho", "empresa.atribuir"), ip),
      ),
    ).toMatch("não tem");
  });
});

describe("acesso por CPF", () => {
  it("entra com a senha gerada, troca no primeiro acesso e fica ativo", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { senha, membroId } = await criarAcessoPorCpf(
      e.ator,
      { nome: "João", cpf, cargoId: e.cargo("Brigadista") },
      ip,
    );
    expect(senha).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    const antes = await listarEquipe(e.ator);
    expect(antes.find((p) => p.id === membroId)).toMatchObject({
      situacao: "primeiro-acesso",
      email: null,
      cpf: expect.stringMatching(/^\*\*\*\.\d{3}\.\d{3}-\*\*$/),
    });

    expect(await logar(cpf, "senha-errada-longa")).toMatch("incorretos");
    expect(await logar(cpf, senha as string)).toBe("redirect:/trocar-senha");
    const nome = "brigada.session_token";
    requisicao.cookie = `${nome}=${requisicao.gravados.get(nome)}`;
    expect(
      await tentar(() =>
        trocarSenha(
          {},
          form({ atual: senha as string, nova: "minha-senha-nova" }),
        ),
      ),
    ).toBe("redirect:/painel");
    await aguardarEnvios();
    // Nada vai para o endereço interno.
    expect(caixaDeSaida).toHaveLength(0);

    const depois = await listarEquipe(e.ator);
    expect(depois.find((p) => p.id === membroId)?.situacao).toBe("ativo");
    requisicao.cookie = "";
    requisicao.gravados.clear();
    expect(await logar(cpf, "minha-senha-nova")).toBe("redirect:/painel");

    const registro = JSON.stringify(await auditoriaDe(e.ator)) + saida.join();
    for (const segredo of [cpf, senha, "minha-senha-nova", "João"]) {
      expect(registro).not.toContain(segredo);
    }
  });

  it("senha provisória vencida não entra, com a frase de sempre", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { senha } = await criarAcessoPorCpf(e.ator, { nome: "Ana", cpf }, ip);
    await db.execute(
      sql`update "user" set senha_provisoria_ate = now() - interval '1 minute' where username = ${cpf}`,
    );
    expect(await logar(cpf, senha as string)).toMatch("incorretos");
  });

  it("CPF que já tem conta em outra empresa não recebe senha", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const { senha } = await criarAcessoPorCpf(
      a.ator,
      { nome: "Rita", cpf },
      ip,
    );
    expect(
      await tentar(() => criarAcessoPorCpf(b.ator, { nome: "Rita", cpf }, ip)),
    ).toBe(CPF_SEM_SENHA);
    expect(
      await tentar(() => criarAcessoPorCpf(a.ator, { nome: "Rita", cpf }, ip)),
    ).toMatch("já está");
    // A senha da primeira empresa continua valendo.
    expect(await logar(cpf, senha as string)).toBe("redirect:/trocar-senha");
  });

  it("nova senha: a antiga para; não vale para outra empresa nem para quem está acima", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const { senha, membroId } = await criarAcessoPorCpf(
      a.ator,
      { nome: "Rui", cpf },
      ip,
    );
    const nova = await gerarNovaSenha(a.ator, membroId, ip);
    expect(await logar(cpf, senha as string)).toMatch("incorretos");
    expect(await logar(cpf, nova.senha)).toBe("redirect:/trocar-senha");
    expect(await tentar(() => gerarNovaSenha(b.ator, membroId, ip))).toBe(
      "Pessoa não encontrada.",
    );

    const chefe = await chefeDe(a);
    await definirCargos(a.ator, membroId, [a.cargo("Master")], ip);
    expect(await tentar(() => gerarNovaSenha(chefe, membroId, ip))).toMatch(
      "permissão",
    );
  });
});

describe("dar e tirar cargos", () => {
  it("o chefe dá cargo só ao criar, e nunca o Master", async () => {
    const e = await empresa();
    const chefe = await chefeDe(e);
    const criar = (cargoId: string) =>
      tentar(() =>
        criarAcessoPorCpf(
          chefe,
          { nome: "Novo", cpf: cpfAleatorio(), cargoId },
          ip,
        ),
      );
    expect(await criar(e.cargo("Brigadista"))).toBe("ok");
    expect(await criar(e.cargo("Chefe de brigada"))).toBe("ok");
    expect(await criar(e.cargo("Master"))).toMatch("Só o Master");
    expect(await criar(e.cargo("Auditor"))).toMatch("não tem");
    expect(
      await tentar(() => definirCargos(chefe, chefe.membroId, [], ip)),
    ).toMatch("permissão");
  });

  it("não deixa a empresa sem Master, nem com dois pedidos juntos", async () => {
    const e = await empresa();
    expect(
      await tentar(() =>
        definirCargos(e.ator, e.ator.membroId, [e.cargo("Auditor")], ip),
      ),
    ).toMatch("pelo menos um Master");

    const outro = await chefeDe(e);
    await definirCargos(e.ator, outro.membroId, [e.cargo("Master")], ip);
    const segundo = await atorDoMembro(e.ator.organizacaoId, outro.membroId);
    const respostas = await Promise.all([
      tentar(() =>
        definirCargos(e.ator, segundo.membroId, [e.cargo("Auditor")], ip),
      ),
      tentar(() =>
        definirCargos(segundo, e.ator.membroId, [e.cargo("Auditor")], ip),
      ),
    ]);
    expect(respostas.filter((r) => r === "ok")).toHaveLength(1);
  });

  it("outra empresa não alcança a pessoa nem o cargo", async () => {
    const a = await empresa();
    const b = await empresa();
    expect(
      await tentar(() =>
        definirCargos(b.ator, a.ator.membroId, [b.cargo("Auditor")], ip),
      ),
    ).toBe("Pessoa não encontrada.");
    expect(
      await tentar(() =>
        definirCargos(b.ator, b.ator.membroId, [a.cargo("Auditor")], ip),
      ),
    ).toMatch("não existe");
    expect(
      await tentar(() => excluirCargo(b.ator, a.cargo("Auditor"), ip)),
    ).toMatch("não existe");
    expect((await listarEquipe(b.ator)).map((p) => p.id)).toEqual([
      b.ator.membroId,
    ]);
  });
});

describe("convites", () => {
  const token = () =>
    caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1] ?? "";

  async function convidado(e: Awaited<ReturnType<typeof empresa>>) {
    const email = emailAleatorio();
    await convidar(
      e.ator,
      { nome: "Convidada", email, cargoId: e.cargo("Brigadista") },
      ip,
    );
    await aguardarEnvios();
    return { email, token: token() };
  }
  const aceitar = (t: string, senha = "senha-do-convite-1") =>
    tentar(async () => {
      const r = await aceitarConvite(
        {},
        form({ token: t, nome: "Convidada", senha }),
      );
      throw new Error(r.erro ?? JSON.stringify(r));
    });

  it("cria a conta, entra no cargo e o link só vale uma vez", async () => {
    const e = await empresa();
    const c = await convidado(e);
    expect(await lerConvite(c.token)).toMatchObject({ temConta: false });
    expect(await aceitar(c.token)).toBe("redirect:/painel");
    const [conta] = await db.select().from(user).where(eq(user.email, c.email));
    usuarios.push(conta.id);
    const contexto = await carregarContextoDaEmpresa(conta.id);
    expect(contexto?.cargos).toEqual(["Brigadista"]);
    expect(await lerConvite(c.token)).toBeNull();
    expect(await aceitar(c.token)).toMatch("não vale mais");
    expect(JSON.stringify(await auditoriaDe(e.ator))).not.toContain(c.email);
  });

  it("vencido e cancelado não valem; reenviar mata o link anterior", async () => {
    const e = await empresa();
    const c = await convidado(e);
    const [linha] = await comContexto(e.ator, (tx) =>
      tx.select().from(convite),
    );
    await reenviarConvite(e.ator, linha.id, ip);
    await aguardarEnvios();
    const novo = token();
    expect(await lerConvite(c.token)).toBeNull();
    expect(await lerConvite(novo)).not.toBeNull();
    await comContexto(e.ator, (tx) =>
      tx.update(convite).set({ expiraEm: new Date(Date.now() - 1000) }),
    );
    expect(await lerConvite(novo)).toBeNull();
    expect((await listarEquipe(e.ator)).map((p) => p.situacao)).toContain(
      "convite-vencido",
    );
    await cancelarConvite(e.ator, linha.id, ip);
    expect(await listarEquipe(e.ator)).toHaveLength(1);
  });

  it("quem já tem conta precisa entrar; quem está em outra empresa é recusado", async () => {
    const a = await empresa();
    const b = await empresa();
    const [deB] = await db
      .select()
      .from(user)
      .where(eq(user.id, b.ator.usuarioId));
    await convidar(a.ator, { nome: "Dona B", email: deB.email }, ip);
    await aguardarEnvios();
    const t = token();
    expect(await aceitar(t)).toMatch("já tem conta");
    expect(
      await aceitarNoServico({ token: t, logadoComo: a.ator.usuarioId, ip }),
    ).toEqual({ resultado: "outra-conta" });
    expect(
      await aceitarNoServico({ token: t, logadoComo: deB.id, ip }),
    ).toEqual({
      resultado: "outra-empresa",
    });
    expect(await lerConvite(t)).not.toBeNull();
  });

  it("conta sem empresa aceita logada; cadastro nunca confirmado é assumido", async () => {
    const e = await empresa();
    const semEmpresa = randomUUID();
    const pendente = randomUUID();
    usuarios.push(semEmpresa, pendente);
    const emails = [emailAleatorio(), emailAleatorio()];
    await db.insert(user).values([
      { id: semEmpresa, name: "Já tem", email: emails[0], emailVerified: true },
      { id: pendente, name: "Terceiro", email: emails[1] },
    ]);
    await db.insert(account).values({
      id: randomUUID(),
      userId: pendente,
      accountId: pendente,
      providerId: "credential",
      password: "hash-de-um-terceiro",
    });
    const tokens: string[] = [];
    for (const email of emails) {
      await convidar(e.ator, { nome: "Nome", email }, ip);
      await aguardarEnvios();
      tokens.push(token());
    }
    expect(
      await aceitarNoServico({ token: tokens[0], logadoComo: semEmpresa, ip }),
    ).toEqual({ resultado: "aceito", usuarioId: semEmpresa });
    expect(await aceitar(tokens[1])).toBe("redirect:/painel");
    const contas = await db
      .select()
      .from(account)
      .where(eq(account.userId, pendente));
    expect(contas).toHaveLength(1);
    expect(contas[0].password).not.toBe("hash-de-um-terceiro");
  });

  it("sem o token certo, o banco não mostra convite nenhum", async () => {
    const e = await empresa();
    await convidado(e);
    expect(await db.select().from(convite)).toEqual([]);
    expect(await lerConvite("outro-token")).toBeNull();
  });
});

describe("recusas entre empresas e cotas", () => {
  it("não gera senha de quem também está em outra empresa", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const { membroId } = await criarAcessoPorCpf(
      a.ator,
      { nome: "Duas", cpf },
      ip,
    );
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    await comContexto(b.ator, (tx) =>
      tx
        .insert(membro)
        .values({ organizacaoId: b.ator.organizacaoId, usuarioId: conta.id }),
    );
    expect(await tentar(() => gerarNovaSenha(a.ator, membroId, ip))).toMatch(
      "Não dá para gerar",
    );
  });

  it("convite e cargo de outra empresa não existem", async () => {
    const a = await empresa();
    const b = await empresa();
    await convidar(a.ator, { nome: "Alvo", email: emailAleatorio() }, ip);
    await aguardarEnvios();
    const [c] = await comContexto(a.ator, (tx) => tx.select().from(convite));
    for (const operacao of [
      () => reenviarConvite(b.ator, c.id, ip),
      () => cancelarConvite(b.ator, c.id, ip),
      () => mudarCargoDoConvite(b.ator, c.id, b.cargo("Auditor"), ip),
    ]) {
      expect(await tentar(operacao)).toMatch("não existe");
    }
    expect(
      await tentar(() =>
        editarCargo(
          b.ator,
          a.cargo("Auditor"),
          {
            nome: "Meu",
            descricao: "",
            permissoes: ["rondas.ver"],
            versao: "x",
          },
          ip,
        ),
      ),
    ).toMatch("não existe");
    const depois = await comContexto(a.ator, (tx) => tx.select().from(convite));
    expect(depois).toEqual([c]);
  });

  it("sem cota não cria nem envia; convite recusado devolve a cota", async () => {
    const e = await empresa();
    const email = emailAleatorio();
    const contador = limite.contadorDoDestinatarioPorIp(email, ip);
    const usadas = async () => {
      const [linha] = await db
        .select()
        .from(tentativaEntrada)
        .where(eq(tentativaEntrada.chave, contador.chave));
      return linha?.falhas ?? 0;
    };
    await convidar(e.ator, { nome: "Um", email }, ip);
    expect(await usadas()).toBe(1);
    expect(
      await tentar(() => convidar(e.ator, { nome: "Um", email }, ip)),
    ).toMatch("já está");
    expect(await usadas()).toBe(1);

    const outro = emailAleatorio();
    for (let i = 0; i < 3; i++) {
      await limite.reservarTentativa(
        limite.contadorDoDestinatarioPorIp(outro, ip),
      );
    }
    await aguardarEnvios();
    caixaDeSaida.length = 0;
    expect(
      await tentar(() => convidar(e.ator, { nome: "Dois", email: outro }, ip)),
    ).toMatch("Muitos convites");
    await aguardarEnvios();
    expect(caixaDeSaida).toHaveLength(0);
    expect(await comContexto(e.ator, (tx) => tx.$count(convite))).toBe(1);
  });
});

describe("ressalvas da Sentinela", () => {
  const novo = (ator: Parameters<typeof criarAcessoPorCpf>[0], cpf: string) =>
    criarAcessoPorCpf(ator, { nome: "Nome", cpf }, ip);
  const vencer = (cpf: string) =>
    db.execute(
      sql`update "user" set senha_provisoria_ate = now() - interval '1 minute' where username = ${cpf}`,
    );

  it("cargo retirado no meio do lote para as linhas seguintes", async () => {
    const e = await empresa();
    const chefe = await chefeDe(e);
    const real = limite.reservarTentativa;
    let linhas = 0;
    vi.spyOn(limite, "reservarTentativa").mockImplementation(async (...c) => {
      // Duas reservas por linha: a terceira já é a segunda pessoa.
      if (++linhas === 3) {
        await definirCargos(
          e.ator,
          chefe.membroId,
          [e.cargo("Brigadista")],
          ip,
        );
      }
      return real(...c);
    });
    const r = await adicionarVarias(
      chefe,
      {
        linhas: [1, 2, 3].map((i) => ({
          nome: `P${i}`,
          cpf: cpfAleatorio(),
        })),
      },
      ip,
    );
    expect(r.map((x) => x.ok)).toEqual([true, false, false]);
  });

  it("ator antigo não cadastra nem gera senha depois de perder o cargo", async () => {
    const e = await empresa();
    const chefe = await chefeDe(e);
    await definirCargos(e.ator, chefe.membroId, [e.cargo("Brigadista")], ip);
    const { membroId } = await novo(e.ator, cpfAleatorio());
    for (const operacao of [
      () => novo(chefe, cpfAleatorio()),
      () => gerarNovaSenha(chefe, membroId, ip),
    ]) {
      expect(await tentar(operacao)).toBe(
        "Você não tem permissão para fazer isso.",
      );
    }
  });

  it("ator antigo não concede a permissão que já perdeu", async () => {
    const e = await empresa();
    const dados = (nome: string, ...permissoes: string[]) => ({
      nome,
      descricao: "",
      permissoes,
    });
    const gestao = ["empresa.cargos", "empresa.atribuir"];
    const criar = (nome: string, ...permissoes: string[]) =>
      criarCargo(e.ator, dados(nome, ...permissoes), ip);
    const amplo = await criar("Amplo", ...gestao, "rondas.ver");
    const curto = await criar("Curto", ...gestao);
    const alvo = await criar("Alvo", "rondas.ver");
    const chefe = await chefeDe(e);
    await definirCargos(e.ator, chefe.membroId, [amplo.id], ip);
    const antigo = await atorDoMembro(e.ator.organizacaoId, chefe.membroId);
    const { membroId } = await novo(e.ator, cpfAleatorio());
    await definirCargos(e.ator, chefe.membroId, [curto.id], ip);
    const versao = await versaoDe(e.ator, curto.id);
    for (const operacao of [
      () => criarCargo(antigo, dados("Outro", "rondas.ver"), ip),
      () =>
        editarCargo(
          antigo,
          curto.id,
          { ...dados("Curto", "rondas.ver"), versao },
          ip,
        ),
      () => definirCargos(antigo, membroId, [alvo.id], ip),
    ]) {
      expect(await tentar(operacao)).toMatch(/não tem|só quem|não pode/i);
    }
  });

  it("a cota de recusas trava quem testa CPFs, sem travar a outra pessoa", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    await novo(a.ator, cpf);
    for (let i = 0; i < 5; i++) {
      expect(await tentar(() => novo(b.ator, cpf))).toBe(CPF_SEM_SENHA);
    }
    // Esgotada: nem um CPF livre responde, e a cota de acessos não é gasta.
    const reservas = vi.spyOn(limite, "reservarTentativa");
    expect(await tentar(() => novo(b.ator, cpfAleatorio()))).toBe(CPF_PAUSADO);
    expect(reservas).toHaveBeenCalledTimes(1);
    ip = ipAleatorio();
    expect(await tentar(() => novo(a.ator, cpfAleatorio()))).toBe("ok");
  });

  it("o lote para de tentar CPF quando a cota de recusas esgota", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    await novo(a.ator, cpf);
    for (let i = 0; i < 5; i++) await tentar(() => novo(b.ator, cpf));
    const reservas = vi.spyOn(limite, "reservarTentativa");
    const r = await adicionarVarias(
      b.ator,
      {
        linhas: [1, 2, 3].map((i) => ({ nome: `P${i}`, cpf: cpfAleatorio() })),
      },
      ip,
    );
    expect(r.map((x) => x.erro)).toEqual(Array(3).fill(CPF_PAUSADO));
    expect(reservas).toHaveBeenCalledTimes(1);
  });

  it("CPF de quem nunca entrou fica livre quando a provisória vence", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const { membroId } = await novo(a.ator, cpf);
    expect(await tentar(() => novo(b.ator, cpf))).toBe(CPF_SEM_SENHA);
    await vencer(cpf);
    // Na própria empresa continua na lista: lá se gera outra senha.
    expect(await tentar(() => novo(a.ator, cpf))).toMatch("já está");
    expect(await tentar(() => novo(b.ator, cpf))).toBe("ok");
    expect((await listarEquipe(a.ator)).map((p) => p.id)).not.toContain(
      membroId,
    );
    // Na empresa antiga, nada de quem cadastrou de novo.
    const naAntiga = await auditoriaDe(a.ator);
    expect(
      naAntiga.find((l) => l.acao === "pessoa.acesso_expirado"),
    ).toMatchObject({ atorUsuarioId: null, ip: null, dados: null });
    expect(JSON.stringify(naAntiga)).not.toContain(b.ator.usuarioId);
    const criado = (await auditoriaDe(b.ator)).find(
      (l) => l.acao === "pessoa.acesso_criado",
    );
    expect(criado?.dados).toMatchObject({ cpfLiberado: true });
  });

  it("quem já esteve ativo não perde o CPF com a provisória vencida", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const { membroId } = await novo(a.ator, cpf);
    await comContexto(a.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "ativo" })
        .where(eq(membro.id, membroId)),
    );
    await vencer(cpf);
    expect(await tentar(() => novo(b.ator, cpf))).toBe(CPF_SEM_SENHA);
  });

  it("provisória vencida não troca a senha, e a sessão acaba", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { senha } = await novo(e.ator, cpf);
    expect(await logar(cpf, senha as string)).toBe("redirect:/trocar-senha");
    const nome = "brigada.session_token";
    requisicao.cookie = `${nome}=${requisicao.gravados.get(nome)}`;
    await vencer(cpf);
    expect(
      await tentar(() =>
        trocarSenha(
          {},
          form({ atual: senha as string, nova: "minha-senha-nova" }),
        ),
      ),
    ).toBe("redirect:/entrar");
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    expect(conta.trocarSenha).toBe(true);
    expect(
      await db.select().from(session).where(eq(session.userId, conta.id)),
    ).toHaveLength(0);
  });

  it("convite morre quando quem convidou perde o acesso ou o cargo cresce", async () => {
    const e = await empresa();
    const outro = await chefeDe(e);
    await definirCargos(e.ator, outro.membroId, [e.cargo("Master")], ip);
    const master = await atorDoMembro(e.ator.organizacaoId, outro.membroId);
    const chamar = async (cargoId: string) => {
      await convidar(
        master,
        { nome: "Convidada", email: emailAleatorio(), cargoId },
        ip,
      );
      await aguardarEnvios();
      return caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1] ?? "";
    };
    const comCargo = await chamar(e.cargo("Brigadista"));
    expect(await lerConvite(comCargo)).not.toBeNull();
    await definirCargos(e.ator, outro.membroId, [e.cargo("Brigadista")], ip);
    expect(await lerConvite(comCargo)).toBeNull();
    const naLista = async () =>
      (await listarEquipe(e.ator)).find((p) => p.tipo === "convite")?.situacao;
    expect(await naLista()).toBe("convite-vencido");
    expect(
      await aceitarNoServico({ token: comCargo, hashDaSenha: "x", ip }),
    ).toBeNull();
    // Quem pode assume o convite ao reenviar.
    const [c] = await comContexto(e.ator, (tx) => tx.select().from(convite));
    await reenviarConvite(e.ator, c.id, ip);
    await aguardarEnvios();
    const novoToken =
      caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1] ?? "";
    expect(await lerConvite(novoToken)).not.toBeNull();
    expect(await naLista()).toBe("convite-enviado");
  });

  it("os cargos para dar dizem qual é o Master e quais dão cargo", async () => {
    const e = await empresa();
    const lista = await listarCargosParaDar(e.ator);
    const de = (id: string) => lista.find((c) => c.id === id);
    expect(de(e.cargo("Master"))).toMatchObject({
      master: true,
      daCargos: true,
    });
    expect(de(e.cargo("Brigadista"))).toMatchObject({
      master: false,
      daCargos: false,
    });
  });

  it("listar cargos exige a permissão dentro da função", async () => {
    const e = await empresa();
    const chefe = await chefeDe(e);
    expect(await tentar(() => listarCargos(chefe))).toMatch("permissão");
  });
});

describe("lote", () => {
  it("responde linha a linha e não desfaz o que deu certo", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const r = await adicionarVarias(
      e.ator,
      {
        cargoId: e.cargo("Brigadista"),
        linhas: [
          { nome: "Um", cpf },
          { nome: "Dois", cpf },
          { nome: "Três", email: emailAleatorio() },
          { nome: "Quatro", cpf: "111.111.111-11" },
          { nome: "Cinco" },
        ],
      },
      ip,
    );
    await aguardarEnvios();
    expect(r.map((x) => x.ok)).toEqual([true, false, true, false, false]);
    expect(r[0].senha).toBeTruthy();
    expect(r[2].senha).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain(cpf);
  });
});

// Tabela nova de empresa sem isolamento é o erro que ninguém vê.
it("toda tabela com organizacao_id tem RLS ligado e forçado", async () => {
  const { rows } = await db.execute<{ tabela: string; protegida: boolean }>(sql`
    select c.relname as tabela,
           c.relrowsecurity and c.relforcerowsecurity
             and exists (select 1 from pg_policy p where p.polrelid = c.oid) as protegida
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'organizacao_id'
    where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
  `);
  expect(rows.length).toBeGreaterThan(5);
  expect(rows.filter((r) => !r.protegida)).toEqual([]);
});

describe("lista de pessoas por alcance", () => {
  /** Alguém ativo, com um cargo que vale só em um lugar. */
  async function pessoaEm(
    e: Awaited<ReturnType<typeof empresa>>,
    nome: string,
    cargoId: string,
    onde: { unidadeId?: string; edificacaoId?: string } = {},
  ) {
    const { membroId } = await criarAcessoPorCpf(
      e.ator,
      { nome, cpf: cpfAleatorio(), cargoId },
      ip,
    );
    await comContexto(e.ator, async (tx) => {
      await tx
        .update(membro)
        .set({ situacao: "ativo" })
        .where(eq(membro.id, membroId));
      await tx
        .update(atribuicaoCargo)
        .set({ unidadeId: null, ...onde })
        .where(eq(atribuicaoCargo.membroId, membroId));
    });
    return membroId;
  }

  async function cenario() {
    const e = await empresa();
    const { id: ver } = await criarCargo(
      e.ator,
      { nome: "Só vê", descricao: "", permissoes: ["brigada.ver"] },
      ip,
    );
    const { organizacaoId } = e.ator;
    const lugares = await comContexto(e.ator, async (tx) => {
      const [matriz] = await tx.select().from(unidade);
      const [filial] = await tx
        .insert(unidade)
        .values({ organizacaoId, nome: "Filial" })
        .returning();
      const galpoes = await tx
        .insert(edificacao)
        .values(
          ["Galpão", "Torre"].map((nome) => ({
            organizacaoId,
            unidadeId: filial.id,
            nome,
          })),
        )
        .returning();
      return { matriz: matriz.id, filial: filial.id, galpoes };
    });
    const [galpao, torre] = lugares.galpoes.map((g) => ({
      unidadeId: lugares.filial,
      edificacaoId: g.id,
    }));
    await pessoaEm(e, "No galpão", ver, galpao);
    await pessoaEm(e, "Na torre", ver, torre);
    await pessoaEm(e, "Na matriz", ver, { unidadeId: lugares.matriz });
    await convidar(e.ator, { nome: "Convidada", email: emailAleatorio() }, ip);
    const olhar = async (onde: Parameters<typeof pessoaEm>[3]) => {
      const id = await pessoaEm(e, "Quem olha", ver, onde);
      const ator = await atorDoMembro(organizacaoId, id);
      return listarEquipe(ator);
    };
    return { olhar, filial: lugares.filial, galpao };
  }

  it("sem permissão de contato, não vê CPF nem e-mail", async () => {
    const { olhar } = await cenario();
    const lista = await olhar({});
    expect(lista.map((p) => p.nome)).toEqual(
      expect.arrayContaining(["No galpão", "Na matriz", "Convidada"]),
    );
    expect(lista.filter((p) => p.cpf || p.email)).toEqual([]);
  });

  it("na unidade, vê as edificações dela, e não outra unidade", async () => {
    const { olhar, filial } = await cenario();
    const nomes = (await olhar({ unidadeId: filial })).map((p) => p.nome);
    expect(nomes).toEqual(
      expect.arrayContaining(["No galpão", "Na torre", "Quem olha"]),
    );
    expect(nomes).not.toContain("Na matriz");
    expect(nomes).not.toContain("Convidada");
  });

  it("na edificação, vê a si mesmo e a ela, e não a vizinha", async () => {
    const { olhar, galpao } = await cenario();
    const lista = await olhar(galpao);
    const nomes = lista.map((p) => p.nome);
    expect(lista.filter((p) => p.euMesmo)).toHaveLength(1);
    expect(nomes).toContain("No galpão");
    expect(nomes).not.toContain("Na torre");
    expect(nomes).not.toContain("Na matriz");
  });
});

describe("o que a tela precisa e os achados da vistoria", () => {
  it("cargo é obrigatório ao adicionar, convidar e no lote", async () => {
    const e = await empresa();
    const sem = { cargoId: "" };
    for (const operacao of [
      () =>
        criarAcessoPorCpf(
          e.ator,
          { nome: "Nome", cpf: cpfAleatorio(), ...sem },
          ip,
        ),
      () =>
        convidar(e.ator, { nome: "Nome", email: emailAleatorio(), ...sem }, ip),
      () => adicionarVarias(e.ator, { linhas: [], ...sem }, ip),
      () => mudarCargoDoConvite(e.ator, randomUUID(), null, ip),
    ]) {
      expect(await tentar(operacao)).toBe("Escolha o cargo.");
    }
  });

  it("cargo que não serve não gasta a cota de acessos", async () => {
    const e = await empresa();
    const devolver = vi.spyOn(limite, "devolverTentativas");
    expect(
      await tentar(() =>
        criarAcessoPorCpf(
          e.ator,
          { nome: "Nome", cpf: cpfAleatorio(), cargoId: randomUUID() },
          ip,
        ),
      ),
    ).toMatch("não existe");
    // Uma recusa e um acesso de cada escopo: empresa, pessoa e IP.
    expect(devolver.mock.calls[0][0]).toHaveLength(6);
    const reservar = vi.spyOn(limite, "reservarTentativa");
    expect(
      await tentar(() =>
        adicionarVarias(
          e.ator,
          {
            cargoId: randomUUID(),
            linhas: [{ nome: "Nome", cpf: cpfAleatorio() }],
          },
          ip,
        ),
      ),
    ).toMatch("não existe");
    expect(reservar).not.toHaveBeenCalled();
  });

  it("não deixa a pessoa sem nenhum cargo", async () => {
    const e = await empresa();
    const chefe = await chefeDe(e);
    expect(
      await tentar(() => definirCargos(e.ator, chefe.membroId, [], ip)),
    ).toBe("Escolha o cargo.");
    const pessoa = (await listarEquipe(e.ator)).find(
      (p) => p.id === chefe.membroId,
    );
    expect(pessoa?.cargos).toHaveLength(1);
  });

  it("senha recusada não gasta a cota de acessos", async () => {
    const e = await empresa();
    const devolver = vi.spyOn(limite, "devolverTentativas");
    expect(await tentar(() => gerarNovaSenha(e.ator, randomUUID(), ip))).toBe(
      "Pessoa não encontrada.",
    );
    // Empresa, pessoa e IP.
    expect(devolver.mock.calls[0]?.[0]).toHaveLength(3);
  });

  it("falha depois de gravar não engole a senha", async () => {
    const e = await empresa();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(limite, "devolverTentativas").mockRejectedValue(new Error("x"));
    vi.spyOn(limite, "limparTentativas").mockRejectedValue(new Error("x"));
    const { membroId, senha } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Nome", cpf: cpfAleatorio() },
      ip,
    );
    expect(senha).toEqual(expect.any(String));
    const nova = await gerarNovaSenha(e.ator, membroId, ip);
    expect(nova.senha).toEqual(expect.any(String));
  });

  it("a lista separa a provisória vencida do primeiro acesso", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { membroId } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Nome", cpf },
      ip,
    );
    const situacao = async () =>
      (await listarEquipe(e.ator)).find((p) => p.id === membroId)?.situacao;
    expect(await situacao()).toBe("primeiro-acesso");
    await db.execute(
      sql`update "user" set senha_provisoria_ate = now() - interval '1 minute' where username = ${cpf}`,
    );
    expect(await situacao()).toBe("senha-vencida");
  });

  it("convite que o provedor recusou aparece como não enviado", async () => {
    const e = await empresa();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(enviador, "enviar").mockRejectedValueOnce(new Error("fora"));
    await convidar(e.ator, { nome: "Nome", email: emailAleatorio() }, ip);
    await aguardarEnvios();
    const [c] = await listarEquipe(e.ator).then((l) =>
      l.filter((p) => p.tipo === "convite"),
    );
    expect(c.situacao).toBe("convite-nao-enviado");
    expect(
      (await auditoriaDe(e.ator)).find(
        (l) => l.acao === "convite.envio_falhou",
      ),
    ).toMatchObject({ alvoId: c.id, atorUsuarioId: null, ip: null });
    await reenviarConvite(e.ator, c.id, ip);
    await aguardarEnvios();
    expect(
      (await listarEquipe(e.ator)).find((p) => p.id === c.id)?.situacao,
    ).toBe("convite-enviado");
  });

  it("a auditoria guarda o cargo anterior, sem o texto da descrição", async () => {
    const e = await empresa();
    const dados = {
      nome: "Noite",
      descricao: "Turno da noite",
      permissoes: ["rondas.ver"],
    };
    const { id } = await criarCargo(e.ator, dados, ip);
    const versao = await versaoDe(e.ator, id);
    await editarCargo(e.ator, id, { ...dados, descricao: "Outra", versao }, ip);
    await excluirCargo(e.ator, id, ip);
    await convidar(e.ator, { nome: "Nome", email: emailAleatorio() }, ip);
    const [c] = await comContexto(e.ator, (tx) => tx.select().from(convite));
    await mudarCargoDoConvite(e.ator, c.id, e.cargo("Auditor"), ip);
    const linhas = await auditoriaDe(e.ator);
    const de = (acao: string) => linhas.find((l) => l.acao === acao)?.dados;
    // Texto livre não se grava: a auditoria não se apaga.
    expect(JSON.stringify(linhas.map((l) => l.dados))).not.toContain(
      "Turno da noite",
    );
    expect(de("cargo.editado")).toMatchObject({ descricaoMudou: true });
    expect(de("convite.cargo_mudado")).toEqual({
      cargoAnterior: e.cargo("Brigadista"),
      cargoId: e.cargo("Auditor"),
    });
  });

  it("editar cargo sem a versão é recusado", async () => {
    const e = await empresa();
    const dados = { nome: "Novo", descricao: "", permissoes: ["rondas.ver"] };
    const { id } = await criarCargo(e.ator, dados, ip);
    expect(
      await tentar(() => editarCargo(e.ator, id, { ...dados, versao: "" }, ip)),
    ).toMatch("mudou enquanto");
  });
});
