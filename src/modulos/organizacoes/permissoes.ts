// Catálogo de permissões. É fixo e mora no código: a empresa monta cargos
// escolhendo itens daqui, mas não inventa permissão nova.
//
// Para acrescentar uma permissão: adicione ao catálogo e use o código em
// `pode()`. O cargo master passa a tê-la automaticamente.

export const CATALOGO = {
  equipamentos: {
    titulo: "Equipamentos",
    permissoes: {
      "equipamentos.ver": "Ver equipamentos",
      "equipamentos.editar": "Cadastrar e editar equipamentos",
      "equipamentos.excluir": "Retirar equipamentos de uso",
      "equipamentos.etiquetas": "Imprimir etiquetas com QR Code",
    },
  },
  rondas: {
    titulo: "Rondas",
    permissoes: {
      "rondas.ver": "Ver rondas",
      "rondas.inspecionar": "Inspecionar equipamentos",
      "rondas.distribuir": "Distribuir os pavimentos",
      "rondas.planejar": "Planejar as rondas",
      "rondas.aceitar_justificativa":
        "Aceitar justificativa de equipamento inacessível",
      "rondas.editar_checklists": "Editar os checklists",
    },
  },
  nao_conformidades: {
    titulo: "Não-conformidades",
    permissoes: {
      "nao_conformidades.ver": "Ver não-conformidades",
      "nao_conformidades.abrir": "Abrir não-conformidade",
      "nao_conformidades.tratar": "Tratar e concluir não-conformidade",
      "nao_conformidades.reabrir": "Reabrir não-conformidade",
    },
  },
  brigada: {
    titulo: "Brigada",
    permissoes: {
      "brigada.ver": "Ver as pessoas da brigada",
      "brigada.cadastrar": "Cadastrar brigadista e gerar senha provisória",
      "brigada.organograma": "Montar o organograma",
      "brigada.treinamentos": "Cuidar dos treinamentos",
      "brigada.atas": "Cuidar das atas",
      "brigada.mural": "Publicar no mural",
    },
  },
  regularizacao: {
    titulo: "Regularização",
    permissoes: {
      "regularizacao.ver": "Ver processos",
      "regularizacao.gerir": "Cuidar de processos e documentos",
    },
  },
  relatorios: {
    titulo: "Relatórios",
    permissoes: {
      "relatorios.gerar": "Gerar relatório",
      "relatorios.exportar": "Exportar em PDF e CSV",
    },
  },
  fornecedores: {
    titulo: "Fornecedores",
    permissoes: {
      "fornecedores.pedir_orcamento": "Pedir orçamento",
    },
  },
  empresa: {
    titulo: "Empresa",
    permissoes: {
      "empresa.estrutura": "Cuidar de unidades, edificações e locais",
      "empresa.convidar": "Convidar pessoas por e-mail",
      "empresa.atribuir": "Dar e tirar cargos",
      "empresa.remover": "Suspender e reativar pessoas",
      "empresa.cargos": "Criar e editar cargos",
      "empresa.auditoria": "Ver a auditoria",
      "empresa.dados": "Editar os dados da empresa",
    },
  },
} as const;

type Catalogo = typeof CATALOGO;
export type Area = keyof Catalogo;
export type Permissao = {
  [A in Area]: keyof Catalogo[A]["permissoes"];
}[Area];

export const TODAS_AS_PERMISSOES = Object.values(CATALOGO).flatMap(
  (area) => Object.keys(area.permissoes) as Permissao[],
);

const conjunto = new Set<string>(TODAS_AS_PERMISSOES);

/** Um texto vindo do banco ou de um formulário é um código do catálogo? */
export function ehPermissao(valor: string): valor is Permissao {
  return conjunto.has(valor);
}

/**
 * Conferidas só na empresa inteira: num cargo dado numa unidade ou edificação,
 * não fazem nada. A tela avisa. Mudar alguma é mudar a regra dela.
 */
export const SO_NA_EMPRESA: readonly Permissao[] = [
  "brigada.cadastrar",
  "empresa.convidar",
  "empresa.remover",
  "empresa.cargos",
  "empresa.auditoria",
  "relatorios.exportar",
  "rondas.editar_checklists",
];

/** Valem na unidade toda ou na empresa, nunca numa edificação só. */
export const NAO_EM_EDIFICACAO: readonly Permissao[] = ["rondas.planejar"];

// Cargos que toda empresa recebe ao se cadastrar. O master não aparece
// aqui porque não tem lista: ele tem sempre o catálogo inteiro.
export const CARGOS_DE_FABRICA: {
  nome: string;
  descricao: string;
  permissoes: Permissao[];
}[] = [
  {
    nome: "Chefe de brigada",
    descricao:
      "Conduz a brigada: distribui a ronda, trata pendências e cadastra brigadistas.",
    permissoes: [
      // Quem conhece o prédio monta a estrutura (ADR-011). Vale para empresa
      // nova; nas que já existem o Master marca no cargo.
      "empresa.estrutura",
      "equipamentos.ver",
      "equipamentos.editar",
      "equipamentos.excluir",
      "equipamentos.etiquetas",
      "rondas.ver",
      "rondas.inspecionar",
      "rondas.distribuir",
      "rondas.planejar",
      "rondas.aceitar_justificativa",
      "rondas.editar_checklists",
      "nao_conformidades.ver",
      "nao_conformidades.abrir",
      "nao_conformidades.tratar",
      "nao_conformidades.reabrir",
      "brigada.ver",
      "brigada.cadastrar",
      "brigada.organograma",
      "brigada.treinamentos",
      "brigada.atas",
      "brigada.mural",
      // Decisão do dono (T-127): tudo o que envolve a brigada. Convidar, dar e
      // tirar cargo, suspender, cargos, dados da empresa e auditoria ficam com
      // o Master. Nas empresas que já existem: pnpm cargos:atualizar-chefe.
      "regularizacao.ver",
      "regularizacao.gerir",
      "relatorios.gerar",
      "relatorios.exportar",
      "fornecedores.pedir_orcamento",
    ],
  },
  {
    nome: "Brigadista",
    descricao: "Faz a ronda e registra o que encontra.",
    permissoes: [
      "equipamentos.ver",
      "rondas.ver",
      "rondas.inspecionar",
      "nao_conformidades.ver",
      "nao_conformidades.abrir",
      "brigada.ver",
    ],
  },
  {
    nome: "Auditor",
    descricao: "Só consulta: vê tudo e gera relatórios, sem alterar nada.",
    permissoes: [
      "equipamentos.ver",
      "rondas.ver",
      "nao_conformidades.ver",
      "brigada.ver",
      "regularizacao.ver",
      "relatorios.gerar",
      "relatorios.exportar",
      "empresa.auditoria",
    ],
  },
];
