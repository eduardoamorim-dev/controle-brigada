import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { comContexto, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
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
  exigirOutroMasterComEmail,
  naEquipe,
  naFila,
  permissoesDoCargo,
  temMaster,
  vinculosDe,
} from "./equipe";
import {
  contem,
  type Lugar,
  lugarNaAuditoria,
  type PessoaVista,
  soOsQuePossoDar,
  vejoAPessoa,
  vejoCargoEm,
} from "./lugar-do-cargo";
import { type LugarPedido, lugaresEmUso, resolverLugar } from "./lugares";
import {
  ehPermissao,
  NAO_EM_EDIFICACAO,
  type Permissao,
  SO_NA_EMPRESA,
  TODAS_AS_PERMISSOES,
} from "./permissoes";
import {
  AcessoNegado,
  type AlcanceDaEdificacao,
  type Ator,
  exigir,
  pode,
  podeConceder,
} from "./pode";
import {
  EMPRESA_OCUPADA,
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
  edificacao,
  membro,
  permissaoAvulsa,
  unidade,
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
export const SEM_NENHUM_CARGO =
  "Toda pessoa precisa de pelo menos um cargo. Escolha um.";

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

export type LugarDoCargo = {
  tipo: "empresa" | "unidade" | "edificacao";
  /** Nulo na empresa inteira. */
  nome: string | null;
  /** Da edificação: a unidade dela. */
  unidadeNome: string | null;
  arquivado: boolean;
};

export type CargoDaPessoa = {
  id: string;
  nome: string;
  unidadeId: string | null;
  edificacaoId: string | null;
  lugar: LugarDoCargo;
  podeTirar: boolean;
};

export type Pessoa = {
  tipo: "membro" | "convite";
  /** Id do membro ou do convite, conforme o tipo. */
  id: string;
  nome: string;
  acesso: "email" | "cpf";
  /** Só para quem cadastra, convida ou dá cargo. */
  email: string | null;
  cpf: string | null;
  /** Só os que quem pede vê (ver `vejoCargoEm`); os da empresa vêm antes. */
  cargos: CargoDaPessoa[];
  situacao:
    | "ativo"
    | "primeiro-acesso"
    /** Cadastrada por quem não vê senha: espera o Master gerar e entregar. */
    | "aguardando-senha"
    /** Não entrou a tempo com a provisória: é preciso gerar outra. */
    | "senha-vencida"
    | "suspenso"
    | "convite-enviado"
    /** O provedor recusou o e-mail: reenviar. */
    | "convite-nao-enviado"
    | "convite-vencido";
  euMesmo: boolean;
  /**
   * A ficha da pessoa (`fichaDoBrigadista`) abre para quem pede: a tela só
   * faz o link nesse caso. Sempre falso em convite, que não é pessoa da
   * empresa. A lista abre para quem não vê a brigada (quem só convida, dá
   * cargo ou suspende), e para esses é falso em todos menos nele mesmo.
   */
  temFicha: boolean;
  podeSuspender: boolean;
  podeReativar: boolean;
  /** Gerar nova senha de quem entra por CPF: só o Master. */
  podeGerarSenha: boolean;
};

const VEEM_CONTATO = [
  "brigada.cadastrar",
  "empresa.convidar",
  "empresa.atribuir",
] as const;

/** Vê o e-mail na lista de Pessoas. O CPF mascarado é só do Master. */
export const veContatos = (ator: Ator): boolean =>
  VEEM_CONTATO.some((p) => pode(ator, p, {}));

/**
 * O e-mail de UMA pessoa, para a ficha dela, pela regra da lista: só para quem
 * vê contatos, e só de quem entra por e-mail (a conta por CPF tem um endereço
 * interno, que não é contato). Só aceita pessoa já conferida (`pessoaVista`).
 * O CPF não sai daqui.
 */
export async function emailDaPessoa(
  tx: Transacao,
  ator: Ator,
  pessoa: PessoaVista,
): Promise<string | null> {
  if (!veContatos(ator)) return null;
  const [m] = await tx
    .select({ email: user.email, acesso: user.tipoConta })
    .from(membro)
    .innerJoin(user, eq(user.id, membro.usuarioId))
    .where(eq(membro.id, pessoa.id));
  return m?.acesso === "email" ? m.email : null;
}

/** O par vem de uma atribuição gravada, que o banco já conferiu (FK composta). */
function lugarDo(c: { unidadeId: string | null; edificacaoId: string | null }) {
  const { unidadeId, edificacaoId } = c;
  return unidadeId && edificacaoId
    ? ({ unidadeId, edificacaoId } as AlcanceDaEdificacao)
    : { unidadeId, edificacaoId: null };
}

/**
 * Quem vê a equipe inteira, com todos os cargos. Os outros veem o que vale no
 * lugar deles (`vejoCargoEm`). A lista e a gravação perguntam aqui.
 */
function vejoTodaAEquipe(ator: Ator): boolean {
  return (
    VEEM_CONTATO.some((p) => pode(ator, p, {})) ||
    pode(ator, "brigada.ver", {}) ||
    pode(ator, "empresa.remover", {})
  );
}

/** Quem abre Pessoas: a condição da página e do item do menu. */
export function podeAbrirPessoas(ator: Ator): boolean {
  return (
    pode(ator, "brigada.ver") ||
    pode(ator, "empresa.atribuir") ||
    VEEM_CONTATO.some((p) => pode(ator, p, {})) ||
    pode(ator, "empresa.remover", {})
  );
}

async function nomesDosLugares(tx: Transacao) {
  const unidades = new Map(
    (await tx.select().from(unidade)).map((u) => [u.id, u]),
  );
  const edificacoes = new Map(
    (await tx.select().from(edificacao)).map((e) => [e.id, e]),
  );
  return ({ unidadeId, edificacaoId }: Lugar): LugarDoCargo => {
    const u = unidades.get(unidadeId ?? "");
    const e = edificacoes.get(edificacaoId ?? "");
    return {
      tipo: e ? "edificacao" : u ? "unidade" : "empresa",
      nome: e?.nome ?? u?.nome ?? null,
      unidadeNome: e ? (u?.nome ?? null) : null,
      arquivado: Boolean(e?.arquivadoEm || u?.arquivadoEm),
    };
  };
}

/**
 * Quem foi cadastrado por CPF sem que a senha fosse mostrada a ninguém, e para
 * quem o Master ainda não gerou outra. A auditoria já diz as duas coisas.
 */
async function semSenhaEntregue(
  tx: Transacao,
  membros: string[],
): Promise<Set<string>> {
  if (membros.length === 0) return new Set();
  const linhas = await tx
    .select({
      alvoId: auditoria.alvoId,
      acao: auditoria.acao,
      dados: auditoria.dados,
    })
    .from(auditoria)
    .where(
      and(
        inArray(auditoria.alvoId, membros),
        inArray(auditoria.acao, [
          "pessoa.acesso_criado",
          "pessoa.senha_provisoria_gerada",
        ]),
      ),
    );
  const geradas = new Set(
    linhas
      .filter((l) => l.acao === "pessoa.senha_provisoria_gerada")
      .map((l) => l.alvoId),
  );
  return new Set(
    linhas
      .filter(
        (l) =>
          (l.dados as { senhaProvisoria?: string } | null)?.senhaProvisoria ===
            "nao_entregue" && !geradas.has(l.alvoId),
      )
      .map((l) => l.alvoId as string),
  );
}

/** Membros e convites pendentes da empresa. */
export async function listarEquipe(ator: Ator): Promise<Pessoa[]> {
  return comContexto(contextoDe(ator), (tx) => equipeNa(tx, ator));
}

/** A mesma lista, dentro de uma transação de quem chama (o relatório). */
export async function equipeNa(tx: Transacao, ator: Ator): Promise<Pessoa[]> {
  const contatos = veContatos(ator);
  // Quem só suspende precisa da lista, mas não dos contatos.
  const suspende = pode(ator, "empresa.remover", {});
  if (!contatos && !suspende && !podeAbrirPessoas(ator)) {
    throw new AcessoNegado("brigada.ver");
  }
  const veTodos = contatos || pode(ator, "brigada.ver", {});
  const todos = vejoTodaAEquipe(ator);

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
  const esperando = await semSenhaEntregue(
    tx,
    membros
      .filter((m) => m.situacao === "convidado" && m.acesso === "cpf")
      .map((m) => m.id),
  );
  const situacaoDe = (m: (typeof membros)[number]) => {
    if (m.situacao !== "convidado") return m.situacao;
    // Vale mais que "venceu": ninguém chegou a receber esta senha.
    if (esperando.has(m.id)) return "aguardando-senha";
    const venceu = m.provisoriaAte && m.provisoriaAte.getTime() <= agora;
    return venceu ? "senha-vencida" : "primeiro-acesso";
  };
  // Quem pode suspender cada um: lido de uma vez, para a lista toda.
  const porCargo = await tx.select().from(cargoPermissao);
  const masters = new Set(atribuicoes.filter((a) => a.master).map((a) => a.id));
  const permissoesDe = (cargoId: string) =>
    masters.has(cargoId)
      ? TODAS_AS_PERMISSOES
      : porCargo
          .filter((p) => p.cargoId === cargoId)
          .map((p) => p.permissao)
          .filter(ehPermissao);
  const avulsas = suspende ? await tx.select().from(permissaoAvulsa) : [];
  const souMaster = await temMaster(tx, ator.membroId);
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
  const nomeDoLugar = await nomesDosLugares(tx);
  /** Os cargos que vão para a tela: o que não se vê não sai daqui. */
  const paraMostrar = (
    donoSouEu: boolean,
    lista: { id: string; nome: string; master: boolean; lugar: Lugar }[],
  ): CargoDaPessoa[] =>
    lista
      .filter((c) => todos || donoSouEu || vejoCargoEm(ator, c.lugar))
      .map(({ id, nome, master, lugar }) => ({
        id,
        nome,
        unidadeId: lugar.unidadeId,
        edificacaoId: lugar.edificacaoId,
        lugar: nomeDoLugar(lugar),
        podeTirar:
          (!master || souMaster) &&
          pode(ator, "empresa.atribuir", lugarDo(lugar)) &&
          permissoesDe(id).every((p) => podeConceder(ator, p, lugarDo(lugar))),
      }))
      .sort((a, b) => Number(!!a.unidadeId) - Number(!!b.unidadeId));
  const podeMexer = new Set(
    membros
      .filter((m) => suspende && m.usuarioId !== ator.usuarioId)
      .filter((m) => alcanco(m.id))
      .map((m) => m.id),
  );
  const lista: Pessoa[] = membros.map((m) => ({
    tipo: "membro",
    id: m.id,
    nome: m.nome ?? m.nomeDaConta,
    acesso: m.acesso,
    email: contatos && m.acesso === "email" ? m.email : null,
    // Pedaço de CPF, só para o Master (T-127). O e-mail segue a regra de
    // quem vê contatos.
    cpf: souMaster && m.cpf ? mascararCpf(m.cpf) : null,
    cargos: paraMostrar(
      m.usuarioId === ator.usuarioId,
      atribuicoes
        .filter((a) => a.membroId === m.id)
        .map((a) => ({ ...a, lugar: a })),
    ),
    situacao: situacaoDe(m),
    euMesmo: m.usuarioId === ator.usuarioId,
    temFicha: vejoAPessoa(ator, {
      membroId: m.id,
      lugares: atribuicoes.filter((a) => a.membroId === m.id),
    }),
    podeSuspender: podeMexer.has(m.id) && m.situacao !== "suspenso",
    podeReativar: podeMexer.has(m.id) && m.situacao === "suspenso",
    podeGerarSenha:
      souMaster &&
      m.acesso === "cpf" &&
      m.usuarioId !== ator.usuarioId &&
      m.situacao !== "suspenso",
  }));
  // A conferência custa algumas consultas e a resposta só depende de quem
  // convidou e do cargo.
  const conferidos = new Map<string, boolean>();
  const aindaPode = async (c: (typeof convites)[number]) => {
    const chave = `${c.criadoPor} ${c.cargoId} ${c.unidadeId} ${c.edificacaoId}`;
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
      podeGerarSenha: false,
      cargos:
        c.cargoId && nome
          ? paraMostrar(false, [
              { id: c.cargoId, nome, master: false, lugar: c },
            ]).map((x) => ({ ...x, podeTirar: false }))
          : [],
      situacao: !vale
        ? "convite-vencido"
        : c.envioFalhou
          ? "convite-nao-enviado"
          : "convite-enviado",
      euMesmo: false,
      temFicha: false,
      podeSuspender: false,
      podeReativar: false,
    });
  }

  // Quem só alcança um lugar: quem tem algum cargo que vale ali, e a própria
  // pessoa. Os cargos já vêm cortados.
  const visiveis = todos
    ? lista
    : lista.filter((p) => p.euMesmo || p.cargos.length > 0);
  return visiveis.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export type CargoParaDar = {
  id: string;
  nome: string;
  descricao: string | null;
  /** Na empresa inteira. */
  posso: boolean;
  master: boolean;
  /** Quem tem este cargo pode mudar o cargo dos outros (empresa.atribuir). */
  daCargos: boolean;
};

