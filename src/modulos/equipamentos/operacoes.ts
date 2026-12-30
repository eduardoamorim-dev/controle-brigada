import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { type Datas, lerTexto } from "./cadastro";
import {
  achar,
  acharUm,
  acharUmEmUso,
  anotar,
  auditar,
  destino,
  EDITAR,
  type Endereco,
  enderecos,
  exigirEmAlgumLugar,
  exigirNaoRetirado,
  guardarEnvio,
  jaEnviado,
  lerChave,
  lerId,
  localAberto,
  MUDOU,
  RETIRAR,
  SEM_ESTE,
} from "./comum";
import {
  conferirDatas,
  type Data,
  DO_PRAZO,
  hojeEmBrasilia,
  MOTIVOS_DE_RETIRADA,
  PRAZOS,
  type Prazo,
  SELECAO_POR_VEZ,
} from "./regras";
import { equipamento, prazo } from "./schema";

const proximaVersao = sql`${equipamento.versao} + 1`;

/** O tamanho antes de ler um por um: a lista vem do navegador. */
function lerSelecao<T>(lista: T[]): T[] {
  if (!Array.isArray(lista) || lista.length === 0) {
    throw new RegraDeNegocio("Escolha pelo menos um equipamento.");
  }
  if (lista.length > SELECAO_POR_VEZ) {
    throw new RegraDeNegocio(
      `São no máximo ${SELECAO_POR_VEZ} equipamentos por vez.`,
    );
  }
  return lista;
}

/** O local; com o prédio e a unidade quando são outros que os de onde saiu. */
function nomeDoDestino(para: Endereco, de: Endereco[]): string {
  const outro = (campo: "unidade" | "edificacao") =>
    de.length === 0 || de.some((d) => d[campo] !== para[campo]);
  return [
    para.caminho.at(-1),
    ...(outro("edificacao") || outro("unidade") ? [para.edificacao] : []),
    ...(outro("unidade") ? [para.unidade] : []),
  ].join(", ");
}

const emPortugues = (data: Data) => data.split("-").reverse().join("/");

export type Servico = {
  /** Um uuid por janela aberta: o mesmo envio de novo não grava outra vez. */
  chave: string;
  ids: string[];
  feitoEm: string;
  /** Um por prazo marcado. */
  servicos: { prazo: string; venceEm: string }[];
  empresa?: string;
  voltouAoUso?: boolean;
};

/**
 * Registra o que foi feito em um ou vários do mesmo tipo. Cada serviço vale só
 * para quem tem aquele prazo (a inspeção do CO₂, só nos de CO₂).
 */
