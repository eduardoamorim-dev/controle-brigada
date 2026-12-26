// O que sai na exportação dos dados de uma empresa: LISTA FECHADA, tabela por
// tabela e coluna por coluna, inclusive DENTRO das colunas JSON. Nada de
// `select *`: coluna ou chave nova não sai sozinha. Um teste compara esta lista
// com o banco e falha enquanto alguém não decidir se a novidade entra.
//
// Aqui só há dados. Quem monta a consulta (e põe o filtro da empresa) é um
// lugar só, em exportacao.ts.
import type { Item } from "@/modulos/rondas/checklists";
import type { RespostaGravada } from "@/modulos/rondas/schema";

/** O que se guarda de cada coluna JSON. */
export type Formato = "atributos" | "respostas" | "itens" | "textos";

/**
 * As chaves de `equipamento.atributos`. Escritas à mão de propósito; um teste
 * compara com os formulários de cada tipo (equipamentos/atributos.ts).
 */
export const ATRIBUTOS = [
  "agente",
  "carga",
  "montagem",
  "capacidadeExtintora",
  "selo",
  "alturaDaAlca",
  "distancia",
  "empresaDeManutencao",
  "tipo",
  "mangueiras",
  "comprimento",
  "diametro",
  "tipoDaMangueira",
  "esguicho",
  "chaveStorz",
  "abrigo",
  "bateria",
  "autonomiaDoFabricante",
  "autonomiaObservada",
  "categoria",
  "mensagem",
  "material",
  "ligacao",
  "endereco",
  "largura",
  "classificacao",
  "antipanico",
  "vedacao",
] as const;

// `satisfies` obriga o tipo e a lista a andar juntos: chave nova no tipo não
// compila enquanto não for decidida aqui.
export const CHAVES_DA_RESPOSTA = Object.keys({
  itemId: true,
  resposta: true,
  porque: true,
  observacao: true,
  fotoIds: true,
} satisfies Record<keyof RespostaGravada, true>);

export const CHAVES_DO_ITEM = Object.keys({
  id: true,
  pergunta: true,
  comoVerificar: true,
  problema: true,
  critico: true,
  vale: true,
  prazo: true,
} satisfies Record<keyof Item, true>);

export const CHAVES_DA_CONDICAO = Object.keys({
  campo: true,
  em: true,
  fora: true,
} satisfies Record<keyof Item["vale"][number], true>);

export type Tabela = {
  tabela: string;
  /** Colunas que saem como estão (em texto, com o horário em UTC). */
  colunas: readonly string[];
  /**
   * Colunas com o id de uma CONTA. O id nunca sai: viram `<nome>_membro_id` e
   * `<nome>_nome`, do vínculo desta empresa.
   */
  autores?: Readonly<Record<string, string>>;
  /** Colunas JSON, com o que se guarda de dentro. */
  dentro?: Readonly<Record<string, Formato>>;
  /** Colunas que saem transformadas; o montador sabe como. */
  calculadas?: readonly string[];
  /** Colunas que não saem, cada uma com o porquê. */
  fora?: Readonly<Record<string, string>>;
  ordem: readonly string[];
};

const REENVIO = "controle de reenvio da tela";
const EMPRESA = "é a própria empresa do arquivo";
const TRAVA = "contador interno de edição";

