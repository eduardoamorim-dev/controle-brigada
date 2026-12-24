import "server-only";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Acao } from "@/modulos/auditoria/catalogo";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { JaGravado, lerChave } from "@/modulos/equipamentos/comum";
import {
  ehData,
  hojeEmBrasilia,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import { naFila } from "@/modulos/organizacoes/equipe";
import {
  type Lugar,
  lugarNaAuditoria,
} from "@/modulos/organizacoes/lugar-do-cargo";
import { AcessoNegado, type Ator, exigir } from "@/modulos/organizacoes/pode";
import { esquemaDoNome, RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { cuidaEm, leEm, pessoasDaEmpresa } from "./comum";
import {
  ANOS_PARA_TRAS,
  PARTICIPANTES_POR_TREINAMENTO,
  type Presenca,
  TIPOS_NO_TOTAL,
  TIPOS_POR_EMPRESA,
  TREINAMENTOS_POR_EMPRESA,
  TREINAMENTOS_POR_PESSOA_POR_DIA,
} from "./regras";
import { participacao, tipoDeTreinamento, treinamento } from "./schema";

// Tudo o que grava. O que vem do navegador é conferido aqui, campo a campo.

const SUMIU = "Treinamento não encontrado.";
const MUDOU = "Alguém mudou isto antes de você. Recarregue a página.";
const CANCELADO = "Este treinamento foi cancelado.";
const naoAberto = (situacao: string) =>
  new RegraDeNegocio(
    situacao === "cancelado" ? CANCELADO : "Este treinamento já foi fechado.",
  );
const FORA_DA_LISTA = "Esta pessoa não está na lista do treinamento.";

export type DadosDoTipo = {
  nome: string;
  /** Null: sem validade. */
  validadeMeses: number | null;
};

export type DadosDoTreinamento = {
  tipoId: string;
  data: string;
  cargaHoraria: number;
  /** Um dos dois: alguém da empresa ou o nome de quem é de fora. */
  instrutorId?: string | null;
  instrutorNome?: string | null;
  /** Sem nenhum dos dois, é da empresa inteira. */
  unidadeId?: string | null;
  edificacaoId?: string | null;
};

const inteiro = (v: unknown, de: number, ate: number) =>
  Number.isInteger(v) && (v as number) >= de && (v as number) <= ate;

function lerIds(valor: unknown): string[] {
  if (!Array.isArray(valor) || !valor.every(ehId)) {
    throw new RegraDeNegocio("Recarregue a página e tente de novo.");
  }
  const ids = [...new Set(valor.map((v: string) => v.toLowerCase()))];
  if (ids.length > PARTICIPANTES_POR_TREINAMENTO) {
    throw new RegraDeNegocio(
      `São no máximo ${PARTICIPANTES_POR_TREINAMENTO} pessoas.`,
      "participantes",
    );
  }
  return ids;
}

const registrar = (
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  alvoId: string,
  dados: Record<string, unknown>,
) =>
  registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: acao.startsWith("treinamento.tipo") ? "tipo" : "treinamento",
    alvoId,
    dados,
    ip,
  });

// ---- Tipos ----

function lerTipo(dados: DadosDoTipo) {
  const nome = esquemaDoNome.safeParse(dados?.nome);
  if (!nome.success) throw new RegraDeNegocio("Escreva o nome.", "nome");
  const validade = dados.validadeMeses;
  if (validade !== null && !inteiro(validade, 1, 120)) {
    throw new RegraDeNegocio(
      "A validade vai de 1 a 120 meses, ou fica sem.",
      "validadeMeses",
    );
  }
  return { nome: nome.data, validadeMeses: validade };
}

/** Os tipos são da empresa: só quem cuida dos treinamentos dela inteira. */
function mexerNosTipos<T>(ator: Ator, operacao: (tx: Transacao) => Promise<T>) {
  // Na fila da empresa, como as outras gravações: quem perdeu o cargo ou foi
  // suspenso enquanto esperava não grava.
  return naFila(ator, async (tx, atual) => {
    exigir(atual, "brigada.treinamentos", {});
    return operacao(tx);
  });
}