export async function registrarServico(
  ator: Ator,
  dados: Servico,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ quantidade: number; codigos: string[] }> {
  exigirEmAlgumLugar(ator, EDITAR);
  const ids = [...new Set(lerSelecao(dados.ids))];
  for (const id of ids) lerId(id, SEM_ESTE);
  const chave = lerChave(dados.chave);
  if (dados.servicos.length === 0 || dados.servicos.length > PRAZOS.length) {
    throw new RegraDeNegocio("Marque pelo menos um serviço.", "servico");
  }
  const { feitoEm } = dados;
  if (!feitoEm) throw new RegraDeNegocio("Informe quando foi.", "feitoEm");
  const empresa = lerTexto(dados.empresa, 120, "empresa");
  const servicos = dados.servicos.map((s) => {
    const qual = PRAZOS.find((p) => p === s.prazo);
    if (!qual) throw new RegraDeNegocio("Serviço desconhecido.", "servico");
    if (!s.venceEm) {
      throw new RegraDeNegocio("Informe o vencimento.", `${qual}.venceEm`);
    }
    const falha = conferirDatas(qual, { feitoEm, venceEm: s.venceEm }, hoje);
    if (falha) {
      const campo = falha.campo === "feitoEm" ? "feitoEm" : `${qual}.venceEm`;
      throw new RegraDeNegocio(falha.mensagem, campo);
    }
    return { prazo: qual, venceEm: s.venceEm };
  });

  const pedido = {
    chave,
    acao: "servico",
    destinoId: null,
    conteudo: {
      ids: [...ids].sort(),
      feitoEm,
      servicos: [...servicos].sort((a, b) => a.prazo.localeCompare(b.prazo)),
      empresa,
      voltouAoUso: Boolean(dados.voltouAoUso),
    },
  } as const;

  return naFila(ator, async (tx, ator) => {
    const repetido = await jaEnviado(tx, ator, pedido);
    if (repetido) {
      return {
        quantidade: repetido.codigos.length,
        codigos: repetido.codigos,
      };
    }
    const lista = await achar(tx, ator, EDITAR, ids);
    exigirNaoRetirado(lista);
    if (new Set(lista.map((e) => e.tipo)).size > 1) {
      throw new RegraDeNegocio("Escolha equipamentos de um mesmo tipo.");
    }
    const atuais = await tx
      .select()
      .from(prazo)
      .where(and(inArray(prazo.equipamentoId, ids), eq(prazo.ativo, true)));
    const feitos = new Map<string, Record<string, unknown>[]>();
    for (const s of servicos) {
      const alvos = atuais.filter((p) => p.tipo === s.prazo);
      for (const p of alvos) {
        // Também a data IGUAL: duas pessoas registrando o mesmo serviço
        // trocariam o vencimento sem aviso e dobrariam o histórico. O reenvio
        // do mesmo pedido nem chega aqui: a chave responde antes.
        // PROVISÓRIO: quem regravava a data para mudar o vencimento passa a
        // usar Corrigir data. Um do lote com a data já gravada recusa o lote.
        if (p.feitoEm && p.feitoEm >= feitoEm) {
          const codigo = lista.find((e) => e.id === p.equipamentoId)?.codigo;
          throw new RegraDeNegocio(
            `${lista.length > 1 ? `${codigo}: já` : "Já"} há ${DO_PRAZO[s.prazo].um} em ${emPortugues(p.feitoEm)}. Para acertar uma data, use Corrigir data.`,
            "feitoEm",
          );
        }
        feitos.set(p.equipamentoId, [
          ...(feitos.get(p.equipamentoId) ?? []),
          {
            prazo: s.prazo,
            feitoEm,
            venceEm: s.venceEm,
            antes: { feitoEm: p.feitoEm, venceEm: p.venceEm },
          },
        ]);
      }
      if (alvos.length > 0) {
        await tx
          .update(prazo)
          .set({ feitoEm, venceEm: s.venceEm })
          .where(
            and(
              eq(prazo.tipo, s.prazo),
              inArray(
                prazo.equipamentoId,
                alvos.map((p) => p.equipamentoId),
              ),
            ),
          );
      }
    }
    const mexidos = lista.filter((e) => feitos.has(e.id));
    if (mexidos.length === 0) {
      throw new RegraDeNegocio("Nenhum deles tem este serviço.", "servico");
    }
    const idsMexidos = mexidos.map((e) => e.id);
    await tx
      .update(equipamento)
      .set({ versao: proximaVersao })
      .where(inArray(equipamento.id, idsMexidos));
    const voltam = dados.voltouAoUso
      ? mexidos.filter((e) => e.situacao === "manutencao").map((e) => e.id)
      : [];
    if (voltam.length > 0) {
      await tx
        .update(equipamento)
        .set({
          situacao: "em_uso",
          manutencaoDesde: null,
          manutencaoEmpresa: null,
        })
        .where(inArray(equipamento.id, voltam));
    }
    await anotar(
      tx,
      ator,
      "servico",
      idsMexidos.map((equipamentoId) => ({
        equipamentoId,
        dados: {
          servicos: feitos.get(equipamentoId),
          ...(empresa && { empresa }),
          ...(voltam.includes(equipamentoId) && { voltouAoUso: true }),
        },
      })),
    );
    const codigos = mexidos.map((e) => e.codigo);
    await guardarEnvio(tx, ator, pedido, idsMexidos, codigos);
    await auditar(tx, ator, ip, "equipamento.servico", idsMexidos, {
      feitoEm,
      servicos,
    });
    return { quantidade: mexidos.length, codigos };
  });
}

