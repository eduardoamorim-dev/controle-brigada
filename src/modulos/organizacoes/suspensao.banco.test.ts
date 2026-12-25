import "@/db/teste/ambiente";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
} from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { requisicao } from "@/db/teste/requisicao";
import { auditoria } from "@/modulos/auditoria/schema";
import {
  criarEmpresa,
  entrar,
  entrarEAceitarConvite,
  trocarSenha,
} from "@/modulos/identidade/acoes";
import { aparelho, session, user } from "@/modulos/identidade/schema";
import { obterSessao } from "@/modulos/identidade/sessao";
import * as trava from "@/modulos/identidade/trava-da-conta";
import { aguardarEnvios } from "@/modulos/notificacoes/enviar";
import { caixaDeSaida } from "@/modulos/notificacoes/memoria";
import { reativarPessoa, suspenderPessoa } from "./acoes";
import { criarCargo } from "./cargos";
import { aceitarConvite, convidar, lerConvite } from "./convites";
import {
  criarAcessoPorCpf,
  definirCargos,
  gerarNovaSenha,
  listarEquipe,
  reativarPessoa as reativar,
  suspenderPessoa as suspender,
} from "./pessoas";
import { atribuicaoCargo, convite, membro } from "./schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
  listarCargos,
} from "./servico";

vi.mock("server-only", () => ({}));
// `io` é o que a leitura da sessão espera antes de ir ao banco: fora do
// Next resolve na hora.
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  io: async () => {},
}));
vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("@/db/teste/requisicao");
  return nextHeaders;
});
vi.mock("next/navigation", async () => {
  const { nextNavigation } = await import("@/db/teste/requisicao");
  return nextNavigation;
});

const SENHA = "uma-senha-bem-longa";
const usuarios: string[] = [];
let ip = "";

beforeEach(async () => {
  await aguardarEnvios();
  vi.restoreAllMocks();
  ip = ipAleatorio();
  requisicao.ip = ip;
  requisicao.cookie = "";
  requisicao.gravados.clear();
  caixaDeSaida.length = 0;
});

afterAll(async () => {
  await aguardarEnvios();
  await apagarUsuarios(usuarios);
});

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(campos)) f.set(nome, valor);
  return f;
};

async function resposta(acao: () => Promise<unknown>) {
  try {
    return await acao();
  } catch (erro) {
    return (erro as Error).message;
  }
}

async function empresa() {
  const email = emailAleatorio();
  const dona = await criarContaConfirmada(email, SENHA);
  usuarios.push(dona.id);
  await criarOrganizacao({
    usuarioId: dona.id,
    nomeDaEmpresa: "Suspensão",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(dona.id);
  if (!contexto) throw new Error("sem empresa");
  const cargos = await listarCargos(contexto.ator);
  const cargo = (nome: string) => {
    const achado = cargos.find((c) => c.nome === nome);
    if (!achado) throw new Error(`sem o cargo ${nome}`);
    return achado.id;
  };
  return { ator: contexto.ator, cargo, cookie: dona.cookie };
}

type Empresa = Awaited<ReturnType<typeof empresa>>;

/** Alguém com e-mail, ativo, já na empresa. */
async function pessoa(e: Empresa, cargoId: string) {
  const email = emailAleatorio();
  const conta = await criarContaConfirmada(email, SENHA);
  usuarios.push(conta.id);
  const { organizacaoId } = e.ator;
  const membroId = await comContexto(e.ator, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx
      .insert(atribuicaoCargo)
      .values({ organizacaoId, membroId: m.id, cargoId });
    return m.id;
  });
  return { ...conta, email, membroId };
}

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem acesso");
  return contexto.ator;
}

const logar = (identificador: string, senha = SENHA) =>
  resposta(() => entrar({}, form({ identificador, senha })));

const linha = async (e: Empresa, id: string) =>
  (await listarEquipe(e.ator)).find((p) => p.id === id);

const sessoesDe = (id: string) =>
  db.select().from(session).where(eq(session.userId, id));

