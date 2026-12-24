import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { comContexto, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { apagarAparelhos } from "@/modulos/identidade/aparelho";
import { auth } from "@/modulos/identidade/auth";
import {
  emailInterno,
  gerarSenhaProvisoria,
  prazoDaSenhaProvisoria,
} from "@/modulos/identidade/conta-cpf";
import { cpfValido, limparCpf, mascararCpf } from "@/modulos/identidade/cpf";
import {
  type Contador,
  contadorDaConta,
  contadoresDasRecusasDeCpf,
  contadoresDosAcessos,
  devolverTentativas,
  limparTentativas,
  reservarTentativa,
} from "@/modulos/identidade/limite";
import { account, session, user } from "@/modulos/identidade/schema";
import { travarConta } from "@/modulos/identidade/trava-da-conta";
import { convidar, quemConvidouAindaPode } from "./convites";
import {
  cargoQuePossoDar,
  contextoDe,
  EMPRESA,
  naEquipe,
  permissoesDoCargo,
  temMaster,
  vinculosDe,
} from "./equipe";
import { ehPermissao } from "./permissoes";
import {
  AcessoNegado,
  type AlcanceDaEdificacao,
  type Ator,
  exigir,
  pode,
  podeConceder,
} from "./pode";
import {
  esquemaDoNome,
  JA_ESTA_NA_EMPRESA,
  RegraDeNegocio,
  SEM_CARGO,
} from "./regra";
import {
  atribuicaoCargo,
  cargo,
  cargoPermissao,
  convite,
  membro,
  permissaoAvulsa,
} from "./schema";

// Não diz o motivo. Mesmo assim, a recusa deixa supor que o CPF tem conta: o
// limite por empresa é o que impede testar uma lista deles.
export const CPF_SEM_SENHA =
  "Não dá para criar uma senha para este CPF. Convide a pessoa por e-mail.";
export const LINHAS_POR_VEZ = 100;
// Não diz o motivo: onde mais a pessoa está não é da conta desta empresa.
export const SEM_REATIVAR =
  "Não dá para reativar o acesso desta pessoa agora. Fale com ela.";
const PESSOA_SUMIU = "Pessoa não encontrada.";

function lerId(valor: string, mensagem: string): string {
  if (!z.guid().safeParse(valor).success) throw new RegraDeNegocio(mensagem);
  return valor;
}

/** O cargo de quem está sendo adicionado. */
function lerCargo(valor: string | null | undefined): string {
  if (!valor) throw new RegraDeNegocio(SEM_CARGO, "cargoId");
  if (!z.guid().safeParse(valor).success) {
    throw new RegraDeNegocio("Este cargo não existe mais.", "cargoId");
  }
  return valor;
}

export type Pessoa = {
  tipo: "membro" | "convite";
  /** Id do membro ou do convite, conforme o tipo. */
  id: string;
  nome: string;
  acesso: "email" | "cpf";
  /** Só para quem cadastra, convida ou dá cargo. */
  email: string | null;
  cpf: string | null;
  cargos: {
    id: string;
    nome: string;
    unidadeId: string | null;
    edificacaoId: string | null;
  }[];
  situacao:
    | "ativo"
    | "primeiro-acesso"
    /** Não entrou a tempo com a provisória: é preciso gerar outra. */
    | "senha-vencida"
    | "suspenso"
    | "convite-enviado"
    /** O provedor recusou o e-mail: reenviar. */
    | "convite-nao-enviado"
    | "convite-vencido";
  euMesmo: boolean;
  podeSuspender: boolean;
  podeReativar: boolean;
};

const VEEM_CONTATO = [
  "brigada.cadastrar",
  "empresa.convidar",
  "empresa.atribuir",
] as const;

/** O par vem de uma atribuição gravada, que o banco já conferiu (FK composta). */
function lugarDo(c: { unidadeId: string | null; edificacaoId: string | null }) {
  const { unidadeId, edificacaoId } = c;
  return unidadeId && edificacaoId
    ? ({ unidadeId, edificacaoId } as AlcanceDaEdificacao)
    : { unidadeId, edificacaoId: null };
}

/** Membros e convites pendentes da empresa. */
export async function listarEquipe(ator: Ator): Promise<Pessoa[]> {
  const contatos = VEEM_CONTATO.some((p) => pode(ator, p, {}));
  // Quem só suspende precisa da lista, mas não dos contatos.
  const suspende = pode(ator, "empresa.remover", {});
  if (!contatos && !suspende && !pode(ator, "brigada.ver")) {
    throw new AcessoNegado("brigada.ver");
  }
  const veTodos = contatos || pode(ator, "brigada.ver", {});
  const todos = suspende || veTodos;

  return comContexto(contextoDe(ator), async (tx) => {
    const membros = await tx
      .select({
        id: membro.id,
        nome: membro.nome,
        situacao: membro.situacao,
        usuarioId: user.id,
        nomeDaConta: user.name,
        email: user.email,
        cpf: user.username,
        acesso: user.tipoConta,
        provisoriaAte: user.senhaProvisoriaAte,
        superAdmin: user.superAdmin,
      })
      .from(membro)
      .innerJoin(user, eq(user.id, membro.usuarioId));
    const atribuicoes = await tx
      .select({
        membroId: atribuicaoCargo.membroId,
        id: cargo.id,
        nome: cargo.nome,
        master: cargo.master,
        unidadeId: atribuicaoCargo.unidadeId,
        edificacaoId: atribuicaoCargo.edificacaoId,
      })
      .from(atribuicaoCargo)
      .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId));
    // Convite não se suspende: quem só suspende não precisa vê-los.
    const convites = veTodos ? await tx.select().from(convite) : [];
    const cargos = await tx
      .select({ id: cargo.id, nome: cargo.nome })
      .from(cargo);

    const agora = Date.now();
    const situacaoDe = (m: (typeof membros)[number]) => {
      if (m.situacao !== "convidado") return m.situacao;
      const venceu = m.provisoriaAte && m.provisoriaAte.getTime() <= agora;
      return venceu ? "senha-vencida" : "primeiro-acesso";
    };
    // Quem pode suspender cada um: lido de uma vez, para a lista toda.
    const porCargo = suspende ? await tx.select().from(cargoPermissao) : [];
    const avulsas = suspende ? await tx.select().from(permissaoAvulsa) : [];
    const souMaster = suspende && (await temMaster(tx, ator.membroId));
    const alcanco = (membroId: string) =>
      estaAcima(
        ator,
        souMaster,
        atribuicoes
          .filter((a) => a.membroId === membroId)
          .map((a) => ({
            master: a.master,
            permissoes: porCargo
              .filter((p) => p.cargoId === a.id)
              .map((p) => p.permissao),
          })),
        avulsas.filter((a) => a.membroId === membroId).map((a) => a.permissao),
      );
    const podeMexer = new Set(
      membros
        .filter((m) => suspende && m.usuarioId !== ator.usuarioId)
        .filter((m) => !m.superAdmin)
        .filter((m) => alcanco(m.id))
        .map((m) => m.id),
    );
    const lista: Pessoa[] = membros.map((m) => ({
      tipo: "membro",
      id: m.id,
      nome: m.nome ?? m.nomeDaConta,
      acesso: m.acesso,
      email: contatos && m.acesso === "email" ? m.email : null,
      cpf: contatos && m.cpf ? mascararCpf(m.cpf) : null,
      cargos: atribuicoes
        .filter((a) => a.membroId === m.id)
        .map(({ membroId: _, master: __, ...c }) => c),
      situacao: situacaoDe(m),
      euMesmo: m.usuarioId === ator.usuarioId,
      podeSuspender: podeMexer.has(m.id) && m.situacao !== "suspenso",
      podeReativar: podeMexer.has(m.id) && m.situacao === "suspenso",
    }));
    // A conferência custa algumas consultas e a resposta só depende de quem
    // convidou e do cargo.
    const conferidos = new Map<string, boolean>();
    const aindaPode = async (c: (typeof convites)[number]) => {
      const chave = `${c.criadoPor} ${c.cargoId}`;
      const pronto = conferidos.get(chave);
      if (pronto !== undefined) return pronto;
      const resposta = await quemConvidouAindaPode(tx, c);
      conferidos.set(chave, resposta);
      return resposta;
    };
    for (const c of convites) {
      // Morto porque quem convidou perdeu o acesso ou o cargo: para a tela é
      // vencido, e reenviar resolve.
      const vale = c.expiraEm.getTime() > agora && (await aindaPode(c));
      const nome = cargos.find((x) => x.id === c.cargoId)?.nome;
      lista.push({
        tipo: "convite",
        id: c.id,
        nome: c.nome,
        acesso: "email",
        email: contatos ? c.email : null,
        cpf: null,
        cargos:
          c.cargoId && nome
            ? [{ id: c.cargoId, nome, unidadeId: null, edificacaoId: null }]
            : [],
        situacao: !vale
          ? "convite-vencido"
          : c.envioFalhou
            ? "convite-nao-enviado"
            : "convite-enviado",
        euMesmo: false,
        podeSuspender: false,
        podeReativar: false,
      });
    }

    // Quem só vê uma unidade ou edificação: quem tem cargo ali ou na empresa
    // inteira, e a própria pessoa.
    const visiveis = todos
      ? lista
      : lista.filter(
          (p) =>
            p.euMesmo ||
            p.cargos.some(
              (c) => !c.unidadeId || pode(ator, "brigada.ver", lugarDo(c)),
            ),
        );
    return visiveis.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  });
}