/** Acerta (ou informa) as datas de um prazo, guardando as antigas. */
export async function corrigirData(
  ator: Ator,
  id: string,
  dados: Datas & { prazo: string; versao: number },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ prazo: Prazo }> {
  exigirEmAlgumLugar(ator, EDITAR);
  lerId(id, SEM_ESTE);
  const qual = PRAZOS.find((p) => p === dados.prazo);
  if (!qual) throw new RegraDeNegocio(MUDOU);
  const feitoEm = dados.feitoEm || null;
  const venceEm = dados.venceEm || null;
  const falha = conferirDatas(qual, { feitoEm, venceEm }, hoje);
  if (falha) throw new RegraDeNegocio(falha.mensagem, falha.campo);

  return naFila(ator, async (tx, ator) => {
    await acharUmEmUso(tx, ator, EDITAR, id, dados.versao);
    const daqui = and(
      eq(prazo.equipamentoId, id),
      eq(prazo.tipo, qual),
      eq(prazo.ativo, true),
    );
    const [antes] = await tx.select().from(prazo).where(daqui);
    if (!antes) throw new RegraDeNegocio(MUDOU);
    await tx.update(prazo).set({ feitoEm, venceEm }).where(daqui);
    await tx
      .update(equipamento)
      .set({ versao: proximaVersao })
      .where(eq(equipamento.id, id));
    const registro = {
      prazo: qual,
      antes: { feitoEm: antes.feitoEm, venceEm: antes.venceEm },
      depois: { feitoEm, venceEm },
    };
    await anotar(tx, ator, "data_corrigida", [
      { equipamentoId: id, dados: registro },
    ]);
    await auditar(tx, ator, ip, "equipamento.data_corrigida", [id], registro);
    return { prazo: qual };
  });
}

/** Muda o local de um ou vários. Todos ou nenhum. */
export async function moverEquipamentos(
  ator: Ator,
  dados: {
    chave: string;
    itens: { id: string; versao: number }[];
    localId: string;
    /** Só vale com um: o antigo não serve no lugar novo. */
    referencia?: string;
  },
  ip: string,
): Promise<{ quantidade: number; codigos: string[]; onde: string }> {
  exigirEmAlgumLugar(ator, EDITAR);
  const itens = lerSelecao(dados.itens);
  const versoes = new Map(itens.map((i) => [lerId(i.id, SEM_ESTE), i.versao]));
  const localId = lerId(dados.localId, "Escolha o local.", "localId");
  const referencia =
    versoes.size === 1 ? lerTexto(dados.referencia, 120, "referencia") : null;

  const chave = lerChave(dados.chave);

  // As versões ficam de fora: a tela pode tê-las relido após o primeiro envio.
  const pedido = {
    chave,
    acao: "mover",
    destinoId: localId,
    conteudo: { ids: [...versoes.keys()].sort(), referencia },
  } as const;

  return naFila(ator, async (tx, ator) => {
    const repetido = await jaEnviado(tx, ator, pedido);
    if (repetido) {
      // Antes de conferir a versão: a primeira vez já a avançou.
      const onde = (await enderecos(tx, [localId])).get(localId);
      return {
        quantidade: repetido.codigos.length,
        codigos: repetido.codigos,
        onde: onde ? nomeDoDestino(onde, []) : "",
      };
    }
    const lista = await achar(tx, ator, EDITAR, [...versoes.keys()]);
    // Antes da versão: retirar sobe a versão, e "isto mudou" não diria qual
    // saiu de uso.
    exigirNaoRetirado(lista);
    if (lista.some((e) => e.versao !== versoes.get(e.id))) {
      throw new RegraDeNegocio(MUDOU);
    }
    const novo = await destino(tx, ator, EDITAR, localId);
    const movem = lista.filter((e) => e.localId !== localId);
    if (movem.length === 0) {
      throw new RegraDeNegocio(
        lista.length === 1
          ? "Ele já está neste local."
          : "Eles já estão neste local.",
        "localId",
      );
    }
    const ids = movem.map((e) => e.id);
    const nomes = await enderecos(tx, [
      localId,
      ...movem.map((e) => e.localId),
    ]);
    await tx
      .update(equipamento)
      .set({
        localId,
        edificacaoId: novo.edificacaoId,
        referencia,
        versao: proximaVersao,
      })
      .where(inArray(equipamento.id, ids));
    await anotar(
      tx,
      ator,
      "movido",
      movem.map((e) => ({
        equipamentoId: e.id,
        // O endereço como era no dia: renomear depois não muda o histórico.
        // O id vai junto: nome muda, e a ronda precisa saber de onde saiu.
        dados: {
          de: nomes.get(e.localId),
          para: nomes.get(localId),
          deLocalId: e.localId,
          paraLocalId: localId,
          deEdificacaoId: e.edificacaoId,
          paraEdificacaoId: novo.edificacaoId,
        },
      })),
    );
    const codigos = movem.map((e) => e.codigo);
    await guardarEnvio(tx, ator, pedido, ids, codigos);
    await auditar(tx, ator, ip, "equipamento.movido", ids, {
      para: localId,
      de: [...new Set(movem.map((e) => e.localId))],
    });
    const para = nomes.get(localId);
    const de = movem.flatMap((e) => nomes.get(e.localId) ?? []);
    return {
      quantidade: movem.length,
      codigos,
      onde: para ? nomeDoDestino(para, de) : novo.nome,
    };
  });
}