async function convidadoPor(
  ator: Empresa["ator"],
  cargoId: string,
  email = emailAleatorio(),
) {
  await convidar(ator, { nome: "Convidada", email, cargoId }, ip);
  await aguardarEnvios();
  const token = caixaDeSaida.at(-1)?.texto.match(/convite#([\w-]+)/)?.[1];
  if (!token) throw new Error("sem token");
  return token;
}

describe("suspender e reativar", () => {
  it("corta sessão, aparelho, acesso à empresa e os convites da pessoa", async () => {
    const e = await empresa();
    const chefe = await pessoa(e, e.cargo("Master"));
    expect(await logar(chefe.email)).toBe("redirect:/painel");
    const token = await convidadoPor(
      await atorDe(chefe.id),
      e.cargo("Brigadista"),
    );
    requisicao.cookie = chefe.cookie;
    expect(await obterSessao()).not.toBeNull();
    expect(
      await db.select().from(aparelho).where(eq(aparelho.usuarioId, chefe.id)),
    ).not.toHaveLength(0);

    requisicao.cookie = e.cookie;
    expect(
      await suspenderPessoa({}, form({ membroId: chefe.membroId })),
    ).toEqual({ aviso: "Acesso suspenso." });
    expect(await sessoesDe(chefe.id)).toHaveLength(0);
    expect(
      await db.select().from(aparelho).where(eq(aparelho.usuarioId, chefe.id)),
    ).toHaveLength(0);
    expect(await lerConvite(token)).toBeNull();
    expect(
      await comContexto(e.ator, (tx) => tx.select().from(convite)),
    ).toEqual([]);
    expect(await linha(e, chefe.membroId)).toMatchObject({
      situacao: "suspenso",
      podeSuspender: false,
      podeReativar: true,
      cargos: [{ nome: "Master" }],
    });
    // Ela ainda entra no sistema, mas não há empresa para mostrar.
    requisicao.cookie = "";
    expect(await logar(chefe.email)).toBe("redirect:/painel");
    expect(await carregarContextoDaEmpresa(chefe.id)).toBeNull();
    requisicao.cookie = e.cookie;
    expect(
      await reativarPessoa({}, form({ membroId: chefe.membroId })),
    ).toEqual({ aviso: "Acesso reativado." });
    requisicao.cookie = "";
    requisicao.ip = ipAleatorio();
    expect(await logar(chefe.email)).toBe("redirect:/painel");
    const acoes = await comContexto(e.ator, (tx) =>
      tx.select().from(auditoria),
    );
    expect(acoes.map((a) => a.acao)).toEqual(
      expect.arrayContaining([
        "pessoa.suspensa",
        "pessoa.reativada",
        "convite.cancelado",
      ]),
    );
  }, 60_000);

  it("a sessão de quem está suspenso vale, sem abrir a empresa", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    requisicao.cookie = alvo.cookie;
    expect(await obterSessao()).not.toBeNull();
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "suspenso" })
        .where(eq(membro.id, alvo.membroId)),
    );
    expect(await obterSessao()).not.toBeNull();
    expect(await carregarContextoDaEmpresa(alvo.id)).toBeNull();
  });

  it("a empresa não suspende a conta da plataforma", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    await db.update(user).set({ superAdmin: true }).where(eq(user.id, alvo.id));
    expect((await linha(e, alvo.membroId))?.podeSuspender).toBe(false);
    expect(await resposta(() => suspender(e.ator, alvo.membroId, ip))).toBe(
      "Não dá para suspender esta pessoa.",
    );
  });

  it("nunca a si mesmo, nem quem tem mais que você, nem sem permissão", async () => {
    const e = await empresa();
    const { id } = await criarCargo(
      e.ator,
      {
        nome: "Porteiro",
        descricao: "",
        permissoes: ["empresa.remover", "rondas.ver"],
      },
      ip,
    );
    const porteiro = await pessoa(e, id);
    const auditor = await pessoa(e, e.cargo("Auditor"));
    const outro = await pessoa(e, id);
    const master = await pessoa(e, e.cargo("Master"));
    const ator = await atorDe(porteiro.id);

    for (const alvo of [auditor, master]) {
      expect(await resposta(() => suspender(ator, alvo.membroId, ip))).toMatch(
        /permiss(ão|ões)/,
      );
    }
    expect(
      await resposta(() => suspender(ator, porteiro.membroId, ip)),
    ).toMatch("próprio acesso");
    expect(
      await resposta(async () =>
        suspender(await atorDe(auditor.id), outro.membroId, ip),
      ),
    ).toMatch("permissão");
    const lista = await listarEquipe(ator);
    const pode = lista.filter((p) => p.podeSuspender).map((p) => p.id);
    expect(pode).toEqual([outro.membroId]);
    expect(lista.filter((p) => p.email || p.cpf)).toEqual([]);
    await convidar(
      e.ator,
      {
        nome: "Pendente",
        email: emailAleatorio(),
        cargoId: e.cargo("Brigadista"),
      },
      ip,
    );
    expect((await listarEquipe(ator)).map((p) => p.tipo)).not.toContain(
      "convite",
    );
    await suspender(ator, outro.membroId, ip);
    expect(await resposta(() => suspender(ator, outro.membroId, ip))).toMatch(
      "já está suspensa",
    );
    await reativar(ator, outro.membroId, ip);
    expect(await resposta(() => reativar(ator, outro.membroId, ip))).toMatch(
      "não está suspensa",
    );
  });

  it("dois Masters se suspendendo ao mesmo tempo: sobra um", async () => {
    const e = await empresa();
    const outro = await pessoa(e, e.cargo("Master"));
    const segundo = await atorDe(outro.id);
    const r = await Promise.all([
      resposta(() => suspender(e.ator, outro.membroId, ip)),
      resposta(() => suspender(segundo, e.ator.membroId, ip)),
    ]);
    expect(r.filter((x) => x === undefined)).toHaveLength(1);
  });

  it("outra empresa não suspende nem reativa", async () => {
    const a = await empresa();
    const b = await empresa();
    const alvo = await pessoa(a, a.cargo("Brigadista"));
    for (const operacao of [suspender, reativar]) {
      expect(await resposta(() => operacao(b.ator, alvo.membroId, ip))).toBe(
        "Pessoa não encontrada.",
      );
    }
  });

  it("quem nunca entrou volta como convidado", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { membroId, senha } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Novo", cpf, cargoId: e.cargo("Brigadista") },
      ip,
    );
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    usuarios.push(conta.id);
    await suspender(e.ator, membroId, ip);
    expect(await resposta(() => gerarNovaSenha(e.ator, membroId, ip))).toMatch(
      "Não dá para gerar",
    );
    await reativar(e.ator, membroId, ip);
    expect((await linha(e, membroId))?.situacao).toBe("primeiro-acesso");
    requisicao.ip = ipAleatorio();
    expect(await logar(cpf, senha)).toBe("redirect:/trocar-senha");
    const nome = "brigada.session_token";
    requisicao.cookie = `${nome}=${requisicao.gravados.get(nome)}`;
    await resposta(() =>
      trocarSenha({}, form({ atual: senha, nova: "minha-senha-nova" })),
    );
    expect((await linha(e, membroId))?.situacao).toBe("ativo");
  });

  it("criou a senha durante a suspensão: volta como ativa", async () => {
    const e = await empresa();
    const cpf = cpfAleatorio();
    const { membroId, senha } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Novo", cpf, cargoId: e.cargo("Brigadista") },
      ip,
    );
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    usuarios.push(conta.id);
    await suspender(e.ator, membroId, ip);
    expect(await logar(cpf, senha)).toBe("redirect:/trocar-senha");
    const nome = "brigada.session_token";
    requisicao.cookie = `${nome}=${requisicao.gravados.get(nome)}`;
    await resposta(() =>
      trocarSenha({}, form({ atual: senha, nova: "minha-senha-nova" })),
    );
    expect((await linha(e, membroId))?.situacao).toBe("suspenso");

    // Sem empresa ativa, mas conta de CPF não abre uma.
    requisicao.cookie = `${nome}=${requisicao.gravados.get(nome)}`;
    const recusa = "Para criar uma empresa, crie uma conta com o seu e-mail.";
    expect(
      await criarEmpresa({}, form({ empresa: "Própria", unidade: "Matriz" })),
    ).toMatchObject({ erro: recusa, motivo: "so-com-email" });
    await expect(
      criarOrganizacao({
        usuarioId: conta.id,
        nomeDaEmpresa: "Própria",
        nomeDaUnidade: "Matriz",
        ip,
      }),
    ).rejects.toThrow(recusa);
    expect(await carregarContextoDaEmpresa(conta.id)).toBeNull();

    await reativar(e.ator, membroId, ip);
    expect((await linha(e, membroId))?.situacao).toBe("ativo");
  });

  it("suspensa em uma, aceita o convite de outra, e a primeira não a puxa de volta", async () => {
    const a = await empresa();
    const b = await empresa();
    const alvo = await pessoa(a, a.cargo("Brigadista"));
    await suspender(a.ator, alvo.membroId, ip);
    const token = await convidadoPor(b.ator, b.cargo("Brigadista"), alvo.email);
    expect(
      await aceitarConvite({ token, logadoComo: alvo.id, ip }),
    ).toMatchObject({ resultado: "aceito" });
    expect((await atorDe(alvo.id)).organizacaoId).toBe(b.ator.organizacaoId);
    expect(await resposta(() => reativar(a.ator, alvo.membroId, ip))).toMatch(
      "Não dá para reativar o acesso desta pessoa agora",
    );
    expect((await linha(a, alvo.membroId))?.situacao).toBe("suspenso");
  });

  it("suspensa cria a própria empresa e a antiga não a reativa", async () => {
    const a = await empresa();
    const alvo = await pessoa(a, a.cargo("Brigadista"));
    await suspender(a.ator, alvo.membroId, ip);
    const criada = await criarOrganizacao({
      usuarioId: alvo.id,
      nomeDaEmpresa: "Própria",
      nomeDaUnidade: "Matriz",
      ip,
    });
    expect(criada).not.toBeNull();
    expect((await atorDe(alvo.id)).organizacaoId).toBe(criada?.organizacaoId);
    expect(await resposta(() => reativar(a.ator, alvo.membroId, ip))).toMatch(
      "Não dá para reativar o acesso desta pessoa agora",
    );
  });

  it("suspensa pode criar empresa; reativar ao mesmo tempo deixa um vínculo só", async () => {
    for (let vez = 0; vez < 3; vez++) {
      const a = await empresa();
      const alvo = await pessoa(a, a.cargo("Brigadista"));
      await suspender(a.ator, alvo.membroId, ip);
      await Promise.all([
        resposta(() => reativar(a.ator, alvo.membroId, ip)),
        criarOrganizacao({
          usuarioId: alvo.id,
          nomeDaEmpresa: "Própria",
          nomeDaUnidade: "Matriz",
          ip,
        }),
      ]);
      const ativos = await comContexto({ usuarioId: alvo.id }, (tx) =>
        tx
          .select()
          .from(membro)
          .where(
            and(eq(membro.usuarioId, alvo.id), eq(membro.situacao, "ativo")),
          ),
      );
      expect(ativos).toHaveLength(1);
    }
  });

  it("CPF de quem foi suspenso antes de entrar fica livre ao vencer", async () => {
    const a = await empresa();
    const b = await empresa();
    const cpf = cpfAleatorio();
    const novo = (e: Empresa) =>
      criarAcessoPorCpf(
        e.ator,
        { nome: "Novo", cpf, cargoId: e.cargo("Brigadista") },
        ip,
      );
    const { membroId } = await novo(a);
    await suspender(a.ator, membroId, ip);
    await db.execute(
      sql`update "user" set senha_provisoria_ate = now() - interval '1 minute' where username = ${cpf}`,
    );
    await expect(novo(b)).resolves.toMatchObject({
      senha: expect.any(String),
    });
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    usuarios.push(conta.id);
    expect(await linha(a, membroId)).toBeUndefined();
  });

  it("primeiro acesso no meio da suspensão não deixa a volta errada", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    const situar = (situacao: "convidado" | "ativo") =>
      comContexto(e.ator, (tx) =>
        tx.update(membro).set({ situacao }).where(eq(membro.id, alvo.membroId)),
      );
    await situar("convidado");
    const real = trava.travarConta;
    vi.spyOn(trava, "travarConta").mockImplementationOnce(async (tx, id) => {
      await situar("ativo");
      return real(tx, id);
    });
    await suspender(e.ator, alvo.membroId, ip);
    await reativar(e.ator, alvo.membroId, ip);
    expect((await linha(e, alvo.membroId))?.situacao).toBe("ativo");
  });

  it("conta apagada no mesmo instante: pessoa não encontrada", async () => {
    const e = await empresa();
    const real = trava.travarConta;
    for (const operacao of [suspender, reativar]) {
      const alvo = await pessoa(e, e.cargo("Brigadista"));
      if (operacao === reativar) await suspender(e.ator, alvo.membroId, ip);
      vi.spyOn(trava, "travarConta").mockImplementationOnce(async (tx, id) => {
        await db.delete(user).where(eq(user.id, id));
        return real(tx, id);
      });
      expect(await resposta(() => operacao(e.ator, alvo.membroId, ip))).toBe(
        "Pessoa não encontrada.",
      );
    }
  });

  it("o banco só aceita 'convidado' ou 'ativo' como situação anterior", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    await expect(
      comContexto(e.ator, (tx) =>
        tx.execute(
          sql`update membro set situacao_anterior = 'suspenso' where id = ${alvo.membroId}`,
        ),
      ),
    ).rejects.toThrow();
  });

  it("suspenso não aceita convite novo da mesma empresa", async () => {
    const a = await empresa();
    const alvo = await pessoa(a, a.cargo("Brigadista"));
    await suspender(a.ator, alvo.membroId, ip);
    const token = await convidadoPor(a.ator, a.cargo("Brigadista"));
    // O convite a quem já é membro é recusado; este é plantado direto.
    await comContexto(a.ator, (tx) =>
      tx
        .update(convite)
        .set({ email: alvo.email })
        .where(eq(convite.organizacaoId, a.ator.organizacaoId)),
    );
    expect(
      await resposta(() =>
        entrarEAceitarConvite({}, form({ token, senha: SENHA })),
      ),
    ).toMatchObject({ motivo: "link-invalido" });
    expect(await aceitarConvite({ token, logadoComo: alvo.id, ip })).toBeNull();
  });

  it("o cargo de quem está suspenso pode ser ajustado antes da volta", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    await suspender(e.ator, alvo.membroId, ip);
    await definirCargos(e.ator, alvo.membroId, [e.cargo("Auditor")], ip);
    expect((await linha(e, alvo.membroId))?.situacao).toBe("suspenso");
  });
});

