// Cada registro da auditoria em uma frase (docs/design/auditoria.md, seção 6).
// Sem servidor: a lista, os Detalhes e o CSV usam as mesmas. Os campos chegam
// com os nomes já resolvidos; o que vier faltando vira um texto genérico.

import type { Campos } from "@/modulos/auditoria/catalogo";
import { DO_PRAZO, DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import {
  MOTIVOS_SEM_ACESSO,
  type MotivoSemAcesso,
} from "@/modulos/rondas/regras";
import { MOTIVOS } from "../../equipamentos/textos";
import { nomeDoTipo } from "../../painel/textos";

export const DESCONHECIDA = "Alteração registrada";

const dia = (data?: string | null) =>
  data ? data.slice(0, 10).split("-").reverse().join("/") : "sem data";

const MES = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const mes = (m?: string) =>
  m ? MES.format(new Date(`${m.slice(0, 7)}-01T00:00:00Z`)) : "um mês";

const numero = new Intl.NumberFormat("pt-BR");

const maiuscula = (t: string) =>
  t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
const minuscula = (t: string) => t.toLocaleLowerCase("pt-BR");

const nomeado = (tipo: string, nome: string | null | undefined, sem: string) =>
  nome ? `${tipo} ${nome}` : sem;
const unidade = (n?: string | null) => nomeado("Unidade", n, "um lugar");
const edificacao = (n?: string | null) => nomeado("Edificação", n, "um lugar");
const local = (n?: string | null) => nomeado("Local", n, "um lugar");
const cargo = (n?: string | null) => nomeado("Cargo", n, "um cargo excluído");
const convite = (n?: string | null) => (n ? `Convite de ${n}` : "um convite");
/** Com o número depois de publicada; antes, o dia da reunião. */
const ata = (c: Campos) =>
  c.numero ? `ata nº ${c.numero}` : `ata da reunião de ${dia(c.data)}`;
const equipamento = (c: Campos) => c.alvo ?? "um equipamento";
const lugar = (n?: string | null) => n ?? "um lugar";
const pessoa = (n?: string | null) => n ?? "uma pessoa";
/** Sem lugar, o cargo vale na empresa inteira e a frase não diz nada. */
const em = (onde?: string | null) => (onde ? ` em ${onde}` : "");
const comCargo = (n?: string | null) =>
  n ? `com o cargo ${n}` : "com um cargo excluído";

/** "de extintores": o tipo, no plural, como se conta. */
const doTipo = (tipo?: Tipo) => (tipo ? DO_TIPO[tipo].varios : "equipamentos");
/** Sem contar nada, o nome que o resto do sistema usa: "alarme e detecção". */
const assunto = (tipo?: Tipo) => (tipo ? nomeDoTipo(tipo) : "equipamentos");

/** "Ronda de extintores de dezembro de 2026" */
const ronda = (c: Campos) => `ronda de ${assunto(c.tipo)} de ${mes(c.mes)}`;
const nc = (c: Campos) => `não-conformidade nº ${c.numero ?? "?"}`;
const motivoSemAcesso = (m?: string | null) =>
  MOTIVOS_SEM_ACESSO[m as MotivoSemAcesso];
const cadaQuanto = (n?: number) =>
  n === 0 ? "uma vez só" : n === 1 || !n ? "todo mês" : `a cada ${n} meses`;
const contado = (n: number, um: string, varios: string) =>
  `${numero.format(n)} ${n === 1 ? um : varios}`;

/** Com um equipamento, o código; em lote, a quantidade. */
// O código vai no masculino ("SIN-001 cadastrado"), como o resto do histórico;
// em lote, o particípio concorda com o nome do tipo.
const lote = (c: Campos, um: string, varios: string) => {
  if ((c.quantidade ?? 1) === 1) return `${equipamento(c)} ${um}`;
  const feminino = c.tipo && DO_TIPO[c.tipo].feminino;
  return `${numero.format(c.quantidade ?? 1)} ${doTipo(c.tipo)} ${feminino ? varios.replace(/os$/, "as") : varios}`;
};

const FRASES: Record<string, (c: Campos) => string> = {
  "empresa.criada": (c) =>
    `${nomeado("Empresa", c.alvo, "A empresa")} criada${c.onde ? `, com a unidade ${c.onde}` : ""}`,
  "empresa.suspensa": () => "O acesso da empresa foi suspenso pelo suporte",
  "empresa.reativada": () => "O acesso da empresa foi reativado pelo suporte",
  "empresa.dados_exportados": () =>
    "Os dados da empresa foram exportados pelo suporte",
  "empresa.dados_editados": (c) =>
    c.de && c.para
      ? `A empresa ${c.de} passou a se chamar ${c.para}`
      : "Dados da empresa editados",
  "unidade.criada": (c) => `${unidade(c.alvo)} criada`,
  "unidade.renomeada": (c) =>
    `${unidade(c.de)} passou a se chamar ${lugar(c.para)}`,
  "unidade.arquivada": (c) => `${unidade(c.alvo)} arquivada`,
  "unidade.reativada": (c) => `${unidade(c.alvo)} reativada`,
  "unidade.reordenadas": () => "Ordem das unidades mudou",
  "edificacao.criada": (c) =>
    `${edificacao(c.alvo)} criada${c.onde ? ` na unidade ${c.onde}` : ""}`,
  "edificacao.renomeada": (c) =>
    `${edificacao(c.de)} passou a se chamar ${lugar(c.para)}`,
  "edificacao.movida": (c) => {
    const { perderam = 0, ganharam = 0 } = c;
    const quantas = (n: number, um: string, varias: string) =>
      contado(n, `pessoa ${um}`, `pessoas ${varias}`);
    const perda = `${quantas(perderam, "perdeu", "perderam")} o acesso a ela`;
    const quem =
      perderam && ganharam
        ? `. ${perda} e ${numero.format(ganharam)} ${ganharam === 1 ? "ganhou" : "ganharam"}`
        : perderam
          ? `. ${perda}`
          : ganharam
            ? `. ${quantas(ganharam, "ganhou", "ganharam")} o acesso a ela`
            : "";
    return `${edificacao(c.alvo)} passou da unidade ${lugar(c.de)} para ${lugar(c.para)}${quem}`;
  },
  "edificacao.arquivada": (c) => `${edificacao(c.alvo)} arquivada`,
  "edificacao.reativada": (c) => `${edificacao(c.alvo)} reativada`,
  "edificacao.avcb_dispensado": (c) =>
    `${edificacao(c.alvo)} dispensada de AVCB e CLCB`,
  "edificacao.avcb_exigido": (c) =>
    `${edificacao(c.alvo)} voltou a ser cobrada por AVCB ou CLCB`,
  "edificacao.reordenadas": (c) =>
    `Ordem das edificações da unidade ${lugar(c.alvo)} mudou`,
  "local.criados": (c) =>
    (c.quantidade ?? 1) > 1
      ? `${numero.format(c.quantidade ?? 1)} locais criados em ${lugar(c.onde)}`
      : `${local(c.alvo)} criado em ${lugar(c.onde)}`,
  // Sem mudança de nome, o que mudou foi o tipo: "de" e "para" são os tipos.
  "local.editado": (c) =>
    c.alvo
      ? `${local(c.alvo)}: tipo mudou de ${c.de} para ${c.para}`
      : `${local(c.de)} passou a se chamar ${lugar(c.para)}`,
  "local.movido": (c) =>
    c.para
      ? `${local(c.alvo)} movido para ${c.para}`
      : `${local(c.alvo)} movido para ficar direto em ${lugar(c.onde)}`,
  "local.arquivado": (c) => `${local(c.alvo)} arquivado`,
  "local.reativado": (c) => `${local(c.alvo)} reativado`,
  "local.reordenados": (c) => `Ordem dos locais de ${lugar(c.onde)} mudou`,

  "cargo.criado": (c) =>
    `${cargo(c.alvo)} criado, com ${contado(c.quantidade ?? 0, "permissão", "permissões")}`,
  "cargo.editado": (c) => {
    const partes = [
      c.mais ? `${contado(c.mais, "permissão", "permissões")} a mais` : "",
      c.menos
        ? c.mais
          ? `${numero.format(c.menos)} a menos`
          : `${contado(c.menos, "permissão", "permissões")} a menos`
        : "",
    ].filter(Boolean);
    if (partes.length > 0) {
      return `${cargo(c.alvo)} editado: ${partes.join(", ")}`;
    }
    if (c.de && c.para) return `${cargo(c.de)} passou a se chamar ${c.para}`;
    if (c.descricaoMudou) {
      return c.alvo
        ? `Descrição do cargo ${c.alvo} mudou`
        : "Descrição de um cargo excluído mudou";
    }
    return `${cargo(c.alvo)} editado`;
  },
  // O comando do suporte só acrescenta permissões.
  "cargo.atualizado_pelo_suporte": (c) =>
    `${cargo(c.alvo)} atualizado pelo suporte${c.mais ? `: ${contado(c.mais, "permissão", "permissões")} a mais` : ""}`,
  "cargo.excluido": (c) => `${cargo(c.alvo)} excluído`,
  "cargo.atribuido": (c) =>
    `${pessoa(c.pessoa)} recebeu ${c.cargo ? `o cargo ${c.cargo}` : "um cargo excluído"}${em(c.onde)}`,
  "cargo.retirado": (c) =>
    `${pessoa(c.pessoa)} deixou de ter ${c.cargo ? `o cargo ${c.cargo}` : "um cargo excluído"}${em(c.onde)}`,

  "pessoa.acesso_criado": (c) =>
    `Acesso de ${pessoa(c.pessoa)} criado, ${comCargo(c.cargo)}${em(c.onde)} e senha provisória`,
  "pessoa.primeiro_acesso": (c) =>
    `${pessoa(c.pessoa)} entrou pela primeira vez e criou a própria senha`,
  "pessoa.senha_provisoria_gerada": (c) =>
    `Nova senha provisória gerada para ${pessoa(c.pessoa)}`,
  "pessoa.suspensa": (c) => `Acesso de ${pessoa(c.pessoa)} suspenso`,
  "pessoa.reativada": (c) => `Acesso de ${pessoa(c.pessoa)} reativado`,
  "pessoa.ficha_aberta": (c) => `Ficha de ${pessoa(c.pessoa)} aberta`,
  "pessoa.acesso_expirado": () =>
    "Um acesso com senha provisória venceu sem ser usado e foi encerrado",
  "pessoa.conta_apagada": () =>
    "A conta de uma pessoa foi apagada pelo suporte",
  "convite.enviado": (c) =>
    `Convite enviado para ${pessoa(c.pessoa)}, ${comCargo(c.cargo)}${em(c.onde)}`,
  "convite.reenviado": (c) => `${convite(c.pessoa)} enviado de novo`,
  // A folha de impressão grava a mesma ação do CSV, com `paraImprimir`.
  "relatorio.exportado": (c) =>
    c.paraImprimir === true
      ? `Relatório de ${c.alvo ?? "dados"} preparado para impressão`
      : `Relatório de ${c.alvo ?? "dados"} exportado`,
  "treinamento.tipo_criado": (c) =>
    `Tipo de treinamento ${c.alvo ?? ""} criado`,
  "treinamento.tipo_editado": (c) =>
    `Tipo de treinamento ${c.alvo ?? ""} editado`,
  "treinamento.criado": (c) =>
    `Treinamento ${c.alvo ?? ""} criado${em(c.onde)}`,
  "treinamento.editado": (c) =>
    `Treinamento ${c.alvo ?? ""} editado${em(c.onde)}`,
  "treinamento.participantes": (c) =>
    `Lista do treinamento ${c.alvo ?? ""} mudada${em(c.onde)}`,
  "treinamento.presenca": (c) =>
    `Presença marcada no treinamento ${c.alvo ?? ""}${em(c.onde)}`,
  "treinamento.presenca_confirmada": (c) =>
    `Presença confirmada no treinamento ${c.alvo ?? ""}${em(c.onde)}`,
  "treinamento.presenca_corrigida": (c) =>
    `Presença corrigida no treinamento ${c.alvo ?? ""}, já fechado${em(c.onde)}`,
  "treinamento.fechado": (c) =>
    `Treinamento ${c.alvo ?? ""} fechado${em(c.onde)}`,
  "treinamento.cancelado": (c) =>
    `Treinamento ${c.alvo ?? ""} cancelado${em(c.onde)}`,
  "aviso.publicado": (c) => `Aviso publicado no mural${em(c.onde)}`,
  "aviso.editado": (c) =>
    c.de
      ? `Aviso do mural passou ${c.de === "a empresa inteira" ? "da empresa inteira" : `de ${c.de}`} para ${c.onde ?? "a empresa inteira"}`
      : `Aviso do mural editado${em(c.onde)}`,
  "aviso.arquivado": (c) => `Aviso do mural arquivado${em(c.onde)}`,
  "aviso.lido": (c) => `Aviso do mural lido${em(c.onde)}`,
  "processo.aberto": (c) =>
    `Processo${c.alvo ? ` de ${c.alvo}` : ""} aberto${em(c.onde)}`,
  "processo.editado": (c) =>
    `Processo${c.alvo ? ` de ${c.alvo}` : ""} alterado${em(c.onde)}`,
  "processo.arquivado": (c) =>
    `Processo${c.alvo ? ` de ${c.alvo}` : ""} arquivado${em(c.onde)}`,
  "exigencia.registrada": (c) =>
    `Exigência do processo${c.alvo ? ` de ${c.alvo}` : ""} registrada${em(c.onde)}`,
  "exigencia.editada": (c) =>
    `Exigência do processo${c.alvo ? ` de ${c.alvo}` : ""} alterada${em(c.onde)}`,
  "exigencia.cumprida": (c) =>
    `Exigência do processo${c.alvo ? ` de ${c.alvo}` : ""} marcada como cumprida${em(c.onde)}`,
  "exigencia.reaberta": (c) =>
    `Exigência do processo${c.alvo ? ` de ${c.alvo}` : ""} reaberta${em(c.onde)}`,
  "exigencia.arquivada": (c) =>
    `Exigência do processo${c.alvo ? ` de ${c.alvo}` : ""} arquivada${em(c.onde)}`,
  "vistoria.marcada": (c) =>
    `Vistoria do processo${c.alvo ? ` de ${c.alvo}` : ""} marcada${em(c.onde)}`,
  "vistoria.editada": (c) =>
    `Vistoria do processo${c.alvo ? ` de ${c.alvo}` : ""} alterada${em(c.onde)}`,
  "vistoria.arquivada": (c) =>
    `Vistoria do processo${c.alvo ? ` de ${c.alvo}` : ""} arquivada${em(c.onde)}`,
  "documento.registrado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} registrado${em(c.onde)}`,
  "documento.editado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} editado${em(c.onde)}`,
  "documento.arquivado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} arquivado${em(c.onde)}`,
  "documento.reativado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} reativado${em(c.onde)}`,
  "documento.ligado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} ligado ao processo${em(c.onde)}`,
  "documento.desligado": (c) =>
    `Documento${c.alvo ? ` ${c.alvo}` : ""} desligado do processo${em(c.onde)}`,
  "ata.criada": (c) => `Rascunho de ${ata(c)} criado${em(c.onde)}`,
  "ata.editada": (c) => `Rascunho de ${ata(c)} editado${em(c.onde)}`,
  "ata.excluida": (c) => `Rascunho de ${ata(c)} excluído${em(c.onde)}`,
  "ata.publicada": (c) => `${maiuscula(ata(c))} publicada${em(c.onde)}`,
  "ata.retificada": (c) =>
    `${maiuscula(ata(c))} retificada, versão ${c.versao ?? "?"}${em(c.onde)}`,
  "ata.participantes": (c) => `Participantes da ${ata(c)} mudados${em(c.onde)}`,
  "ata.cancelada": (c) => `${maiuscula(ata(c))} cancelada${em(c.onde)}`,
  "ata.assinada": (c) =>
    `${maiuscula(ata(c))} assinada, versão ${c.versao ?? "?"}${em(c.onde)}`,
  "ata.deliberacao_concluida": (c) =>
    `Deliberação da ${ata(c)} concluída${em(c.onde)}`,
  "ata.deliberacao_reaberta": (c) =>
    `Deliberação da ${ata(c)} reaberta${em(c.onde)}`,
  "convite.cargo_mudado": (c) =>
    `${convite(c.pessoa)}: cargo mudou de ${c.de ?? "um cargo excluído"} para ${c.para ?? "um cargo excluído"}`,
  "convite.cancelado": (c) => {
    if (c.motivo === "suspenso") {
      return "Um convite foi cancelado porque quem convidou foi suspenso";
    }
    if (c.motivo === "conta_apagada") {
      return "Um convite foi cancelado porque a conta de quem convidou foi apagada";
    }
    return `${convite(c.pessoa)} cancelado`;
  },
  "convite.envio_falhou": (c) =>
    c.pessoa
      ? `O e-mail do convite de ${c.pessoa} não foi enviado`
      : "O e-mail de um convite não foi enviado",
  "convite.aceito": (c) =>
    `${pessoa(c.pessoa)} aceitou o convite e entrou na empresa, ${comCargo(c.cargo)}`,

  "equipamento.adicionado": (c) =>
    `${lote(c, "cadastrado", "cadastrados")} em ${lugar(c.onde)}`,
  "equipamento.planilha_conferida": (c) =>
    `Planilha de ${doTipo(c.tipo)} conferida para ${lugar(c.onde)}`,
  "equipamento.importado": (c) =>
    `${lote(c, "importado", "importados")} de planilha para ${lugar(c.onde)}`,
  "equipamento.editado": (c) =>
    c.de && c.para
      ? `Código ${c.de} mudou para ${c.para}`
      : `Dados de ${equipamento(c)} editados`,
  "equipamento.servico": (c) => {
    const feitos = (c.servicos ?? []).map(
      (s) =>
        `${minuscula(DO_PRAZO[s.prazo]?.nome ?? "serviço")}, feito em ${dia(s.feitoEm)}`,
    );
    const onde =
      (c.quantidade ?? 1) > 1
        ? `${numero.format(c.quantidade ?? 1)} ${doTipo(c.tipo)}`
        : equipamento(c);
    return `Serviço registrado em ${onde}${feitos.length ? `: ${feitos.join("; ")}` : ""}`;
  },
  "equipamento.data_corrigida": (c) =>
    `Data de ${minuscula(c.prazo ? DO_PRAZO[c.prazo].nome : "um prazo")} de ${equipamento(c)} corrigida`,
  "equipamento.movido": (c) =>
    `${lote(c, "movido", "movidos")} para ${lugar(c.para)}`,
  "equipamento.manutencao": (c) => `${equipamento(c)} enviado para manutenção`,
  "equipamento.voltou_da_manutencao": (c) =>
    `${equipamento(c)} voltou da manutenção`,
  "equipamento.retirado": (c) => {
    const motivo = MOTIVOS[c.motivo as keyof typeof MOTIVOS];
    return `${equipamento(c)} retirado de uso${motivo ? `: ${minuscula(motivo)}` : ""}`;
  },
  "equipamento.voltou_ao_uso": (c) =>
    `${equipamento(c)} voltou ao uso${c.para ? `, agora em ${c.para}` : ""}`,
  "equipamento.etiqueta_impressa": (c) =>
    (c.quantidade ?? 1) > 1
      ? `Etiquetas de ${numero.format(c.quantidade ?? 1)} equipamentos impressas`
      : `Etiqueta de ${equipamento(c)} impressa`,

  "programacao.criada": (c) =>
    `Rondas de ${assunto(c.tipo)} planejadas para ${lugar(c.onde)}, ${cadaQuanto(c.repeticao)}`,
  "programacao.mudada": (c) =>
    `Planejamento das rondas de ${assunto(c.tipo)} de ${lugar(c.onde)} mudado`,
  "programacao.parada": (c) =>
    `Rondas de ${assunto(c.tipo)} de ${lugar(c.onde)} paradas`,
  "programacao.encerrada": (c) =>
    `Ronda única de ${assunto(c.tipo)} de ${lugar(c.onde)}, de ${mes(c.mes)}, encerrada porque o mês acabou`,
  "ronda.criada": (c) => `${maiuscula(ronda(c))} criada, ${lugar(c.onde)}`,
  "ronda.fechada": (c) => {
    const faltas = c.semInspecao
      ? `. ${contado(c.semInspecao, "equipamento", "equipamentos")} sem inspeção`
      : "";
    const ninguem = c.ninguemAbriu
      ? ". Ninguém abriu o sistema naquele mês"
      : "";
    return `${maiuscula(ronda(c))} fechada, ${lugar(c.onde)}${faltas}${ninguem}`;
  },
  "ronda.distribuida": (c) => `Pavimentos da ${ronda(c)} distribuídos`,
  "ronda.pavimento_pego": (c) => `${lugar(c.alvo)} assumido na ${ronda(c)}`,
  "ronda.pavimento_livre": (c) =>
    `${lugar(c.alvo)} deixado livre na ${ronda(c)}`,
  "inspecao.salva": (c) => {
    const n = c.problemas ?? 0;
    const como =
      n === 0
        ? "conforme"
        : contado(n, "item não conforme", "itens não conformes");
    // "Sem sinal": chegou pela fila do aparelho. Quando a hora do aparelho
    // não pôde ser aceita, a linha diz, porque aí só existe a da chegada.
    // "Sem conferir a conta": preenchida na página que abre sem rede e sem
    // sessão. Quem enviou é a pessoa da linha; quem preencheu não foi conferido.
    const origem = c.semSinal
      ? ` (${[
          "sem sinal",
          ...(c.semSessao ? ["preenchida sem conferir a conta"] : []),
          ...(c.horaNaoAceita ? ["hora do aparelho não aceita"] : []),
        ].join(", ")})`
      : "";
    return `${equipamento(c)} inspecionado${c.repetida ? " de novo" : ""}${origem}: ${como}`;
  },
  "inspecao.falha_dispensada": (c) =>
    `Problema de ${equipamento(c)} dispensado, sem abrir não-conformidade`,
  "justificativa.registrada": (c) => {
    const motivo = motivoSemAcesso(c.motivo);
    return `Sem acesso a ${equipamento(c)}${motivo ? `: ${minuscula(motivo)}` : ""}`;
  },
  "justificativa.aceita": (c) => `Justificativa de ${equipamento(c)} aceita`,
  "justificativa.recusada": (c) =>
    `Justificativa de ${equipamento(c)} recusada`,
  "checklist.publicado": (c) => {
    const fora = c.criticosFora
      ? `. ${contado(c.criticosFora, "item deixou", "itens deixaram")} de ser crítico ou saiu`
      : "";
    return `Checklist de ${assunto(c.tipo)} publicado, versão ${c.versao ?? "?"}${fora}`;
  },

  "nc.aberta": (c) =>
    `${maiuscula(nc(c))} aberta em ${equipamento(c)}${c.para ? `, gravidade ${minuscula(c.para)}` : ""}`,
  "nc.vista_de_novo": (c) => `${maiuscula(nc(c))} vista de novo`,
  "nc.responsavel": (c) =>
    `${pessoa(c.pessoa)} ficou responsável pela ${nc(c)}${c.data ? `, até ${dia(c.data)}` : ""}`,
  "nc.andamento": (c) => `Andamento registrado na ${nc(c)}`,
  "nc.gravidade": (c) =>
    `Gravidade da ${nc(c)} mudou de ${minuscula(c.de ?? "?")} para ${minuscula(c.para ?? "?")}`,
  "nc.prazo": (c) =>
    `Prazo da ${nc(c)} mudou de ${dia(c.de)} para ${dia(c.para)}`,
  "nc.concluida": (c) =>
    `${maiuscula(nc(c))} concluída: ${c.motivo === "engano" ? "aberta por engano" : "resolvida"}`,
  "nc.reaberta": (c) =>
    `${maiuscula(nc(c))} reaberta${c.data ? `, com prazo até ${dia(c.data)}` : ""}`,

  "auditoria.exportada": (c) =>
    `Auditoria exportada: ${c.inicio ? `de ${dia(c.inicio)}` : "do começo"} a ${dia(c.fim)}, ${contado(c.registros ?? 0, "registro", "registros")}`,
};

export const ACOES_COM_FRASE = Object.keys(FRASES);

export function fraseDoRegistro(acao: string, campos: Campos): string {
  // Ação que a tela não conhece aparece sem conteúdo nenhum, nunca some.
  if (!Object.hasOwn(FRASES, acao)) return DESCONHECIDA;
  return maiuscula(FRASES[acao](campos));
}