export type CargoParaDar = {
  id: string;
  nome: string;
  descricao: string | null;
  posso: boolean;
  master: boolean;
  /** Quem tem este cargo pode mudar o cargo dos outros (empresa.atribuir). */
  daCargos: boolean;
};

/** Os cargos da empresa, marcando os que quem pergunta pode dar. */
export async function listarCargosParaDar(ator: Ator): Promise<CargoParaDar[]> {
  if (!VEEM_CONTATO.some((p) => pode(ator, p, {}))) {
    throw new AcessoNegado("empresa.atribuir");
  }
  return comContexto(contextoDe(ator), async (tx) => {
    const souMaster = await temMaster(tx, ator.membroId);
    const cargos = await tx
      .select()
      .from(cargo)
      .orderBy(cargo.criadoEm, cargo.nome);
    const lista: CargoParaDar[] = [];
    for (const c of cargos) {
      const permissoes = await permissoesDoCargo(tx, c);
      lista.push({
        id: c.id,
        nome: c.nome,
        descricao: c.descricao,
        master: c.master,
        daCargos: permissoes.includes("empresa.atribuir"),
        posso:
          (!c.master || souMaster) &&
          permissoes.every((p) => podeConceder(ator, p, EMPRESA)),
      });
    }
    return lista;
  });
}