async function nomeLivre(tx: Transacao, nome: string, menos?: string) {
  const usados = await tx
    .select({ id: tipoDeTreinamento.id, nome: tipoDeTreinamento.nome })
    .from(tipoDeTreinamento)
    .where(isNull(tipoDeTreinamento.arquivadoEm));
  const chave = (v: string) => v.toLocaleLowerCase("pt-BR");
  if (usados.some((t) => t.id !== menos && chave(t.nome) === chave(nome))) {
    throw new RegraDeNegocio("Já existe um tipo com este nome.", "nome");
  }
}

/** O teto é dos ativos: vale ao criar e ao reativar. */
async function cabeMaisUm(tx: Transacao) {
  const ativos = await tx.$count(
    tipoDeTreinamento,
    isNull(tipoDeTreinamento.arquivadoEm),
  );
  if (ativos >= TIPOS_POR_EMPRESA) {
    throw new RegraDeNegocio(
      `São no máximo ${TIPOS_POR_EMPRESA} tipos ativos. Arquive um antes.`,
    );
  }
}

export async function criarTipo(ator: Ator, dados: DadosDoTipo, ip: string) {
  return mexerNosTipos(ator, async (tx) => {
    const lido = lerTipo(dados);
    await nomeLivre(tx, lido.nome);
    // Antes do teto de ativos: para este, arquivar não resolve.
    if ((await tx.$count(tipoDeTreinamento)) >= TIPOS_NO_TOTAL) {
      throw new RegraDeNegocio(
        `A empresa já tem ${TIPOS_NO_TOTAL} tipos, contando os arquivados. Reative um arquivado em vez de criar outro.`,
      );
    }
    await cabeMaisUm(tx);
    const [{ id }] = await tx
      .insert(tipoDeTreinamento)
      .values({ organizacaoId: ator.organizacaoId, ...lido })
      .returning({ id: tipoDeTreinamento.id });
    await registrar(tx, ator, ip, "treinamento.tipo_criado", id, lido);
    return { id };
  });
}

