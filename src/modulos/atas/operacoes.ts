import "server-only";
import { and, eq, gte, inArray, max, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Acao } from "@/modulos/auditoria/catalogo";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { JaGravado, lerChave } from "@/modulos/equipamentos/comum";
import {
  type Data,
  ehData,
  hojeEmBrasilia,
} from "@/modulos/equipamentos/regras";
import { temControle } from "@/modulos/identidade/caracteres";
import { user } from "@/modulos/identidade/schema";
import { naFila } from "@/modulos/organizacoes/equipe";
import {
  type Lugar,
  lugarNaAuditoria,
} from "@/modulos/organizacoes/lugar-do-cargo";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, membro, unidade } from "@/modulos/organizacoes/schema";
import { pessoasDaEmpresa } from "@/modulos/treinamentos/comum";
import { papelNaAta } from "./comum";
import {
  ATAS_POR_ANO,
  ATAS_POR_EMPRESA,
  ATAS_POR_PESSOA_POR_ANO,
  ATAS_POR_PESSOA_POR_DIA,
  cuidaDasAtas,
  DELIBERACAO_MAXIMA,
  DELIBERACOES_POR_ATA,
  EDICOES_POR_RASCUNHO,
  FOLGA_DE_QUEM_CUIDA_DE_TUDO,
  jaAconteceu,
  letrasVisiveis,
  linha,
  type MeuPapel,
  PARTICIPANTES_POR_ATA,
  paragrafos,
  RASCUNHOS_POR_EMPRESA,
  RASCUNHOS_POR_PESSOA,
  RETIFICACOES_POR_ATA,
  TEXTO_MAXIMO,
  TITULO_MAXIMO,
  temControleNoTexto,
  VERSOES_POR_PESSOA_POR_DIA,
  vejoAAta,
} from "./regras";
import {
  ata,
  ataAssinatura,
  ataDeliberacao,
  ataParticipante,
  ataVersao,
} from "./schema";

// Tudo o que grava, na fila da empresa e com o ator relido nela. O que vem do
// navegador é conferido aqui, campo a campo.

const SUMIU = "Ata não encontrada.";
const MUDOU = "Alguém mudou isto antes de você. Recarregue a página.";
const RECARREGUE = "Recarregue a página e tente de novo.";
const JA_PUBLICADA = "Esta ata já foi publicada.";
const CANCELADA = "Esta ata foi cancelada.";

type Linha = typeof ata.$inferSelect;

export type DadosDaDeliberacao = {
  /**
   * Só ao editar: a deliberação que já existia. Com ela e sem responsável, o
   * responsável fica quem era: é o caso de quem edita não ver essa pessoa.
   */
  id?: string;
  responsavelId: string | null;
  prazo: string;
  texto: string;
};

export type DadosDaAta = {
  /** O dia da reunião. */
  data: string;
  titulo: string;
  texto: string;
  /** Sem nenhum dos dois, é da empresa inteira. */
  unidadeId?: string | null;
  edificacaoId?: string | null;
  /** Ids de membro. */
  participantes: string[];
  deliberacoes: DadosDaDeliberacao[];
};

const negado = () => new AcessoNegado("brigada.atas");
const numero = (n: number) => n.toLocaleString("pt-BR");

function lerEscrito(dados: { titulo: string; texto: string }) {
  const titulo = linha(dados?.titulo);
  if (
    letrasVisiveis(titulo) < 2 ||
    titulo.length > TITULO_MAXIMO ||
    temControle(titulo)
  ) {
    throw new RegraDeNegocio("Escreva o título.", "titulo");
  }
  const texto = paragrafos(dados?.texto);
  // Quebra de linha e tabulação valem; o resto dos controles, não.
  if (!letrasVisiveis(texto) || temControleNoTexto(texto)) {
    throw new RegraDeNegocio("Escreva o texto da ata.", "texto");
  }
  if (texto.length > TEXTO_MAXIMO) {
    throw new RegraDeNegocio(
      `O texto vai até ${numero(TEXTO_MAXIMO)} letras.`,
      "texto",
    );
  }
  return { titulo, texto };
}

