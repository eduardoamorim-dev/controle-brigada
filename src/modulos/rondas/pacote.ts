import "server-only";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { resumoDe } from "@/modulos/comum/resumo";
import { descrever } from "@/modulos/equipamentos/atributos";
import { caminhos } from "@/modulos/equipamentos/comum";
import { hojeEmBrasilia, somarDias } from "@/modulos/equipamentos/regras";
import { prazo } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import {
  contadorDosPacotesDaRonda,
  descreverEspera,
  reservarTentativa,
} from "@/modulos/identidade/limite";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { AcessoNegado, type Ator, pode } from "@/modulos/organizacoes/pode";
import {
  EMPRESA_SUSPENSA_NO_APARELHO,
  RegraDeNegocio,
} from "@/modulos/organizacoes/regra";
import { edificacao } from "@/modulos/organizacoes/schema";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { type Item, itensQueValem } from "./checklists";
import { pavimentos, podeNa, RECARREGUE } from "./comum";
import { porEmDia } from "./consulta";
import { equipamentosDaRonda, estadosNaRonda, fimDoMes } from "./lista";
import { lerTipo, vigente } from "./modelos";
import { hojeDasRondas, rondaAberta, somarAoMes } from "./regras";
import { naoConformidade, ronda } from "./schema";

// Ronda sem internet, etapa 1: o que a pessoa leva no aparelho para fazer um
// pavimento num lugar sem sinal. Tudo o que sai daqui fica guardado no
// aparelho e legível por quem o tiver na mão: por isso cada campo é escrito
// um a um, e um teste quebra se entrar campo novo. Nada de pessoa: nem nome,
// nem usuário, nem quem inspecionou.

const INSPECIONAR = "rondas.inspecionar" as const;

// PROVISÓRIOS, até o dono confirmar.
/** Um pavimento por pacote, até este tanto de equipamentos. */
export const EQUIPAMENTOS_POR_PACOTE = 300;
/**
 * Depois do pacote sair, por quantos dias o servidor aceita o que veio dele.
 * NÃO passe de 7 sem migração: o banco recusa hora feita mais de 8 dias antes
 * da chegada (inspecao_feita_antes_da_chegada_ck, na 0032), e erro do banco
 * faria a fila do aparelho repetir para sempre.
 */
export const DIAS_DA_FILA = 7;

/** Sobe quando o formato mudar: a tela joga fora o pacote de outra versão. */
export const VERSAO_DO_PACOTE = 2;

export type ItemDoPacote = Pick<
  Item,
  "id" | "pergunta" | "comoVerificar" | "problema" | "critico" | "prazo"
>;

export type EquipamentoDoPacote = {
  id: string;
  codigo: string;
  tipo: string;
  referencia: string;
  descricao: string;
  /** Do pavimento para dentro: "Térreo", "Corredor". */
  endereco: string[];
  /** Vai de volta no pedido, como `equipamentoVersao`. */
  versao: number;
  prazos: { tipo: string; venceEm: string | null }[];
  /**
   * As perguntas que valem para este, na ordem: ids de `pacote.itens`. A data
   * da pergunta de prazo é a de `prazos` com o mesmo tipo.
   */
  itemIds: string[];
  /** Já tem inspeção valendo nesta ronda. Não diz de quem. */
  jaInspecionado: boolean;
  /** Há uma falta de acesso registrada, aceita ou esperando resposta. */
  justificado: boolean;
  /** As não-conformidades abertas: só o número e a pergunta. */
  abertas: { numero: number; itemId: string | null }[];
};

export type PacoteDoPavimento = {
  versao: typeof VERSAO_DO_PACOTE;
  /** Hora do servidor. */
  saiuEm: string;
  /**
   * Fim do dia seguinte, ou a virada do mês da ronda, o que vier antes:
   * depois disso não se começa inspeção com ele.
   */
  valeAte: string;
  /** Depois disso (7 dias, ou a virada do mês) o servidor não aceita mais. */
  filaAte: string;
  /** Opaco, por pessoa e empresa: a chave do que a tela guarda. */
  chaveLocal: string;
  /** Prova de que o pacote saiu daqui, para esta pessoa. Vai no pedido. */
  selo: string;
  ronda: { id: string; mes: string; tipo: string; fazerAte: string };
  pavimento: {
    id: string;
    nome: string;
    edificacaoId: string;
    edificacao: string;
  };
  checklistVersao: number;
  /**
   * As perguntas, UMA vez cada: repetidas em cada equipamento, um pavimento
   * de 300 pesava quase 700 KB, e isto se baixa com sinal fraco.
   */
  itens: ItemDoPacote[];
  equipamentos: EquipamentoDoPacote[];
};

