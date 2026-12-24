import "server-only";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import type { Acao } from "@/modulos/auditoria/catalogo";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { JaGravado, lerChave } from "@/modulos/equipamentos/comum";
import {
  type Data,
  ehData,
  hojeEmBrasilia,
} from "@/modulos/equipamentos/regras";
import { temControle } from "@/modulos/identidade/caracteres";
import { naFila } from "@/modulos/organizacoes/equipe";
import {
  type Lugar,
  lugarNaAuditoria,
} from "@/modulos/organizacoes/lugar-do-cargo";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { lugaresDosCargos } from "./comum";
import {
  AVISOS_ATIVOS,
  AVISOS_NO_TOTAL,
  AVISOS_POR_PESSOA_POR_DIA,
  cuidaDoMural,
  EDICOES_DE_TEXTO,
  estaNoMuralDe,
  letrasVisiveis,
  PRIORIDADES,
  semDirecao,
  situacaoDoAviso,
  TEXTO_MAXIMO,
  TITULO_MAXIMO,
} from "./regras";
import { aviso, leituraDeAviso } from "./schema";

// Tudo o que grava, na fila da empresa e com o ator relido nela.

const SUMIU = "Aviso não encontrado.";
const MUDOU = "Alguém mudou isto antes de você. Recarregue a página.";

export type DadosDoAviso = {
  titulo: string;
  texto: string;
  prioridade: string;
  valeDe: string;
  valeAte?: string | null;
  /** Sem nenhum dos dois, é da empresa inteira. */
  unidadeId?: string | null;
  edificacaoId?: string | null;
};

const negado = () => new AcessoNegado("brigada.mural");

function lerCampos(dados: DadosDoAviso) {
  const titulo =
    typeof dados.titulo === "string"
      ? semDirecao(dados.titulo)
          .replace(/[^\S\p{Cc}]+/gu, " ")
          .trim()
      : "";
  if (letrasVisiveis(titulo) < 2 || temControle(titulo)) {
    throw new RegraDeNegocio("Escreva o título.", "titulo");
  }
  if (titulo.length > TITULO_MAXIMO) {
    throw new RegraDeNegocio(
      `O título vai até ${TITULO_MAXIMO} letras.`,
      "titulo",
    );
  }
  const texto =
    typeof dados.texto === "string"
      ? semDirecao(dados.texto.replace(/\r\n?/g, "\n")).trim()
      : "";
  // Quebra de linha e tabulação valem; o resto dos controles, não.
  if (!letrasVisiveis(texto) || temControle(texto.replace(/[\n\t]/g, " "))) {
    throw new RegraDeNegocio("Escreva o aviso.", "texto");
  }
  if (texto.length > TEXTO_MAXIMO) {
    throw new RegraDeNegocio(
      `O aviso vai até ${TEXTO_MAXIMO.toLocaleString("pt-BR")} letras.`,
      "texto",
    );
  }
  const prioridade = PRIORIDADES.find((p) => p === dados.prioridade);
  if (!prioridade) {
    throw new RegraDeNegocio("Escolha a prioridade.", "prioridade");
  }
  const { valeDe } = dados;
  if (typeof valeDe !== "string" || !ehData(valeDe)) {
    throw new RegraDeNegocio("Data inválida.", "valeDe");
  }
  const valeAte = dados.valeAte || null;
  if (valeAte !== null && (typeof valeAte !== "string" || !ehData(valeAte))) {
    throw new RegraDeNegocio("Data inválida.", "valeAte");
  }
  if (valeAte !== null && valeAte < valeDe) {
    throw new RegraDeNegocio("O fim vem antes do começo.", "valeAte");
  }
  return { titulo, texto, prioridade, valeDe, valeAte };
}