function lerCampos(dados: DadosDaAta) {
  if (typeof dados.data !== "string" || !ehData(dados.data)) {
    throw new RegraDeNegocio("Data inválida.", "data");
  }
  return { data: dados.data, ...lerEscrito(dados) };
}

function lerIds(valor: unknown): string[] {
  if (!Array.isArray(valor) || !valor.every(ehId)) {
    throw new RegraDeNegocio(RECARREGUE);
  }
  const ids = [...new Set(valor.map((v: string) => v.toLowerCase()))];
  if (ids.length > PARTICIPANTES_POR_ATA) {
    throw new RegraDeNegocio(
      `São no máximo ${PARTICIPANTES_POR_ATA} pessoas.`,
      "participantes",
    );
  }
  return ids;
}

function lerDeliberacoes(valor: unknown) {
  if (!Array.isArray(valor)) throw new RegraDeNegocio(RECARREGUE);
  if (valor.length > DELIBERACOES_POR_ATA) {
    throw new RegraDeNegocio(
      `São no máximo ${DELIBERACOES_POR_ATA} deliberações.`,
      "deliberacoes",
    );
  }
  return valor.map((d: Partial<DadosDaDeliberacao> | null, i) => {
    const recusa = (frase: string) =>
      new RegraDeNegocio(`Deliberação ${i + 1}: ${frase}`, "deliberacoes");
    const texto = paragrafos(d?.texto);
    if (!letrasVisiveis(texto) || temControleNoTexto(texto)) {
      throw recusa("escreva o que ficou decidido.");
    }
    if (texto.length > DELIBERACAO_MAXIMA) {
      throw recusa(`o texto vai até ${numero(DELIBERACAO_MAXIMA)} letras.`);
    }
    const escolhido = d?.responsavelId;
    const manter = !escolhido && ehId(d?.id) ? d.id.toLowerCase() : null;
    if (!manter && !ehId(escolhido)) throw recusa("escolha o responsável.");
    if (typeof d?.prazo !== "string" || !ehData(d.prazo)) {
      throw recusa("diga o prazo.");
    }
    return {
      ordem: i + 1,
      texto,
      responsavelId: ehId(escolhido) ? escolhido.toLowerCase() : null,
      /** A deliberação de onde o responsável vem, quando a tela não o disse. */
      manter,
      prazo: d.prazo,
    };
  });
}

type Lida = ReturnType<typeof lerDeliberacoes>[number];
type Deliberacao = Omit<Lida, "manter" | "responsavelId"> & {
  responsavelId: string;
};

/**
 * Põe o responsável em cada deliberação. `antes` são as que a ata já tinha:
 * sem elas (ao criar) toda deliberação precisa dizer o seu.
 */
function comResponsavel(
  lidas: Lida[],
  antes: Map<string, string | null> = new Map(),
): Deliberacao[] {
  return lidas.map(({ manter, responsavelId, ...d }) => {
    const id = responsavelId ?? antes.get(manter ?? "");
    if (!id) {
      throw new RegraDeNegocio(
        `Deliberação ${d.ordem}: escolha o responsável.`,
        "deliberacoes",
      );
    }
    return { ...d, responsavelId: id };
  });
}