/** O que do pacote volta em cada pedido de inspeção feito com ele. */
export type PacoteNoPedido = {
  pavimentoId: string;
  saiuEm: string;
  valeAte: string;
  chaveLocal: string;
  selo: string;
};

export const chaveLocalDe = (ator: Ator) =>
  resumoDe("rondas:pacote:chave-local", [
    ator.organizacaoId,
    ator.usuarioId,
  ]).slice(0, 32);

const seloDe = (
  ator: Ator,
  rondaId: string,
  p: Pick<PacoteNoPedido, "pavimentoId" | "saiuEm" | "valeAte">,
) =>
  resumoDe("rondas:pacote:selo", [
    ator.organizacaoId,
    ator.usuarioId,
    rondaId,
    p.pavimentoId,
    p.saiuEm,
    p.valeAte,
  ]);

/** Meia-noite de Brasília (UTC−3, sem horário de verão) do dia depois de amanhã. */
const fimDoDiaSeguinte = (agora: Date) =>
  new Date(`${somarDias(hojeEmBrasilia(agora), 2)}T03:00:00.000Z`);

const diasDepois = (de: string, dias: number) =>
  Date.parse(de) + dias * 24 * 60 * 60 * 1000;

export const OUTRA_CONTA =
  "Estas inspeções foram guardadas por outra conta neste aparelho.";
export const PACOTE_VENCIDO =
  "O que foi guardado para usar sem sinal venceu. Abra o equipamento com sinal e inspecione de novo.";

/**
 * A inspeção que veio da fila: o pacote tem de ser desta pessoa, ter saído
 * daqui e estar no prazo. O relógio que decide é o do servidor; a hora do
 * começo, que é do aparelho, só serve para recusar o que diz ter começado
 * depois de o pacote vencer.
 */
export function conferirPacote(
  ator: Ator,
  pedido: { rondaId: string; comecouEm: string; pacote: PacoteNoPedido },
  agora = new Date(),
) {
  const { pacote } = pedido;
  if (pacote.chaveLocal !== chaveLocalDe(ator)) {
    throw new RegraDeNegocio(OUTRA_CONTA, "outra_conta");
  }
  const vencido =
    pacote.selo !== seloDe(ator, pedido.rondaId, pacote) ||
    agora.getTime() > diasDepois(pacote.saiuEm, DIAS_DA_FILA) ||
    Date.parse(pedido.comecouEm) > Date.parse(pacote.valeAte);
  if (vencido) throw new RegraDeNegocio(PACOTE_VENCIDO, "pacote_vencido");
}

/**
 * Quando a inspeção da fila foi FEITA, ou null se a hora do aparelho não dá
 * para aceitar (aí vale a da chegada).
 *
 * O relógio do aparelho pode estar errado, ou ter sido mexido: a hora que ele
 * diz não vale nada sozinha. O que se aproveita é o tempo DECORRIDO entre
 * concluir e enviar, que são duas leituras do mesmo relógio, e por isso não
 * muda se ele está adiantado ou atrasado. A hora sai do relógio do servidor
 * menos esse tempo, e só é aceita dentro de uma janela que é toda do
 * servidor: não antes de o pacote sair (preso no selo, já conferido), não
 * depois de ele vencer, e dentro do mês da ronda. Mexer no relógio só move a
 * hora dentro dessa janela; nunca reabre um mês.
 */
export function horaEmQueFoiFeita(
  dados: {
    /** Do pedido congelado: a hora do aparelho ao concluir. */
    feitaEm: string | undefined;
    /** De cada tentativa de envio: a hora do aparelho naquele instante. */
    agoraDoAparelho: unknown;
    pacote: Pick<PacoteNoPedido, "saiuEm" | "valeAte">;
    mes: string;
  },
  agora = new Date(),
): Date | null {
  const { feitaEm, agoraDoAparelho, pacote, mes } = dados;
  if (feitaEm === undefined || typeof agoraDoAparelho !== "string") return null;
  const envio = Date.parse(agoraDoAparelho);
  const decorrido = envio - Date.parse(feitaEm);
  // Concluiu depois de enviar: relógio mexido no meio do caminho.
  if (!Number.isFinite(decorrido) || decorrido < 0) return null;
  const feita = agora.getTime() - decorrido;
  const dentro =
    feita >= Date.parse(pacote.saiuEm) &&
    feita <= Date.parse(pacote.valeAte) &&
    feita >= fimDoMes(somarAoMes(mes, -1)).getTime() &&
    feita < fimDoMes(mes).getTime();
  return dentro ? new Date(feita) : null;
}