async function hashDeSenha(senha: string) {
  return (await auth.$context).password.hash(senha);
}

/** Não diz nada sobre o CPF da vez: a resposta é a mesma para qualquer um. */
export const CPF_PAUSADO =
  "O cadastro por CPF está pausado e volta em até 24 horas. Enquanto isso, você pode convidar por e-mail.";

async function reservar(
  contadores: Contador[],
  recado = "Muitos cadastros agora. Tente de novo mais tarde.",
) {
  const tentativa = await reservarTentativa(...contadores);
  if (!tentativa.liberado) throw new RegraDeNegocio(recado);
  return tentativa.reservas;
}

// A senha já vale no banco: lançar agora a perderia sem ninguém ter visto.
const depoisDeGravar = (acerto: Promise<unknown>) =>
  acerto.catch(() => {
    console.error("[pessoas] acerto depois de gravar falhou");
  });

const quemCadastra = (ator: Ator, ip: string) => ({
  organizacaoId: ator.organizacaoId,
  usuarioId: ator.usuarioId,
  ip,
});

/**
 * Libera o CPF preso a uma conta que nunca fez o primeiro acesso e cuja senha
 * provisória venceu (um número digitado errado, por exemplo). A conta sai, com
 * os vínculos, e cada empresa que a tinha fica sabendo pela auditoria, sem nada
 * sobre quem cadastrou de novo (nem id nem IP: é gente de outra empresa).
 * False se a conta não está nesse caso.
 */