/** Toda tabela daqui tem `organizacao_id`, menos a própria `organizacao`. */
export const EXPORTADAS: readonly Tabela[] = [
  {
    tabela: "organizacao",
    colunas: ["id", "nome", "criado_em", "suspensa_desde"],
    ordem: ["id"],
  },
  {
    tabela: "unidade",
    colunas: ["id", "nome", "ordem", "arquivado_em", "criado_em"],
    ordem: ["id"],
  },
  {
    tabela: "edificacao",
    colunas: [
      "id",
      "unidade_id",
      "nome",
      "ordem",
      "arquivado_em",
      "criado_em",
      "avcb_dispensado_em",
    ],
    fora: { avcb_dispensado_por: "nenhuma tela mostra quem dispensou" },
    ordem: ["id"],
  },
  {
    tabela: "local",
    colunas: [
      "id",
      "edificacao_id",
      "pai_id",
      "nome",
      "tipo",
      "ordem",
      "arquivado_em",
      "criado_em",
    ],
    ordem: ["id"],
  },
  {
    tabela: "membro",
    colunas: ["id", "matricula", "situacao", "criado_em"],
    // Nome do vínculo (ou o da conta); o montador junta e-mail e CPF mascarado.
    calculadas: ["nome"],
    fora: {
      usuario_id: "id da conta, o mesmo em todas as empresas",
      situacao_anterior: "controle interno da suspensão da pessoa",
      conta_da_plataforma: "dado da plataforma",
    },
    ordem: ["id"],
  },
  {
    tabela: "cargo",
    colunas: ["id", "nome", "descricao", "de_fabrica", "master", "criado_em"],
    ordem: ["id"],
  },
  {
    tabela: "cargo_permissao",
    colunas: ["cargo_id", "permissao"],
    ordem: ["cargo_id", "permissao"],
  },
  {
    tabela: "atribuicao_cargo",
    colunas: [
      "id",
      "membro_id",
      "cargo_id",
      "unidade_id",
      "edificacao_id",
      "criado_em",
    ],
    ordem: ["id"],
  },
  {
    tabela: "permissao_avulsa",
    colunas: [
      "id",
      "membro_id",
      "permissao",
      "unidade_id",
      "edificacao_id",
      "criado_em",
    ],
    ordem: ["id"],
  },
  {
    tabela: "convite",
    colunas: [
      "id",
      "email",
      "nome",
      "cargo_id",
      "unidade_id",
      "edificacao_id",
      "expira_em",
      "envio_falhou",
      "criado_em",
    ],
    autores: { criado_por: "criado_por" },
    fora: { token_hash: "é a chave do link do convite" },
    ordem: ["id"],
  },
  {
    tabela: "equipamento",
    colunas: [
      "id",
      "edificacao_id",
      "local_id",
      "tipo",
      "codigo",
      "situacao",
      "referencia",
      "observacao",
      "etiqueta_impressa_em",
      "etiqueta_codigo",
      "manutencao_desde",
      "manutencao_empresa",
      "retirado_em",
      "retirado_motivo",
      "retirado_observacao",
      "criado_em",
    ],
    dentro: { atributos: "atributos" },
    fora: {
      qr: "é a chave de acesso da etiqueta",
      codigo_chave: "o código repetido, para busca",
      codigo_ordem: "o código repetido, para ordenar",
      versao: TRAVA,
    },
    ordem: ["id"],
  },
  {
    tabela: "equipamento_evento",
    colunas: ["id", "equipamento_id", "acao", "criado_em"],
    autores: { ator_usuario_id: "autor" },
    fora: { dados: "detalhe livre, sem chaves fechadas" },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "prazo",
    colunas: ["equipamento_id", "tipo", "feito_em", "vence_em", "ativo"],
    ordem: ["equipamento_id", "tipo"],
  },
  {
    tabela: "programacao",
    colunas: [
      "id",
      "unidade_id",
      "tipo",
      "repeticao",
      "dia",
      "mes_inicial",
      "conferida_ate",
      "definir_por_pavimento",
      "parada_em",
      "criado_em",
    ],
    dentro: { edificacao_ids: "textos" },
    fora: { versao: TRAVA },
    ordem: ["id"],
  },
  {
    tabela: "ronda",
    colunas: [
      "id",
      "programacao_id",
      "unidade_id",
      "tipo",
      "mes",
      "fazer_ate",
      "fechada_em",
      "criado_em",
    ],
    dentro: { edificacao_ids: "textos" },
    ordem: ["mes", "id"],
  },
  {
    tabela: "ronda_pavimento",
    colunas: ["ronda_id", "pavimento_id", "edificacao_id", "definido"],
    dentro: { membro_ids: "textos" },
    ordem: ["ronda_id", "pavimento_id"],
  },
  {
    tabela: "ronda_item_fechado",
    colunas: [
      "ronda_id",
      "equipamento_id",
      "edificacao_id",
      "codigo",
      "descricao",
      "lugar_incerto",
      "resultado",
    ],
    dentro: { caminho: "textos" },
    ordem: ["ronda_id", "equipamento_id"],
  },
  {
    tabela: "checklist",
    colunas: ["tipo", "versao", "criado_em"],
    autores: { publicado_por: "publicado_por" },
    dentro: { itens: "itens" },
    ordem: ["tipo", "versao"],
  },
  {
    tabela: "inspecao",
    colunas: [
      "id",
      "ronda_id",
      "equipamento_id",
      "edificacao_id",
      "pavimento_id",
      "checklist_versao",
      "nao_conformes",
      "observacao",
      "comecou_em",
      "feita_em",
      "criado_em",
      "aberta",
      "substituida_por",
      "motivo_da_substituicao",
      "origem",
    ],
    autores: { ator_usuario_id: "autor" },
    dentro: { respostas: "respostas" },
    fora: { resumo: REENVIO },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "justificativa",
    colunas: [
      "id",
      "ronda_id",
      "equipamento_id",
      "edificacao_id",
      "motivo",
      "observacao",
      "situacao",
      "criado_em",
      "respondida_em",
      "recado",
    ],
    autores: { por_usuario_id: "por", respondida_por: "respondida_por" },
    fora: { resumo: REENVIO },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "falha_dispensada",
    colunas: ["inspecao_id", "item_id", "criado_em"],
    autores: { por_usuario_id: "por" },
    ordem: ["inspecao_id", "item_id"],
  },
  {
    tabela: "foto",
    colunas: [
      "id",
      "equipamento_id",
      "edificacao_id",
      "mime",
      "bytes",
      "da_galeria",
      "usada_em",
      "inspecao_id",
      "justificativa_id",
      "nao_conformidade_id",
      "descartada_em",
      "criado_em",
    ],
    autores: { enviada_por: "enviada_por" },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "nao_conformidade",
    colunas: [
      "id",
      "numero",
      "equipamento_id",
      "edificacao_id",
      "item_id",
      "titulo",
      "gravidade",
      "situacao",
      "responsavel_id",
      "prazo",
      "inspecao_id",
      "ronda_id",
      "observacao",
      "conclusao",
      "o_que_foi_feito",
      "criado_em",
      "concluida_em",
    ],
    autores: { aberta_por: "aberta_por" },
    fora: { versao: TRAVA },
    ordem: ["numero", "id"],
  },
  {
    tabela: "nc_andamento",
    colunas: ["id", "nao_conformidade_id", "acao", "texto", "criado_em"],
    autores: { ator_usuario_id: "autor" },
    fora: { dados: "detalhe livre, sem chaves fechadas" },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "tipo_de_treinamento",
    colunas: ["id", "nome", "validade_meses", "arquivado_em", "criado_em"],
    fora: { versao: TRAVA },
    ordem: ["id"],
  },
  {
    tabela: "treinamento",
    colunas: [
      "id",
      "tipo_id",
      "data",
      "carga_horaria",
      "instrutor_id",
      "instrutor_nome",
      "unidade_id",
      "edificacao_id",
      "validade_meses",
      "situacao",
      "criado_em",
    ],
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["data", "id"],
  },
  {
    tabela: "participacao",
    colunas: ["treinamento_id", "membro_id", "presenca", "marcada_em"],
    autores: { marcada_por: "marcada_por" },
    ordem: ["treinamento_id", "membro_id"],
  },
  {
    // O rascunho entra: quem cuida das atas o vê na tela, e o Master cuida de
    // todas.
    tabela: "ata",
    colunas: [
      "id",
      "numero",
      "data",
      "titulo",
      "texto",
      "unidade_id",
      "edificacao_id",
      "situacao",
      "versao_do_texto",
      "publicada_em",
      "cancelada_em",
      "criado_em",
    ],
    autores: { criado_por: "criado_por" },
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "ata_versao",
    colunas: ["ata_id", "versao", "titulo", "texto", "criado_em"],
    autores: { criado_por: "criado_por" },
    ordem: ["ata_id", "versao"],
  },
  {
    tabela: "ata_participante",
    colunas: ["ata_id", "membro_id"],
    ordem: ["ata_id", "membro_id"],
  },
  {
    tabela: "ata_assinatura",
    colunas: ["ata_id", "membro_id", "nome", "versao_do_texto", "assinado_em"],
    ordem: ["ata_id", "membro_id", "versao_do_texto"],
  },
  {
    tabela: "ata_deliberacao",
    colunas: [
      "id",
      "ata_id",
      "ordem",
      "texto",
      "responsavel_id",
      "prazo",
      "situacao",
      "concluida_em",
    ],
    autores: { concluida_por: "concluida_por" },
    ordem: ["ata_id", "ordem", "id"],
  },
  {
    tabela: "aviso",
    colunas: [
      "id",
      "titulo",
      "texto",
      "prioridade",
      "vale_de",
      "vale_ate",
      "unidade_id",
      "edificacao_id",
      "arquivado_em",
      "versao_do_texto",
      "criado_em",
    ],
    autores: { publicado_por: "publicado_por" },
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "leitura_de_aviso",
    colunas: ["aviso_id", "membro_id", "versao", "lido_em"],
    ordem: ["aviso_id", "membro_id", "versao"],
  },
  {
    tabela: "documento_de_regularizacao",
    colunas: [
      "id",
      "edificacao_id",
      "tipo",
      "numero",
      "orgao",
      "emitido_em",
      "vence_em",
      "observacao",
      "processo_id",
      "substituido_por",
      "arquivado_em",
      "criado_em",
    ],
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "processo_de_regularizacao",
    colunas: [
      "id",
      "edificacao_id",
      "tipo",
      "protocolo",
      "orgao",
      "protocolado_em",
      "situacao",
      "arquivado_em",
      "criado_em",
    ],
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "exigencia_do_processo",
    colunas: [
      "id",
      "processo_id",
      "texto",
      "prazo",
      "cumprida_em",
      "arquivado_em",
      "criado_em",
    ],
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "vistoria_do_processo",
    colunas: [
      "id",
      "processo_id",
      "data",
      "tipo",
      "resultado",
      "observacao",
      "arquivado_em",
      "criado_em",
    ],
    fora: { chave: REENVIO, envio: REENVIO, versao: TRAVA },
    ordem: ["criado_em", "id"],
  },
  {
    tabela: "auditoria",
    colunas: ["id", "criado_em", "acao", "alvo_tipo"],
    autores: { ator_usuario_id: "autor" },
    // Pode ser o id de uma conta: só sai com cara de id de item da empresa.
    calculadas: ["alvo_id"],
    fora: {
      organizacao_id: EMPRESA,
      dados: "detalhe interno de cada ato",
      ip: "endereço de rede de quem fez",
      gravado_por: "papel do banco",
      gravado_pelo_dono: "dado da plataforma",
    },
    ordem: ["criado_em", "id"],
  },
];

const DA_PLATAFORMA = "cadastro da plataforma, não é dado da empresa";

/** Tabelas que não saem, cada uma com o porquê. */
export const FORA_INTEIRAS: Readonly<Record<string, string>> = {
  account: "senha",
  session: "sessão",
  verification: "código de confirmação",
  confirmacao_email: "código de confirmação",
  redefinicao_senha: "código de redefinição de senha",
  aparelho: "aparelho conhecido da conta",
  tentativa_entrada: "freio de entrada",
  user: "vale para todas as empresas: só sai junto do vínculo, em membro",
  envio_de_equipamentos: REENVIO,
  checklist_rascunho: "rascunho que a tela não mostra como dado da empresa",
  anunciante: DA_PLATAFORMA,
  anunciante_categoria: DA_PLATAFORMA,
  anunciante_area: DA_PLATAFORMA,
};

/** Em toda tabela, a coluna da empresa é o filtro e não se repete no arquivo. */
export const COLUNA_DA_EMPRESA = "organizacao_id";