export async function pacoteDoPavimento(
  ator: Ator,
  rondaId: string,
  pavimentoId: string,
  agora = new Date(),
): Promise<PacoteDoPavimento> {
  if (!pode(ator, INSPECIONAR)) throw new AcessoNegado(INSPECIONAR);
  if (!ehId(rondaId) || !ehId(pavimentoId)) {
    throw new RegraDeNegocio(RECARREGUE);
  }
  // O freio vem antes de qualquer leitura cara, e só conta quem pode pedir:
  // um laço de pedidos não atrasa a ronda dos outros.
  const freio = await reservarTentativa(contadorDosPacotesDaRonda(ator));
  if (!freio.liberado) {
    throw new RegraDeNegocio(
      `Você guardou pavimentos demais em pouco tempo. Tente de novo em ${descreverEspera(freio.espera)}.`,
      "muitos_pacotes",
    );
  }
  await porEmDia(ator);
  const hoje = hojeDasRondas(agora);
  return comContexto(contextoDe(ator), async (tx) => {
    const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
    const [andar] = await tx
      .select({
        id: local.id,
        nome: local.nome,
        edificacaoId: local.edificacaoId,
        edificacao: edificacao.nome,
      })
      .from(local)
      .innerJoin(edificacao, eq(edificacao.id, local.edificacaoId))
      .where(and(eq(local.id, pavimentoId), isNull(local.paiId)));
    // Ronda ou pavimento que não existe, e prédio onde a pessoa não faz
    // ronda, respondem igual: quem não alcança não fica sabendo que existe.
    if (
      !r ||
      !andar ||
      !(await podeNa(tx, ator, INSPECIONAR, andar.edificacaoId))
    ) {
      throw new RegraDeNegocio(RECARREGUE);
    }
    const alcance = await alcanceDaEdificacao(ator, andar.edificacaoId, tx);
    const cobre =
      alcance?.unidadeId === r.unidadeId &&
      (!r.edificacaoIds || r.edificacaoIds.includes(andar.edificacaoId));
    if (!cobre) throw new RegraDeNegocio(RECARREGUE);
    if (!rondaAberta(r, hoje)) {
      throw new RegraDeNegocio(
        "Esta ronda já fechou. Abra a ronda do mês.",
        "ronda_fechada",
      );
    }

    const doPredio = (await equipamentosDaRonda(tx, r))
      .map((l) => l.q)
      // Em manutenção não se inspeciona: não vai no pacote.
      .filter(
        (q) => q.situacao === "em_uso" && q.edificacaoId === andar.edificacaoId,
      );
    const andarDe = await pavimentos(
      tx,
      doPredio.map((q) => q.localId),
    );
    const daqui = doPredio
      .filter((q) => andarDe.get(q.localId)?.id === andar.id)
      .sort((a, b) =>
        a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
      );
    if (daqui.length > EQUIPAMENTOS_POR_PACOTE) {
      throw new RegraDeNegocio(
        `Este pavimento tem mais de ${EQUIPAMENTOS_POR_PACOTE} equipamentos deste tipo: não dá para guardá-lo inteiro no aparelho.`,
        "pacote_grande",
      );
    }
    const ids = daqui.map((q) => q.id);
    const lista = await vigente(tx, ator, lerTipo(r.tipo));
    const prazos =
      ids.length === 0
        ? []
        : await tx
            .select({
              equipamentoId: prazo.equipamentoId,
              tipo: prazo.tipo,
              venceEm: prazo.venceEm,
            })
            .from(prazo)
            .where(
              and(inArray(prazo.equipamentoId, ids), eq(prazo.ativo, true)),
            );
    const abertas =
      ids.length === 0
        ? []
        : await tx
            .select({
              equipamentoId: naoConformidade.equipamentoId,
              numero: naoConformidade.numero,
              itemId: naoConformidade.itemId,
            })
            .from(naoConformidade)
            .where(
              and(
                inArray(naoConformidade.equipamentoId, ids),
                ne(naoConformidade.situacao, "concluida"),
              ),
            )
            .orderBy(naoConformidade.numero);
    const { estados } = await estadosNaRonda(tx, r.id);
    const caminho = await caminhos(
      tx,
      daqui.map((q) => q.localId),
    );

    // Quais perguntas valem para cada um, e a lista única das que aparecem.
    const valem = new Map(
      daqui.map((q) => [
        q.id,
        itensQueValem(lista.itens, q.atributos).map((i) => i.id),
      ]),
    );
    const usadas = new Set([...valem.values()].flat());

    const saiuEm = agora.toISOString();
    // A ronda fecha na virada do mês: o pacote não promete mais que ela.
    const fecha = fimDoMes(r.mes).getTime();
    const ate = (limite: number) =>
      new Date(Math.min(limite, fecha)).toISOString();
    const valeAte = ate(fimDoDiaSeguinte(agora).getTime());
    // Campo a campo, de propósito: nada entra aqui por "...".
    return {
      versao: VERSAO_DO_PACOTE,
      saiuEm,
      valeAte,
      filaAte: ate(diasDepois(saiuEm, DIAS_DA_FILA)),
      chaveLocal: chaveLocalDe(ator),
      selo: seloDe(ator, r.id, { pavimentoId: andar.id, saiuEm, valeAte }),
      ronda: { id: r.id, mes: r.mes, tipo: r.tipo, fazerAte: r.fazerAte },
      pavimento: {
        id: andar.id,
        nome: andar.nome,
        edificacaoId: andar.edificacaoId,
        edificacao: andar.edificacao,
      },
      checklistVersao: lista.versao,
      itens: lista.itens
        .filter((i) => usadas.has(i.id))
        .map((i) => ({
          id: i.id,
          pergunta: i.pergunta,
          comoVerificar: i.comoVerificar,
          problema: i.problema,
          critico: i.critico,
          ...(i.prazo && { prazo: i.prazo }),
        })),
      equipamentos: daqui.map((q) => {
        const dele = prazos.filter((p) => p.equipamentoId === q.id);
        const estado = estados.get(q.id);
        return {
          id: q.id,
          codigo: q.codigo,
          tipo: q.tipo,
          referencia: q.referencia ?? "",
          descricao: descrever(q.tipo, q.atributos),
          endereco: caminho.get(q.localId) ?? [],
          versao: q.versao,
          prazos: dele.map((p) => ({ tipo: p.tipo, venceEm: p.venceEm })),
          itemIds: valem.get(q.id) ?? [],
          jaInspecionado: estado === "conforme" || estado === "nao_conforme",
          justificado: estado === "sem_acesso" || estado === "esperando",
          abertas: abertas
            .filter((n) => n.equipamentoId === q.id)
            .map((n) => ({ numero: n.numero, itemId: n.itemId })),
        };
      }),
    };
  });
}