/** O lugar pedido, com a unidade lida do banco quando é um prédio. */
async function resolverLugar(
  tx: Transacao,
  dados: DadosDoAviso,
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

const registrar = (
  tx: Transacao,
  ator: Ator,
  ip: string,
  acao: Acao,
  avisoId: string,
  lugar: Lugar,
  /** O lugar anterior, quando o aviso mudou de lugar. */
  de?: Lugar,
) =>
  registrarAuditoria(tx, {
    organizacaoId: ator.organizacaoId,
    atorUsuarioId: ator.usuarioId,
    acao,
    alvoTipo: "aviso",
    alvoId: avisoId,
    // Só o lugar: título e texto são livres e não vão para a auditoria.
    dados: {
      ...lugarNaAuditoria(lugar),
      ...(de && { de: lugarNaAuditoria(de) }),
    },
    ip,
  });

const numero = (n: number) => n.toLocaleString("pt-BR");

/** Os três freios, já na fila da empresa: a contagem não corre com outra. */
async function cabeMaisUm(tx: Transacao, ator: Ator) {
  // O total primeiro: para este, arquivar não resolve.
  if ((await tx.$count(aviso)) >= AVISOS_NO_TOTAL) {
    throw new RegraDeNegocio(
      `A empresa chegou ao limite de ${numero(AVISOS_NO_TOTAL)} avisos publicados. Edite um aviso ativo em vez de publicar outro.`,
    );
  }
  if ((await tx.$count(aviso, isNull(aviso.arquivadoEm))) >= AVISOS_ATIVOS) {
    throw new RegraDeNegocio(
      `A empresa tem ${numero(AVISOS_ATIVOS)} avisos ativos. Arquive os antigos para publicar.`,
    );
  }
  const deHoje = await tx.$count(
    aviso,
    and(
      eq(aviso.publicadoPor, ator.usuarioId),
      // Desde a meia-noite de Brasília.
      sql`${aviso.criadoEm} >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`,
    ),
  );
  if (deHoje >= AVISOS_POR_PESSOA_POR_DIA) {
    throw new RegraDeNegocio(
      `Você já publicou ${AVISOS_POR_PESSOA_POR_DIA} avisos hoje. Publique os próximos amanhã.`,
    );
  }
}

export async function criarAviso(
  ator: Ator,
  dados: DadosDoAviso & { chave: string },
  ip: string,
) {
  const chave = lerChave(dados.chave);
  return naFila(ator, async (tx, ator) => {
    // Antes de olhar o lugar: quem não publica em nenhum não sonda quais há.
    if (!pode(ator, "brigada.mural")) throw negado();
    const campos = lerCampos(dados);
    // Pelo que foi pedido, sem ler o lugar: o reenvio tem de achar o aviso
    // mesmo que o lugar tenha sido arquivado depois.
    const envio = resumoDe("mural:resumo-do-envio", [
      campos,
      dados.edificacaoId || null,
      dados.edificacaoId ? null : dados.unidadeId || null,
    ]);
    const [ja] = await tx
      .select({
        id: aviso.id,
        envio: aviso.envio,
        unidadeId: aviso.unidadeId,
        edificacaoId: aviso.edificacaoId,
      })
      .from(aviso)
      .where(eq(aviso.chave, chave));
    if (ja) {
      // Antes de comparar: quem não cuida ouve sempre a mesma frase.
      if (!cuidaDoMural(ator, ja)) throw negado();
      if (ja.envio !== envio) throw new JaGravado();
      return { id: ja.id };
    }
    const lugar = await resolverLugar(tx, dados);
    if (!cuidaDoMural(ator, lugar)) throw negado();
    await cabeMaisUm(tx, ator);
    const [{ id }] = await tx
      .insert(aviso)
      .values({
        organizacaoId: ator.organizacaoId,
        publicadoPor: ator.usuarioId,
        chave,
        envio,
        ...campos,
        ...lugar,
      })
      .returning({ id: aviso.id });
    await registrar(tx, ator, ip, "aviso.publicado", id, lugar);
    return { id };
  });
}

/**
 * O aviso, para quem vai agir nele. Quem não cuida dele só alcança o vigente do
 * próprio mural; o resto recebe o mesmo "não encontrado" de um id que não
 * existe.
 */
async function achar(tx: Transacao, ator: Ator, id: unknown, hoje: Data) {
  const [a] = ehId(id)
    ? await tx.select().from(aviso).where(eq(aviso.id, id))
    : [];
  if (!a) throw new RegraDeNegocio(SUMIU);
  const noMural =
    situacaoDoAviso({ ...a, arquivado: a.arquivadoEm !== null }, hoje) ===
      "vigente" && estaNoMuralDe(await lugaresDosCargos(tx, ator), a);
  if (!noMural && !cuidaDoMural(ator, a)) throw new RegraDeNegocio(SUMIU);
  return { ...a, noMural };
}

export async function editarAviso(
  ator: Ator,
  dados: DadosDoAviso & { id: string; versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  return naFila(ator, async (tx, ator) => {
    const antes = await achar(tx, ator, dados.id, hoje);
    if (!cuidaDoMural(ator, antes)) throw negado();
    if (antes.arquivadoEm)
      throw new RegraDeNegocio("Este aviso foi arquivado.");
    if (antes.versao !== dados.versao) throw new RegraDeNegocio(MUDOU);
    const lugar = await resolverLugar(tx, dados, antes);
    // Levar para outro lugar pede cuidar dos dois.
    if (!cuidaDoMural(ator, lugar)) throw negado();
    const campos = lerCampos(dados);
    const versao = antes.versao + 1;
    const mudouOQueSeLe =
      campos.titulo !== antes.titulo || campos.texto !== antes.texto;
    // Pela versão, que conta toda edição: nunca passa de 200 as de texto.
    if (mudouOQueSeLe && antes.versao > EDICOES_DE_TEXTO) {
      throw new RegraDeNegocio(
        "Este aviso já foi editado muitas vezes. Publique um aviso novo.",
      );
    }
    await tx
      .update(aviso)
      .set({
        ...campos,
        ...lugar,
        versao,
        versaoDoTexto: mudouOQueSeLe ? versao : antes.versaoDoTexto,
      })
      .where(eq(aviso.id, antes.id));
    const mudouDeLugar =
      lugar.unidadeId !== antes.unidadeId ||
      lugar.edificacaoId !== antes.edificacaoId;
    await registrar(
      tx,
      ator,
      ip,
      "aviso.editado",
      antes.id,
      lugar,
      mudouDeLugar ? antes : undefined,
    );
  });
}

export async function arquivarAviso(
  ator: Ator,
  dados: { id: string },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  return naFila(ator, async (tx, ator) => {
    const antes = await achar(tx, ator, dados?.id, hoje);
    if (!cuidaDoMural(ator, antes)) throw negado();
    if (antes.arquivadoEm) return;
    await tx
      .update(aviso)
      .set({ arquivadoEm: new Date(), versao: antes.versao + 1 })
      .where(eq(aviso.id, antes.id));
    await registrar(tx, ator, ip, "aviso.arquivado", antes.id, antes);
  });
}

/**
 * A própria pessoa: o membro vem só da sessão. A tela manda a versão que
 * mostrou; repetir não faz nada.
 */
export async function marcarComoLido(
  ator: Ator,
  dados: { id: string; versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  return naFila(ator, async (tx, ator) => {
    const a = await achar(tx, ator, dados?.id, hoje);
    // Só o que está no mural dela hoje.
    if (!a.noMural) throw new RegraDeNegocio(SUMIU);
    // Qualquer versão com o título e o texto de agora serve: mudar só a
    // prioridade ou o lugar não muda o que foi lido.
    const { versao } = dados;
    if (
      !Number.isInteger(versao) ||
      versao < a.versaoDoTexto ||
      versao > a.versao
    ) {
      throw new RegraDeNegocio("O aviso mudou. Abra de novo para ler.");
    }
    const [ja] = await tx
      .select({ versao: leituraDeAviso.versao })
      .from(leituraDeAviso)
      .where(
        and(
          eq(leituraDeAviso.avisoId, a.id),
          eq(leituraDeAviso.membroId, ator.membroId),
          gte(leituraDeAviso.versao, a.versaoDoTexto),
        ),
      )
      .limit(1);
    if (ja) return;
    await tx.insert(leituraDeAviso).values({
      organizacaoId: ator.organizacaoId,
      avisoId: a.id,
      membroId: ator.membroId,
      versao,
    });
    await registrar(tx, ator, ip, "aviso.lido", a.id, a);
  });
}
