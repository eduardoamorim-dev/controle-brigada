// Catálogo de permissões. É fixo e mora no código: a empresa monta cargos
// escolhendo itens daqui, mas não inventa permissão nova.
//
// Para acrescentar uma permissão: adicione ao catálogo e use o código em
// `pode()`. O cargo master passa a tê-la automaticamente.

export const CATALOGO = {
  equipamentos: {
    titulo: "Equipamentos",
    permissoes: {
      "equipamentos.ver": "Ver",
      "equipamentos.editar": "Cadastrar e editar",
      "equipamentos.excluir": "Excluir",
      "equipamentos.etiquetas": "Imprimir etiquetas",
    },
  },
  rondas: {
    titulo: "Rondas",
    permissoes: {
      "rondas.ver": "Ver",
      "rondas.inspecionar": "Inspecionar",
      "rondas.distribuir": "Distribuir pavimentos",
      "rondas.aceitar_justificativa":
        "Aceitar justificativa de equipamento inacessível",
      "rondas.editar_checklists": "Editar checklists",
    },
  },
  nao_conformidades: {
    titulo: "Não-conformidades",
    permissoes: {
      "nao_conformidades.ver": "Ver",
      "nao_conformidades.abrir": "Abrir",
      "nao_conformidades.tratar": "Tratar e concluir",
      "nao_conformidades.reabrir": "Reabrir",
    },
  },
  brigada: {
    titulo: "Brigada",
    permissoes: {
      "brigada.ver": "Ver",
      "brigada.cadastrar": "Cadastrar brigadistas e gerar senha provisória",
      "brigada.organograma": "Gerir organograma",
      "brigada.treinamentos": "Gerir treinamentos",
      "brigada.atas": "Gerir atas",
      "brigada.mural": "Publicar no mural",
    },
  },
  regularizacao: {
    titulo: "Regularização",
    permissoes: {
      "regularizacao.ver": "Ver",
      "regularizacao.gerir": "Gerir processos e documentos",
    },
  },
  relatorios: {
    titulo: "Relatórios",
    permissoes: {
      "relatorios.gerar": "Gerar",
      "relatorios.exportar": "Exportar",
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
      "empresa.estrutura": "Gerir unidades, edificações e locais",
      "empresa.convidar": "Convidar pessoas",
      "empresa.atribuir": "Atribuir cargos e permissões",
      "empresa.cargos": "Criar e editar cargos",
      "empresa.auditoria": "Ver auditoria",
      "empresa.dados": "Editar dados da empresa",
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
      "equipamentos.ver",
      "equipamentos.editar",
      "equipamentos.etiquetas",
      "rondas.ver",
      "rondas.inspecionar",
      "rondas.distribuir",
      "rondas.aceitar_justificativa",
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
