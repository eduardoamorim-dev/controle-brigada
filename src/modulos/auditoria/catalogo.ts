import type { Prazo, Tipo } from "@/modulos/equipamentos/regras";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, pode } from "@/modulos/organizacoes/pode";

// Toda ação que grava auditoria está aqui, com a área e o nome no filtro
// (docs/design/auditoria.md, seção 6). O tipo `Acao` é o que o banco aceita
// gravar: ação nova sem entrada aqui não compila. Sem servidor: a tela importa.

export const AREAS = {
  estrutura: { nome: "Empresa e estrutura", permissao: null },
  cargos: { nome: "Cargos", permissao: null },
  pessoas: { nome: "Pessoas e convites", permissao: "brigada.ver" },
  equipamentos: { nome: "Equipamentos", permissao: "equipamentos.ver" },
  rondas: { nome: "Rondas e checklists", permissao: "rondas.ver" },
  nc: { nome: "Não-conformidades", permissao: "nao_conformidades.ver" },
  regularizacao: { nome: "Regularização", permissao: "regularizacao.ver" },
  auditoria: { nome: "Auditoria", permissao: null },
} as const satisfies Record<
  string,
  { nome: string; permissao: Permissao | null }
>;
export type Area = keyof typeof AREAS;

const de = <const A extends Area>(area: A, filtro: string) => ({
  area,
  filtro,
});