export async function enviarParaManutencao(
  ator: Ator,
  id: string,
  dados: { versao: number; empresa?: string },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ codigo: string }> {
  exigirEmAlgumLugar(ator, EDITAR);
  lerId(id, SEM_ESTE);
  const empresa = lerTexto(dados.empresa, 120, "empresa");
  return naFila(ator, async (tx, ator) => {
    const atual = await acharUmEmUso(tx, ator, EDITAR, id, dados.versao);
    if (atual.situacao !== "em_uso") throw new RegraDeNegocio(MUDOU);
    await tx
      .update(equipamento)
      .set({
        situacao: "manutencao",
        manutencaoDesde: hoje,
        manutencaoEmpresa: empresa,
        versao: atual.versao + 1,
      })
      .where(eq(equipamento.id, id));
    await anotar(tx, ator, "manutencao", [
      { equipamentoId: id, dados: empresa ? { empresa } : undefined },
    ]);
    await auditar(tx, ator, ip, "equipamento.manutencao", [id]);
    return { codigo: atual.codigo };
  });
}

export async function voltarDaManutencao(
  ator: Ator,
  id: string,
  dados: { versao: number },
  ip: string,
): Promise<{ codigo: string }> {
  exigirEmAlgumLugar(ator, EDITAR);
  lerId(id, SEM_ESTE);
  return naFila(ator, async (tx, ator) => {
    const atual = await acharUmEmUso(tx, ator, EDITAR, id, dados.versao);
    if (atual.situacao !== "manutencao") throw new RegraDeNegocio(MUDOU);
    await tx
      .update(equipamento)
      .set({
        situacao: "em_uso",
        manutencaoDesde: null,
        manutencaoEmpresa: null,
        versao: atual.versao + 1,
      })
      .where(eq(equipamento.id, id));
    await anotar(tx, ator, "voltou_da_manutencao", [{ equipamentoId: id }]);
    await auditar(tx, ator, ip, "equipamento.voltou_da_manutencao", [id]);
    return { codigo: atual.codigo };
  });
}