/** O lugar pedido, com a unidade lida do banco quando é um prédio. */
async function resolverLugar(
  tx: Transacao,
  dados: Pick<DadosDaAta, "unidadeId" | "edificacaoId">,
  antes?: Lugar,
): Promise<Lugar> {
  const recusa = () =>
    new RegraDeNegocio("Este lugar não existe.", "edificacaoId");
  // Continuar onde já estava vale, mesmo com o lugar arquivado depois.
  const mesmo = (l: Lugar) =>
    l.unidadeId === antes?.unidadeId && l.edificacaoId === antes?.edificacaoId;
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
    if (mesmo(lugar)) return lugar;
    // O prédio aberto de uma unidade arquivada também não entra.
    const [daUnidade] = await tx
      .select({ arquivadoEm: unidade.arquivadoEm })
      .from(unidade)
      .where(eq(unidade.id, p.unidadeId));
    if (p.arquivadoEm || daUnidade?.arquivadoEm) throw recusa();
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

/**
 * Só entra quem a pessoa vê e não está suspenso. A recusa é a mesma para quem
 * é de outra empresa, quem não existe e quem ela não vê.
 */
async function conferirPessoas(
  tx: Transacao,
  ator: Ator,
  ids: string[],
  campo: "participantes" | "deliberacoes",
) {
  if (ids.length === 0) return;
  const pessoas = await pessoasDaEmpresa(tx, ator);
  if (ids.some((id) => !pessoas.get(id)?.vejo || pessoas.get(id)?.suspensa)) {
    throw new RegraDeNegocio(
      campo === "participantes"
        ? "Uma das pessoas não pode entrar na lista. Recarregue a página."
        : "Um dos responsáveis não pode ser escolhido. Recarregue a página.",
      campo,
    );
  }
}

/** O que identifica a ata na auditoria: nunca o título nem o texto. */
const dadosDe = (a: Lugar & { numero: number | null; data: string }) => ({
  ...(a.numero !== null && { numero: a.numero }),
  data: a.data,
  ...lugarNaAuditoria(a),
});

const registrar = (
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  ataId: string,
  dados: Record<string, unknown>,
) =>
  registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: "ata",
    alvoId: ataId,
    dados,
    ip,
  });

/** Os tetos de criar. Na fila da empresa: a contagem não corre com outra. */
async function conferirTetosDeCriar(tx: Transacao, ator: Ator) {
  const minha = sql`${ata.criadoPor} = ${ator.usuarioId}`;
  const noAno = sql`${ata.criadoEm} > now() - interval '12 months'`;
  const rascunho = sql`${ata.situacao} = 'rascunho'`;
  const [n] = await tx
    .select({
      total: sql<number>`count(*)::int`,
      noAno: sql<number>`count(*) filter (where ${noAno})::int`,
      rascunhos: sql<number>`count(*) filter (where ${rascunho})::int`,
      meusNoAno: sql<number>`count(*) filter (where ${minha} and ${noAno})::int`,
      meusRascunhos: sql<number>`count(*) filter (where ${minha} and ${rascunho})::int`,
    })
    .from(ata);
  // O do dia conta pela auditoria, que não se apaga: contando as atas, criar
  // e excluir um rascunho em laço não gastava vaga nenhuma e enchia o banco.
  const meusNoDia = await tx.$count(
    auditoria,
    and(
      eq(auditoria.organizacaoId, ator.organizacaoId),
      eq(auditoria.atorUsuarioId, ator.usuarioId),
      eq(auditoria.acao, "ata.criada"),
      gte(auditoria.criadoEm, sql`now() - interval '24 hours'`),
    ),
  );
  // Primeiro os da própria pessoa: são os que ela mesma resolve.
  if (n.meusRascunhos >= RASCUNHOS_POR_PESSOA) {
    throw new RegraDeNegocio(
      `Você já tem ${RASCUNHOS_POR_PESSOA} rascunhos. Publique ou exclua um.`,
    );
  }
  if (meusNoDia >= ATAS_POR_PESSOA_POR_DIA) {
    throw new RegraDeNegocio(
      `Você já criou ${ATAS_POR_PESSOA_POR_DIA} atas nas últimas 24 horas. Tente de novo amanhã.`,
    );
  }
  if (n.meusNoAno >= ATAS_POR_PESSOA_POR_ANO) {
    throw new RegraDeNegocio(
      `Você já criou ${ATAS_POR_PESSOA_POR_ANO} atas nos últimos 12 meses. Outra pessoa que cuida das atas pode criar esta.`,
    );
  }
  if (n.rascunhos >= RASCUNHOS_POR_EMPRESA) {
    throw new RegraDeNegocio(
      `A empresa já tem ${RASCUNHOS_POR_EMPRESA} atas em rascunho. Publique ou exclua uma.`,
    );
  }
  // Quem cuida das atas da empresa inteira tem uma folga: quem cuida de um
  // prédio não consegue deixar a empresa sem criar ata por um ano.
  const deTudo = cuidaDasAtas(ator, { unidadeId: null, edificacaoId: null });
  const porAno = ATAS_POR_ANO + (deTudo ? FOLGA_DE_QUEM_CUIDA_DE_TUDO : 0);
  if (n.noAno >= porAno) {
    throw new RegraDeNegocio(
      deTudo
        ? `A empresa já criou ${porAno} atas nos últimos 12 meses. Edite um rascunho que já existe.`
        : `A empresa já criou ${porAno} atas nos últimos 12 meses. Quem cuida das atas da empresa inteira ainda pode criar.`,
    );
  }
  if (n.total >= ATAS_POR_EMPRESA) {
    throw new RegraDeNegocio(
      `A empresa chegou a ${numero(ATAS_POR_EMPRESA)} atas. Fale com o suporte.`,
    );
  }
}