export const ACOES = {
  "empresa.criada": de("estrutura", "Empresa criada"),
  "empresa.dados_editados": de("estrutura", "Dados da empresa editados"),
  // Gravadas pela plataforma (o dono do banco), sem autor e sem motivo.
  "empresa.suspensa": de("estrutura", "Empresa suspensa"),
  "empresa.reativada": de("estrutura", "Empresa reativada"),
  "empresa.dados_exportados": de("estrutura", "Dados da empresa exportados"),
  "unidade.criada": de("estrutura", "Lugar criado"),
  "unidade.renomeada": de("estrutura", "Lugar editado"),
  "unidade.arquivada": de("estrutura", "Lugar arquivado"),
  "unidade.reativada": de("estrutura", "Lugar reativado"),
  "unidade.reordenadas": de("estrutura", "Ordem mudada"),
  "edificacao.criada": de("estrutura", "Lugar criado"),
  "edificacao.renomeada": de("estrutura", "Lugar editado"),
  "edificacao.movida": de("estrutura", "Lugar movido"),
  "edificacao.arquivada": de("estrutura", "Lugar arquivado"),
  "edificacao.reativada": de("estrutura", "Lugar reativado"),
  "edificacao.reordenadas": de("estrutura", "Ordem mudada"),
  "local.criados": de("estrutura", "Lugar criado"),
  "local.editado": de("estrutura", "Lugar editado"),
  "local.movido": de("estrutura", "Lugar movido"),
  "local.arquivado": de("estrutura", "Lugar arquivado"),
  "local.reativado": de("estrutura", "Lugar reativado"),
  "local.reordenados": de("estrutura", "Ordem mudada"),

  "cargo.criado": de("cargos", "Cargo criado"),
  "cargo.editado": de("cargos", "Cargo editado"),
  // Gravada pelo comando do suporte, que só acrescenta permissões.
  "cargo.atualizado_pelo_suporte": de(
    "cargos",
    "Cargo atualizado pelo suporte",
  ),
  "cargo.excluido": de("cargos", "Cargo excluído"),
  "cargo.atribuido": de("cargos", "Cargo dado"),
  "cargo.retirado": de("cargos", "Cargo tirado"),

  "pessoa.acesso_criado": de("pessoas", "Acesso criado"),
  "pessoa.primeiro_acesso": de("pessoas", "Primeiro acesso"),
  "pessoa.senha_provisoria_gerada": de("pessoas", "Senha provisória gerada"),
  "pessoa.suspensa": de("pessoas", "Acesso suspenso"),
  "pessoa.reativada": de("pessoas", "Acesso reativado"),
  // Leitura, não mudança: a ficha junta numa página o que a brigada sabe de
  // uma pessoa, e fica dito quem a abriu.
  "pessoa.ficha_aberta": de("pessoas", "Ficha aberta"),
  "pessoa.acesso_expirado": de("pessoas", "Acesso encerrado"),
  "pessoa.conta_apagada": de("pessoas", "Acesso encerrado"),
  "convite.enviado": de("pessoas", "Convite enviado"),
  "convite.reenviado": de("pessoas", "Convite enviado"),
  "convite.cargo_mudado": de("pessoas", "Convite mudado"),
  "convite.cancelado": de("pessoas", "Convite cancelado"),
  "convite.envio_falhou": de("pessoas", "Convite não enviado"),
  "convite.aceito": de("pessoas", "Convite aceito"),

  "treinamento.tipo_criado": de("pessoas", "Tipo de treinamento"),
  "treinamento.tipo_editado": de("pessoas", "Tipo de treinamento"),
  "treinamento.criado": de("pessoas", "Treinamento"),
  "treinamento.editado": de("pessoas", "Treinamento"),
  "treinamento.participantes": de("pessoas", "Treinamento"),
  "treinamento.presenca": de("pessoas", "Presença"),
  "treinamento.presenca_confirmada": de("pessoas", "Presença"),
  "treinamento.presenca_corrigida": de("pessoas", "Presença corrigida"),
  "treinamento.fechado": de("pessoas", "Treinamento"),
  "treinamento.cancelado": de("pessoas", "Treinamento"),

  "aviso.publicado": de("pessoas", "Aviso do mural"),
  "aviso.editado": de("pessoas", "Aviso do mural"),
  "aviso.arquivado": de("pessoas", "Aviso do mural"),
  "aviso.lido": de("pessoas", "Aviso lido"),

  "documento.registrado": de("regularizacao", "Documento registrado"),
  "documento.editado": de("regularizacao", "Documento editado"),
  "documento.arquivado": de("regularizacao", "Documento arquivado"),
  "documento.ligado": de("regularizacao", "Documento ligado a processo"),
  "documento.desligado": de("regularizacao", "Documento desligado de processo"),
  "documento.reativado": de("regularizacao", "Documento reativado"),
  "processo.aberto": de("regularizacao", "Processo aberto"),
  "processo.editado": de("regularizacao", "Processo alterado"),
  "processo.arquivado": de("regularizacao", "Processo arquivado"),
  "exigencia.registrada": de("regularizacao", "Exigência registrada"),
  "exigencia.editada": de("regularizacao", "Exigência alterada"),
  "exigencia.cumprida": de("regularizacao", "Exigência cumprida"),
  "exigencia.reaberta": de("regularizacao", "Exigência reaberta"),
  "exigencia.arquivada": de("regularizacao", "Exigência arquivada"),
  "vistoria.marcada": de("regularizacao", "Vistoria registrada"),
  "vistoria.editada": de("regularizacao", "Vistoria alterada"),
  "vistoria.arquivada": de("regularizacao", "Vistoria arquivada"),
  "edificacao.avcb_dispensado": de(
    "regularizacao",
    "Prédio dispensado de AVCB",
  ),
  "edificacao.avcb_exigido": de("regularizacao", "AVCB voltou a ser exigido"),
  "ata.criada": de("pessoas", "Ata"),
  "ata.editada": de("pessoas", "Ata"),
  "ata.excluida": de("pessoas", "Ata"),
  "ata.publicada": de("pessoas", "Ata publicada"),
  "ata.retificada": de("pessoas", "Ata retificada"),
  "ata.participantes": de("pessoas", "Ata"),
  "ata.cancelada": de("pessoas", "Ata cancelada"),
  "ata.assinada": de("pessoas", "Ata assinada"),
  "ata.deliberacao_concluida": de("pessoas", "Deliberação de ata"),
  "ata.deliberacao_reaberta": de("pessoas", "Deliberação de ata"),

  "equipamento.adicionado": de("equipamentos", "Cadastrado"),
  "equipamento.importado": de("equipamentos", "Importado de planilha"),
  "equipamento.planilha_conferida": de("equipamentos", "Planilha conferida"),
  "equipamento.editado": de("equipamentos", "Editado"),
  "equipamento.servico": de("equipamentos", "Serviço registrado"),
  "equipamento.data_corrigida": de("equipamentos", "Data corrigida"),
  "equipamento.movido": de("equipamentos", "Movido"),
  "equipamento.manutencao": de("equipamentos", "Manutenção"),
  "equipamento.voltou_da_manutencao": de("equipamentos", "Manutenção"),
  "equipamento.retirado": de("equipamentos", "Retirado de uso"),
  "equipamento.voltou_ao_uso": de("equipamentos", "Voltou ao uso"),
  "equipamento.etiqueta_impressa": de("equipamentos", "Etiqueta impressa"),

  "programacao.criada": de("rondas", "Planejamento"),
  "programacao.mudada": de("rondas", "Planejamento"),
  "programacao.parada": de("rondas", "Planejamento"),
  "programacao.encerrada": de("rondas", "Planejamento"),
  "ronda.criada": de("rondas", "Ronda criada"),
  "ronda.fechada": de("rondas", "Ronda fechada"),
  "ronda.distribuida": de("rondas", "Distribuição"),
  "ronda.pavimento_pego": de("rondas", "Distribuição"),
  "ronda.pavimento_livre": de("rondas", "Distribuição"),
  "inspecao.salva": de("rondas", "Inspeção"),
  "inspecao.falha_dispensada": de("rondas", "Problema dispensado"),
  "justificativa.registrada": de("rondas", "Justificativa"),
  "justificativa.aceita": de("rondas", "Justificativa"),
  "justificativa.recusada": de("rondas", "Justificativa"),
  "checklist.publicado": de("rondas", "Checklist publicado"),

  "nc.aberta": de("nc", "Aberta"),
  "nc.vista_de_novo": de("nc", "Vista de novo"),
  "nc.responsavel": de("nc", "Responsável definido"),
  "nc.andamento": de("nc", "Andamento"),
  "nc.gravidade": de("nc", "Gravidade mudada"),
  "nc.prazo": de("nc", "Prazo mudado"),
  "nc.concluida": de("nc", "Concluída"),
  "nc.reaberta": de("nc", "Reaberta"),

  "auditoria.exportada": de("auditoria", "Exportação"),
  "relatorio.exportado": de("auditoria", "Exportação"),
} as const;

