import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { comContexto, db, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { user } from "@/modulos/identidade/schema";
import { travarConta } from "@/modulos/identidade/trava-da-conta";
import { TIPOS_INICIAIS } from "@/modulos/treinamentos/regras";
import { tipoDeTreinamento } from "@/modulos/treinamentos/schema";
import {
  CARGOS_DE_FABRICA,
  ehPermissao,
  type Permissao,
  TODAS_AS_PERMISSOES,
} from "./permissoes";
import {
  type AlcanceDaEdificacao,
  type Ator,
  type Concessao,
  exigir,
} from "./pode";
import { RegraDeNegocio, SO_COM_EMAIL } from "./regra";
import {
  atribuicaoCargo,
  cargo,
  cargoPermissao,
  edificacao,
  membro,
  organizacao,
  permissaoAvulsa,
  unidade,
} from "./schema";
import { versaoDoCargo } from "./versao-do-cargo";

export const NOME_DO_CARGO_MASTER = "Master";

/**
 * Cria a empresa de quem acabou de se cadastrar: a organização, a primeira
 * unidade, os cargos de fábrica, e a própria pessoa como master.
 * Tudo em uma transação: ou a empresa nasce inteira, ou não nasce.
 *
 * Devolve null se a pessoa já está em uma empresa, ou se a conta é a da
 * plataforma. Recusa (RegraDeNegocio)
 * conta de CPF: empresa só se cria com conta de e-mail (ADR-010).
 */
export async function criarOrganizacao(dados: {
  usuarioId: string;
  nomeDaEmpresa: string;
  nomeDaUnidade: string;
  ip: string;
}): Promise<{ organizacaoId: string } | null> {
  const organizacaoId = randomUUID();

  return comContexto({ usuarioId: dados.usuarioId }, async (tx) => {
    // Dois envios ao mesmo tempo fazem fila aqui, um por usuário. A trava
    // cai sozinha no fim da transação.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`criar-empresa:${dados.usuarioId}`}, 0))`,
    );
    // Reativar em outra empresa também mexe nos vínculos desta pessoa: as duas
    // coisas fazem fila na conta, senão ela terminaria ativa em duas.
    const conta = await travarConta(tx, dados.usuarioId);
    if (conta?.tipoConta === "cpf") throw new RegraDeNegocio(SO_COM_EMAIL);
    // A conta da plataforma não entra em empresa nenhuma. Responde como quem
    // já tem empresa: nada é criado, e a resposta não diz por quê. Lida do
    // banco, com a conta travada, e não da sessão.
    if (conta?.superAdmin) return null;
    // Antes de escolher a empresa: é o único momento em que o banco mostra
    // os vínculos da própria pessoa.
    const [vinculo] = await tx
      .select({ id: membro.id })
      .from(membro)
      .where(
        and(
          eq(membro.usuarioId, dados.usuarioId),
          eq(membro.situacao, "ativo"),
        ),
      )
      .limit(1);
    if (vinculo) return null;

    await tx.execute(
      sql`select set_config('app.organizacao_id', ${organizacaoId}, true)`,
    );
    await tx
      .insert(organizacao)
      .values({ id: organizacaoId, nome: dados.nomeDaEmpresa });
    await tx
      .insert(unidade)
      .values({ organizacaoId, nome: dados.nomeDaUnidade });

    await tx
      .insert(tipoDeTreinamento)
      .values(TIPOS_INICIAIS.map((nome) => ({ organizacaoId, nome })));

    const [master] = await tx
      .insert(cargo)
      .values({
        organizacaoId,
        nome: NOME_DO_CARGO_MASTER,
        descricao: "Quem criou a conta da empresa. Tem todas as permissões.",
        deFabrica: true,
        master: true,
      })
      .returning({ id: cargo.id });

    for (const modelo of CARGOS_DE_FABRICA) {
      const [criado] = await tx
        .insert(cargo)
        .values({
          organizacaoId,
          nome: modelo.nome,
          descricao: modelo.descricao,
          deFabrica: true,
        })
        .returning({ id: cargo.id });

      await tx.insert(cargoPermissao).values(
        modelo.permissoes.map((permissao) => ({
          organizacaoId,
          cargoId: criado.id,
          permissao,
        })),
      );
    }

    const [novoMembro] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: dados.usuarioId })
      .returning({ id: membro.id });

    // Master vale na empresa inteira: sem unidade e sem edificação.
    await tx
      .insert(atribuicaoCargo)
      .values({ organizacaoId, membroId: novoMembro.id, cargoId: master.id });

    await registrarAuditoria(tx, {
      organizacaoId,
      atorUsuarioId: dados.usuarioId,
      acao: "empresa.criada",
      alvoTipo: "organizacao",
      alvoId: organizacaoId,
      dados: { nome: dados.nomeDaEmpresa, unidade: dados.nomeDaUnidade },
      ip: dados.ip,
    });

    return { organizacaoId };
  });
}