/** Publicar e retificar gravam uma cópia do texto: uma pessoa só não enche. */
async function conferirVersoesDoDia(tx: Transacao, ator: Ator) {
  const feitas = await tx.$count(
    ataVersao,
    sql`${ataVersao.criadoPor} = ${ator.usuarioId}
      and ${ataVersao.criadoEm} > now() - interval '24 hours'`,
  );
  if (feitas >= VERSOES_POR_PESSOA_POR_DIA) {
    throw new RegraDeNegocio(
      `Você já publicou ou retificou ${VERSOES_POR_PESSOA_POR_DIA} vezes nas últimas 24 horas. Tente de novo amanhã.`,
    );
  }
}

export async function criarAta(
  ator: Ator,
  dados: DadosDaAta & { chave: string },
  ip: string,
) {
  const chave = lerChave(dados.chave);
  return naFila(ator, async (tx, ator) => {
    // Antes de olhar o lugar: quem não cuida em nenhum não sonda quais há.
    if (!pode(ator, "brigada.atas")) throw negado();
    const lugar = await resolverLugar(tx, dados);
    if (!cuidaDasAtas(ator, lugar)) throw negado();
    const campos = lerCampos(dados);
    const participantes = lerIds(dados.participantes);
    const deliberacoes = comResponsavel(lerDeliberacoes(dados.deliberacoes));
    const envio = resumoDe("atas:resumo-do-envio", [
      campos,
      lugar,
      [...participantes].sort(),
      deliberacoes,
    ]);
    // Antes de conferir as pessoas: o que já valeu não se julga de novo.
    const [ja] = await tx
      .select({ id: ata.id, envio: ata.envio })
      .from(ata)
      .where(eq(ata.chave, chave));
    if (ja) {
      if (ja.envio !== envio) throw new JaGravado();
      return { id: ja.id };
    }
    await conferirTetosDeCriar(tx, ator);
    await conferirPessoas(tx, ator, participantes, "participantes");
    await conferirPessoas(
      tx,
      ator,
      deliberacoes.map((d) => d.responsavelId),
      "deliberacoes",
    );
    const [{ id }] = await tx
      .insert(ata)
      .values({
        organizacaoId: ator.organizacaoId,
        criadoPor: ator.usuarioId,
        chave,
        envio,
        ...campos,
        ...lugar,
      })
      .returning({ id: ata.id });
    await gravarListas(tx, ator, id, participantes, deliberacoes);
    await registrar(tx, ator, ip, "ata.criada", id, {
      ...dadosDe({ ...lugar, numero: null, data: campos.data }),
      quantidade: participantes.length,
      participantes,
    });
    return { id };
  });
}

async function gravarListas(
  tx: Transacao,
  ator: Ator,
  ataId: string,
  participantes: string[],
  deliberacoes: Deliberacao[],
) {
  const { organizacaoId } = ator;
  if (participantes.length > 0) {
    await tx
      .insert(ataParticipante)
      .values(
        participantes.map((membroId) => ({ organizacaoId, ataId, membroId })),
      );
  }
  if (deliberacoes.length > 0) {
    await tx
      .insert(ataDeliberacao)
      .values(deliberacoes.map((d) => ({ organizacaoId, ataId, ...d })));
  }
}

/**
 * Trava a ata e entrega o que a pessoa é para ela. Quem não a vê recebe o
 * mesmo "não encontrada" de um id que não existe ou de outra empresa, e isso
 * se decide antes de qualquer pergunta de permissão.
 */