export async function editarTipo(
  ator: Ator,
  dados: DadosDoTipo & { id: string; versao: number; arquivado?: boolean },
  ip: string,
) {
  return mexerNosTipos(ator, async (tx) => {
    const lido = lerTipo(dados);
    const [antes] = ehId(dados.id)
      ? await tx
          .select()
          .from(tipoDeTreinamento)
          .where(eq(tipoDeTreinamento.id, dados.id))
      : [];
    if (!antes) throw new RegraDeNegocio("Este tipo não existe.");
    if (antes.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    if (![undefined, true, false].includes(dados.arquivado)) {
      throw new RegraDeNegocio("Recarregue a página e tente de novo.");
    }
    const arquivar = dados.arquivado ?? antes.arquivadoEm !== null;
    if (!arquivar) {
      await nomeLivre(tx, lido.nome, antes.id);
      if (antes.arquivadoEm) await cabeMaisUm(tx);
    }
    await tx
      .update(tipoDeTreinamento)
      .set({
        ...lido,
        arquivadoEm: arquivar ? (antes.arquivadoEm ?? new Date()) : null,
        versao: antes.versao + 1,
      })
      .where(eq(tipoDeTreinamento.id, antes.id));
    await registrar(tx, ator, ip, "treinamento.tipo_editado", antes.id, {
      ...lido,
      arquivado: arquivar,
    });
  });
}

// ---- Treinamentos ----

/** O lugar pedido, com a unidade lida do banco quando é um prédio. */
async function resolverLugar(
  tx: Transacao,
  dados: DadosDoTreinamento,
  antes?: Lugar,
): Promise<Lugar> {
  // Continuar onde já estava vale, mesmo com o lugar arquivado depois.
  const mesmo = (l: Lugar) =>
    l.unidadeId === antes?.unidadeId && l.edificacaoId === antes?.edificacaoId;
  const recusa = () =>
    new RegraDeNegocio("Este lugar não existe.", "edificacaoId");
  const { unidadeId, edificacaoId } = dados;
  if (edificacaoId) {
    const [p] = ehId(edificacaoId)
      ? await tx
          .select()
          .from(edificacao)
          .where(eq(edificacao.id, edificacaoId))
      : [];
    if (!p) throw recusa();
    const lugar = { unidadeId: p.unidadeId, edificacaoId: p.id };
    // Prédio aberto em unidade arquivada também não é lugar novo.
    const [dela] = await tx
      .select({ arquivadoEm: unidade.arquivadoEm })
      .from(unidade)
      .where(eq(unidade.id, p.unidadeId));
    if ((p.arquivadoEm || dela?.arquivadoEm) && !mesmo(lugar)) throw recusa();
    return lugar;
  }
  if (!unidadeId) return { unidadeId: null, edificacaoId: null };
  const [u] = ehId(unidadeId)
    ? await tx.select().from(unidade).where(eq(unidade.id, unidadeId))
    : [];
  if (!u) throw recusa();
  const lugar = { unidadeId: u.id, edificacaoId: null };
  if (u.arquivadoEm && !mesmo(lugar)) throw recusa();
  return lugar;
}

async function lerCampos(
  tx: Transacao,
  ator: Ator,
  dados: DadosDoTreinamento,
  antes?: typeof treinamento.$inferSelect,
) {
  if (typeof dados.data !== "string" || !ehData(dados.data)) {
    throw new RegraDeNegocio("Data inválida.", "data");
  }
  // A que a turma já tinha continua valendo, mesmo que o tempo a tenha
  // passado do piso. PROVISÓRIO.
  if (
    dados.data !== antes?.data &&
    dados.data < somarMeses(hojeEmBrasilia(), -12 * ANOS_PARA_TRAS)
  ) {
    throw new RegraDeNegocio(
      `A data vai até ${ANOS_PARA_TRAS} anos para trás.`,
      "data",
    );
  }
  if (!inteiro(dados.cargaHoraria, 1, 999)) {
    throw new RegraDeNegocio(
      "Escreva a carga horária em horas.",
      "cargaHoraria",
    );
  }
  const [tipo] = ehId(dados.tipoId)
    ? await tx
        .select()
        .from(tipoDeTreinamento)
        .where(eq(tipoDeTreinamento.id, dados.tipoId))
    : [];
  const mesmoTipo = tipo && tipo.id === antes?.tipoId;
  if (!tipo || (tipo.arquivadoEm && !mesmoTipo)) {
    throw new RegraDeNegocio("Escolha o tipo.", "tipoId");
  }

  const instrutorId = dados.instrutorId || null;
  let instrutorNome: string | null = null;
  if (instrutorId) {
    // Quem já era o instrutor continua, mesmo que já não se veja.
    if (instrutorId !== antes?.instrutorId) {
      const p = (await pessoasDaEmpresa(tx, ator)).get(instrutorId);
      if (!p?.vejo || p.suspensa) {
        throw new RegraDeNegocio("Escolha o instrutor.", "instrutorId");
      }
    }
  } else {
    const nome = esquemaDoNome.safeParse(dados.instrutorNome);
    if (!nome.success) {
      throw new RegraDeNegocio("Diga quem é o instrutor.", "instrutorNome");
    }
    instrutorNome = nome.data;
  }

  return {
    nomeDoTipo: tipo.nome,
    valores: {
      tipoId: tipo.id,
      data: dados.data,
      cargaHoraria: dados.cargaHoraria,
      instrutorId,
      instrutorNome,
      validadeMeses: mesmoTipo ? antes.validadeMeses : tipo.validadeMeses,
    },
  };
}

/** Só entra na lista quem a pessoa vê, e quem não está suspenso. */
async function conferirPessoas(tx: Transacao, ator: Ator, ids: string[]) {
  const pessoas = await pessoasDaEmpresa(tx, ator);
  if (ids.some((id) => !pessoas.get(id)?.vejo || pessoas.get(id)?.suspensa)) {
    throw new RegraDeNegocio(
      "Uma das pessoas não pode entrar na lista. Recarregue a página.",
      "participantes",
    );
  }
}

export async function criarTreinamento(
  ator: Ator,
  dados: DadosDoTreinamento & { chave: string; participantes: string[] },
  ip: string,
) {
  const chave = lerChave(dados.chave);
  const ids = lerIds(dados.participantes);
  return naFila(ator, async (tx, ator) => {
    // A chave primeiro: o reenvio de uma turma já criada vale mesmo que o lugar
    // dela tenha sido arquivado depois (a resposta do primeiro se perdeu).
    const [ja] = await tx
      .select({
        id: treinamento.id,
        envio: treinamento.envio,
        unidadeId: treinamento.unidadeId,
        edificacaoId: treinamento.edificacaoId,
      })
      .from(treinamento)
      .where(eq(treinamento.chave, chave));
    const lugar = await resolverLugar(tx, dados, ja);
    if (!cuidaEm(ator, lugar)) {
      throw new AcessoNegado("brigada.treinamentos");
    }
    const envio = resumoDe("treinamentos:resumo-do-envio", [
      dados.tipoId,
      dados.data,
      dados.cargaHoraria,
      dados.instrutorId || null,
      dados.instrutorNome || null,
      lugar.unidadeId,
      lugar.edificacaoId,
      [...ids].sort(),
    ]);
    // Antes de conferir as pessoas: o que já valeu não se julga de novo.
    if (ja) {
      if (ja.envio !== envio) throw new JaGravado();
      return { id: ja.id };
    }
    // Na fila da empresa: a contagem não corre com outra criação.
    if ((await tx.$count(treinamento)) >= TREINAMENTOS_POR_EMPRESA) {
      throw new RegraDeNegocio(
        `A empresa chegou a ${TREINAMENTOS_POR_EMPRESA.toLocaleString("pt-BR")} treinamentos, contando os cancelados. Edite uma turma aberta em vez de criar outra.`,
      );
    }
    // Pela auditoria: a turma não guarda o autor, e o índice por autor lê só as
    // linhas de hoje desta pessoa.
    const deHoje = await tx.$count(
      auditoria,
      and(
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        // Desde a meia-noite de Brasília.
        sql`${auditoria.criadoEm} >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`,
        eq(auditoria.acao, "treinamento.criado"),
      ),
    );
    if (deHoje >= TREINAMENTOS_POR_PESSOA_POR_DIA) {
      throw new RegraDeNegocio(
        `Você já criou ${TREINAMENTOS_POR_PESSOA_POR_DIA} turmas hoje. O limite é por dia: crie as próximas amanhã.`,
      );
    }
    const { valores, nomeDoTipo } = await lerCampos(tx, ator, dados);
    await conferirPessoas(tx, ator, ids);
    const [{ id }] = await tx
      .insert(treinamento)
      .values({
        organizacaoId: ator.organizacaoId,
        chave,
        envio,
        ...lugar,
        ...valores,
      })
      .returning({ id: treinamento.id });
    if (ids.length > 0) {
      await tx.insert(participacao).values(
        ids.map((membroId) => ({
          organizacaoId: ator.organizacaoId,
          treinamentoId: id,
          membroId,
        })),
      );
    }
    await registrar(tx, ator, ip, "treinamento.criado", id, {
      nome: nomeDoTipo,
      data: valores.data,
      ...lugarNaAuditoria(lugar),
      quantidade: ids.length,
      participantes: ids,
    });
    return { id };
  });
}

/**
 * Trava o treinamento e entrega o que a pessoa pode sobre ele. Quem não o
 * enxerga recebe o mesmo "não encontrado" de um id que não existe.
 */
function sobre<T>(
  ator: Ator,
  id: unknown,
  operacao: (
    tx: Transacao,
    t: typeof treinamento.$inferSelect & { nome: string },
    eu: { cuido: boolean; instrutor: boolean; participo: boolean },
    ator: Ator,
  ) => Promise<T>,
): Promise<T> {
  // O `ator` que a operação recebe é o relido já na fila: é com ele que se
  // decide, e não com o que veio de fora.
  return naFila(ator, async (tx, ator) => {
    const [t] = ehId(id)
      ? await tx
          .select()
          .from(treinamento)
          .where(eq(treinamento.id, id))
          .for("update")
      : [];
    if (!t) throw new RegraDeNegocio(SUMIU);
    const [minha] = await tx
      .select({ membroId: participacao.membroId })
      .from(participacao)
      .where(
        and(
          eq(participacao.treinamentoId, t.id),
          eq(participacao.membroId, ator.membroId),
        ),
      );
    const eu = {
      cuido: cuidaEm(ator, t),
      instrutor: t.instrutorId === ator.membroId,
      participo: Boolean(minha),
    };
    if (!eu.cuido && !eu.instrutor && !eu.participo && !leEm(ator, t)) {
      throw new RegraDeNegocio(SUMIU);
    }
    const [{ nome }] = await tx
      .select({ nome: tipoDeTreinamento.nome })
      .from(tipoDeTreinamento)
      .where(eq(tipoDeTreinamento.id, t.tipoId));
    return operacao(tx, { ...t, nome }, eu, ator);
  });
}

const exigirCuidar = (eu: { cuido: boolean }) => {
  if (!eu.cuido) throw new AcessoNegado("brigada.treinamentos");
};

const dadosDe = (t: Lugar & { nome: string; data: string }) => ({
  nome: t.nome,
  data: t.data,
  ...lugarNaAuditoria(t),
});

export async function editarTreinamento(
  ator: Ator,
  dados: DadosDoTreinamento & { id: string; versao: number },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    exigirCuidar(eu);
    if (t.situacao !== "aberto") throw naoAberto(t.situacao);
    if (t.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    const lugar = await resolverLugar(tx, dados, t);
    // Levar para outro lugar pede cuidar dos dois.
    if (!cuidaEm(ator, lugar)) {
      throw new AcessoNegado("brigada.treinamentos");
    }
    const { valores, nomeDoTipo } = await lerCampos(tx, ator, dados, t);
    // Senão a presença iria junto para o futuro e, fechado no dia, daria
    // certificado sem ninguém confirmar de novo.
    if (valores.data > hojeEmBrasilia()) {
      const marcadas = await tx.$count(
        participacao,
        and(
          eq(participacao.treinamentoId, t.id),
          isNotNull(participacao.presenca),
        ),
      );
      if (marcadas > 0) {
        throw new RegraDeNegocio(
          "Há presença marcada. Limpe as presenças antes de passar para uma data futura.",
          "data",
        );
      }
    }
    await tx
      .update(treinamento)
      .set({ ...lugar, ...valores, versao: t.versao + 1 })
      .where(eq(treinamento.id, t.id));
    await registrar(tx, ator, ip, "treinamento.editado", t.id, {
      ...dadosDe({ ...lugar, nome: nomeDoTipo, data: valores.data }),
    });
  });
}