/**
 * O mesmo par de `alcanceDaEdificacao`, para quem acabou de ler a edificação do
 * banco: evita uma consulta por prédio em listas. Recebe a linha inteira, que só
 * uma leitura produz; id vindo do navegador continua pela função de baixo.
 */
export function alcanceDaLinha(
  linha: typeof edificacao.$inferSelect,
): AlcanceDaEdificacao {
  return {
    unidadeId: linha.unidadeId,
    edificacaoId: linha.id,
  } as AlcanceDaEdificacao;
}

/**
 * O alcance de uma edificação, com a unidade lida do banco. É o caminho para o
 * id que vem do navegador: dele vem só o id, e a unidade se lê aqui. Devolve
 * null se o id não é um UUID ou se não há edificação assim nesta empresa.
 */
export async function alcanceDaEdificacao(
  ator: Ator,
  edificacaoId: string,
  /** Para quem já está numa transação desta empresa. */
  executor: typeof db | Transacao = db,
): Promise<AlcanceDaEdificacao | null> {
  // Um texto qualquer faria o banco responder com erro, não com "nada".
  if (!z.guid().safeParse(edificacaoId).success) return null;

  return comContexto(
    { usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId },
    async (tx) => {
      const [linha] = await tx
        .select({ unidadeId: edificacao.unidadeId })
        .from(edificacao)
        .where(eq(edificacao.id, edificacaoId));
      if (!linha) return null;
      // Só se produz este tipo com o par lido do banco.
      return {
        unidadeId: linha.unidadeId,
        edificacaoId,
      } as AlcanceDaEdificacao;
    },
    executor,
  );
}

/**
 * O alcance de todas as edificações da empresa numa consulta só, para quem
 * precisa perguntar de muitas: uma a uma, o custo crescia com os prédios.
 */
export async function alcancesDasEdificacoes(
  ator: Ator,
  tx: Transacao,
): Promise<Map<string, AlcanceDaEdificacao>> {
  const linhas = await tx
    .select({ id: edificacao.id, unidadeId: edificacao.unidadeId })
    .from(edificacao)
    .where(eq(edificacao.organizacaoId, ator.organizacaoId));
  return new Map(
    linhas.map((l) => [
      l.id,
      { unidadeId: l.unidadeId, edificacaoId: l.id } as AlcanceDaEdificacao,
    ]),
  );
}

export type ContextoDaEmpresa = {
  ator: Ator;
  organizacao: { id: string; nome: string };
  /** Nomes dos cargos da pessoa, para mostrar na tela. */
  cargos: string[];
  /** Os mesmos com o lugar; `lugar` nulo é a empresa inteira. */
  cargosComLugar: {
    nome: string;
    lugar: string | null;
    /** Da edificação: a unidade dela. */
    unidade: string | null;
  }[];
  ehMaster: boolean;
};

/**
 * A conta da plataforma (super admin) não usa o sistema pelas telas das
 * empresas: não cria empresa, não aceita convite e não recebe contexto. A
 * página de quem está sem empresa pergunta aqui para não mostrar a ela um
 * formulário que o servidor recusa. É só conforto de tela: quem impede é
 * `criarOrganizacao`, `aceitarConvite`, `acessoAEmpresa` e o banco.
 * Lida do banco, não da sessão.
 */
export async function contaDaPlataforma(usuarioId: string): Promise<boolean> {
  const [conta] = await db
    .select({ superAdmin: user.superAdmin })
    .from(user)
    .where(eq(user.id, usuarioId));
  return Boolean(conta?.superAdmin);
}

/**
 * O que a pessoa alcança, em três respostas com NOME, para nenhum chamador
 * tratar "suspensa" como "sem empresa" sem querer: quem é de uma empresa
 * suspensa e fosse tratado como sem empresa iria para "criar empresa", que o
 * recusa e o devolve ao painel, em círculo.
 *
 * "suspensa" é a empresa parada pela plataforma (`organizacao.suspensa_desde`):
 * ninguém dela recebe o contexto. Sessões abertas não se derrubam; isto é
 * lido do banco a cada pedido.
 */