async function liberarCpf(
  tx: Transacao,
  ator: Ator,
  usuarioId: string,
): Promise<boolean> {
  const conta = await travarConta(tx, usuarioId);
  if (
    !conta ||
    conta.tipoConta !== "cpf" ||
    conta.superAdmin ||
    !conta.trocarSenha ||
    !conta.senhaProvisoriaAte ||
    conta.senhaProvisoriaAte.getTime() > Date.now()
  ) {
    return false;
  }
  const vinculos = await vinculosDe(tx, usuarioId, contextoDe(ator));
  // Já esteve ativo: a senha provisória é de uma troca, não do primeiro acesso.
  // Suspenso antes de entrar continua sendo alguém que nunca entrou.
  const nuncaEntrou = vinculos.every(
    (v) =>
      v.situacao === "convidado" ||
      (v.situacao === "suspenso" && v.situacaoAnterior === "convidado"),
  );
  if (!nuncaEntrou) return false;
  if (vinculos.some((v) => v.organizacaoId === ator.organizacaoId)) {
    return false;
  }
  for (const v of vinculos) {
    await comContexto(
      { usuarioId: ator.usuarioId, organizacaoId: v.organizacaoId },
      (interna) =>
        registrarAuditoria(interna, {
          organizacaoId: v.organizacaoId,
          atorUsuarioId: null,
          acao: "pessoa.acesso_expirado",
          alvoTipo: "membro",
          alvoId: v.id,
        }),
      tx,
    );
  }
  await comContexto(contextoDe(ator), async () => {}, tx);
  await tx.delete(user).where(eq(user.id, usuarioId));
  return true;
}

/**
 * Cria a conta de quem não tem e-mail, com senha provisória sorteada. A senha
 * só existe no retorno: não vai para log, auditoria nem banco (lá fica o hash).
 * Um CPF que já tem conta nunca recebe senha nova por aqui.
 */
export async function criarAcessoPorCpf(
  ator: Ator,
  dados: { nome: string; cpf: string; cargoId?: string | null },
  ip: string,
): Promise<{ membroId: string; senha: string }> {
  exigir(ator, "brigada.cadastrar", {});
  const nome = esquemaDoNome.safeParse(dados.nome);
  if (!nome.success) {
    throw new RegraDeNegocio("Informe o nome da pessoa.", "nome");
  }
  const cpf = limparCpf(dados.cpf);
  if (!cpfValido(cpf)) {
    throw new RegraDeNegocio("Confira o CPF: algum número está errado.", "cpf");
  }
  const cargoId = lerCargo(dados.cargoId);
  const { organizacaoId } = ator;
  const quem = quemCadastra(ator, ip);
  // Reservada antes de olhar o CPF e devolvida se não houver recusa: quem
  // esgotou a cota de recusas não testa mais nenhum número. Vem primeiro para
  // essa trava não gastar a cota de acessos.
  const recusas = await reservar(contadoresDasRecusasDeCpf(quem), CPF_PAUSADO);
  let acessos: typeof recusas;
  try {
    acessos = await reservar(contadoresDosAcessos(quem));
  } catch (erro) {
    await devolverTentativas(recusas);
    throw erro;
  }
  const senha = gerarSenhaProvisoria();
  // Antes de olhar o CPF: a recusa custa o mesmo que o cadastro.
  const hash = await hashDeSenha(senha);

  let membroId: string;
  try {
    membroId = await naEquipe(
      ator,
      "brigada.cadastrar",
      async (tx, souMaster, ator) => {
        await cargoQuePossoDar(tx, ator, souMaster, cargoId);

        const [existente] = await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.username, cpf));
        const cpfLiberado = existente
          ? await liberarCpf(tx, ator, existente.id)
          : false;
        if (existente && !cpfLiberado) {
          const aqui = await tx.$count(
            membro,
            and(
              eq(membro.usuarioId, existente.id),
              eq(membro.organizacaoId, organizacaoId),
            ),
          );
          throw new RegraDeNegocio(
            aqui ? JA_ESTA_NA_EMPRESA : CPF_SEM_SENHA,
            "cpf",
          );
        }
        const usuarioId = randomUUID();
        const criada = await tx
          .insert(user)
          .values({
            id: usuarioId,
            name: nome.data,
            email: emailInterno(),
            username: cpf,
            tipoConta: "cpf",
            trocarSenha: true,
            senhaProvisoriaAte: prazoDaSenhaProvisoria(),
          })
          // Outra empresa cadastrou o mesmo CPF neste instante.
          .onConflictDoNothing({ target: user.username })
          .returning({ id: user.id });
        if (criada.length === 0) throw new RegraDeNegocio(CPF_SEM_SENHA, "cpf");
        await tx.insert(account).values({
          id: randomUUID(),
          userId: usuarioId,
          accountId: usuarioId,
          providerId: "credential",
          password: hash,
        });
        const [novo] = await tx
          .insert(membro)
          .values({
            organizacaoId,
            usuarioId,
            nome: nome.data,
            situacao: "convidado",
          })
          .returning({ id: membro.id });
        await tx
          .insert(atribuicaoCargo)
          .values({ organizacaoId, membroId: novo.id, cargoId });
        await registrarAuditoria(tx, {
          organizacaoId,
          atorUsuarioId: ator.usuarioId,
          acao: "pessoa.acesso_criado",
          alvoTipo: "membro",
          alvoId: novo.id,
          dados: {
            cargoId,
            senhaProvisoria: "gerada",
            ...(cpfLiberado && { cpfLiberado }),
          },
          ip,
        });
        return novo.id;
      },
    );
  } catch (erro) {
    const recusado =
      erro instanceof RegraDeNegocio && erro.message === CPF_SEM_SENHA;
    // Só a recusa do CPF gasta cota; o que falhou por outro motivo devolve.
    if (!recusado) await devolverTentativas([...recusas, ...acessos]);
    throw erro;
  }
  await depoisDeGravar(devolverTentativas(recusas));

  return { membroId, senha };
}

