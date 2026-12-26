import "server-only";
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { ehId } from "@/modulos/comum/id";
import { DADO, ESQUEMAS, TEXTO_LIVRE } from "@/modulos/equipamentos/atributos";
import { enderecos } from "@/modulos/equipamentos/comum";
import {
  chaveDoCodigo,
  DO_TIPO,
  ehData,
  hojeEmBrasilia,
  MOTIVOS_DE_RETIRADA,
  PRAZOS,
  somarDias,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { equipamento } from "@/modulos/equipamentos/schema";
import { local } from "@/modulos/estrutura/schema";
import { user } from "@/modulos/identidade/schema";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, exigir, pode } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  cargo,
  convite,
  edificacao,
  membro,
  unidade,
} from "@/modulos/organizacoes/schema";
import {
  CHAVES_DOS_PROCESSOS,
  CHAVES_DOS_TIPOS,
  TIPOS_DE_DOCUMENTO,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import { RELATORIOS, RELATORIOS_NA_FRASE } from "@/modulos/relatorios/tipos";
import { CONCLUSOES, MOTIVOS_SEM_ACESSO } from "@/modulos/rondas/regras";
import {
  inspecao,
  justificativa,
  naoConformidade,
  programacao,
  ronda,
} from "@/modulos/rondas/schema";
import {
  ACOES,
  type Acao,
  AREAS,
  type Area,
  type Autor,
  areasDe,
  type Campos,
  type FiltrosDeAuditoria,
  type LinhaDeAuditoria,
  type Mudanca,
  PERIODOS,
  type Periodo,
  type RegistroCompleto,
} from "./catalogo";
import { registrarAuditoria } from "./registrar";
import { auditoria } from "./schema";

// A leitura da auditoria. Nada do que está em `dados`, nem o `ip`, sai daqui
// como está gravado: cada ação monta só os campos que a frase usa, conferindo o
// formato de cada um. O que chega ao navegador está exposto, mesmo sem
// aparecer na tela.

export const POR_LEVA = 50;
export const LIMITE_DA_EXPORTACAO = 10_000;
const EXPORTACOES_POR_HORA = 10;
const LIMITE_DA_BUSCA = 100;
const ALGUEM = "Uma pessoa da equipe";

type Linha = {
  id: string;
  acao: string;
  atorUsuarioId: string | null;
  alvoId: string | null;
  dados: Record<string, unknown>;
  criadoEm: Date;
  /** Com os microssegundos, que `Date` perderia. */
  marca: string;
};

// ---- Conferência do que vem do registro ----

const id = (v: unknown) => (ehId(v) ? v : undefined);
const ids = (v: unknown) =>
  Array.isArray(v) ? v.flatMap((x) => id(x) ?? []) : [];
const texto = (v: unknown) =>
  typeof v === "string" && v.length <= 200 ? v : undefined;
const inteiro = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
const data = (v: unknown) =>
  typeof v === "string" && ehData(v) ? v : undefined;
const mes = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d\d(-\d\d)?$/.test(v) ? v : undefined;
const um = <T extends string>(valores: readonly T[], v: unknown) =>
  valores.find((x) => x === v);
const objeto = (v: unknown) =>
  (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<
    string,
    unknown
  >;
const nomeEm = <K extends string>(nomes: Record<K, string>, v: unknown) =>
  typeof v === "string" && Object.hasOwn(nomes, v) ? nomes[v as K] : undefined;

const GRAVIDADE = { alta: "Alta", media: "Média", baixa: "Baixa" };
const TIPO_DO_LOCAL = { pavimento: "pavimento", setor: "setor", area: "área" };
const PERMISSOES = Object.values(CATALOGO).flatMap(
  (r) => Object.keys(r.permissoes) as Permissao[],
);
const permissoes = (v: unknown) =>
  Array.isArray(v) ? PERMISSOES.filter((p) => v.includes(p)) : [];

/**
 * O valor de um campo do cadastro que não é texto livre, se o próprio cadastro
 * o aceitaria. Lista do que pode sair: campo ou valor estranho vira "mudou".
 */
function valorDoCadastro(campo: string, v: unknown) {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  if (campo === "codigo") return texto(v);
  if (TEXTO_LIVRE.has(campo) || !campo.startsWith(DADO)) return undefined;
  const nome = campo.slice(DADO.length);
  const aceito = Object.values(ESQUEMAS).some((esquema) => {
    const forma = esquema.shape as Record<
      string,
      { safeParse(x: unknown): { success: boolean } } | undefined
    >;
    return forma[nome]?.safeParse(v).success === true;
  });
  return aceito ? v : undefined;
}

const conhecida = (acao: string): acao is Acao => Object.hasOwn(ACOES, acao);

// ---- Nomes, buscados uma vez por leva ----

const porId = <T extends { id: string }>(linhas: T[]) =>
  new Map(linhas.map((l) => [l.id, l]));

async function nomes(tx: Transacao, organizacaoId: string, linhas: Linha[]) {
  const de = (f: (l: Linha, d: Linha["dados"]) => unknown[]) => [
    ...new Set(
      linhas.flatMap((l) => f(l, l.dados)).flatMap((v) => id(v) ?? []),
    ),
  ];
  const alvosDe = (prefixo: string) =>
    de((l) => (l.acao.startsWith(prefixo) ? [l.alvoId] : []));
  const buscar = <T>(lista: string[], consulta: () => Promise<T[]>) =>
    lista.length === 0 ? Promise.resolve([] as T[]) : consulta();

  const inspecoes = alvosDe("inspecao.");
  const justificativas = alvosDe("justificativa.");
  const ncs = alvosDe("nc.");
  const [porInspecao, porJustificativa, porNc] = [
    await buscar(inspecoes, () =>
      tx.select().from(inspecao).where(inArray(inspecao.id, inspecoes)),
    ),
    await buscar(justificativas, () =>
      tx
        .select()
        .from(justificativa)
        .where(inArray(justificativa.id, justificativas)),
    ),
    await buscar(ncs, () =>
      tx.select().from(naoConformidade).where(inArray(naoConformidade.id, ncs)),
    ),
  ];
  const aparelhos = [
    ...new Set([
      ...de((l, d) =>
        l.acao.startsWith("equipamento.")
          ? [l.alvoId, ...ids(d.ids)]
          : [d.equipamentoId],
      ),
      ...[...porInspecao, ...porJustificativa, ...porNc].map(
        (x) => x.equipamentoId,
      ),
    ]),
  ];
  const rondas = [
    ...new Set([
      ...alvosDe("ronda."),
      // `rondas`: as outras em que a mesma distribuição foi gravada.
      ...de((_, d) => [d.rondaId, ...ids(d.rondas)]),
      ...porJustificativa.map((j) => j.rondaId),
    ]),
  ];
  const programacoes = alvosDe("programacao.");
  const pessoas = await tx
    .select({
      id: membro.id,
      usuarioId: membro.usuarioId,
      situacao: membro.situacao,
      nome: membro.nome,
      daConta: user.name,
    })
    .from(membro)
    .innerJoin(user, eq(user.id, membro.usuarioId));
  const equipamentos = await buscar(aparelhos, () =>
    tx
      .select({
        id: equipamento.id,
        codigo: equipamento.codigo,
        tipo: equipamento.tipo,
      })
      .from(equipamento)
      .where(inArray(equipamento.id, aparelhos)),
  );
  const unidades = await tx.select().from(unidade);
  const edificacoes = await tx.select().from(edificacao);
  const cargos = await tx.select().from(cargo);
  const locais = de((l, d) => [
    l.acao.startsWith("local.") ? l.alvoId : undefined,
    l.acao.startsWith("local.") ? d.de : undefined,
    l.acao.startsWith("local.") ? d.para : undefined,
    l.acao === "equipamento.adicionado" ||
    l.acao === "equipamento.importado" ||
    l.acao === "equipamento.planilha_conferida"
      ? d.localId
      : undefined,
    l.acao === "equipamento.movido" ? d.para : undefined,
    ...(l.acao === "equipamento.movido" ? ids(d.de) : []),
    l.acao === "equipamento.voltou_ao_uso" ? d.de : undefined,
    l.acao === "equipamento.voltou_ao_uso" ? d.para : undefined,
    d.pavimentoId,
  ]);
  const doLocal = await buscar(locais, () =>
    tx
      .select({
        id: local.id,
        nome: local.nome,
        edificacaoId: local.edificacaoId,
      })
      .from(local)
      .where(inArray(local.id, locais)),
  );
  const enderecosDosLocais = await enderecos(
    tx,
    doLocal.map((l) => l.id),
  );
  // O convite pendente tem o nome; o aceito leva à pessoa pelo registro do
  // aceite; o cancelado não tem mais nome nenhum.
  const convites = alvosDe("convite.");
  const pendentes = await buscar(convites, () =>
    tx
      .select({ id: convite.id, nome: convite.nome })
      .from(convite)
      .where(inArray(convite.id, convites)),
  );
  const aceites = await buscar(convites, () =>
    tx
      .select({
        conviteId: sql<string>`${auditoria.dados}->>'conviteId'`,
        membroId: auditoria.alvoId,
      })
      .from(auditoria)
      .where(
        and(
          eq(auditoria.organizacaoId, organizacaoId),
          eq(auditoria.acao, "convite.aceito"),
          inArray(sql`${auditoria.dados}->>'conviteId'`, convites),
        ),
      ),
  );
  return {
    pessoas: porId(pessoas),
    porUsuario: new Map(pessoas.map((p) => [p.usuarioId, p])),
    equipamentos: porId(equipamentos),
    unidades: porId(unidades),
    edificacoes: porId(edificacoes),
    cargos: porId(cargos),
    locais: porId(doLocal),
    enderecos: enderecosDosLocais,
    rondas: porId(
      await buscar(rondas, () =>
        tx.select().from(ronda).where(inArray(ronda.id, rondas)),
      ),
    ),
    programacoes: porId(
      await buscar(programacoes, () =>
        tx
          .select()
          .from(programacao)
          .where(inArray(programacao.id, programacoes)),
      ),
    ),
    inspecoes: porId(porInspecao),
    justificativas: porId(porJustificativa),
    ncs: porId(porNc),
    convites: porId(pendentes),
    aceites: new Map(aceites.map((a) => [a.conviteId, a.membroId])),
  };
}

type Nomes = Awaited<ReturnType<typeof nomes>>;

// ---- Uma linha ----

const mesmo = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** "2026-12-26" como se lê aqui; o que não é data passa igual. */
const comoSeLe = (v: string) =>
  /^\d{4}-\d\d-\d\d$/.test(v) ? v.split("-").reverse().join("/") : v;

const nomeDoMes = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const quemFaz = (porPavimento: unknown) =>
  porPavimento === true ? "definido por pavimento" : "cada um escolhe na hora";

/** "todo mês, dia 5, prédios: Sede, Anexo" */
function planejamentoEmTexto(v: unknown, n: Nomes) {
  const p = objeto(v);
  const cada = inteiro(p.repeticao);
  const dia = inteiro(p.dia);
  const predios = Array.isArray(p.edificacaoIds)
    ? ids(p.edificacaoIds).flatMap((i) => n.edificacoes.get(i)?.nome ?? [])
    : null;
  return [
    cada === undefined
      ? null
      : cada === 0
        ? "uma vez só"
        : cada === 1
          ? "todo mês"
          : `a cada ${cada} meses`,
    dia === undefined ? "sem dia marcado" : `dia ${dia}`,
    predios ? `prédios: ${predios.join(", ")}` : "todos os prédios",
  ]
    .filter(Boolean)
    .join(", ");
}

function autorDe(l: Linha, n: Nomes, veNomes: boolean): Autor {
  if (!l.atorUsuarioId) {
    const suporte =
      l.acao === "pessoa.conta_apagada" ||
      l.acao === "empresa.suspensa" ||
      l.acao === "cargo.atualizado_pelo_suporte" ||
      l.acao === "empresa.reativada" ||
      l.acao === "empresa.dados_exportados" ||
      (l.acao === "convite.cancelado" &&
        String(l.dados.motivo).includes("apagada"));
    return { tipo: suporte ? "suporte" : "sistema" };
  }
  if (!veNomes) return { tipo: "alguem" };
  const p = n.porUsuario.get(l.atorUsuarioId);
  if (!p) return { tipo: "saiu" };
  return {
    tipo: p.situacao === "suspenso" ? "suspensa" : "pessoa",
    nome: p.nome ?? p.daConta,
  };
}

function registroDe(l: Linha, n: Nomes, veNomes: boolean): RegistroCompleto {
  const base = {
    id: l.id,
    quando: l.criadoEm.toISOString(),
    autor: autorDe(l, n, veNomes),
  };
  if (!conhecida(l.acao)) {
    return { ...base, acao: "desconhecida", area: null, campos: {} };
  }
  const acao = l.acao;
  const d = l.dados;
  const alvo = id(l.alvoId);
  const campos: Campos = {};
  const extra: Partial<RegistroCompleto> = {};

  const pessoa = (membroId: string | null | undefined) => {
    if (!veNomes) return ALGUEM;
    const p = n.pessoas.get(membroId ?? "");
    return p ? (p.nome ?? p.daConta) : null;
  };
  const nomeDaUnidade = (v: unknown) =>
    n.unidades.get(id(v) ?? "")?.nome ?? null;
  const nomeDaEdificacao = (v: unknown) =>
    n.edificacoes.get(id(v) ?? "")?.nome ?? null;
  const nomeDoCargo = (v: unknown) => n.cargos.get(id(v) ?? "")?.nome ?? null;
  // O lugar do cargo, quando não é a empresa inteira.
  const ondeVale = () => {
    const nome = d.edificacaoId
      ? nomeDaEdificacao(d.edificacaoId)
      : nomeDaUnidade(d.unidadeId);
    if (nome) campos.onde = nome;
  };
  const nomeDoLocal = (v: unknown) => n.locais.get(id(v) ?? "")?.nome ?? null;
  const caminho = (v: unknown) => {
    const e = n.enderecos.get(id(v) ?? "");
    return e ? [e.edificacao, ...e.caminho].join(" › ") : null;
  };
  const doEquipamento = (v: unknown) => {
    const q = n.equipamentos.get(id(v) ?? "");
    if (!q) return;
    campos.alvo = q.codigo;
    extra.destino = {
      tipo: "equipamento",
      id: q.id,
      tipoDeEquipamento: q.tipo as Tipo,
    };
  };
  const daRonda = (v: unknown) => {
    const r = n.rondas.get(id(v) ?? "");
    if (r) {
      campos.tipo = r.tipo as Tipo;
      campos.mes = r.mes;
      extra.destino = { tipo: "ronda", id: r.id };
    }
  };

  switch (acao.split(".")[0]) {
    case "equipamento": {
      const lista = ids(d.ids);
      const todos = lista.length > 0 ? lista : alvo ? [alvo] : [];
      campos.quantidade = todos.length;
      extra.itens = todos.flatMap((i) => {
        const q = n.equipamentos.get(i);
        return q ? [{ id: q.id, codigo: q.codigo }] : [];
      });
      if (todos.length === 1) doEquipamento(todos[0]);
      const tipos = new Set(todos.map((i) => n.equipamentos.get(i)?.tipo));
      const [tipo] = tipos;
      if (tipos.size === 1 && tipo) campos.tipo = tipo as Tipo;
      break;
    }
  }

  switch (acao) {
    case "empresa.criada":
      campos.alvo = texto(d.nome) ?? null;
      campos.onde = texto(d.unidade) ?? null;
      break;
    case "unidade.criada":
    case "unidade.arquivada":
    case "unidade.reativada":
    case "edificacao.reordenadas": {
      campos.alvo = nomeDaUnidade(alvo) ?? texto(d.nome) ?? null;
      if (alvo) extra.destino = { tipo: "unidade", id: alvo };
      break;
    }
    case "unidade.renomeada":
    case "edificacao.renomeada":
      campos.de = texto(d.antes) ?? null;
      campos.para = texto(d.depois) ?? null;
      if (alvo) {
        extra.destino = {
          tipo: acao === "unidade.renomeada" ? "unidade" : "edificacao",
          id: alvo,
        };
      }
      break;
    case "unidade.reordenadas":
      break;
    case "empresa.dados_editados":
      // Os registros antigos só dizem que mudou.
      campos.de = texto(objeto(d.antes).nome) ?? null;
      campos.para = texto(objeto(d.depois).nome) ?? null;
      break;
    case "edificacao.criada":
    case "edificacao.arquivada":
    case "edificacao.reativada":
    case "edificacao.movida":
      campos.alvo = nomeDaEdificacao(alvo) ?? texto(d.nome) ?? null;
      if (alvo) extra.destino = { tipo: "edificacao", id: alvo };
      if (acao === "edificacao.criada") {
        campos.onde = nomeDaUnidade(d.unidadeId);
      }
      if (acao === "edificacao.movida") {
        campos.de = nomeDaUnidade(d.de);
        campos.para = nomeDaUnidade(d.para);
        campos.perderam = ids(d.perderamAlcance).length;
        campos.ganharam = ids(d.ganharamAlcance).length;
      }
      break;
    case "local.criados": {
      const quantos = inteiro(d.quantidade);
      campos.quantidade = quantos;
      campos.onde = nomeDaEdificacao(alvo);
      if (quantos === 1 && Array.isArray(d.nomes)) {
        campos.alvo = texto(d.nomes[0]) ?? null;
      }
      if (alvo) extra.destino = { tipo: "edificacao", id: alvo };
      break;
    }
    case "local.editado": {
      const antes = objeto(d.antes);
      const depois = objeto(d.depois);
      if (!mesmo(antes.nome, depois.nome)) {
        campos.de = texto(antes.nome) ?? null;
        campos.para = texto(depois.nome) ?? null;
        // A frase conta o nome; o tipo, se também mudou, vai no antes e depois.
        if (!mesmo(antes.tipo, depois.tipo)) {
          const com = (x: Record<string, unknown>) =>
            [texto(x.nome), nomeEm(TIPO_DO_LOCAL, x.tipo)]
              .filter(Boolean)
              .join(", ");
          extra.antes = com(antes);
          extra.depois = com(depois);
        }
      } else {
        campos.alvo = texto(depois.nome) ?? null;
        campos.de = nomeEm(TIPO_DO_LOCAL, antes.tipo) ?? null;
        campos.para = nomeEm(TIPO_DO_LOCAL, depois.tipo) ?? null;
      }
      break;
    }
    case "local.movido":
    case "local.arquivado":
    case "local.reativado":
    case "local.reordenados": {
      const l2 = n.locais.get(alvo ?? "");
      if (acao === "local.reordenados") {
        campos.onde = l2?.nome ?? nomeDaEdificacao(alvo);
        break;
      }
      campos.alvo = l2?.nome ?? null;
      if (acao === "local.movido") {
        campos.para = d.para ? nomeDoLocal(d.para) : null;
        campos.onde = nomeDaEdificacao(l2?.edificacaoId);
        extra.antes = d.de ? nomeDoLocal(d.de) : campos.onde;
        extra.depois = campos.para ?? campos.onde;
      }
      break;
    }
    case "cargo.criado":
    case "cargo.editado":
    case "cargo.atualizado_pelo_suporte":
    case "cargo.excluido": {
      const antes = objeto(d.antes);
      const depois = objeto(d.depois);
      const atual = nomeDoCargo(alvo);
      campos.alvo = atual ?? texto(depois.nome) ?? texto(antes.nome) ?? null;
      if (atual && alvo) extra.destino = { tipo: "cargo", id: alvo };
      if (acao === "cargo.criado") {
        campos.quantidade = permissoes(depois.permissoes).length;
      }
      if (
        acao === "cargo.editado" ||
        acao === "cargo.atualizado_pelo_suporte"
      ) {
        const eram = permissoes(antes.permissoes);
        const sao = permissoes(depois.permissoes);
        extra.entraram = sao.filter((p) => !eram.includes(p));
        extra.sairam = eram.filter((p) => !sao.includes(p));
        campos.mais = extra.entraram.length;
        campos.menos = extra.sairam.length;
        // A descrição é texto livre: só se diz que mudou. Os registros antigos
        // a guardam, e ela nunca sai daqui.
        campos.descricaoMudou =
          d.descricaoMudou === true ||
          !mesmo(antes.descricao, depois.descricao);
        if (!mesmo(antes.nome, depois.nome)) {
          campos.de = texto(antes.nome) ?? null;
          campos.para = texto(depois.nome) ?? null;
        }
      }
      break;
    }
    case "cargo.atribuido":
    case "cargo.retirado":
      campos.pessoa = pessoa(alvo);
      campos.cargo = nomeDoCargo(d.cargoId);
      ondeVale();
      extra.destino = { tipo: "pessoas" };
      break;
    case "pessoa.acesso_criado":
    case "pessoa.primeiro_acesso":
    case "pessoa.senha_provisoria_gerada":
    case "pessoa.suspensa":
    case "pessoa.reativada":
    case "pessoa.ficha_aberta":
      campos.pessoa = pessoa(alvo);
      if (acao === "pessoa.acesso_criado") {
        campos.cargo = nomeDoCargo(d.cargoId);
        ondeVale();
      }
      extra.destino = { tipo: "pessoas" };
      break;
    case "pessoa.acesso_expirado":
    case "pessoa.conta_apagada":
      break;
    case "convite.enviado":
    case "convite.reenviado":
    case "convite.cargo_mudado":
    case "convite.cancelado":
    case "convite.envio_falhou": {
      const pendente = n.convites.get(alvo ?? "");
      const aceito = n.aceites.get(alvo ?? "");
      campos.pessoa = pendente ? pendente.nome : aceito ? pessoa(aceito) : null;
      if (pendente || aceito) extra.destino = { tipo: "pessoas" };
      if (acao === "convite.enviado") campos.cargo = nomeDoCargo(d.cargoId);
      if (acao === "convite.cargo_mudado") {
        // Com lugar de um dos lados, os dois vão junto do cargo.
        const comLugar = [
          d.unidadeId,
          d.edificacaoId,
          d.unidadeAnteriorId,
          d.edificacaoAnteriorId,
        ].some(Boolean);
        const noLugar = (cargoId: unknown, predio: unknown, uni: unknown) => {
          const nome = nomeDoCargo(cargoId);
          if (!nome || !comLugar) return nome;
          const onde = predio
            ? nomeDaEdificacao(predio)
            : uni
              ? nomeDaUnidade(uni)
              : "empresa inteira";
          return onde ? `${nome} (${onde})` : nome;
        };
        campos.de = noLugar(
          d.cargoAnterior,
          d.edificacaoAnteriorId,
          d.unidadeAnteriorId,
        );
        campos.para = noLugar(d.cargoId, d.edificacaoId, d.unidadeId);
      }
      if (acao === "convite.enviado" || acao === "convite.cargo_mudado") {
        ondeVale();
      }
      if (acao === "convite.cancelado" && typeof d.motivo === "string") {
        campos.motivo = d.motivo.includes("apagada")
          ? "conta_apagada"
          : "suspenso";
      }
      break;
    }
    case "convite.aceito":
      campos.pessoa = pessoa(alvo);
      campos.cargo = nomeDoCargo(d.cargoId);
      ondeVale();
      extra.destino = { tipo: "pessoas" };
      break;
    case "treinamento.tipo_criado":
    case "treinamento.tipo_editado":
    case "treinamento.criado":
    case "treinamento.editado":
    case "treinamento.participantes":
    case "treinamento.presenca":
    case "treinamento.presenca_confirmada":
    case "treinamento.presenca_corrigida":
    case "treinamento.fechado":
    case "treinamento.cancelado":
      // O nome do tipo vai gravado: não é dado de ninguém.
      campos.alvo = typeof d.nome === "string" ? d.nome : null;
      if (typeof d.quantidade === "number") campos.quantidade = d.quantidade;
      ondeVale();
      break;
    case "aviso.publicado":
    case "aviso.arquivado":
    case "aviso.lido":
      ondeVale();
      break;
    case "edificacao.avcb_dispensado":
    case "edificacao.avcb_exigido":
      campos.alvo = nomeDaEdificacao(alvo) ?? null;
      break;
    case "vistoria.marcada":
    case "vistoria.editada":
    case "vistoria.arquivada":
    case "exigencia.registrada":
    case "exigencia.editada":
    case "exigencia.cumprida":
    case "exigencia.reaberta":
    case "exigencia.arquivada":
    case "processo.aberto":
    case "processo.editado":
    case "processo.arquivado": {
      const tipo = CHAVES_DOS_PROCESSOS.find((t) => t === d.tipo);
      campos.alvo = tipo ? TIPOS_DE_PROCESSO[tipo] : null;
      ondeVale();
      break;
    }
    case "documento.registrado":
    case "documento.editado":
    case "documento.arquivado":
    case "documento.ligado":
    case "documento.desligado":
    case "documento.reativado": {
      // Só o tipo, de uma lista fechada: número e órgão não são gravados.
      const tipo = CHAVES_DOS_TIPOS.find((t) => t === d.tipo);
      campos.alvo = tipo ? TIPOS_DE_DOCUMENTO[tipo] : null;
      ondeVale();
      break;
    }
    case "aviso.editado": {
      ondeVale();
      // Só vem quando o aviso mudou de lugar.
      if (d.de) {
        const de = objeto(d.de);
        campos.de =
          nomeDaEdificacao(de.edificacaoId) ??
          nomeDaUnidade(de.unidadeId) ??
          "a empresa inteira";
      }
      break;
    }
    case "ata.criada":
    case "ata.editada":
    case "ata.excluida":
    case "ata.publicada":
    case "ata.retificada":
    case "ata.participantes":
    case "ata.cancelada":
    case "ata.assinada":
    case "ata.deliberacao_concluida":
    case "ata.deliberacao_reaberta":
      // Só número, data, versão e lugar: título e texto não são gravados.
      if (typeof d.numero === "number") campos.numero = d.numero;
      if (typeof d.versao === "number") campos.versao = d.versao;
      campos.data = data(d.data) ?? null;
      ondeVale();
      break;
    case "equipamento.adicionado":
    case "equipamento.importado":
    case "equipamento.planilha_conferida":
      campos.onde = caminho(d.localId);
      campos.tipo = um(TIPOS, d.tipo) ?? campos.tipo;
      break;
    case "equipamento.editado": {
      const mudancas: Mudanca[] = [];
      for (const [campo, valor] of Object.entries(objeto(d.mudancas))) {
        if (!/^(codigo|referencia|observacao|dado\.[a-zA-Z]+)$/.test(campo)) {
          continue;
        }
        const v = objeto(valor);
        const antes = valorDoCadastro(campo, v.antes);
        const depois = valorDoCadastro(campo, v.depois);
        // Também nos registros antigos: texto livre só diz que mudou.
        if (v.mudou === true || antes === undefined || depois === undefined) {
          mudancas.push({ campo, mudou: true });
          continue;
        }
        mudancas.push({ campo, antes, depois });
        if (campo === "codigo") {
          campos.de = antes === null ? null : String(antes);
          campos.para = depois === null ? null : String(depois);
        }
      }
      extra.mudancas = mudancas;
      break;
    }
    case "equipamento.servico":
      campos.servicos = (Array.isArray(d.servicos) ? d.servicos : []).flatMap(
        (s) => {
          const prazo = um(PRAZOS, objeto(s).prazo);
          const feitoEm = data(d.feitoEm);
          return prazo && feitoEm ? [{ prazo, feitoEm }] : [];
        },
      );
      break;
    case "equipamento.data_corrigida": {
      campos.prazo = um(PRAZOS, d.prazo);
      const datas = (v: unknown) => {
        const { feitoEm, venceEm } = objeto(v);
        const br = (x: unknown) =>
          data(x)?.split("-").reverse().join("/") ?? "sem data";
        return `feito em ${br(feitoEm)}, vence em ${br(venceEm)}`;
      };
      extra.antes = datas(d.antes);
      extra.depois = datas(d.depois);
      break;
    }
    case "equipamento.movido":
      campos.para = caminho(d.para);
      extra.antes = ids(d.de)
        .flatMap((i) => caminho(i) ?? [])
        .join("; ");
      extra.depois = campos.para;
      break;
    case "equipamento.retirado":
      campos.motivo = um(MOTIVOS_DE_RETIRADA, d.motivo);
      break;
    case "equipamento.voltou_ao_uso":
      if (d.para) {
        campos.para = caminho(d.para);
        extra.antes = caminho(d.de);
        extra.depois = campos.para;
      }
      break;
    case "equipamento.manutencao":
    case "equipamento.voltou_da_manutencao":
    case "equipamento.etiqueta_impressa":
      break;
    case "programacao.criada":
    case "programacao.mudada":
    case "programacao.parada":
    case "programacao.encerrada": {
      const p = n.programacoes.get(alvo ?? "");
      campos.tipo = um(TIPOS, d.tipo ?? p?.tipo);
      campos.onde = nomeDaUnidade(d.unidadeId ?? p?.unidadeId);
      campos.repeticao = inteiro(d.repeticao);
      if (acao === "programacao.mudada") {
        extra.antes = planejamentoEmTexto(d.antes, n);
        extra.depois = planejamentoEmTexto(d.depois, n);
        const antigo = objeto(d.antes).definirPorPavimento;
        const novo = objeto(d.depois).definirPorPavimento;
        if (typeof antigo === "boolean" && typeof novo === "boolean") {
          extra.antes += `; quem faz cada pavimento: ${quemFaz(antigo)}`;
          extra.depois += `; quem faz cada pavimento: ${quemFaz(novo)}`;
        } else if (extra.antes === extra.depois && typeof novo === "boolean") {
          // Registro antigo, só com o "depois": com o resto igual, diz-se como
          // ficou, sem inventar como era.
          extra.notas = [
            `Como ficou: ${extra.depois}; quem faz cada pavimento: ${quemFaz(novo)}`,
          ];
          delete extra.antes;
          delete extra.depois;
        }
      }
      if (acao === "programacao.encerrada") campos.mes = mes(d.mes);
      if (p) extra.destino = { tipo: "programacao", id: p.id };
      break;
    }
    case "ronda.criada":
    case "ronda.fechada":
      daRonda(alvo);
      campos.tipo = um(TIPOS, d.tipo) ?? campos.tipo;
      campos.mes = mes(d.mes) ?? campos.mes;
      campos.onde = nomeDaUnidade(d.unidadeId);
      if (acao === "ronda.fechada") {
        campos.semInspecao = inteiro(d.faltaram);
        campos.ninguemAbriu = d.mesPulado === true;
      }
      break;
    case "ronda.distribuida": {
      daRonda(alvo);
      // A gravada em `rondas` inclui a própria, que a frase já diz.
      const outras = ids(d.rondas)
        .filter((i) => i !== alvo)
        .flatMap((i) => {
          const r = n.rondas.get(i);
          const nome = um(TIPOS, r?.tipo);
          return r && nome
            ? `Também na ronda de ${DO_TIPO[nome].nome.toLocaleLowerCase("pt-BR")} de ${nomeDoMes.format(new Date(`${r.mes.slice(0, 7)}-01T00:00:00Z`))}`
            : [];
        });
      if (outras.length > 0) extra.notas = outras;
      break;
    }
    case "ronda.pavimento_pego":
    case "ronda.pavimento_livre":
      daRonda(alvo);
      campos.alvo = nomeDoLocal(d.pavimentoId);
      break;
    case "inspecao.salva":
    case "inspecao.falha_dispensada": {
      const i = n.inspecoes.get(alvo ?? "");
      doEquipamento(d.equipamentoId ?? i?.equipamentoId);
      if (acao === "inspecao.salva") {
        campos.problemas = inteiro(d.naoConformes);
        campos.repetida = Boolean(d.substituida);
        // Veio da fila do aparelho, na volta de um lugar sem sinal.
        campos.semSinal = d.origem === "fila";
        campos.horaNaoAceita = d.horaDoAparelho === "nao_aceita";
        // Só existe na que veio da fila; pela tela o valor é ignorado na gravação.
        if (d.origem === "fila" && d.semSessao === true) {
          campos.semSessao = true;
        }
      }
      if (i) extra.destino = { tipo: "inspecao", id: i.id };
      break;
    }
    case "justificativa.registrada":
    case "justificativa.aceita":
    case "justificativa.recusada": {
      const j = n.justificativas.get(alvo ?? "");
      doEquipamento(d.equipamentoId ?? j?.equipamentoId);
      if (acao === "justificativa.registrada") {
        campos.motivo = Object.keys(MOTIVOS_SEM_ACESSO).find(
          (m) => m === d.motivo,
        );
      }
      extra.destino = j ? { tipo: "ronda", id: j.rondaId } : null;
      break;
    }
    case "checklist.publicado":
      campos.tipo = um(TIPOS, d.tipo);
      campos.versao = inteiro(d.versao);
      campos.criticosFora = Array.isArray(d.criticosRetirados)
        ? d.criticosRetirados.length
        : 0;
      if (campos.tipo) {
        extra.destino = { tipo: "checklist", tipoDeEquipamento: campos.tipo };
      }
      break;
    case "nc.aberta":
    case "nc.vista_de_novo":
    case "nc.responsavel":
    case "nc.andamento":
    case "nc.gravidade":
    case "nc.prazo":
    case "nc.concluida":
    case "nc.reaberta": {
      const nc = n.ncs.get(alvo ?? "");
      campos.numero = nc?.numero ?? inteiro(d.numero);
      campos.alvo = n.equipamentos.get(nc?.equipamentoId ?? "")?.codigo ?? null;
      if (nc) extra.destino = { tipo: "nc", id: nc.id, numero: nc.numero };
      if (acao === "nc.aberta") {
        campos.para = nomeEm(GRAVIDADE, d.gravidade) ?? null;
      }
      if (acao === "nc.responsavel") {
        campos.pessoa = pessoa(id(d.responsavelId));
        campos.data = data(d.prazo) ?? null;
      }
      if (acao === "nc.gravidade") {
        campos.de = nomeEm(GRAVIDADE, d.antes) ?? null;
        campos.para = nomeEm(GRAVIDADE, d.depois) ?? null;
        extra.antes = campos.de;
        extra.depois = campos.para;
      }
      if (acao === "nc.prazo") {
        campos.de = data(d.antes) ?? null;
        campos.para = data(d.depois) ?? null;
        extra.antes = campos.de ? comoSeLe(campos.de) : "sem data";
        extra.depois = campos.para ? comoSeLe(campos.para) : "sem data";
      }
      if (acao === "nc.concluida") {
        campos.motivo = um(CONCLUSOES, d.conclusao);
      }
      if (acao === "nc.reaberta") campos.data = data(d.prazo) ?? null;
      break;
    }
    case "relatorio.exportado": {
      const qual = um(RELATORIOS, d.relatorio);
      campos.alvo = qual ? RELATORIOS_NA_FRASE[qual] : null;
      campos.registros = inteiro(d.linhas);
      if (d.formato === "impressao") campos.paraImprimir = true;
      break;
    }
    // Atos da plataforma: a linha da empresa não leva detalhe nenhum.
    case "empresa.suspensa":
    case "empresa.reativada":
    case "empresa.dados_exportados":
      break;
    case "auditoria.exportada":
      campos.inicio = data(d.inicio) ?? null;
      campos.fim = data(d.fim);
      campos.registros = inteiro(d.registros);
      break;
    default: {
      // Ação no catálogo sem tratamento aqui não compila.
      const falta: never = acao;
      return falta;
    }
  }
  // O botão "Ver o prédio" das mudanças de um local.
  if (acao.startsWith("local.") && !extra.destino) {
    const predio =
      n.locais.get(alvo ?? "")?.edificacaoId ??
      n.edificacoes.get(alvo ?? "")?.id;
    if (predio) extra.destino = { tipo: "edificacao", id: predio };
  }
  if (campos.de && campos.para && !("antes" in extra)) {
    extra.antes = campos.de;
    extra.depois = campos.para;
  }
  return { ...base, ...extra, acao, area: ACOES[acao].area, campos };
}

/** O que a pessoa precisa poder para o botão dos Detalhes levar lá. */
const PARA_ABRIR = {
  equipamento: "equipamentos.ver",
  inspecao: "rondas.ver",
  ronda: "rondas.ver",
  programacao: "rondas.ver",
  checklist: "rondas.ver",
  nc: "nao_conformidades.ver",
  pessoas: "brigada.ver",
  unidade: "empresa.estrutura",
  edificacao: "empresa.estrutura",
  cargo: "empresa.cargos",
} as const satisfies Record<
  NonNullable<RegistroCompleto["destino"]>["tipo"],
  Permissao
>;

/** O que a lista leva ao navegador: o resto só nos Detalhes e no CSV. */
const enxuto = (r: RegistroCompleto): LinhaDeAuditoria => ({
  id: r.id,
  quando: r.quando,
  autor: r.autor,
  acao: r.acao,
  area: r.area,
  campos: r.campos,
});

/**
 * O item mudado ainda está lá? Só para quem pode ver aquele tipo de coisa;
 * senão não se diz nada.
 */
function aindaExiste(ator: Ator, n: Nomes, l: Linha): boolean | undefined {
  const alvo = id(l.alvoId);
  if (!alvo || !conhecida(l.acao)) return undefined;
  const [que] = l.acao.split(".");
  const onde: Record<string, [Permissao | null, Map<string, unknown>]> = {
    unidade: [null, n.unidades],
    edificacao: [null, n.edificacoes],
    local: [null, n.locais],
    cargo: [null, n.cargos],
    pessoa: ["brigada.ver", n.pessoas],
    equipamento: ["equipamentos.ver", n.equipamentos],
    programacao: ["rondas.ver", n.programacoes],
    ronda: ["rondas.ver", n.rondas],
    inspecao: ["rondas.ver", n.inspecoes],
    justificativa: ["rondas.ver", n.justificativas],
    nc: ["nao_conformidades.ver", n.ncs],
  };
  // Nestas o alvo é outra coisa que o começo do nome.
  if (l.acao === "cargo.atribuido" || l.acao === "cargo.retirado") {
    return pode(ator, "brigada.ver", {}) ? n.pessoas.has(alvo) : undefined;
  }
  if (l.acao === "convite.aceito") {
    return pode(ator, "brigada.ver", {}) ? n.pessoas.has(alvo) : undefined;
  }
  if (que === "convite") {
    if (!pode(ator, "brigada.ver", {})) return undefined;
    return n.convites.has(alvo) || n.pessoas.has(n.aceites.get(alvo) ?? "");
  }
  // A edificação é o alvo de "locais criados"; a unidade, o de "reordenadas".
  if (l.acao === "local.criados") return n.edificacoes.has(alvo);
  if (l.acao === "local.reordenados") {
    return n.locais.has(alvo) || n.edificacoes.has(alvo);
  }
  if (l.acao === "edificacao.reordenadas") return n.unidades.has(alvo);
  const [permissao, mapa] = onde[que] ?? [];
  if (!mapa || (permissao && !pode(ator, permissao, {}))) return undefined;
  return mapa.has(alvo);
}

async function montar(tx: Transacao, ator: Ator, linhas: Linha[]) {
  const n = await nomes(tx, ator.organizacaoId, linhas);
  const veNomes = pode(ator, "brigada.ver", {});
  return linhas.map((l) => {
    const r = registroDe(l, n, veNomes);
    const existe = aindaExiste(ator, n, l);
    if (existe !== undefined) r.existe = existe;
    const d = r.destino;
    if (!d) return r;
    const achado =
      (d.tipo !== "unidade" || n.unidades.has(d.id ?? "")) &&
      (d.tipo !== "edificacao" || n.edificacoes.has(d.id ?? ""));
    return achado && pode(ator, PARA_ABRIR[d.tipo], {})
      ? r
      : { ...r, destino: null };
  });
}

// ---- Filtros ----

/** O começo do dia em Brasília. */
const inicioDoDia = (dia: string) =>
  sql`(${dia}::date::timestamp at time zone 'America/Sao_Paulo')`;

function periodoDe(f: FiltrosDeAuditoria, hoje: string) {
  const periodo: Periodo = um(PERIODOS, f.periodo) ?? "30";
  if (periodo === "tudo") return { periodo, de: null, ate: hoje };
  if (periodo === "datas") {
    const de = data(f.de) ?? null;
    const ate = data(f.ate) ?? hoje;
    if (de && de > ate) {
      throw new RegraDeNegocio(
        "A data inicial precisa vir antes da final.",
        "de",
      );
    }
    return { periodo, de, ate };
  }
  const [ano, m, dia] = hoje.split("-").map(Number);
  const de =
    periodo === "hoje"
      ? hoje
      : periodo === "12m"
        ? new Date(Date.UTC(ano - 1, m - 1, dia)).toISOString().slice(0, 10)
        : somarDias(hoje, -Number(periodo));
  return { periodo, de, ate: hoje };
}

/** Só as ações das áreas que o cargo mostra, e do filtro. */
function acoesDoFiltro(ator: Ator, f: FiltrosDeAuditoria): SQL | undefined {
  const { visiveis, ocultas } = areasDe(ator);
  const area = visiveis.find((a) => a === f.area);
  // Sem nada a esconder nem filtrar, não se restringe: a ação desconhecida
  // aparece. Com área escondida, não: não se sabe de qual ela é. PROVISÓRIO.
  if (!area && ocultas.length === 0) return undefined;
  const acoes = (Object.keys(ACOES) as Acao[]).filter((a) => {
    const dela: Area = ACOES[a].area;
    if (area) {
      const filtros = Object.values(ACOES)
        .filter((x) => x.area === area)
        .map((x) => x.filtro as string);
      const filtro = f.acao && filtros.includes(f.acao) ? f.acao : undefined;
      return dela === area && (!filtro || ACOES[a].filtro === filtro);
    }
    return visiveis.includes(dela);
  });
  return inArray(auditoria.acao, acoes);
}

const escapar = (t: string) => t.replace(/[\\%_]/g, "\\$&");

/**
 * Primeiro o que tem aquele código, número ou nome, só entre o que a pessoa vê;
 * depois os registros dele. Não procura dentro das frases.
 */
async function condicaoDaBusca(
  tx: Transacao,
  ator: Ator,
  busca: string,
): Promise<SQL> {
  const ve = (p: Permissao) => pode(ator, p, {});
  const equipamentos = ve("equipamentos.ver")
    ? (
        await tx
          .select({ id: equipamento.id })
          .from(equipamento)
          .where(eq(equipamento.codigoChave, chaveDoCodigo(busca)))
      ).map((q) => q.id)
    : [];
  const alvos: string[] = [...equipamentos];
  const cargos: string[] = [];
  const membros: string[] = [];
  if (equipamentos.length > 0) {
    for (const tabela of [naoConformidade, justificativa, inspecao]) {
      const achados = await tx
        .select({ id: tabela.id })
        .from(tabela)
        .where(inArray(tabela.equipamentoId, equipamentos));
      alvos.push(...achados.map((a) => a.id));
    }
  }
  if (/^\d{1,6}$/.test(busca) && ve("nao_conformidades.ver")) {
    const achadas = await tx
      .select({ id: naoConformidade.id })
      .from(naoConformidade)
      .where(eq(naoConformidade.numero, Number(busca)));
    alvos.push(...achadas.map((a) => a.id));
  }
  const parte = `%${escapar(busca)}%`;
  let coisas = equipamentos.length;
  for (const tabela of [unidade, edificacao, local, cargo]) {
    const achados = await tx
      .select({ id: tabela.id })
      .from(tabela)
      .where(ilike(tabela.nome, parte))
      .limit(LIMITE_DA_BUSCA + 1);
    coisas += achados.length;
    alvos.push(...achados.map((a) => a.id));
    if (tabela === cargo) cargos.push(...achados.map((a) => a.id));
  }
  // Sem `brigada.ver`, procurar por nome revelaria quem é "uma pessoa".
  if (ve("brigada.ver")) {
    const achadas = await tx
      .select({ id: membro.id })
      .from(membro)
      .innerJoin(user, eq(user.id, membro.usuarioId))
      .where(ilike(sql`coalesce(${membro.nome}, ${user.name})`, parte))
      .limit(LIMITE_DA_BUSCA + 1);
    const pendentes = await tx
      .select({ id: convite.id })
      .from(convite)
      .where(ilike(convite.nome, parte))
      .limit(LIMITE_DA_BUSCA + 1);
    coisas += achadas.length + pendentes.length;
    membros.push(...achadas.map((a) => a.id));
    alvos.push(...achadas.map((a) => a.id), ...pendentes.map((a) => a.id));
  }
  if (coisas > LIMITE_DA_BUSCA) {
    throw new RegraDeNegocio(
      "Muitos resultados com este nome. Escreva um pouco mais.",
      "busca",
    );
  }
  const condicoes = [];
  if (alvos.length > 0) condicoes.push(inArray(auditoria.alvoId, alvos));
  if (equipamentos.length > 0) {
    condicoes.push(
      inArray(sql`${auditoria.dados}->>'equipamentoId'`, equipamentos),
      sql`${auditoria.dados}->'ids' ?| array[${sql.join(
        equipamentos.map((i) => sql`${i}`),
        sql`, `,
      )}]::text[]`,
    );
  }
  // "Bruno ficou responsável": o alvo é a NC, a pessoa está em `dados`.
  if (membros.length > 0) {
    condicoes.push(inArray(sql`${auditoria.dados}->>'responsavelId'`, membros));
  }
  if (cargos.length > 0) {
    condicoes.push(inArray(sql`${auditoria.dados}->>'cargoId'`, cargos));
  }
  return or(...condicoes) ?? sql`false`;
}

async function condicoes(
  tx: Transacao,
  ator: Ator,
  f: FiltrosDeAuditoria,
  hoje: string,
) {
  const periodo = periodoDe(f, hoje);
  const lista: (SQL | undefined)[] = [
    // O isolamento do banco já garante; assim o índice é usado.
    eq(auditoria.organizacaoId, ator.organizacaoId),
    periodo.de ? gte(auditoria.criadoEm, inicioDoDia(periodo.de)) : undefined,
    lt(auditoria.criadoEm, inicioDoDia(somarDias(periodo.ate, 1))),
    acoesDoFiltro(ator, f),
  ];
  if (f.pessoa === "sistema") {
    lista.push(isNull(auditoria.atorUsuarioId));
  } else if (f.pessoa) {
    // Filtrar por pessoa diria quem fez o quê.
    exigir(ator, "brigada.ver", {});
    const [p] = id(f.pessoa)
      ? await tx
          .select({ usuarioId: membro.usuarioId })
          .from(membro)
          .where(eq(membro.id, f.pessoa))
      : [];
    lista.push(p ? eq(auditoria.atorUsuarioId, p.usuarioId) : sql`false`);
  }
  // O banco recusa o caractere nulo; nenhum de controle serve para buscar.
  const escrito = (typeof f.busca === "string" ? f.busca : "")
    .replace(/\p{Cc}/gu, " ")
    .trim();
  const busca = escrito.slice(0, 80);
  if (busca) {
    // Onze algarismos, com o que houver no meio, inclusive os de largura
    // inteira. Antes do corte, para o enchimento não esconder o número.
    if (escrito.normalize("NFKC").replace(/\D/g, "").length === 11) {
      throw new RegraDeNegocio(
        "A busca não usa CPF. Escreva o nome da pessoa.",
        "busca",
      );
    }
    lista.push(await condicaoDaBusca(tx, ator, busca));
  }
  return { periodo, busca, onde: and(...lista) };
}

/** Do mais novo para o mais antigo, pela posição (data e id). */
function ler(tx: Transacao, onde: SQL | undefined, quantos: number) {
  return tx
    .select({
      id: auditoria.id,
      acao: auditoria.acao,
      atorUsuarioId: auditoria.atorUsuarioId,
      alvoId: auditoria.alvoId,
      dados: sql<Linha["dados"]>`coalesce(${auditoria.dados}, '{}'::jsonb)`,
      criadoEm: auditoria.criadoEm,
      marca: sql<string>`${auditoria.criadoEm}::text`,
    })
    .from(auditoria)
    .where(onde)
    .orderBy(desc(auditoria.criadoEm), desc(auditoria.id))
    .limit(quantos);
}

// Hora e fuso com limite: um valor impossível viraria erro do banco.
const CURSOR =
  /^((\d{4}-\d\d-\d\d) (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?[+-](?:0\d|1[0-4])(?::[0-5]\d)?)\|([0-9a-f-]{36})$/;

function depoisDoCursor(cursor: unknown): SQL | undefined {
  if (!cursor) return undefined;
  const lido = typeof cursor === "string" ? CURSOR.exec(cursor) : null;
  // Posição que não se entende não volta ao começo: repetiria a primeira leva.
  if (!lido || !ehData(lido[2]) || !ehId(lido[3])) return sql`false`;
  return sql`(${auditoria.criadoEm}, ${auditoria.id}) < (${lido[1]}::timestamptz, ${lido[3]}::uuid)`;
}

// ---- O que se chama de fora ----

export async function listarAuditoria(
  ator: Ator,
  filtros: FiltrosDeAuditoria = {},
  hoje: string = hojeEmBrasilia(),
) {
  exigir(ator, "empresa.auditoria", {});
  const { visiveis, ocultas } = areasDe(ator);
  return comContexto(contextoDe(ator), async (tx) => {
    // Na lista, uma pessoa que não existe (ou saiu) volta a "Todas", e a tela
    // fica sabendo. Sem `brigada.ver` o filtro continua recusado.
    let pedidos = filtros;
    let pessoaIgnorada = false;
    if (
      filtros.pessoa &&
      filtros.pessoa !== "sistema" &&
      pode(ator, "brigada.ver", {})
    ) {
      const achada = id(filtros.pessoa)
        ? await tx.$count(membro, eq(membro.id, filtros.pessoa))
        : 0;
      if (!achada) {
        pedidos = { ...filtros, pessoa: undefined };
        pessoaIgnorada = true;
      }
    }
    const { periodo, onde } = await condicoes(tx, ator, pedidos, hoje);
    const linhas = await ler(
      tx,
      and(onde, depoisDoCursor(filtros.cursor)),
      POR_LEVA + 1,
    );
    const daLeva = linhas.slice(0, POR_LEVA);
    const ultima = daLeva.at(-1);
    const pessoas = pode(ator, "brigada.ver", {})
      ? (
          await tx
            .select({
              id: membro.id,
              nome: membro.nome,
              daConta: user.name,
              situacao: membro.situacao,
            })
            .from(membro)
            .innerJoin(user, eq(user.id, membro.usuarioId))
        )
          .map((p) => ({
            id: p.id,
            nome: p.nome ?? p.daConta,
            suspensa: p.situacao === "suspenso",
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      : null;
    return {
      itens: (await montar(tx, ator, daLeva)).map(enxuto),
      /** Null: chegou ao primeiro registro do período. */
      proximo:
        linhas.length > POR_LEVA && ultima
          ? `${ultima.marca}|${ultima.id}`
          : null,
      periodo,
      pessoaIgnorada,
      areas: visiveis.map((a) => ({ id: a, nome: AREAS[a].nome })),
      areasOcultas: ocultas.map((a) => AREAS[a].nome),
      /** Null: sem `brigada.ver`, o filtro Pessoa não aparece. */
      pessoas,
    };
  });
}

/** Os Detalhes de um registro, com as mesmas regras de área da lista. */
export async function detalharRegistro(
  ator: Ator,
  registroId: string,
): Promise<RegistroCompleto | null> {
  exigir(ator, "empresa.auditoria", {});
  if (!id(registroId)) return null;
  return comContexto(contextoDe(ator), async (tx) => {
    const linhas = await ler(
      tx,
      and(
        eq(auditoria.organizacaoId, ator.organizacaoId),
        eq(auditoria.id, registroId),
        acoesDoFiltro(ator, {}),
      ),
      1,
    );
    const [registro] = await montar(tx, ator, linhas);
    return registro ?? null;
  });
}

const JA_GERANDO = "Já há um arquivo sendo gerado. Espere terminar.";
const MUITOS =
  "São muitos registros para um arquivo só. Escolha um período menor.";
const DOZE_MESES =
  "O arquivo cobre no máximo 12 meses. Escolha um período menor.";

/**
 * O que vai para o CSV, e o registro de que foi exportado, na mesma transação.
 * Nunca entrega um pedaço como se fosse tudo.
 */
export async function exportarRegistros(
  ator: Ator,
  filtros: FiltrosDeAuditoria,
  ip: string,
  hoje: string = hojeEmBrasilia(),
) {
  exigir(ator, "empresa.auditoria", {});
  exigir(ator, "relatorios.exportar", {});
  return comContexto(contextoDe(ator), async (tx) => {
    // Um arquivo por vez em cada empresa, sem fila: quem esperasse seguraria
    // uma das poucas conexões, que são de todas as empresas.
    const { rows } = await tx.execute(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${`exportar:${ator.organizacaoId}`}, 0)) as livre`,
    );
    if (!rows[0].livre) throw new RegraDeNegocio(JA_GERANDO);
    const recentes = await tx.$count(
      auditoria,
      and(
        eq(auditoria.organizacaoId, ator.organizacaoId),
        eq(auditoria.atorUsuarioId, ator.usuarioId),
        eq(auditoria.acao, "auditoria.exportada"),
        gte(auditoria.criadoEm, sql`now() - interval '1 hour'`),
      ),
    );
    if (recentes >= EXPORTACOES_POR_HORA) {
      throw new RegraDeNegocio(
        "Você já exportou muitas vezes. Tente de novo daqui a uma hora.",
      );
    }
    const { periodo, busca, onde } = await condicoes(tx, ator, filtros, hoje);
    const [ano, m, dia] = periodo.ate.split("-").map(Number);
    const haUmAno = new Date(Date.UTC(ano - 1, m - 1, dia))
      .toISOString()
      .slice(0, 10);
    // Tudo o que dá para recusar, antes de ler e montar as linhas.
    if (periodo.de && periodo.de < haUmAno) {
      throw new RegraDeNegocio(DOZE_MESES);
    }
    if (!periodo.de) {
      const antigos = await tx
        .select({ id: auditoria.id })
        .from(auditoria)
        .where(and(onde, lt(auditoria.criadoEm, inicioDoDia(haUmAno))))
        .limit(1);
      if (antigos.length > 0) throw new RegraDeNegocio(DOZE_MESES);
    }
    const contados = tx
      .select({ um: sql`1`.as("um") })
      .from(auditoria)
      .where(onde)
      .limit(LIMITE_DA_EXPORTACAO + 1)
      .as("contados");
    const [{ total }] = await tx.select({ total: count() }).from(contados);
    if (total > LIMITE_DA_EXPORTACAO) throw new RegraDeNegocio(MUITOS);
    const linhas = await ler(tx, onde, LIMITE_DA_EXPORTACAO + 1);
    // Outra pessoa pode ter gravado entre a contagem e a leitura.
    if (linhas.length > LIMITE_DA_EXPORTACAO) {
      throw new RegraDeNegocio(MUITOS);
    }
    const primeiro = linhas.at(-1);
    const inicio =
      periodo.de ?? (primeiro ? hojeEmBrasilia(primeiro.criadoEm) : hoje);
    const registros = await montar(tx, ator, linhas);
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "auditoria.exportada",
      alvoTipo: "auditoria",
      // Só o que os filtros dizem em código; o que se buscou não vai.
      dados: {
        inicio,
        fim: periodo.ate,
        registros: registros.length,
        area: areasDe(ator).visiveis.find((a) => a === filtros.area),
        acao: Object.values(ACOES).find(
          (a) => a.area === filtros.area && a.filtro === filtros.acao,
        )?.filtro,
        pessoa: id(filtros.pessoa) ?? um(["sistema"], filtros.pessoa),
        comBusca: Boolean(busca),
      },
      ip,
    });
    return { registros, inicio, fim: periodo.ate };
  });
}