export type AcessoAEmpresa =
  | { situacao: "ativa"; contexto: ContextoDaEmpresa }
  | {
      situacao: "suspensa";
      empresa: { id: string; nome: string };
      /** O Master vê, a mais, que deve falar com o suporte. */
      ehMaster: boolean;
    }
  | { situacao: "sem_empresa" };

/**
 * Descobre em qual empresa a pessoa está e o que ela pode fazer lá.
 * Devolve null para quem ainda não pertence a nenhuma empresa.
 *
 * O alcance vem sempre daqui, calculado a partir da sessão. Nenhuma tela
 * ou ação aceita "id da empresa" vindo do navegador.
 */
export async function acessoAEmpresa(
  usuarioId: string,
): Promise<AcessoAEmpresa> {
  // Primeiro, só com a identidade da pessoa: em quais empresas ela está?
  //
  // A conta da plataforma (super admin) NUNCA recebe contexto de empresa,
  // tenha vínculo ou não. Este é o ponto único por onde toda página e toda
  // ação passam, e a marca é lida do banco aqui, não da sessão. O banco já
  // impede o vínculo (migração 0033); isto segura o que tiver sobrado de
  // antes e o que alguém fizer à mão.
  const vinculo = await comContexto({ usuarioId }, async (tx) => {
    const [linha] = await tx
      .select({
        membroId: membro.id,
        organizacaoId: organizacao.id,
        nome: organizacao.nome,
        suspensaDesde: organizacao.suspensaDesde,
      })
      .from(membro)
      .innerJoin(organizacao, eq(organizacao.id, membro.organizacaoId))
      .innerJoin(user, eq(user.id, membro.usuarioId))
      .where(
        and(
          eq(membro.usuarioId, usuarioId),
          eq(membro.situacao, "ativo"),
          eq(user.superAdmin, false),
        ),
      )
      .orderBy(membro.criadoEm)
      .limit(1);
    return linha;
  });

  if (!vinculo) return { situacao: "sem_empresa" };

  // Depois, dentro da empresa: quais cargos e permissões ela tem?
  const contexto = await comContexto(
    { usuarioId, organizacaoId: vinculo.organizacaoId },
    async (tx) => {
      const atribuicoes = await tx
        .select({
          cargoId: cargo.id,
          nome: cargo.nome,
          master: cargo.master,
          unidadeId: atribuicaoCargo.unidadeId,
          edificacaoId: atribuicaoCargo.edificacaoId,
          unidade: unidade.nome,
          edificacao: edificacao.nome,
        })
        .from(atribuicaoCargo)
        .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
        .leftJoin(unidade, eq(unidade.id, atribuicaoCargo.unidadeId))
        .leftJoin(edificacao, eq(edificacao.id, atribuicaoCargo.edificacaoId))
        .where(eq(atribuicaoCargo.membroId, vinculo.membroId));

      const concessoes = await concessoesDoMembro(tx, vinculo.membroId);

      return {
        ator: {
          usuarioId,
          organizacaoId: vinculo.organizacaoId,
          membroId: vinculo.membroId,
          concessoes,
        },
        organizacao: { id: vinculo.organizacaoId, nome: vinculo.nome },
        cargos: [...new Set(atribuicoes.map((a) => a.nome))],
        cargosComLugar: atribuicoes.map((a) => ({
          nome: a.nome,
          lugar: a.edificacao ?? a.unidade,
          unidade: a.edificacao ? a.unidade : null,
        })),
        ehMaster: atribuicoes.some(
          (a) => a.master && !a.unidadeId && !a.edificacaoId,
        ),
      };
    },
  );
  if (vinculo.suspensaDesde) {
    return {
      situacao: "suspensa",
      empresa: contexto.organizacao,
      ehMaster: contexto.ehMaster,
    };
  }
  return { situacao: "ativa", contexto };
}

/**
 * O contexto só de empresa ATIVA, ou null. SÓ PARA OS TESTES, que montam uma
 * empresa e querem o contexto dela: o resto do sistema usa `acessoAEmpresa` e
 * decide o que fazer com cada resposta (caminhos-sem-contexto.test.ts segura).
 */
export async function carregarContextoDaEmpresa(
  usuarioId: string,
): Promise<ContextoDaEmpresa | null> {
  const acesso = await acessoAEmpresa(usuarioId);
  return acesso.situacao === "ativa" ? acesso.contexto : null;
}

/** O que o membro pode agora, lido do banco. A transação já está na empresa. */
export async function concessoesDoMembro(
  tx: Transacao,
  membroId: string,
): Promise<Concessao[]> {
  return (await concessoesDosMembros(tx, membroId)).get(membroId) ?? [];
}