/** Entram e saem pessoas. Depois de fechado, é correção de quem cuida. */
export async function mudarParticipantes(
  ator: Ator,
  dados: { id: string; entram: string[]; saem: string[] },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    exigirCuidar(eu);
    if (t.situacao === "cancelado") throw new RegraDeNegocio(CANCELADO);
    const pedidos = lerIds(dados.entram);
    const saem = lerIds(dados.saem);
    const atuais = new Set(
      (
        await tx
          .select({ membroId: participacao.membroId })
          .from(participacao)
          .where(eq(participacao.treinamentoId, t.id))
      ).map((p) => p.membroId),
    );
    const entram = pedidos.filter((id) => !atuais.has(id));
    const fora = saem.filter((id) => atuais.has(id));
    await conferirPessoas(tx, ator, entram);
    if (
      atuais.size - fora.length + entram.length >
      PARTICIPANTES_POR_TREINAMENTO
    ) {
      throw new RegraDeNegocio(
        `São no máximo ${PARTICIPANTES_POR_TREINAMENTO} pessoas.`,
        "participantes",
      );
    }
    if (entram.length === 0 && fora.length === 0) return;
    if (fora.length > 0) {
      await tx
        .delete(participacao)
        .where(
          and(
            eq(participacao.treinamentoId, t.id),
            inArray(participacao.membroId, fora),
          ),
        );
    }
    if (entram.length > 0) {
      await tx.insert(participacao).values(
        entram.map((membroId) => ({
          organizacaoId: ator.organizacaoId,
          treinamentoId: t.id,
          membroId,
        })),
      );
    }
    await registrar(tx, ator, ip, "treinamento.participantes", t.id, {
      ...dadosDe(t),
      entraram: entram,
      sairam: fora,
      quantidade: entram.length + fora.length,
    });
  });
}