export type CargoComLugares = CargoParaDar & {
  /** Onde a trava "ninguém dá o que não tem" deixa este cargo ser dado. */
  ondePosso: {
    empresa: boolean;
    unidades: string[];
    edificacoes: string[];
  };
  /** Permissões dele que só funcionam na empresa inteira. */
  soNaEmpresa: Permissao[];
  /** E as que não funcionam numa edificação só. */
  naoEmEdificacao: Permissao[];
};

/** Os cargos da empresa, marcando onde quem pergunta pode dar cada um. */
export async function listarCargosParaDar(
  ator: Ator,
): Promise<CargoComLugares[]> {
  if (
    !VEEM_CONTATO.some((p) => pode(ator, p, {})) &&
    !pode(ator, "empresa.atribuir")
  ) {
    throw new AcessoNegado("empresa.atribuir");
  }
  const soOsMeus = soOsQuePossoDar(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    const souMaster = await temMaster(tx, ator.membroId);
    const cargos = await tx
      .select()
      .from(cargo)
      .orderBy(cargo.criadoEm, cargo.nome);
    const lugares = await lugaresEmUso(tx);
    const lista: CargoComLugares[] = [];
    for (const c of cargos) {
      const permissoes = await permissoesDoCargo(tx, c);
      const da = (lugar: Lugar) =>
        (!c.master || (souMaster && !lugar.unidadeId)) &&
        // Quem só atribui num lugar, só oferece onde atribui.
        (!soOsMeus || pode(ator, "empresa.atribuir", lugarDo(lugar))) &&
        permissoes.every((p) => podeConceder(ator, p, lugarDo(lugar)));
      const ondePosso = {
        empresa: da(EMPRESA),
        unidades: lugares
          .filter((u) => da({ unidadeId: u.id, edificacaoId: null }))
          .map((u) => u.id),
        edificacoes: lugares.flatMap((u) =>
          u.edificacoes
            .filter((e) => da({ unidadeId: u.id, edificacaoId: e.id }))
            .map((e) => e.id),
        ),
      };
      const emAlgum =
        ondePosso.empresa ||
        ondePosso.unidades.length > 0 ||
        ondePosso.edificacoes.length > 0;
      if (soOsMeus && !emAlgum) continue;
      lista.push({
        id: c.id,
        nome: c.nome,
        descricao: c.descricao,
        master: c.master,
        daCargos: permissoes.includes("empresa.atribuir"),
        posso: ondePosso.empresa,
        ondePosso,
        soNaEmpresa: permissoes.filter((p) => SO_NA_EMPRESA.includes(p)),
        naoEmEdificacao: permissoes.filter((p) =>
          NAO_EM_EDIFICACAO.includes(p),
        ),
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
 * só existe no retorno, e só para o Master: não vai para log, auditoria nem
 * banco (lá fica o hash). Quem não é Master cadastra sem ver senha nenhuma, e o
 * Master gera outra pela lista para entregar.
 * Um CPF que já tem conta nunca recebe senha nova por aqui.
 */
export async function criarAcessoPorCpf(
  ator: Ator,
  dados: {
    nome: string;
    cpf: string;
    cargoId?: string | null;
  } & LugarPedido,
  ip: string,
): Promise<{ membroId: string; senha?: string }> {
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
  // Relido na fila, junto com o resto: é o que decide quem vê a senha.
  let mostrar = false as boolean;
  try {
    membroId = await naEquipe(
      ator,
      "brigada.cadastrar",
      async (tx, souMaster, ator) => {
        mostrar = souMaster;
        const onde = await resolverLugar(tx, ator, dados);
        await cargoQuePossoDar(tx, ator, souMaster, cargoId, onde);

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
        await tx.insert(atribuicaoCargo).values({
          organizacaoId,
          membroId: novo.id,
          cargoId,
          unidadeId: onde.unidadeId,
          edificacaoId: onde.edificacaoId,
        });
        await registrarAuditoria(tx, {
          organizacaoId,
          atorUsuarioId: ator.usuarioId,
          acao: "pessoa.acesso_criado",
          alvoTipo: "membro",
          alvoId: novo.id,
          dados: {
            cargoId,
            ...lugarNaAuditoria(onde),
            senhaProvisoria: souMaster ? "gerada" : "nao_entregue",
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

  return mostrar ? { membroId, senha } : { membroId };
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

/**
 * Nova senha provisória para quem entra por CPF e só está nesta empresa. Só o
 * Master: é ver a senha de outra pessoa.
 */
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
      if (!souMaster) throw new AcessoNegado("brigada.cadastrar");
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

export type CargoNoLugar = { cargoId: string } & LugarPedido;
export type MudancaDeCargos = { entram: CargoNoLugar[]; saem: CargoNoLugar[] };

const JA_TEM = {
  empresa: "A pessoa já tem este cargo na empresa inteira.",
  unidade: "A pessoa já tem este cargo na unidade toda.",
};

/**
 * Dá e tira cargos de uma pessoa, cada um no seu lugar, tudo ou nada. Recebe o
 * que entra e o que sai, e não o conjunto final, para não desfazer o que outra
 * pessoa mudou no meio.
 *
 * Uma lista de ids é o formato da tela antiga: o conjunto dos cargos da empresa
 * inteira, sem tocar nos dados numa unidade ou edificação.
 */
export async function definirCargos(
  ator: Ator,
  membroId: string,
  mudanca: string[] | MudancaDeCargos,
  ip: string,
): Promise<void> {
  if (
    !pode(ator, "empresa.atribuir", Array.isArray(mudanca) ? {} : undefined)
  ) {
    throw new AcessoNegado("empresa.atribuir");
  }
  lerId(membroId, PESSOA_SUMIU);
  // A lista vem do navegador: nenhuma pessoa tem tantos cargos.
  const tamanho = Array.isArray(mudanca)
    ? mudanca.length
    : mudanca.entram.length + mudanca.saem.length;
  if (tamanho > 100) {
    throw new RegraDeNegocio("São cargos demais para uma pessoa.", "cargos");
  }
  // Pessoa sem cargo não acessa nada. A tela antiga não mexe no que é de uma
  // unidade ou edificação, e segue recusando a lista vazia.
  const semNenhum = new RegraDeNegocio(
    Array.isArray(mudanca) ? SEM_CARGO : SEM_NENHUM_CARGO,
    "cargos",
  );
  if (Array.isArray(mudanca) && mudanca.length === 0) throw semNenhum;
  const itens = Array.isArray(mudanca)
    ? mudanca.map((cargoId) => ({ cargoId }))
    : [...mudanca.entram, ...mudanca.saem];
  for (const { cargoId } of itens) {
    lerId(cargoId, "Este cargo não existe mais.");
  }
  const { organizacaoId } = ator;

  await naFila(ator, async (tx, ator) => {
    const souMaster = await temMaster(tx, ator.membroId);
    const [alvo] = await tx
      .select({ id: membro.id })
      .from(membro)
      .where(eq(membro.id, membroId));
    if (!alvo) throw new RegraDeNegocio(PESSOA_SUMIU);
    const daPessoa = () =>
      tx
        .select()
        .from(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, membroId));
    let atuais = await daPessoa();
    // Quem não aparece na lista dessa pessoa também não mexe nela.
    if (
      membroId !== ator.membroId &&
      !vejoTodaAEquipe(ator) &&
      !atuais.some((a) => vejoCargoEm(ator, a))
    ) {
      throw new RegraDeNegocio(PESSOA_SUMIU);
    }

    let { entram, saem }: MudancaDeCargos = Array.isArray(mudanca)
      ? { entram: [], saem: [] }
      : mudanca;
    if (Array.isArray(mudanca)) {
      const naEmpresa = atuais
        .filter((a) => !a.unidadeId)
        .map((a) => a.cargoId);
      entram = [...new Set(mudanca)]
        .filter((id) => !naEmpresa.includes(id))
        .map((cargoId) => ({ cargoId }));
      saem = naEmpresa
        .filter((id) => !mudanca.includes(id))
        .map((cargoId) => ({ cargoId }));
    }

    /** O lugar lido do banco e as duas travas, para dar e para tirar. */
    const conferido = async (item: CargoNoLugar, arquivado: boolean) => {
      const onde = await resolverLugar(tx, ator, item, { arquivado });
      exigir(ator, "empresa.atribuir", onde);
      const c = await cargoQuePossoDar(tx, ator, souMaster, item.cargoId, onde);
      const cargoId = item.cargoId.toLowerCase();
      return { cargoId, master: c.master, onde };
    };
    const tirar = async (linhas: typeof atuais) => {
      if (linhas.length === 0) return;
      await tx.delete(atribuicaoCargo).where(
        inArray(
          atribuicaoCargo.id,
          linhas.map((l) => l.id),
        ),
      );
      for (const l of linhas) await registrar("cargo.retirado", l.cargoId, l);
      atuais = atuais.filter((a) => !linhas.includes(a));
    };
    const registrar = (
      acao: "cargo.atribuido" | "cargo.retirado",
      cargoId: string,
      onde: Lugar,
    ) =>
      registrarAuditoria(tx, {
        organizacaoId,
        atorUsuarioId: ator.usuarioId,
        acao,
        alvoTipo: "membro",
        alvoId: membroId,
        dados: { cargoId, ...lugarNaAuditoria(onde) },
        ip,
      });

    // Tudo conferido antes de gravar qualquer coisa.
    const tirados: Awaited<ReturnType<typeof conferido>>[] = [];
    for (const item of saem) tirados.push(await conferido(item, true));
    const dados: typeof tirados = [];
    for (const item of entram) dados.push(await conferido(item, false));
    // O maior primeiro, para o menor do mesmo pedido ser recusado.
    const porTamanho = ({ onde }: (typeof tirados)[number]) =>
      onde.edificacaoId ? 2 : onde.unidadeId ? 1 : 0;
    dados.sort((a, b) => porTamanho(a) - porTamanho(b));

    // Primeiro o que sai: mover um cargo é tirar de um lugar e dar em outro.
    for (const { cargoId, master, onde } of tirados) {
      const linhas = atuais.filter(
        (a) => a.cargoId === cargoId && mesmoLugar(a, onde),
      );
      // Outra pessoa já tirou: não há o que fazer.
      if (linhas.length === 0) continue;
      if (master) await exigirOutroMasterComEmail(tx, membroId);
      await tirar(linhas);
    }
    for (const { cargoId, onde } of dados) {
      const doCargo = atuais.filter((a) => a.cargoId === cargoId);
      if (doCargo.some((a) => mesmoLugar(a, onde))) continue;
      const maior = doCargo.find((a) => contem(a, onde));
      if (maior) {
        throw new RegraDeNegocio(
          maior.unidadeId ? JA_TEM.unidade : JA_TEM.empresa,
          "cargos",
        );
      }
      // Dado num lugar maior, os de dentro deixam de fazer sentido.
      await tirar(doCargo.filter((a) => contem(onde, a)));
      const [nova] = await tx
        .insert(atribuicaoCargo)
        .values({
          organizacaoId,
          membroId,
          cargoId,
          unidadeId: onde.unidadeId,
          edificacaoId: onde.edificacaoId,
        })
        .returning();
      atuais.push(nova);
      await registrar("cargo.atribuido", cargoId, onde);
    }
    if (atuais.length === 0) throw semNenhum;
  });
}

const mesmoLugar = (a: Lugar, b: Lugar) =>
  a.unidadeId === b.unidadeId && a.edificacaoId === b.edificacaoId;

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
    // Não há exceção para a conta da plataforma: ela não pode ter vínculo
    // (migração 0033) e, se um sobrou de antes, o Master a suspende como a
    // qualquer pessoa. Uma recusa só para ela contaria à empresa quem ela é.
    // Lida de novo, já com a conta travada: o primeiro acesso pode ter
    // acontecido entre a primeira leitura e a trava.
    const [{ situacao }] = await tx
      .select({ situacao: membro.situacao })
      .from(membro)
      .where(eq(membro.id, membroId));
    if (situacao === "suspenso") {
      throw new RegraDeNegocio("Esta pessoa já está suspensa.");
    }
    // Só Master mexe em Master, mas quem age pode ser um Master de CPF.
    if (await temMaster(tx, membroId)) {
      await exigirOutroMasterComEmail(tx, membroId);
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
      // A conta da plataforma não volta a ter acesso a empresa. A mesma frase
      // de quem está em outra empresa: não diz o motivo.
      conta.superAdmin ||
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
  dados: { cargoId?: string | null; linhas: Linha[] } & LugarPedido,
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
    async (tx, souMaster, atual) => {
      const onde = await resolverLugar(tx, atual, dados);
      await cargoQuePossoDar(tx, atual, souMaster, cargoId, onde);
    },
  );
  const lugar = {
    unidadeId: dados.unidadeId,
    edificacaoId: dados.edificacaoId,
  };

  const vistas = new Set<string>();
  // Esgotada a cota de recusas, as outras linhas de CPF nem tentam.
  let cpfPausado = false;
  // Fila cheia: esperar o prazo em cada linha prenderia o pedido por minutos.
  let ocupada = false;
  const resultados: ResultadoDaLinha[] = [];
  for (const [linha, pessoa] of dados.linhas.entries()) {
    const falha = (erro: string) => resultados.push({ linha, ok: false, erro });
    const email = String(pessoa.email ?? "")
      .trim()
      .toLowerCase();
    const cpf = limparCpf(String(pessoa.cpf ?? ""));
    const chave = email || cpf;
    if (ocupada) falha(EMPRESA_OCUPADA);
    else if (!chave) falha("Falta o CPF ou o e-mail.");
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
          await convidar(ator, { nome, email, cargoId, ...lugar }, ip);
          resultados.push({ linha, ok: true });
        } else {
          const criado = await criarAcessoPorCpf(
            ator,
            { nome, cpf, cargoId, ...lugar },
            ip,
          );
          resultados.push({ linha, ok: true, senha: criado.senha });
        }
      } catch (erro) {
        // Lançar aqui perderia as senhas das linhas já gravadas.
        if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
          cpfPausado ||= erro.message === CPF_PAUSADO;
          ocupada ||= erro.message === EMPRESA_OCUPADA;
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
