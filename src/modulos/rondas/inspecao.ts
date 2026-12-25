import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { ErroDeBanco } from "@/db/erros";
import { resumoDe } from "@/modulos/comum/resumo";
import { anotar } from "@/modulos/equipamentos/comum";
import type { Tipo } from "@/modulos/equipamentos/regras";
import { naFila } from "@/modulos/organizacoes/equipe";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { type Item, itensQueValem } from "./checklists";
import {
  acharEquipamento,
  auditar,
  exigirEmAlgumLugar,
  lerTexto,
  nomesDosUsuarios,
  pavimentos,
  RECARREGUE,
} from "./comum";
import { lerListaDeFotos, usarFotos } from "./fotos";
import { fimDoMes, naRonda, type Ronda } from "./lista";
import { lerTipo, versao, vigente } from "./modelos";
import { abrirOuSomar } from "./ncs";
import { conferirPacote, horaEmQueFoiFeita } from "./pacote";
import { hojeDasRondas, RESPOSTAS, rondaAberta, somarAoMes } from "./regras";
import {
  inspecao,
  naoConformidade,
  type RespostaGravada,
  ronda,
  rondaPavimento,
} from "./schema";

const VER = "rondas.ver" as const;
const INSPECIONAR = "rondas.inspecionar" as const;

const SAIU = "Este equipamento saiu da ronda.";
export const JA_GRAVADA =
  "O primeiro envio já foi gravado, e estas mudanças não. Confira como ficou antes de enviar de novo.";

const nomeDoMes = (mes: string) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(`${mes}-01T12:00:00Z`),
  );

/**
 * A ronda aberta e o equipamento nela, para quem pode inspecionar ali. É a
 * conferência comum à inspeção e ao "sem acesso".
 */
export async function alvoNaRonda(
  tx: Transacao,
  ator: Ator,
  rondaId: string,
  equipamentoId: string,
) {
  const alvo = await acharEquipamento(
    tx,
    ator,
    equipamentoId,
    VER,
    INSPECIONAR,
  );
  const [r] = await tx.select().from(ronda).where(eq(ronda.id, rondaId));
  if (!r) throw new RegraDeNegocio(RECARREGUE);
  if (!rondaAberta(r, hojeDasRondas())) {
    throw new RegraDeNegocio(
      `A ronda de ${nomeDoMes(r.mes)} fechou, e esta inspeção não pôde entrar.`,
      "ronda_fechada",
    );
  }
  const alcance = await alcanceDaEdificacao(ator, alvo.edificacaoId, tx);
  if (!alcance?.unidadeId || !naRonda(r, alvo, alcance.unidadeId)) {
    throw new RegraDeNegocio(SAIU, "saiu_da_ronda");
  }
  const pavimento = (await pavimentos(tx, [alvo.localId])).get(alvo.localId);
  if (!pavimento) throw new RegraDeNegocio(SAIU, "saiu_da_ronda");
  return { r, alvo, alcance, pavimento };
}

/** Quem inspeciona em um pavimento livre passa a ser quem o faz. */
export function pegarSeLivre(
  tx: Transacao,
  ator: Ator,
  r: Ronda,
  pavimentoId: string,
  edificacaoId: string,
) {
  return tx
    .insert(rondaPavimento)
    .values({
      organizacaoId: ator.organizacaoId,
      rondaId: r.id,
      pavimentoId,
      edificacaoId,
      membroIds: [ator.membroId],
    })
    .onConflictDoUpdate({
      target: [rondaPavimento.rondaId, rondaPavimento.pavimentoId],
      set: { membroIds: [ator.membroId], definido: false },
      // Só o que está sem ninguém: deixado livre ou herdado vazio.
      setWhere: sql`${rondaPavimento.membroIds} = '[]'::jsonb`,
    });
}

