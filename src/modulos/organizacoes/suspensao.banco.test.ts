import "@/db/teste/ambiente";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { comContexto, db } from "@/db/cliente";
import {
  apagarUsuarios,
  cpfAleatorio,
  emailAleatorio,
  ipAleatorio,
  lerComoDono,
  marcarPlataforma,
  marcarPlataformaComoAntes,
  marcarSoComAChave,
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
  contaDaPlataforma,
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

  it("a conta da plataforma que sobrou com vínculo é suspensa como qualquer pessoa", async () => {
    const e = await empresa();
    const alvo = await pessoa(e, e.cargo("Brigadista"));
    const comum = await pessoa(e, e.cargo("Brigadista"));
    await marcarPlataformaComoAntes(alvo.id);
    // A lista e a suspensão não a distinguem de ninguém: uma recusa só para
    // ela contaria à empresa quem é a conta da plataforma.
    expect((await linha(e, alvo.membroId))?.podeSuspender).toBe(
      (await linha(e, comum.membroId))?.podeSuspender,
    );
    expect((await linha(e, alvo.membroId))?.podeSuspender).toBe(true);
    await suspender(e.ator, alvo.membroId, ip);
    expect((await linha(e, alvo.membroId))?.situacao).toBe("suspenso");
    // E não volta: a mesma frase de quem está ativo em outra empresa.
    expect(await resposta(() => reativar(e.ator, alvo.membroId, ip))).toMatch(
      "Não dá para reativar o acesso desta pessoa agora",
    );
    expect((await linha(e, alvo.membroId))?.situacao).toBe("suspenso");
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

describe("a conta da plataforma não entra em empresa", () => {
  const codigoDe = async (acao: () => Promise<unknown>) => {
    try {
      await acao();
      return "passou";
    } catch (erro) {
      const e = erro as { code?: string; constraint?: string; cause?: unknown };
      const c = (e.cause ?? e) as { code?: string; constraint?: string };
      return `${c.code}:${c.constraint}`;
    }
  };
  const vinculosDe = (usuarioId: string) =>
    lerComoDono<{ id: string }>("select id from membro where usuario_id = $1", [
      usuarioId,
    ]);
  const marcada = async (usuarioId: string) =>
    (
      await db
        .select({ superAdmin: user.superAdmin })
        .from(user)
        .where(eq(user.id, usuarioId))
    )[0]?.superAdmin;
  async function daPlataforma() {
    const email = emailAleatorio();
    const conta = await criarContaConfirmada(email, SENHA);
    usuarios.push(conta.id);
    // Só o dono do banco põe a marca.
    await marcarPlataforma({ id: conta.id });
    return { ...conta, email };
  }

  describe("no banco", () => {
    it("nem o dono do banco marca uma conta que tem vínculo, em qualquer situação", async () => {
      const e = await empresa();
      for (const situacao of ["ativo", "suspenso", "convidado"] as const) {
        const alvo = await pessoa(e, e.cargo("Brigadista"));
        await comContexto(e.ator, (tx) =>
          tx
            .update(membro)
            .set({ situacao })
            .where(eq(membro.id, alvo.membroId)),
        );
        // O dono passa pelo gatilho da marca; quem recusa é a chave.
        expect(await codigoDe(() => marcarPlataforma({ id: alvo.id }))).toBe(
          "23503:membro_nunca_da_plataforma_fk",
        );
        expect(await marcada(alvo.id)).toBe(false);
      }
    });

    it("a chave recusa sozinha, pela aplicação e sem contexto, onde o vínculo não se enxerga", async () => {
      const e = await empresa();
      const comVinculo = await pessoa(e, e.cargo("Brigadista"));
      const semVinculo = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(semVinculo.id);
      // Sem contexto, a aplicação não vê o vínculo: uma conferência por
      // leitura deixaria passar. A chave não lê pelo isolamento.
      expect(
        await db
          .select()
          .from(membro)
          .where(eq(membro.id, comVinculo.membroId)),
      ).toHaveLength(0);
      expect(await marcarSoComAChave(comVinculo.id)).toBe(
        "23503:membro_nunca_da_plataforma_fk",
      );
      // O controle: sem vínculo, com o gatilho desligado, a marca entraria.
      expect(await marcarSoComAChave(semVinculo.id)).toBe("passou");
      // Tudo foi desfeito, e o gatilho continua ligado para a aplicação.
      expect(await marcada(comVinculo.id)).toBe(false);
      expect(await marcada(semVinculo.id)).toBe(false);
      expect(
        await codigoDe(() =>
          db
            .update(user)
            .set({ superAdmin: true })
            .where(eq(user.id, semVinculo.id)),
        ),
      ).toBe("42501:undefined");
    });

    it("a aplicação não põe nem tira a marca, com vínculo ou sem, com contexto ou sem", async () => {
      const e = await empresa();
      const comVinculo = await pessoa(e, e.cargo("Brigadista"));
      const semVinculo = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(semVinculo.id);
      const marcar = (id: string, valor: boolean) =>
        [
          () =>
            db.update(user).set({ superAdmin: valor }).where(eq(user.id, id)),
          () =>
            comContexto(e.ator, (tx) =>
              tx.update(user).set({ superAdmin: valor }).where(eq(user.id, id)),
            ),
          () =>
            comContexto({ usuarioId: id }, (tx) =>
              tx.update(user).set({ superAdmin: valor }).where(eq(user.id, id)),
            ),
        ] as const;
      for (const id of [comVinculo.id, semVinculo.id]) {
        for (const tentativa of marcar(id, true)) {
          expect(await codigoDe(tentativa)).toBe("42501:undefined");
        }
        expect(await marcada(id)).toBe(false);
      }
      // Conta que já nasce marcada: também não.
      const nasce = `plataforma-${crypto.randomUUID()}`;
      expect(
        await codigoDe(() =>
          db.insert(user).values({
            id: nasce,
            name: "Teste",
            email: emailAleatorio(),
            superAdmin: true,
          }),
        ),
      ).toBe("42501:undefined");
      expect(await marcada(nasce)).toBeUndefined();
      // Tirar a marca também é só do dono.
      const conta = await daPlataforma();
      for (const tentativa of marcar(conta.id, false)) {
        expect(await codigoDe(tentativa)).toBe("42501:undefined");
      }
      expect(await marcada(conta.id)).toBe(true);
      // Gravar o MESMO valor não é mudar a marca: a biblioteca de login e as
      // telas mexem na conta sem tocar nela.
      await db
        .update(user)
        .set({ superAdmin: false, name: "Outro nome" })
        .where(eq(user.id, semVinculo.id));
      await db
        .update(user)
        .set({ superAdmin: true, name: "Outro nome" })
        .where(eq(user.id, conta.id));
    });

    it("recusa vínculo novo de conta marcada, e a coluna de apoio só aceita falso", async () => {
      const e = await empresa();
      const { organizacaoId } = e.ator;
      const conta = await daPlataforma();
      expect(
        await codigoDe(() =>
          comContexto(e.ator, (tx) =>
            tx.insert(membro).values({ organizacaoId, usuarioId: conta.id }),
          ),
        ),
      ).toBe("23503:membro_nunca_da_plataforma_fk");
      // Dizer "é da plataforma" no próprio vínculo não contorna.
      expect(
        await codigoDe(() =>
          comContexto(e.ator, (tx) =>
            tx.insert(membro).values({
              organizacaoId,
              usuarioId: conta.id,
              contaDaPlataforma: true,
            }),
          ),
        ),
      ).toBe("23514:membro_nunca_da_plataforma_ck");
      const comum = await pessoa(e, e.cargo("Brigadista"));
      expect(
        await codigoDe(() =>
          comContexto(e.ator, (tx) =>
            tx
              .update(membro)
              .set({ contaDaPlataforma: true })
              .where(eq(membro.id, comum.membroId)),
          ),
        ),
      ).toBe("23514:membro_nunca_da_plataforma_ck");
      // Trocar o vínculo de uma pessoa comum para a conta marcada também não.
      expect(
        await codigoDe(() =>
          comContexto(e.ator, (tx) =>
            tx
              .update(membro)
              .set({ usuarioId: conta.id })
              .where(eq(membro.id, comum.membroId)),
          ),
        ),
      ).toBe("23503:membro_nunca_da_plataforma_fk");
      expect(await vinculosDe(conta.id)).toHaveLength(0);
    });

    it("marcar e vincular ao mesmo tempo: nunca os dois", async () => {
      const e = await empresa();
      const { organizacaoId } = e.ator;
      for (let volta = 0; volta < 6; volta++) {
        const conta = await criarContaConfirmada(emailAleatorio(), SENHA);
        usuarios.push(conta.id);
        const feitos = await Promise.all([
          codigoDe(() => marcarPlataforma({ id: conta.id })),
          codigoDe(() =>
            comContexto(e.ator, (tx) =>
              tx.insert(membro).values({ organizacaoId, usuarioId: conta.id }),
            ),
          ),
        ]);
        expect(feitos.filter((f) => f === "passou")).toHaveLength(1);
        const tem = (await vinculosDe(conta.id)).length > 0;
        expect(tem).toBe(!(await marcada(conta.id)));
      }
    });

    it("tirar a marca e apagar a conta continuam funcionando", async () => {
      const e = await empresa();
      const conta = await daPlataforma();
      await marcarPlataforma({ id: conta.id }, false);
      const { organizacaoId } = e.ator;
      await comContexto(e.ator, (tx) =>
        tx.insert(membro).values({ organizacaoId, usuarioId: conta.id }),
      );
      expect(await vinculosDe(conta.id)).toHaveLength(1);
      // Apagar a conta leva o vínculo junto, como antes.
      await db.delete(user).where(eq(user.id, conta.id));
      expect(await vinculosDe(conta.id)).toHaveLength(0);
    });
  });

  describe("nas funções do servidor", () => {
    it("não cria empresa: responde como quem já tem uma, e nada é gravado", async () => {
      const conta = await daPlataforma();
      const empresasAntes = await lerComoDono<{ n: string }>(
        "select count(*) as n from organizacao",
      );
      expect(
        await criarOrganizacao({
          usuarioId: conta.id,
          nomeDaEmpresa: "Da plataforma",
          nomeDaUnidade: "Matriz",
          ip,
        }),
      ).toBeNull();
      expect(await vinculosDe(conta.id)).toHaveLength(0);
      expect(
        await lerComoDono(
          "select 1 from organizacao where nome = 'Da plataforma'",
        ),
      ).toHaveLength(0);
      expect(empresasAntes[0].n).toBeDefined();
      expect(await carregarContextoDaEmpresa(conta.id)).toBeNull();
      // O que a página de quem está sem empresa pergunta.
      expect(await contaDaPlataforma(conta.id)).toBe(true);
      expect(await contaDaPlataforma((await empresa()).ator.usuarioId)).toBe(
        false,
      );
      expect(await contaDaPlataforma("nao-existe")).toBe(false);

      // Pela ação, com a sessão dela: a mesma saída de quem já tem empresa
      // (vai para o painel, que a devolve para cá), sem frase própria.
      requisicao.cookie = conta.cookie;
      const comEmpresa = await empresa();
      requisicao.cookie = comEmpresa.cookie;
      const deQuemJaTem = await resposta(() =>
        criarEmpresa({}, form({ empresa: "Outra", unidade: "Matriz" })),
      );
      requisicao.cookie = conta.cookie;
      expect(
        await resposta(() =>
          criarEmpresa({}, form({ empresa: "Outra", unidade: "Matriz" })),
        ),
      ).toEqual(deQuemJaTem);
      expect(await vinculosDe(conta.id)).toHaveLength(0);
    });

    it("não aceita convite: logada, o link não vale; sem login, a resposta de toda conta confirmada", async () => {
      const e = await empresa();
      const conta = await daPlataforma();
      const comum = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(comum.id);
      const comumEmail = (
        await db.select().from(user).where(eq(user.id, comum.id))
      )[0].email;

      const token = await convidadoPor(
        e.ator,
        e.cargo("Brigadista"),
        conta.email,
      );
      const doComum = await convidadoPor(
        e.ator,
        e.cargo("Brigadista"),
        comumEmail,
      );
      // Sem login: quem convidou e quem abre o link veem o mesmo que veriam
      // para qualquer conta que já existe.
      expect(await lerConvite(token)).toMatchObject({
        temConta: (await lerConvite(doComum))?.temConta,
      });
      expect(await aceitarConvite({ token, ip })).toEqual(
        await aceitarConvite({ token: doComum, ip }),
      );
      expect(
        await aceitarConvite({ token, hashDaSenha: "x".repeat(60), ip }),
      ).toEqual({ resultado: "entrar" });
      // Logada como ela mesma: link que não vale, e nenhum vínculo.
      expect(
        await aceitarConvite({ token, logadoComo: conta.id, ip }),
      ).toBeNull();
      expect(await vinculosDe(conta.id)).toHaveLength(0);
      // Pela ação (entra com a senha dela e tenta aceitar): a mesma frase de
      // link inválido de qualquer recusa.
      requisicao.cookie = "";
      expect(
        await resposta(() =>
          entrarEAceitarConvite({}, form({ token, senha: SENHA })),
        ),
      ).toMatchObject({ motivo: "link-invalido" });
      expect(await vinculosDe(conta.id)).toHaveLength(0);
      // O convite da pessoa comum continua valendo.
      expect(
        await aceitarConvite({ token: doComum, logadoComo: comum.id, ip }),
      ).toMatchObject({ resultado: "aceito" });
    });

    it("a entrada responde à senha errada dela como à de qualquer conta", async () => {
      const conta = await daPlataforma();
      const comum = await criarContaConfirmada(emailAleatorio(), SENHA);
      usuarios.push(comum.id);
      const [{ email: doComum }] = await db
        .select({ email: user.email })
        .from(user)
        .where(eq(user.id, comum.id));
      const dela = (await logar(conta.email, "senha-errada-123")) as {
        erro?: string;
      };
      const dele = (await logar(doComum, "senha-errada-123")) as {
        erro?: string;
      };
      expect(dela.erro).toBeTruthy();
      expect(dela.erro).toBe(dele.erro);
      expect(Object.keys(dela).sort()).toEqual(Object.keys(dele).sort());
    });

    it("com vínculo de antes, não recebe contexto de empresa, nem sendo Master", async () => {
      const e = await empresa();
      const alvo = await pessoa(e, e.cargo("Master"));
      expect(await carregarContextoDaEmpresa(alvo.id)).not.toBeNull();
      await marcarPlataformaComoAntes(alvo.id);
      expect(await carregarContextoDaEmpresa(alvo.id)).toBeNull();
      // E não cria outra empresa para contornar.
      expect(
        await criarOrganizacao({
          usuarioId: alvo.id,
          nomeDaEmpresa: "Contorno",
          nomeDaUnidade: "Matriz",
          ip,
        }),
      ).toBeNull();
      expect(await vinculosDe(alvo.id)).toHaveLength(1);
      // Tirada a marca (pelo dono do banco), volta a ser a pessoa de antes.
      await marcarPlataforma({ id: alvo.id }, false);
      expect(await carregarContextoDaEmpresa(alvo.id)).not.toBeNull();
    });
  });
});