async function achar(tx: Transacao, ator: Ator, id: unknown) {
  const [a] = ehId(id)
    ? await tx.select().from(ata).where(eq(ata.id, id)).for("update")
    : [];
  if (!a) throw new RegraDeNegocio(SUMIU);
  const papel = await papelNaAta(tx, ator, a.id);
  if (!vejoAAta(ator, a, papel)) throw new RegraDeNegocio(SUMIU);
  return { a, eu: { ...papel, cuido: cuidaDasAtas(ator, a) } };
}

type Eu = MeuPapel & { cuido: boolean };

function sobre<T>(
  ator: Ator,
  id: unknown,
  operacao: (tx: Transacao, a: Linha, eu: Eu, ator: Ator) => Promise<T>,
): Promise<T> {
  // O `ator` que a operação recebe é o relido já na fila: é com ele que se
  // decide, e não com o que veio de fora.
  return naFila(ator, async (tx, ator) => {
    const { a, eu } = await achar(tx, ator, id);
    return operacao(tx, a, eu, ator);
  });
}

const exigirCuidar = (eu: Eu) => {
  if (!eu.cuido) throw negado();
};

const membrosDa = async (tx: Transacao, ataId: string) =>
  (
    await tx
      .select({ membroId: ataParticipante.membroId })
      .from(ataParticipante)
      .where(eq(ataParticipante.ataId, ataId))
  ).map((p) => p.membroId);

export async function editarAta(
  ator: Ator,
  dados: DadosDaAta & { id: string; versao: number },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao !== "rascunho") {
      throw new RegraDeNegocio(
        a.situacao === "cancelada"
          ? CANCELADA
          : `${JA_PUBLICADA} O texto só muda com uma retificação.`,
      );
    }
    if (a.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    // A versão começa em 1 e sobe a cada edição: é a conta das edições.
    if (a.versao > EDICOES_POR_RASCUNHO) {
      throw new RegraDeNegocio(
        `Este rascunho já foi editado ${EDICOES_POR_RASCUNHO} vezes. Publique ou comece outro.`,
      );
    }
    const lugar = await resolverLugar(tx, dados, a);
    // Levar para outro lugar pede cuidar dos dois.
    if (!cuidaDasAtas(ator, lugar)) throw negado();
    const campos = lerCampos(dados);
    const pedidos = lerIds(dados.participantes);
    const lidas = lerDeliberacoes(dados.deliberacoes);
    const estavam = new Set(await membrosDa(tx, a.id));
    // A tela só recebe os participantes que quem edita vê, e manda a lista
    // inteira: quem ela não vê não sai por isso. Fica como estava.
    const pessoas = await pessoasDaEmpresa(tx, ator);
    const participantes = [
      ...new Set([
        ...pedidos,
        ...[...estavam].filter((id) => !pessoas.get(id)?.vejo),
      ]),
    ];
    if (participantes.length > PARTICIPANTES_POR_ATA) {
      throw new RegraDeNegocio(
        `São no máximo ${PARTICIPANTES_POR_ATA} pessoas.`,
        "participantes",
      );
    }
    // A tela não recebe o responsável que quem edita não vê: manda a
    // deliberação sem ele, e ele fica quem era.
    const antes = await tx
      .select({
        id: ataDeliberacao.id,
        responsavelId: ataDeliberacao.responsavelId,
      })
      .from(ataDeliberacao)
      .where(eq(ataDeliberacao.ataId, a.id));
    const deliberacoes = comResponsavel(
      lidas,
      new Map(antes.map((d) => [d.id, d.responsavelId])),
    );
    // Quem já estava continua, mesmo suspenso depois: só os novos se julgam.
    const respondiam = new Set(antes.map((d) => d.responsavelId));
    await conferirPessoas(
      tx,
      ator,
      participantes.filter((id) => !estavam.has(id)),
      "participantes",
    );
    await conferirPessoas(
      tx,
      ator,
      deliberacoes
        .map((d) => d.responsavelId)
        .filter((id) => !respondiam.has(id)),
      "deliberacoes",
    );
    await tx
      .update(ata)
      .set({ ...campos, ...lugar, versao: a.versao + 1 })
      .where(eq(ata.id, a.id));
    await tx.delete(ataParticipante).where(eq(ataParticipante.ataId, a.id));
    await tx.delete(ataDeliberacao).where(eq(ataDeliberacao.ataId, a.id));
    await gravarListas(tx, ator, a.id, participantes, deliberacoes);
    const mudouDeLugar =
      lugar.unidadeId !== a.unidadeId || lugar.edificacaoId !== a.edificacaoId;
    await registrar(tx, ator, ip, "ata.editada", a.id, {
      ...dadosDe({ ...lugar, numero: null, data: campos.data }),
      ...(mudouDeLugar && { de: lugarNaAuditoria(a) }),
      quantidade: participantes.length,
    });
  });
}