/** O mesmo, de um ou de todos da empresa, com três consultas no total. */
export async function concessoesDosMembros(
  tx: Transacao,
  membroId?: string,
): Promise<Map<string, Concessao[]>> {
  const atribuicoes = await tx
    .select({
      membroId: atribuicaoCargo.membroId,
      cargoId: cargo.id,
      master: cargo.master,
      unidadeId: atribuicaoCargo.unidadeId,
      edificacaoId: atribuicaoCargo.edificacaoId,
    })
    .from(atribuicaoCargo)
    .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
    .where(membroId ? eq(atribuicaoCargo.membroId, membroId) : undefined);

  const permissoesDosCargos = await tx
    .select({
      cargoId: cargoPermissao.cargoId,
      permissao: cargoPermissao.permissao,
    })
    .from(cargoPermissao);

  const avulsas = await tx
    .select({
      membroId: permissaoAvulsa.membroId,
      permissao: permissaoAvulsa.permissao,
      unidadeId: permissaoAvulsa.unidadeId,
      edificacaoId: permissaoAvulsa.edificacaoId,
    })
    .from(permissaoAvulsa)
    .where(membroId ? eq(permissaoAvulsa.membroId, membroId) : undefined);

  const porCargo = new Map<string, Permissao[]>();
  for (const { cargoId, permissao } of permissoesDosCargos) {
    // Código que saiu do catálogo é ignorado, nunca concedido.
    if (!ehPermissao(permissao)) continue;
    porCargo.set(cargoId, [...(porCargo.get(cargoId) ?? []), permissao]);
  }

  const porMembro = new Map<string, Concessao[]>();
  const somar = (id: string, concessao: Concessao) => {
    const dele = porMembro.get(id);
    if (dele) dele.push(concessao);
    else porMembro.set(id, [concessao]);
  };
  for (const a of atribuicoes) {
    const permissoes = a.master
      ? TODAS_AS_PERMISSOES
      : (porCargo.get(a.cargoId) ?? []);
    for (const permissao of permissoes) {
      somar(a.membroId, {
        permissao,
        unidadeId: a.unidadeId,
        edificacaoId: a.edificacaoId,
      });
    }
  }
  for (const a of avulsas) {
    if (!ehPermissao(a.permissao)) continue;
    somar(a.membroId, {
      permissao: a.permissao,
      unidadeId: a.unidadeId,
      edificacaoId: a.edificacaoId,
    });
  }
  return porMembro;
}

export type CargoComPermissoes = {
  id: string;
  nome: string;
  descricao: string | null;
  deFabrica: boolean;
  master: boolean;
  permissoes: Permissao[];
  pessoas: number;
  /** Devolver em editarCargo, para não gravar por cima de outra pessoa. */
  versao: string;
};

/** Os cargos da empresa, com as permissões de cada um e quantas pessoas têm. */
export async function listarCargos(ator: Ator): Promise<CargoComPermissoes[]> {
  exigir(ator, "empresa.cargos", {});
  return comContexto(
    { usuarioId: ator.usuarioId, organizacaoId: ator.organizacaoId },
    async (tx) => {
      const cargos = await tx
        .select()
        .from(cargo)
        .orderBy(cargo.criadoEm, cargo.nome);
      const permissoes = await tx.select().from(cargoPermissao);
      const atribuicoes = await tx
        .select({
          cargoId: atribuicaoCargo.cargoId,
          membroId: atribuicaoCargo.membroId,
        })
        .from(atribuicaoCargo);

      const lista = cargos.map((c) => ({
        id: c.id,
        nome: c.nome,
        descricao: c.descricao,
        deFabrica: c.deFabrica,
        master: c.master,
        permissoes: c.master
          ? TODAS_AS_PERMISSOES
          : permissoes
              .filter((p) => p.cargoId === c.id)
              .map((p) => p.permissao)
              .filter(ehPermissao),
        pessoas: new Set(
          atribuicoes.filter((a) => a.cargoId === c.id).map((a) => a.membroId),
        ).size,
      }));

      const comVersao = lista.map((c) => ({ ...c, versao: versaoDoCargo(c) }));

      // Master primeiro; depois, do cargo com mais permissões para o com menos.
      return comVersao.sort(
        (x, y) =>
          Number(y.master) - Number(x.master) ||
          y.permissoes.length - x.permissoes.length ||
          x.nome.localeCompare(y.nome, "pt-BR"),
      );
    },
  );
}