/**
 * A régua de quem mexe no acesso de outra pessoa: só o Master mexe em Master, e
 * é preciso ter, na empresa inteira, tudo o que o alvo tem.
 */
function estaAcima(
  ator: Ator,
  souMaster: boolean,
  cargos: { master: boolean; permissoes: string[] }[],
  avulsas: string[],
): boolean {
  if (!souMaster && cargos.some((c) => c.master)) return false;
  return [...avulsas, ...cargos.flatMap((c) => c.permissoes)]
    .filter(ehPermissao)
    .every((p) => podeConceder(ator, p, EMPRESA));
}

async function exigirAcimaDe(
  tx: Transacao,
  ator: Ator,
  souMaster: boolean,
  membroId: string,
  recusa: string,
) {
  const cargos = await tx
    .select({ id: cargo.id, master: cargo.master })
    .from(atribuicaoCargo)
    .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
    .where(eq(atribuicaoCargo.membroId, membroId));
  const avulsas = await tx
    .select()
    .from(permissaoAvulsa)
    .where(eq(permissaoAvulsa.membroId, membroId));
  const comPermissoes = [];
  for (const c of cargos) {
    const permissoes = await permissoesDoCargo(tx, c);
    comPermissoes.push({ master: c.master, permissoes });
  }
  if (!souMaster && cargos.some((c) => c.master)) {
    throw new AcessoNegado("brigada.cadastrar");
  }
  const daPessoa = avulsas.map((a) => a.permissao);
  if (!estaAcima(ator, souMaster, comPermissoes, daPessoa)) {
    throw new RegraDeNegocio(recusa);
  }
}

/** Nova senha provisória para quem entra por CPF e só está nesta empresa. */
export async function gerarNovaSenha(
  ator: Ator,
  membroId: string,
  ip: string,
): Promise<{ senha: string }> {
  exigir(ator, "brigada.cadastrar", {});
  lerId(membroId, "Pessoa não encontrada.");
  const { organizacaoId } = ator;
  const acessos = await reservar(contadoresDosAcessos(quemCadastra(ator, ip)));
  const senha = gerarSenhaProvisoria();
  const hash = await hashDeSenha(senha);

  // Recusa não gera senha, então não gasta cota.
  const gravada = naEquipe(
    ator,
    "brigada.cadastrar",
    async (tx, souMaster, ator) => {
      const [alvo] = await tx
        .select({ usuarioId: membro.usuarioId, situacao: membro.situacao })
        .from(membro)
        .where(eq(membro.id, membroId));
      if (!alvo) throw new RegraDeNegocio("Pessoa não encontrada.");
      if (alvo.usuarioId === ator.usuarioId) {
        throw new RegraDeNegocio("Para a sua senha, use a troca de senha.");
      }
      await exigirAcimaDe(
        tx,
        ator,
        souMaster,
        membroId,
        "Esta pessoa tem permissões que você não tem. Só quem as tem pode gerar a senha dela.",
      );
      const conta = await travarConta(tx, alvo.usuarioId);
      const vinculos = await vinculosDe(tx, alvo.usuarioId, contextoDe(ator));
      if (
        !conta?.username ||
        conta.tipoConta !== "cpf" ||
        conta.superAdmin ||
        alvo.situacao === "suspenso" ||
        vinculos.some((v) => v.organizacaoId !== organizacaoId)
      ) {
        throw new RegraDeNegocio(
          "Não dá para gerar uma senha para esta pessoa.",
        );
      }
      await tx
        .update(account)
        .set({ password: hash, updatedAt: new Date() })
        .where(
          and(
            eq(account.userId, conta.id),
            eq(account.providerId, "credential"),
          ),
        );
      await tx
        .update(user)
        .set({
          trocarSenha: true,
          senhaProvisoriaAte: prazoDaSenhaProvisoria(),
          updatedAt: new Date(),
        })
        .where(eq(user.id, conta.id));
      await tx.delete(session).where(eq(session.userId, conta.id));
      await apagarAparelhos(conta.id, tx);
      await registrarAuditoria(tx, {
        organizacaoId,
        atorUsuarioId: ator.usuarioId,
        acao: "pessoa.senha_provisoria_gerada",
        alvoTipo: "membro",
        alvoId: membroId,
        ip,
      });
      return conta.username;
    },
  );
  const cpf = await gravada.catch(async (erro) => {
    await devolverTentativas(acessos);
    throw erro;
  });

  // Quem se trancou errando a senha antiga precisa conseguir entrar.
  await depoisDeGravar(limparTentativas(contadorDaConta(cpf)));
  return { senha };
}