/** Tira das listas e dos prazos. Nada se apaga. */
export async function retirarDeUso(
  ator: Ator,
  id: string,
  dados: { versao: number; motivo: string; observacao?: string },
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ codigo: string }> {
  exigirEmAlgumLugar(ator, RETIRAR);
  lerId(id, SEM_ESTE);
  const motivo = MOTIVOS_DE_RETIRADA.find((m) => m === dados.motivo);
  if (!motivo) throw new RegraDeNegocio("Escolha o motivo.", "motivo");
  const observacao = lerTexto(dados.observacao, 500, "observacao");
  if (motivo === "outro" && !observacao) {
    throw new RegraDeNegocio("Conte o motivo.", "observacao");
  }
  return naFila(ator, async (tx, ator) => {
    const atual = await acharUm(tx, ator, RETIRAR, id, dados.versao);
    if (atual.situacao === "retirado") throw new RegraDeNegocio(MUDOU);
    await tx
      .update(equipamento)
      .set({
        situacao: "retirado",
        retiradoEm: hoje,
        retiradoMotivo: motivo,
        retiradoObservacao: observacao,
        manutencaoDesde: null,
        manutencaoEmpresa: null,
        versao: atual.versao + 1,
      })
      .where(eq(equipamento.id, id));
    // A observação fica só no equipamento: o histórico não se apaga.
    await anotar(tx, ator, "retirado", [
      { equipamentoId: id, dados: { motivo } },
    ]);
    await auditar(tx, ator, ip, "equipamento.retirado", [id], { motivo });
    return { codigo: atual.codigo };
  });
}

/** Com o local arquivado, é preciso dizer onde ele vai ficar. */
export async function voltarAoUso(
  ator: Ator,
  id: string,
  dados: { versao: number; localId?: string; referencia?: string },
  ip: string,
): Promise<{ codigo: string; onde: string }> {
  exigirEmAlgumLugar(ator, RETIRAR);
  lerId(id, SEM_ESTE);
  const escolhido = dados.localId
    ? lerId(dados.localId, "Escolha o local.", "localId")
    : null;
  const referencia = lerTexto(dados.referencia, 120, "referencia");
  return naFila(ator, async (tx, ator) => {
    const atual = await acharUm(tx, ator, RETIRAR, id, dados.versao);
    if (atual.situacao !== "retirado") throw new RegraDeNegocio(MUDOU);
    // Só se muda de lugar quando o antigo não existe mais; com ele aberto, o
    // equipamento volta para lá. PROVISÓRIO.
    const antigoAberto = await localAberto(tx, atual.localId);
    if (!escolhido && !antigoAberto) {
      throw new RegraDeNegocio(
        "O lugar onde ele ficava está arquivado. Escolha outro.",
        "localId",
      );
    }
    const novo =
      escolhido && !antigoAberto
        ? await destino(tx, ator, RETIRAR, escolhido)
        : null;
    const mudou = novo !== null && novo.id !== atual.localId;
    await tx
      .update(equipamento)
      .set({
        situacao: "em_uso",
        retiradoEm: null,
        retiradoMotivo: null,
        retiradoObservacao: null,
        // Em outro lugar, o ponto de referência antigo não serve mais.
        ...(mudou &&
          novo && {
            localId: novo.id,
            edificacaoId: novo.edificacaoId,
            referencia,
          }),
        versao: atual.versao + 1,
      })
      .where(eq(equipamento.id, id));
    let lugares: Record<string, unknown> | undefined;
    if (mudou && novo) {
      const nomes = await enderecos(tx, [atual.localId, novo.id]);
      lugares = {
        de: nomes.get(atual.localId),
        para: nomes.get(novo.id),
        deLocalId: atual.localId,
        paraLocalId: novo.id,
        deEdificacaoId: atual.edificacaoId,
        paraEdificacaoId: novo.edificacaoId,
      };
    }
    await anotar(tx, ator, "voltou_ao_uso", [
      { equipamentoId: id, dados: lugares },
    ]);
    await auditar(tx, ator, ip, "equipamento.voltou_ao_uso", [id], {
      ...(mudou && novo && { de: atual.localId, para: novo.id }),
    });
    // O recado diz onde ficou: a escolha é ignorada quando o antigo existe.
    const ficou = mudou && novo ? novo.id : atual.localId;
    const endereco = (await enderecos(tx, [ficou])).get(ficou);
    return {
      codigo: atual.codigo,
      onde: endereco ? nomeDoDestino(endereco, []) : "",
    };
  });
}