/** Só o rascunho se exclui: some de vez, e fica o registro na auditoria. */
export async function excluirAta(
  ator: Ator,
  dados: { id: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao !== "rascunho") {
      throw new RegraDeNegocio(
        a.situacao === "cancelada"
          ? CANCELADA
          : `${JA_PUBLICADA} Ela só pode ser cancelada.`,
      );
    }
    const apagadas = await tx
      .delete(ata)
      .where(eq(ata.id, a.id))
      .returning({ id: ata.id });
    // O banco só apaga rascunho: se não apagou, não se registra que apagou.
    if (apagadas.length !== 1) throw new RegraDeNegocio(MUDOU);
    await registrar(tx, ator, ip, "ata.excluida", a.id, dadosDe(a));
  });
}

/**
 * Trava o título, o texto e as deliberações, dá o número e abre para assinar.
 * A tela manda a versão que mostrou: se alguém editou no meio, quem publica
 * não publica o que não leu.
 */
export async function publicarAta(
  ator: Ator,
  dados: { id: string; versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao === "cancelada") throw new RegraDeNegocio(CANCELADA);
    // Repetir o pedido não publica de novo nem gasta outro número.
    if (a.situacao === "publicada") return { numero: a.numero as number };
    if (a.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    if (!jaAconteceu(a.data, hoje)) {
      throw new RegraDeNegocio(
        "A reunião ainda não aconteceu. A ata se publica a partir do dia dela.",
        "data",
      );
    }
    const participantes = await tx.$count(
      ataParticipante,
      eq(ataParticipante.ataId, a.id),
    );
    if (participantes === 0) {
      throw new RegraDeNegocio(
        "Ponha ao menos um participante antes de publicar.",
        "participantes",
      );
    }
    await conferirVersoesDoDia(tx, ator);
    // Na fila da empresa: duas publicações não pegam o mesmo número, e ele só
    // sai aqui, então não fica buraco.
    const [{ ultimo }] = await tx.select({ ultimo: max(ata.numero) }).from(ata);
    const proximo = (ultimo ?? 0) + 1;
    await tx
      .update(ata)
      .set({
        situacao: "publicada",
        numero: proximo,
        versaoDoTexto: 1,
        publicadaEm: new Date(),
        versao: a.versao + 1,
      })
      .where(eq(ata.id, a.id));
    await tx.insert(ataVersao).values({
      organizacaoId: ator.organizacaoId,
      ataId: a.id,
      versao: 1,
      titulo: a.titulo,
      texto: a.texto,
      criadoPor: ator.usuarioId,
    });
    await registrar(tx, ator, ip, "ata.publicada", a.id, {
      ...dadosDe({ ...a, numero: proximo }),
      quantidade: participantes,
    });
    return { numero: proximo };
  });
}

/**
 * Título e texto novos em versão nova. O que foi assinado continua guardado
 * como era, e as assinaturas dele passam a valer só para a versão anterior.
 */