const podeTerAcontecido = (data: string) => {
  if (data > hojeEmBrasilia()) {
    throw new RegraDeNegocio("O treinamento ainda não aconteceu.");
  }
};

/**
 * Quem cuida marca e corrige, aberto ou fechado. O instrutor, só enquanto
 * está aberto.
 */
export async function marcarPresenca(
  ator: Ator,
  dados: { id: string; membroIds: string[]; presenca: Presenca | null },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    if (t.situacao === "cancelado") throw new RegraDeNegocio(CANCELADO);
    if (!eu.cuido && !(eu.instrutor && t.situacao === "aberto")) {
      throw new AcessoNegado("brigada.treinamentos");
    }
    const { presenca } = dados;
    if (![null, "presente", "ausente"].includes(presenca)) {
      throw new RegraDeNegocio("Recarregue a página e tente de novo.");
    }
    podeTerAcontecido(t.data);
    const ids = lerIds(dados.membroIds);
    if (ids.length === 0) return;
    const marcadas = await tx
      .update(participacao)
      .set({ presenca, marcadaPor: ator.usuarioId, marcadaEm: new Date() })
      .where(
        and(
          eq(participacao.treinamentoId, t.id),
          inArray(participacao.membroId, ids),
        ),
      )
      .returning({ membroId: participacao.membroId });
    if (marcadas.length !== ids.length) {
      throw new RegraDeNegocio(FORA_DA_LISTA);
    }
    const acao =
      t.situacao === "fechado"
        ? "treinamento.presenca_corrigida"
        : "treinamento.presenca";
    await registrar(tx, ator, ip, acao, t.id, {
      ...dadosDe(t),
      presenca,
      pessoas: ids,
      quantidade: ids.length,
    });
  });
}