/**
 * Troca o conjunto de cargos que valem na empresa inteira: os que entram são
 * atribuídos, os que saem são retirados. Cargo dado só em uma unidade ou
 * edificação não é tocado.
 */
export async function definirCargos(
  ator: Ator,
  membroId: string,
  cargoIds: string[],
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.atribuir", {});
  lerId(membroId, "Pessoa não encontrada.");
  const pedidos = [...new Set(cargoIds)];
  if (pedidos.length === 0) {
    // Pessoa sem cargo não acessa nada.
    throw new RegraDeNegocio(SEM_CARGO, "cargos");
  }
  for (const id of pedidos) lerId(id, "Este cargo não existe mais.");
  const { organizacaoId } = ator;

  await naEquipe(ator, "empresa.atribuir", async (tx, souMaster, ator) => {
    const [alvo] = await tx
      .select({ id: membro.id })
      .from(membro)
      .where(eq(membro.id, membroId));
    if (!alvo) throw new RegraDeNegocio("Pessoa não encontrada.");
    const naEmpresa = and(
      eq(atribuicaoCargo.membroId, membroId),
      isNull(atribuicaoCargo.unidadeId),
    );
    const atuais = (
      await tx
        .select({ cargoId: atribuicaoCargo.cargoId })
        .from(atribuicaoCargo)
        .where(naEmpresa)
    ).map((a) => a.cargoId);

    const entram = pedidos.filter((id) => !atuais.includes(id));
    const saem = [...new Set(atuais.filter((id) => !pedidos.includes(id)))];
    for (const id of entram) {
      await cargoQuePossoDar(tx, ator, souMaster, id);
    }
    for (const id of saem) {
      const c = await cargoQuePossoDar(tx, ator, souMaster, id);
      if (!c.master) continue;
      const outros = await tx
        .select({ id: membro.id })
        .from(atribuicaoCargo)
        .innerJoin(membro, eq(membro.id, atribuicaoCargo.membroId))
        .where(
          and(
            eq(atribuicaoCargo.cargoId, id),
            isNull(atribuicaoCargo.unidadeId),
            eq(membro.situacao, "ativo"),
            ne(membro.id, membroId),
          ),
        )
        .limit(1);
      if (outros.length === 0) {
        throw new RegraDeNegocio(
          "A empresa precisa de pelo menos um Master. Dê o cargo a outra pessoa antes.",
        );
      }
    }

    if (saem.length > 0) {
      await tx
        .delete(atribuicaoCargo)
        .where(and(naEmpresa, inArray(atribuicaoCargo.cargoId, saem)));
    }
    if (entram.length > 0) {
      await tx
        .insert(atribuicaoCargo)
        .values(
          entram.map((cargoId) => ({ organizacaoId, membroId, cargoId })),
        );
    }
    const mudancas = [
      ...entram.map((cargoId) => ({ cargoId, acao: "cargo.atribuido" })),
      ...saem.map((cargoId) => ({ cargoId, acao: "cargo.retirado" })),
    ];
    for (const { cargoId, acao } of mudancas) {
      await registrarAuditoria(tx, {
        organizacaoId,
        atorUsuarioId: ator.usuarioId,
        acao,
        alvoTipo: "membro",
        alvoId: membroId,
        dados: { cargoId },
        ip,
      });
    }
  });
}