export async function retificarAta(
  ator: Ator,
  dados: { id: string; versao: number; titulo: string; texto: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao === "cancelada") throw new RegraDeNegocio(CANCELADA);
    if (a.situacao !== "publicada") {
      throw new RegraDeNegocio("Esta ata ainda é um rascunho: edite.");
    }
    if (a.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    const escrito = lerEscrito(dados);
    // Sem mudança não há o que assinar de novo.
    if (escrito.titulo === a.titulo && escrito.texto === a.texto) {
      throw new RegraDeNegocio("O texto está igual ao publicado.", "texto");
    }
    if (a.versaoDoTexto > RETIFICACOES_POR_ATA) {
      throw new RegraDeNegocio(
        `Esta ata já foi retificada ${RETIFICACOES_POR_ATA} vezes. Cancele e faça outra.`,
      );
    }
    await conferirVersoesDoDia(tx, ator);
    const versaoDoTexto = a.versaoDoTexto + 1;
    await tx
      .update(ata)
      .set({ ...escrito, versaoDoTexto, versao: a.versao + 1 })
      .where(eq(ata.id, a.id));
    await tx.insert(ataVersao).values({
      organizacaoId: ator.organizacaoId,
      ataId: a.id,
      versao: versaoDoTexto,
      ...escrito,
      criadoPor: ator.usuarioId,
    });
    await registrar(tx, ator, ip, "ata.retificada", a.id, {
      ...dadosDe(a),
      versao: versaoDoTexto,
    });
    return { versaoDoTexto };
  });
}

/** Depois de publicada: entra gente nova; quem já assinou não sai. */
export async function mudarParticipantes(
  ator: Ator,
  dados: { id: string; entram: string[]; saem: string[] },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao === "cancelada") throw new RegraDeNegocio(CANCELADA);
    if (a.situacao !== "publicada") {
      throw new RegraDeNegocio("Esta ata ainda é um rascunho: edite.");
    }
    const pedidos = lerIds(dados.entram);
    const saem = lerIds(dados.saem);
    const atuais = new Set(await membrosDa(tx, a.id));
    const entram = pedidos.filter((id) => !atuais.has(id));
    const fora = saem.filter((id) => atuais.has(id));
    if (entram.length === 0 && fora.length === 0) return;
    if (fora.length > 0) {
      const [assinou] = await tx
        .select({ membroId: ataAssinatura.membroId })
        .from(ataAssinatura)
        .where(
          and(
            eq(ataAssinatura.ataId, a.id),
            inArray(ataAssinatura.membroId, fora),
          ),
        )
        .limit(1);
      if (assinou) {
        throw new RegraDeNegocio(
          "Quem já assinou não sai da ata.",
          "participantes",
        );
      }
    }
    const ficam = atuais.size - fora.length + entram.length;
    if (ficam > PARTICIPANTES_POR_ATA) {
      throw new RegraDeNegocio(
        `São no máximo ${PARTICIPANTES_POR_ATA} pessoas.`,
        "participantes",
      );
    }
    if (ficam === 0) {
      throw new RegraDeNegocio(
        "A ata publicada fica com ao menos um participante.",
        "participantes",
      );
    }
    await conferirPessoas(tx, ator, entram, "participantes");
    if (fora.length > 0) {
      await tx
        .delete(ataParticipante)
        .where(
          and(
            eq(ataParticipante.ataId, a.id),
            inArray(ataParticipante.membroId, fora),
          ),
        );
    }
    if (entram.length > 0) {
      await tx.insert(ataParticipante).values(
        entram.map((membroId) => ({
          organizacaoId: ator.organizacaoId,
          ataId: a.id,
          membroId,
        })),
      );
    }
    await tx
      .update(ata)
      .set({ versao: a.versao + 1 })
      .where(eq(ata.id, a.id));
    await registrar(tx, ator, ip, "ata.participantes", a.id, {
      ...dadosDe(a),
      entraram: entram,
      sairam: fora,
      quantidade: entram.length + fora.length,
    });
  });
}

/** A ata fica, com o número e as assinaturas. Não se desfaz. */
export async function cancelarAta(
  ator: Ator,
  dados: { id: string },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    exigirCuidar(eu);
    if (a.situacao === "cancelada") return;
    if (a.situacao === "rascunho") {
      throw new RegraDeNegocio("Rascunho não se cancela: exclua.");
    }
    await tx
      .update(ata)
      .set({
        situacao: "cancelada",
        canceladaEm: new Date(),
        versao: a.versao + 1,
      })
      .where(eq(ata.id, a.id));
    await registrar(tx, ator, ip, "ata.cancelada", a.id, dadosDe(a));
  });
}