/**
 * A própria pessoa confirma a própria presença, sem permissão nenhuma: o
 * membro vem só da sessão. Vale enquanto aberto, e não desfaz o "ausente" de
 * quem conduz.
 */
export async function confirmarPresenca(
  ator: Ator,
  dados: { id: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    if (!eu.participo) throw new RegraDeNegocio(FORA_DA_LISTA);
    if (t.situacao !== "aberto") throw naoAberto(t.situacao);
    podeTerAcontecido(t.data);
    const minha = and(
      eq(participacao.treinamentoId, t.id),
      eq(participacao.membroId, ator.membroId),
    );
    const [antes] = await tx
      .select({ presenca: participacao.presenca })
      .from(participacao)
      .where(minha);
    if (antes.presenca === "presente") return;
    if (antes.presenca === "ausente") {
      throw new RegraDeNegocio(
        "Sua falta já foi marcada. Fale com quem conduz o treinamento.",
      );
    }
    await tx
      .update(participacao)
      .set({
        presenca: "presente",
        marcadaPor: ator.usuarioId,
        marcadaEm: new Date(),
      })
      .where(minha);
    await registrar(tx, ator, ip, "treinamento.presenca_confirmada", t.id, {
      ...dadosDe(t),
    });
  });
}

export async function fecharTreinamento(
  ator: Ator,
  dados: { id: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    exigirCuidar(eu);
    if (t.situacao !== "aberto") throw naoAberto(t.situacao);
    podeTerAcontecido(t.data);
    await tx
      .update(treinamento)
      .set({ situacao: "fechado", versao: t.versao + 1 })
      .where(eq(treinamento.id, t.id));
    const presentes = await tx.$count(
      participacao,
      and(
        eq(participacao.treinamentoId, t.id),
        eq(participacao.presenca, "presente"),
      ),
    );
    await registrar(tx, ator, ip, "treinamento.fechado", t.id, {
      ...dadosDe(t),
      quantidade: presentes,
    });
  });
}

/** Cancelado não dá validade a ninguém. Não se desfaz. */
export async function cancelarTreinamento(
  ator: Ator,
  dados: { id: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, t, eu, ator) => {
    exigirCuidar(eu);
    if (t.situacao === "cancelado") return;
    await tx
      .update(treinamento)
      .set({ situacao: "cancelado", versao: t.versao + 1 })
      .where(eq(treinamento.id, t.id));
    await registrar(tx, ator, ip, "treinamento.cancelado", t.id, dadosDe(t));
  });
}