const forma = z.object({
  id: z.guid(),
  rondaId: z.guid(),
  equipamentoId: z.guid(),
  checklistVersao: z.number().int().positive(),
  comecouEm: z.iso.datetime(),
  aberta: z.enum(["lista", "qr"]),
  /** O que a câmera leu. Sem bater com o do equipamento, conta como "lista". */
  codigoLido: z.string().max(64).optional(),
  observacao: z.string().optional(),
  /** Só ao inspecionar de novo. */
  motivoDeRefazer: z.string().optional(),
  respostas: z
    .array(
      z.object({
        itemId: z.string().max(60),
        resposta: z.enum(RESPOSTAS),
        porque: z.string().optional(),
        observacao: z.string().optional(),
        fotoIds: z.array(z.string()).optional(),
      }),
    )
    .min(1)
    .max(30),
  /** A versão do equipamento que a tela de inspeção leu. */
  equipamentoVersao: z.number().int().optional(),
  /** Itens não críticos em que se pediu não-conformidade. */
  abrirNc: z.array(z.string().max(60)).max(30).optional(),
  /**
   * Só na inspeção feita sem sinal: de qual pacote ela saiu (pacote.ts).
   * Entra no resumo do pedido, que a fila do aparelho reenvia igual.
   */
  pacote: z
    .object({
      pavimentoId: z.guid(),
      saiuEm: z.iso.datetime(),
      valeAte: z.iso.datetime(),
      chaveLocal: z.string().max(64),
      selo: z.string().max(64),
    })
    .optional(),
  /**
   * Só com `pacote`: a hora do APARELHO ao concluir. Não é gravada como veio:
   * serve para medir quanto tempo passou até o envio (pacote.ts).
   */
  feitaEm: z.iso.datetime().optional(),
  /**
   * Só com `pacote`: a inspeção foi preenchida na página que abre sem rede e
   * SEM conferir a sessão (/rondas/sem-sinal). O aparelho só sabia de quem era
   * o pacote guardado, não quem estava com ele na mão. O servidor não tem como
   * conferir isso e não muda regra nenhuma por causa disso: só anota na
   * auditoria, para quem investiga depois. Só o valor `true`: ausente é o
   * normal, e qualquer outra coisa é pedido torto.
   */
  semSessao: z.literal(true).optional(),
});

export type PedidoDeInspecao = z.input<typeof forma>;

/** Quanto dura o rascunho no aparelho. */
const DIAS_DA_VERSAO_ANTERIOR = 7;

/**
 * A vigente, ou a anterior se foi trocada há pouco: quem começou antes da
 * publicação termina com o que viu, e ninguém escolhe uma versão antiga para
 * fugir de um item novo.
 */
async function versaoAceita(
  tx: Transacao,
  ator: Ator,
  tipo: Tipo,
  numero: number,
) {
  const atual = await vigente(tx, ator, tipo);
  if (numero === atual.versao) return atual;
  const recente =
    Date.now() - atual.publicadoEm.getTime() <
    DIAS_DA_VERSAO_ANTERIOR * 24 * 60 * 60 * 1000;
  const anterior =
    numero === atual.versao - 1 && recente
      ? await versao(tx, tipo, numero)
      : undefined;
  if (!anterior) {
    throw new RegraDeNegocio(
      "O checklist mudou. Abra o equipamento de novo e responda.",
      "checklist_mudou",
    );
  }
  return anterior;
}

/** Uma resposta para cada item que vale, e nada além. */
function conferirRespostas(
  itens: Item[],
  respostas: z.output<typeof forma>["respostas"],
  cadastroMudou: boolean,
): RespostaGravada[] {
  const dadas = new Map(respostas.map((r) => [r.itemId, r]));
  const valem = new Set(itens.map((i) => i.id));
  const sobra = respostas.some((r) => !valem.has(r.itemId));
  const falta = itens.some((i) => !dadas.has(i.id));
  // Quem respondeu tudo o que viu não pode ouvir que faltou responder.
  if (sobra || (falta && cadastroMudou)) {
    throw new RegraDeNegocio(
      "As perguntas deste equipamento mudaram enquanto você respondia. Responda as que faltam e salve de novo.",
      "perguntas_mudaram",
    );
  }
  if (falta || dadas.size !== respostas.length) {
    throw new RegraDeNegocio("Responda todas as perguntas.");
  }
  return itens.map((item) => {
    const r = dadas.get(item.id);
    if (!r) throw new RegraDeNegocio("Responda todas as perguntas.");
    const gravada: RespostaGravada = { itemId: item.id, resposta: r.resposta };
    if (r.resposta === "nao_se_aplica" && item.critico) {
      gravada.porque = lerTexto(r.porque, {
        min: 3,
        max: 200,
        recado: "Diga por que não se aplica.",
      });
    }
    if (r.resposta === "nao_conforme") {
      const fotoIds = lerListaDeFotos(r.fotoIds);
      if (fotoIds.length === 0) {
        throw new RegraDeNegocio("Tire uma foto do problema.");
      }
      gravada.fotoIds = fotoIds;
      const observacao = lerTexto(r.observacao ?? "", {
        max: 500,
        recado: "A observação tem até 500 letras.",
      });
      if (observacao) gravada.observacao = observacao;
    }
    return gravada;
  });
}