/** Quem vai ser suspenso ou reativado, já conferido. */
async function alvoDaSuspensao(
  tx: Transacao,
  ator: Ator,
  souMaster: boolean,
  membroId: string,
) {
  const [alvo] = await tx
    .select({
      usuarioId: membro.usuarioId,
      situacao: membro.situacao,
      situacaoAnterior: membro.situacaoAnterior,
    })
    .from(membro)
    .where(eq(membro.id, membroId));
  if (!alvo) throw new RegraDeNegocio("Pessoa não encontrada.");
  // É também o que garante um Master ativo: só Master mexe em Master, então
  // quem age continua sendo um.
  if (alvo.usuarioId === ator.usuarioId) {
    throw new RegraDeNegocio("Você não pode suspender o próprio acesso.");
  }
  await exigirAcimaDe(
    tx,
    ator,
    souMaster,
    membroId,
    "Esta pessoa tem permissões que você não tem. Só quem as tem pode suspender ou reativar o acesso dela.",
  );
  return alvo;
}

/**
 * Corta o acesso na hora: sessões e aparelhos saem, e os convites que a pessoa
 * fez são cancelados. Os cargos ficam, para a volta.
 */
export async function suspenderPessoa(
  ator: Ator,
  membroId: string,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.remover", {});
  lerId(membroId, "Pessoa não encontrada.");
  const { organizacaoId } = ator;

  await naEquipe(ator, "empresa.remover", async (tx, souMaster, ator) => {
    const alvo = await alvoDaSuspensao(tx, ator, souMaster, membroId);
    // Trava a conta: o primeiro acesso em andamento espera ou termina antes.
    const conta = await travarConta(tx, alvo.usuarioId);
    // Apagada no mesmo instante (CPF liberado): os vínculos foram junto.
    if (!conta) throw new RegraDeNegocio(PESSOA_SUMIU);
    // A conta da plataforma não fica na mão de uma empresa.
    if (conta.superAdmin) {
      throw new RegraDeNegocio("Não dá para suspender esta pessoa.");
    }
    // Lida de novo, já com a conta travada: o primeiro acesso pode ter
    // acontecido entre a primeira leitura e a trava.
    const [{ situacao }] = await tx
      .select({ situacao: membro.situacao })
      .from(membro)
      .where(eq(membro.id, membroId));
    if (situacao === "suspenso") {
      throw new RegraDeNegocio("Esta pessoa já está suspensa.");
    }
    await tx
      .update(membro)
      .set({ situacao: "suspenso", situacaoAnterior: situacao })
      .where(eq(membro.id, membroId));
    await tx.delete(session).where(eq(session.userId, alvo.usuarioId));
    await apagarAparelhos(alvo.usuarioId, tx);
    const cancelados = await tx
      .delete(convite)
      .where(eq(convite.criadoPor, alvo.usuarioId))
      .returning({ id: convite.id });

    const comum = { organizacaoId, atorUsuarioId: ator.usuarioId, ip };
    await registrarAuditoria(tx, {
      ...comum,
      acao: "pessoa.suspensa",
      alvoTipo: "membro",
      alvoId: membroId,
    });
    for (const { id } of cancelados) {
      await registrarAuditoria(tx, {
        ...comum,
        acao: "convite.cancelado",
        alvoTipo: "convite",
        alvoId: id,
        dados: { motivo: "quem convidou foi suspenso" },
      });
    }
  });
}