export type RecusaDaFila =
  /** Entrar de novo; o que está guardado continua guardado. */
  | "sessao_vencida"
  /** O pacote ou a fila é de outra conta: não enviar com esta. */
  | "outra_conta"
  | "pacote_vencido"
  | "pacote_grande"
  /** Pediu pacotes demais em uma hora: esperar, o `erro` diz quanto. */
  | "muitos_pacotes"
  /** Este id não serve: descartar ou gerar outro. Não tentar de novo. */
  | "id_recusado"
  | "ja_gravada"
  /** Vem `inspecaoId`, a que vale. */
  | "ja_inspecionado"
  | "saiu_da_ronda"
  | "perguntas_mudaram"
  | "checklist_mudou"
  /** Pode vir `rondaNova`, se há onde salvar no mês novo. */
  | "ronda_fechada"
  | "sem_permissao"
  /** A empresa foi suspensa: a fila para e espera; o item não é recusado. */
  | "empresa_suspensa"
  /** Qualquer outra regra: mostrar o `erro` e não tentar de novo. */
  | "recusada";

export type Recusada = {
  recusa: RecusaDaFila;
  /** A mesma frase que a tela de hoje mostra: o código não diz mais que ela. */
  erro: string;
  inspecaoId?: string;
};

/** As recusas que a regra já lança com nome, pelo nome. */
const COM_CODIGO: readonly RecusaDaFila[] = [
  "empresa_suspensa",
  "outra_conta",
  "pacote_vencido",
  "pacote_grande",
  "muitos_pacotes",
  "id_recusado",
  "ja_gravada",
  "ja_inspecionado",
  "saiu_da_ronda",
  "perguntas_mudaram",
  "checklist_mudou",
  "ronda_fechada",
];

/**
 * A recusa esperada vira um código estável, para a fila do aparelho decidir
 * sem ler a frase. Null: não é recusa, é falha; quem chamou relança, e a fila
 * tenta de novo.
 */
export function recusaDaFila(erro: unknown): Recusada | null {
  if (erro instanceof AcessoNegado) {
    return { recusa: "sem_permissao", erro: erro.message };
  }
  if (!(erro instanceof RegraDeNegocio)) return null;
  const inspecaoId = (erro as { inspecaoId?: unknown }).inspecaoId;
  const recusa = COM_CODIGO.find((c) => c === erro.campo) ?? "recusada";
  return {
    recusa,
    // A fila da empresa lança a frase de formulário; no aparelho vale a outra.
    erro:
      recusa === "empresa_suspensa"
        ? EMPRESA_SUSPENSA_NO_APARELHO
        : erro.message,
    ...(typeof inspecaoId === "string" && { inspecaoId }),
  };
}