/** Outra inspeção vale; a tela oferece abri-la. */
export class JaInspecionado extends RegraDeNegocio {
  constructor(
    mensagem: string,
    readonly inspecaoId: string,
  ) {
    super(mensagem, "ja_inspecionado");
  }
}

export type Salva = {
  id: string;
  codigo: string;
  /** Números das não-conformidades abertas ou que receberam a foto. */
  naoConformidades: number[];
};

export function salvarInspecao(
  ator: Ator,
  pedido: PedidoDeInspecao,
  ip: string,
  /**
   * Só na fila: a hora do aparelho NESTE envio. Fica fora do pedido de
   * propósito: muda a cada tentativa, e o pedido tem de chegar sempre igual
   * para o reenvio responder igual.
   */
  agoraDoAparelho?: unknown,
): Promise<Salva> {
  exigirEmAlgumLugar(ator, INSPECIONAR);
  const lido = forma.safeParse(pedido);
  if (!lido.success) throw new RegraDeNegocio(RECARREGUE);
  const p = lido.data;
  const resumo = resumoDe("rondas:resumo-da-inspecao", p);

  const gravar = naFila(ator, async (tx, atual) => {
    const [antes] = await tx
      .select()
      .from(inspecao)
      .where(eq(inspecao.id, p.id));
    if (antes) {
      if (antes.atorUsuarioId !== atual.usuarioId) {
        throw new RegraDeNegocio(RECARREGUE, "id_recusado");
      }
      if (antes.resumo !== resumo)
        throw new RegraDeNegocio(JA_GRAVADA, "ja_gravada");
      // Reenvio do mesmo: a mesma resposta, sem gravar nada.
      const alvo = await acharEquipamento(
        tx,
        atual,
        antes.equipamentoId,
        VER,
        INSPECIONAR,
      );
      const { rows } = await tx.execute(numerosDaInspecao(antes.id));
      return {
        id: antes.id,
        codigo: alvo.codigo,
        naoConformidades: (rows as { numero: number }[]).map((l) => l.numero),
      };
    }

    // Depois do reenvio, que responde igual mesmo com o pacote já vencido, e
    // antes de qualquer leitura: pacote de outra conta não aprende nada.
    if (p.pacote) conferirPacote(atual, { ...p, pacote: p.pacote });

    const { r, alvo, pavimento } = await alvoNaRonda(
      tx,
      atual,
      p.rondaId,
      p.equipamentoId,
    );
    // O pacote é de um pavimento: equipamento que não está nele (mudou de
    // andar, ou o pacote é de outro) não entra por ele.
    if (p.pacote && p.pacote.pavimentoId !== pavimento.id) {
      throw new RegraDeNegocio(SAIU, "saiu_da_ronda");
    }
    const [valida] = await tx
      .select()
      .from(inspecao)
      .where(
        and(
          eq(inspecao.rondaId, r.id),
          eq(inspecao.equipamentoId, alvo.id),
          isNull(inspecao.substituidaPor),
        ),
      );
    let motivo: string | undefined;
    if (valida) {
      if (p.motivoDeRefazer === undefined) {
        const veNomes = await podeVerNomes(tx, atual, alvo.edificacaoId);
        const nome = veNomes
          ? (await nomesDosUsuarios(tx, [valida.atorUsuarioId])).get(
              valida.atorUsuarioId,
            )
          : undefined;
        const hora = new Intl.DateTimeFormat("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "America/Sao_Paulo",
        }).format(valida.salvaEm);
        throw new JaInspecionado(
          `${nome ?? "Outra pessoa"} já inspecionou este, às ${hora}.`,
          valida.id,
        );
      }
      motivo = lerTexto(p.motivoDeRefazer, {
        min: 3,
        max: 200,
        recado: "Diga por que inspecionar de novo.",
        campo: "motivoDeRefazer",
      });
      // Antes de inserir a nova: só pode haver uma válida.
      await tx
        .update(inspecao)
        .set({ substituidaPor: p.id, motivoDaSubstituicao: motivo })
        .where(eq(inspecao.id, valida.id));
    }

    const lista = await versaoAceita(
      tx,
      atual,
      lerTipo(r.tipo),
      p.checklistVersao,
    );
    const itens = itensQueValem(lista.itens, alvo.atributos);
    const respostas = conferirRespostas(
      itens,
      p.respostas,
      p.equipamentoVersao !== undefined && p.equipamentoVersao !== alvo.versao,
    );
    const falhas = respostas.filter((x) => x.resposta === "nao_conforme");
    const observacao = lerTexto(p.observacao ?? "", {
      max: 500,
      recado: "A observação tem até 500 letras.",
    });

    // A hora em que foi feita só existe na fila, e é do servidor: a do
    // aparelho entra só como tempo decorrido. Fora da janela fica vazia, e a
    // inspeção entra com a hora da chegada.
    // O "agora" da conta é o da transação, o mesmo que o banco grava como
    // hora da chegada: com o relógio do processo, um envio feito na hora
    // daria uma hora "feita" alguns milésimos depois da chegada.
    let feitaEm: Date | null = null;
    if (p.pacote) {
      const { rows } = await tx.execute<{ agora: Date | string }>(
        sql`select now() as agora`,
      );
      feitaEm = horaEmQueFoiFeita(
        {
          feitaEm: p.feitaEm,
          agoraDoAparelho,
          pacote: p.pacote,
          mes: r.mes,
        },
        new Date(rows[0].agora),
      );
    }
    await tx.insert(inspecao).values({
      id: p.id,
      organizacaoId: atual.organizacaoId,
      rondaId: r.id,
      equipamentoId: alvo.id,
      edificacaoId: alvo.edificacaoId,
      pavimentoId: pavimento.id,
      checklistVersao: lista.versao,
      respostas,
      naoConformes: falhas.length,
      observacao: observacao || null,
      atorUsuarioId: atual.usuarioId,
      // O relógio é do aparelho: fica dentro do mês da ronda e não passa de
      // agora.
      comecouEm: new Date(
        Math.min(
          Math.max(
            Date.parse(p.comecouEm),
            fimDoMes(somarAoMes(r.mes, -1)).getTime(),
          ),
          Date.now(),
        ),
      ),
      // A palavra do navegador não basta: o código lido tem de ser o daqui.
      aberta: p.aberta === "qr" && p.codigoLido === alvo.qr ? "qr" : "lista",
      resumo,
      origem: p.pacote ? "fila" : "tela",
      // Cinto e suspensório: a conta já usa o relógio da transação, mas o
      // banco recusa hora feita depois da chegada, e erro cru faria a fila
      // do aparelho repetir para sempre. Aqui ela nunca passa de now().
      feitaEm: feitaEm
        ? sql`least(${feitaEm.toISOString()}::timestamptz, now())`
        : null,
    });

    const numeros: number[] = [];
    const nomes: string[] = [];
    const pedidas = new Set(p.abrirNc ?? []);
    // Problema já aberto: a foto nova entra nele, crítico ou não.
    const abertos = new Set(
      (
        await tx
          .select({ itemId: naoConformidade.itemId })
          .from(naoConformidade)
          .where(
            and(
              eq(naoConformidade.equipamentoId, alvo.id),
              ne(naoConformidade.situacao, "concluida"),
            ),
          )
      ).map((n) => n.itemId),
    );
    for (const falha of falhas) {
      const item = itens.find((i) => i.id === falha.itemId) as Item;
      nomes.push(item.problema);
      const fotoIds = falha.fotoIds ?? [];
      const aberto = abertos.has(item.id);
      const quer = aberto || item.critico || pedidas.has(item.id);
      // Falha crítica abre mesmo sem a permissão de abrir.
      if (!aberto && !item.critico && pedidas.has(item.id)) {
        const alcance = await alcanceDaEdificacao(atual, alvo.edificacaoId, tx);
        if (!alcance || !pode(atual, "nao_conformidades.abrir", alcance)) {
          throw new RegraDeNegocio(
            "Você não pode abrir não-conformidade aqui.",
          );
        }
      }
      if (!quer) {
        await usarFotos(tx, atual, alvo.id, fotoIds, { inspecaoId: p.id });
        continue;
      }
      const nc = await abrirOuSomar(tx, atual, ip, {
        equipamentoId: alvo.id,
        edificacaoId: alvo.edificacaoId,
        itemId: item.id,
        titulo: item.problema,
        gravidade: item.critico ? "alta" : "media",
        observacao: falha.observacao ?? null,
        fotoIds,
        inspecaoId: p.id,
        rondaId: r.id,
      });
      numeros.push(nc.numero);
    }

    await pegarSeLivre(tx, atual, r, pavimento.id, alvo.edificacaoId);
    await anotar(tx, atual, valida ? "inspecionado_de_novo" : "inspecionado", [
      {
        equipamentoId: alvo.id,
        dados: {
          problemas: nomes,
          inspecaoId: p.id,
          ...(valida && { substituida: valida.salvaEm.toISOString() }),
        },
      },
    ]);
    await auditar(tx, atual, ip, "inspecao.salva", "inspecao", p.id, {
      rondaId: r.id,
      equipamentoId: alvo.id,
      naoConformes: falhas.length,
      substituida: valida?.id,
      // Só na que veio da fila, para quem investiga depois.
      ...(p.pacote && {
        origem: "fila",
        feitaEm: feitaEm?.toISOString(),
        // "Não informada" é só a AUSÊNCIA: faltou a hora do envio, ou veio
        // só ela, sem a de concluir (a tela da etapa 1). Quem não mandou hora
        // não teve hora recusada, e a auditoria não se corrige depois.
        // Tudo o mais é "não aceita": as duas vieram e a conta caiu fora da
        // janela, ou a hora do envio veio em formato errado (número, objeto).
        // Quem investiga distingue "não mandou" de "mandou coisa torta".
        horaDoAparelho: feitaEm
          ? "aceita"
          : agoraDoAparelho == null ||
              (p.feitaEm === undefined && typeof agoraDoAparelho === "string")
            ? "nao_informada"
            : "nao_aceita",
        // Só quando o aparelho disse: a ausência não se anota.
        ...(p.semSessao && { semSessao: true }),
      }),
    });
    return { id: p.id, codigo: alvo.codigo, naoConformidades: numeros };
  });
  // O id é sorteado no aparelho. Se já é de uma inspeção que esta pessoa não
  // enxerga (de outra empresa), a chave primária recusa. A resposta é a mesma
  // de um id de colega: recusa definitiva, para a fila não repetir para
  // sempre, e sem dizer onde o id existe.
  return gravar.catch((erro: unknown) => {
    if (
      erro instanceof ErroDeBanco &&
      erro.code === "23505" &&
      erro.constraint === "inspecao_pkey"
    ) {
      throw new RegraDeNegocio(RECARREGUE, "id_recusado");
    }
    throw erro;
  });
}

async function podeVerNomes(tx: Transacao, ator: Ator, edificacaoId: string) {
  const alcance = await alcanceDaEdificacao(ator, edificacaoId, tx);
  return Boolean(alcance && pode(ator, "brigada.ver", alcance));
}

/** As não-conformidades que esta inspeção abriu ou em que somou foto. */
function numerosDaInspecao(inspecaoId: string) {
  return sql`
    select distinct n.numero from nao_conformidade n
     where n.inspecao_id = ${inspecaoId}
        or exists (select 1 from foto f
                    where f.nao_conformidade_id = n.id
                      and f.inspecao_id = ${inspecaoId})
     order by n.numero`;
}