describe("sempre um Master que entra com e-mail", () => {
  const RECUSA =
    "A empresa precisa de pelo menos um Master que entre com e-mail.";

  /** Um Master que entra por CPF, já ativo. */
  async function masterDeCpf(e: Empresa) {
    const cpf = cpfAleatorio();
    const { membroId } = await criarAcessoPorCpf(
      e.ator,
      { nome: "Por CPF", cpf, cargoId: e.cargo("Master") },
      ip,
    );
    const [conta] = await db.select().from(user).where(eq(user.username, cpf));
    usuarios.push(conta.id);
    await comContexto(e.ator, (tx) =>
      tx
        .update(membro)
        .set({ situacao: "ativo" })
        .where(eq(membro.id, membroId)),
    );
    return { membroId, usuarioId: conta.id };
  }

  const tirar = (ator: Empresa["ator"], e: Empresa, id: string) =>
    resposta(() => definirCargos(ator, id, [e.cargo("Brigadista")], ip));

  it("o Master de CPF não tira nem suspende o único com e-mail", async () => {
    const e = await empresa();
    const cpf = await masterDeCpf(e);
    const ator = await atorDe(cpf.usuarioId);
    const dona = e.ator.membroId;
    expect(await tirar(ator, e, dona)).toBe(RECUSA);
    expect(await resposta(() => suspender(ator, dona, ip))).toBe(RECUSA);
    // Nem a própria pessoa.
    expect(await tirar(e.ator, e, dona)).toBe(RECUSA);
  });

  it("o contrário pode: tirar e suspender o Master de CPF", async () => {
    const e = await empresa();
    const um = await masterDeCpf(e);
    const outro = await masterDeCpf(e);
    expect(await tirar(e.ator, e, um.membroId)).toBeUndefined();
    await suspender(e.ator, outro.membroId, ip);
    expect((await linha(e, outro.membroId))?.situacao).toBe("suspenso");
  });

  it("com outro Master de e-mail, o primeiro pode sair", async () => {
    const e = await empresa();
    const segundo = await pessoa(e, e.cargo("Master"));
    const cpf = await masterDeCpf(e);
    await suspender(await atorDe(cpf.usuarioId), segundo.membroId, ip);
    expect(await tirar(e.ator, e, e.ator.membroId)).toBe(RECUSA);
    await reativar(e.ator, segundo.membroId, ip);
    expect(await tirar(e.ator, e, e.ator.membroId)).toBeUndefined();
  });

  it("suspender um e tirar o outro ao mesmo tempo: sobra um", async () => {
    for (let vez = 0; vez < 3; vez++) {
      const e = await empresa();
      const segundo = await pessoa(e, e.cargo("Master"));
      const cpf = await masterDeCpf(e);
      const atorCpf = await atorDe(cpf.usuarioId);
      const r = await Promise.all([
        resposta(() => suspender(atorCpf, segundo.membroId, ip)),
        tirar(atorCpf, e, e.ator.membroId),
      ]);
      expect(r.filter((x) => x === undefined)).toHaveLength(1);
      expect(r.filter((x) => x === RECUSA)).toHaveLength(1);
    }
  });

  it("empresa de antes da regra: não piora, e sai dela dando Master a um e-mail", async () => {
    const e = await empresa();
    const um = await masterDeCpf(e);
    const dois = await masterDeCpf(e);
    const comEmail = await pessoa(e, e.cargo("Brigadista"));
    // A dona deixa de ser Master por fora das regras.
    await comContexto(e.ator, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, e.ator.membroId)),
    );
    const ator = await atorDe(um.usuarioId);
    // Ainda sobra um Master: tirar este não muda a conta dos de e-mail.
    expect(await tirar(ator, e, dois.membroId)).toBeUndefined();
    expect(await tirar(ator, e, um.membroId)).toBe(RECUSA);
    await definirCargos(ator, comEmail.membroId, [e.cargo("Master")], ip);
    expect(await tirar(ator, e, um.membroId)).toBeUndefined();
  });
});