export type Acao = keyof typeof ACOES;

/** Gravadas sem empresa: nenhuma empresa as lê. */
export type AcaoDaPlataforma =
  | "superadmin.senha_redefinida"
  | "superadmin.cpf_liberado"
  // As quatro dos comandos da área do super admin (src/modulos/plataforma),
  // gravadas pela conexão do dono do banco.
  | "superadmin.criado"
  | "superadmin.removido"
  | "superadmin.remocao_recusada"
  | "plataforma.empresas_listadas"
  | "plataforma.auditoria_lida"
  // Sem empresa: é onde fica o motivo.
  | "plataforma.empresa_suspensa"
  | "plataforma.empresa_reativada"
  | "plataforma.dados_exportados"
  | "plataforma.cargos_atualizados"
  // O cadastro de anunciantes, da plataforma.
  | "plataforma.anunciante_cadastrado"
  | "plataforma.anunciante_alterado"
  | "plataforma.anunciante_desativado"
  | "plataforma.anunciante_reativado"
  | "plataforma.anunciante_contato_visto";

export const PERIODOS = ["30", "hoje", "7", "12m", "tudo", "datas"] as const;
export type Periodo = (typeof PERIODOS)[number];

export type FiltrosDeAuditoria = {
  periodo?: string;
  /** Com o período "datas": "2026-12-24". Os dois dias entram. */
  de?: string;
  ate?: string;
  /** "sistema" ou o id do vínculo, de `pessoas`. */
  pessoa?: string;
  area?: string;
  /** O nome "No filtro"; só vale com `area`. */
  acao?: string;
  /** Código, número ou nome. */
  busca?: string;
  /** O `proximo` da leva anterior. */
  cursor?: string;
};