export async function reativarPessoa(
  ator: Ator,
  membroId: string,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.remover", {});
  lerId(membroId, "Pessoa não encontrada.");
  const { organizacaoId } = ator;

  await naEquipe(ator, "empresa.remover", async (tx, souMaster, ator) => {
    const alvo = await alvoDaSuspensao(tx, ator, souMaster, membroId);
    if (alvo.situacao !== "suspenso") {
      throw new RegraDeNegocio("Esta pessoa não está suspensa.");
    }
    const conta = await travarConta(tx, alvo.usuarioId);
    if (!conta) throw new RegraDeNegocio(PESSOA_SUMIU);
    // O sistema mostra uma empresa só por conta, a do vínculo mais antigo:
    // reativar aqui tiraria a pessoa da empresa em que ela está agora.
    const vinculos = await vinculosDe(tx, alvo.usuarioId, contextoDe(ator));
    if (
      vinculos.some(
        (v) => v.organizacaoId !== organizacaoId && v.situacao === "ativo",
      )
    ) {
      throw new RegraDeNegocio(SEM_REATIVAR);
    }
    // Suspensa antes de entrar, ela pode ter criado a senha nesse meio-tempo;
    // aí voltar a "convidado" a deixaria sem acesso para sempre.
    const semPrimeiroAcesso =
      alvo.situacaoAnterior === "convidado" && conta.trocarSenha;
    await tx
      .update(membro)
      .set({
        situacao: semPrimeiroAcesso ? "convidado" : "ativo",
        situacaoAnterior: null,
      })
      .where(eq(membro.id, membroId));
    await registrarAuditoria(tx, {
      organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "pessoa.reativada",
      alvoTipo: "membro",
      alvoId: membroId,
      ip,
    });
  });
}

export type Linha = { nome: string; cpf?: string; email?: string };
export type ResultadoDaLinha = {
  /** Posição na lista enviada, a partir de 0. */
  linha: number;
  ok: boolean;
  erro?: string;
  /** Só para quem entrou por CPF. Aparece esta única vez. */
  senha?: string;
};

/**
 * Cadastro em lote. Cada linha é uma transação: a que falha não desfaz as
 * outras. Com e-mail, vai convite; sem ele, acesso por CPF.
 */
export async function adicionarVarias(
  ator: Ator,
  dados: { cargoId?: string | null; linhas: Linha[] },
  ip: string,
): Promise<ResultadoDaLinha[]> {
  const porEmail = pode(ator, "empresa.convidar", {});
  const porCpf = pode(ator, "brigada.cadastrar", {});
  if (!porEmail && !porCpf) throw new AcessoNegado("brigada.cadastrar");
  if (dados.linhas.length > LINHAS_POR_VEZ) {
    throw new RegraDeNegocio(`Envie até ${LINHAS_POR_VEZ} pessoas por vez.`);
  }

  // O cargo vale para o lote todo: conferido uma vez, antes de gastar cota.
  const cargoId = lerCargo(dados.cargoId);
  await naEquipe(
    ator,
    porCpf ? "brigada.cadastrar" : "empresa.convidar",
    (tx, souMaster, atual) => cargoQuePossoDar(tx, atual, souMaster, cargoId),
  );

  const vistas = new Set<string>();
  // Esgotada a cota de recusas, as outras linhas de CPF nem tentam.
  let cpfPausado = false;
  const resultados: ResultadoDaLinha[] = [];
  for (const [linha, pessoa] of dados.linhas.entries()) {
    const falha = (erro: string) => resultados.push({ linha, ok: false, erro });
    const email = String(pessoa.email ?? "")
      .trim()
      .toLowerCase();
    const cpf = limparCpf(String(pessoa.cpf ?? ""));
    const chave = email || cpf;
    if (!chave) falha("Falta o CPF ou o e-mail.");
    else if (vistas.has(chave))
      falha("Esta pessoa aparece duas vezes na lista.");
    else if (email && !porEmail) falha("Você não pode convidar por e-mail.");
    else if (!email && !porCpf) falha("Você não pode criar acesso com CPF.");
    else if (!email && cpfPausado) falha(CPF_PAUSADO);
    else {
      vistas.add(chave);
      const nome = typeof pessoa.nome === "string" ? pessoa.nome : "";
      try {
        if (email) {
          await convidar(ator, { nome, email, cargoId }, ip);
          resultados.push({ linha, ok: true });
        } else {
          const criado = await criarAcessoPorCpf(
            ator,
            { nome, cpf, cargoId },
            ip,
          );
          resultados.push({ linha, ok: true, senha: criado.senha });
        }
      } catch (erro) {
        // Lançar aqui perderia as senhas das linhas já gravadas.
        if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
          cpfPausado ||= erro.message === CPF_PAUSADO;
          falha(erro.message);
        } else {
          const tipo = erro instanceof Error ? erro.name : "desconhecido";
          console.error(`[pessoas] linha do lote falhou (${tipo})`);
          falha("Não foi possível adicionar esta pessoa.");
        }
      }
    }
  }
  return resultados;
}