/**
 * A própria pessoa, na conta dela: o membro vem só da sessão. A tela manda a
 * versão do texto que mostrou; repetir não faz nada.
 */
export async function assinarAta(
  ator: Ator,
  dados: { id: string; versaoDoTexto: number },
  ip: string,
) {
  return sobre(ator, dados?.id, async (tx, a, eu, ator) => {
    if (!eu.participo) {
      throw new RegraDeNegocio("Você não está na lista desta ata.");
    }
    if (a.situacao === "cancelada") throw new RegraDeNegocio(CANCELADA);
    // Participante não vê rascunho: aqui só chega quem também cuida.
    if (a.situacao !== "publicada") {
      throw new RegraDeNegocio("A ata ainda não foi publicada.");
    }
    if (a.versaoDoTexto !== dados.versaoDoTexto) {
      throw new RegraDeNegocio(
        "A ata foi retificada. Leia de novo antes de assinar.",
      );
    }
    const [ja] = await tx
      .select({ versao: ataAssinatura.versaoDoTexto })
      .from(ataAssinatura)
      .where(
        and(
          eq(ataAssinatura.ataId, a.id),
          eq(ataAssinatura.membroId, ator.membroId),
          eq(ataAssinatura.versaoDoTexto, a.versaoDoTexto),
        ),
      );
    if (ja) return;
    // O nome de agora fica na assinatura: se a conta for apagada, a ata
    // continua dizendo quem assinou e quando.
    const [quem] = await tx
      .select({ doMembro: membro.nome, daConta: user.name })
      .from(membro)
      .innerJoin(user, eq(user.id, membro.usuarioId))
      .where(eq(membro.id, ator.membroId));
    await tx.insert(ataAssinatura).values({
      organizacaoId: ator.organizacaoId,
      ataId: a.id,
      membroId: ator.membroId,
      nome: quem.doMembro ?? quem.daConta,
      versaoDoTexto: a.versaoDoTexto,
    });
    await registrar(tx, ator, ip, "ata.assinada", a.id, {
      ...dadosDe(a),
      versao: a.versaoDoTexto,
    });
  });
}

/** Quem cuida da ata ou o responsável marca e desmarca, em ata publicada. */
export async function concluirDeliberacao(
  ator: Ator,
  dados: { id: string; concluida: boolean },
  ip: string,
) {
  const SEM = "Deliberação não encontrada.";
  return naFila(ator, async (tx, ator) => {
    const [d] = ehId(dados?.id)
      ? await tx
          .select()
          .from(ataDeliberacao)
          .where(eq(ataDeliberacao.id, dados.id))
          .for("update")
      : [];
    if (!d) throw new RegraDeNegocio(SEM);
    // A da ata que a pessoa não vê responde como a que não existe.
    const { a, eu } = await achar(tx, ator, d.ataId).catch((erro) => {
      throw erro instanceof RegraDeNegocio ? new RegraDeNegocio(SEM) : erro;
    });
    if (!eu.cuido && d.responsavelId !== ator.membroId) throw negado();
    if (typeof dados.concluida !== "boolean") {
      throw new RegraDeNegocio(RECARREGUE);
    }
    if (a.situacao === "cancelada") throw new RegraDeNegocio(CANCELADA);
    if (a.situacao !== "publicada") {
      throw new RegraDeNegocio("A ata ainda não foi publicada.");
    }
    const situacao = dados.concluida ? "concluida" : "aberta";
    if (d.situacao === situacao) return;
    await tx
      .update(ataDeliberacao)
      .set({
        situacao,
        concluidaEm: dados.concluida ? new Date() : null,
        concluidaPor: dados.concluida ? ator.usuarioId : null,
      })
      .where(eq(ataDeliberacao.id, d.id));
    await registrar(
      tx,
      ator,
      ip,
      dados.concluida
        ? "ata.deliberacao_concluida"
        : "ata.deliberacao_reaberta",
      a.id,
      { ...dadosDe(a), deliberacaoId: d.id, ordem: d.ordem },
    );
  });
}