export type Autor = {
  tipo: "pessoa" | "suspensa" | "saiu" | "sistema" | "suporte" | "alguem";
  nome?: string;
};

/** O que a frase de cada ação usa, com os nomes já resolvidos. */
export type Campos = {
  alvo?: string | null;
  quantidade?: number;
  tipo?: Tipo;
  de?: string | null;
  para?: string | null;
  onde?: string | null;
  numero?: number;
  mes?: string;
  pessoa?: string | null;
  cargo?: string | null;
  data?: string | null;
  servicos?: { prazo: Prazo; feitoEm: string }[];
  prazo?: Prazo;
  motivo?: string | null;
  mais?: number;
  menos?: number;
  descricaoMudou?: boolean;
  perderam?: number;
  ganharam?: number;
  problemas?: number;
  repetida?: boolean;
  /** Inspeção que veio da fila do aparelho, na volta de um lugar sem sinal. */
  semSinal?: boolean;
  /** Na que veio da fila: a hora do aparelho não coube na janela do servidor. */
  horaNaoAceita?: boolean;
  /**
   * Na que veio da fila: foi preenchida na página que abre sem rede e sem
   * conferir a sessão. Quem enviou é a conta da linha; quem preencheu, o
   * sistema não conferiu.
   */
  semSessao?: boolean;
  semInspecao?: number;
  ninguemAbriu?: boolean;
  repeticao?: number;
  versao?: number;
  criticosFora?: number;
  inicio?: string | null;
  fim?: string;
  registros?: number;
  /** O relatório saiu para a folha de impressão, e não em CSV. */
  paraImprimir?: boolean;
};

export type LinhaDeAuditoria = {
  id: string;
  /** ISO. */
  quando: string;
  autor: Autor;
  /** "desconhecida" quando o sistema não a conhece: sem campos. */
  acao: Acao | "desconhecida";
  area: Area | null;
  campos: Campos;
};

export type Mudanca =
  | { campo: string; mudou: true }
  | {
      campo: string;
      antes: string | number | null;
      depois: string | number | null;
    };

/** A linha com o que os Detalhes e o CSV mostram a mais. */
export type RegistroCompleto = LinhaDeAuditoria & {
  antes?: string | null;
  depois?: string | null;
  /** Equipamentos do lote (ou o único). */
  itens?: { id: string; codigo: string }[];
  mudancas?: Mudanca[];
  /** Cargo editado: chaves de `permissoes.ts`. */
  entraram?: Permissao[];
  sairam?: Permissao[];
  /**
   * Se o item mudado ainda existe. Ausente: não se diz (sem permissão de ver,
   * lote, ou ação sem item). Só `false` quer dizer que sumiu.
   */
  existe?: boolean;
  /** Frases prontas a mais, para os Detalhes e o CSV. */
  notas?: string[];
  /** Para onde o botão dos Detalhes leva, se a pessoa puder ir. */
  destino?: {
    tipo:
      | "equipamento"
      | "inspecao"
      | "ronda"
      | "programacao"
      | "checklist"
      | "nc"
      | "pessoas"
      | "unidade"
      | "edificacao"
      | "cargo";
    id?: string;
    /** Do equipamento e do checklist. */
    tipoDeEquipamento?: Tipo;
    /** Da não-conformidade. */
    numero?: number;
  } | null;
};

/** A empresa inteira: `pode` sem o recurso diria "em algum lugar". */
export const podeVerAuditoria = (ator: Ator) =>
  pode(ator, "empresa.auditoria", {});

export const podeExportarAuditoria = (ator: Ator) =>
  podeVerAuditoria(ator) && pode(ator, "relatorios.exportar", {});

/** As áreas que o cargo mostra, e as que ficam de fora. */
export function areasDe(ator: Ator) {
  const todas = Object.keys(AREAS) as Area[];
  const visiveis = todas.filter((a) => {
    const { permissao } = AREAS[a];
    return !permissao || pode(ator, permissao, {});
  });
  return {
    visiveis,
    ocultas: todas.filter((a) => !visiveis.includes(a)),
  };
}
