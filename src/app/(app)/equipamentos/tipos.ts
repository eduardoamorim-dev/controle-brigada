// Como a tela fala de cada tipo e que campos ele tem. O formulário, a lista e a
// ficha saem daqui; as regras continuam em modulos/equipamentos.

import {
  AGENTES,
  CATEGORIAS_DE_PLACA,
  LIGACOES,
  MONTAGENS,
  TEM,
  TIPOS_DE_ALARME,
  TIPOS_DE_HIDRANTE,
  TIPOS_DE_ILUMINACAO,
  TIPOS_DE_ROTA,
  unidadeDaCarga,
} from "@/modulos/equipamentos/atributos";
import {
  DO_TIPO,
  prazosDe,
  TIPOS,
  type Tipo,
} from "@/modulos/equipamentos/regras";

export type Valores = Record<string, string>;

export type CampoDoTipo = {
  nome: string;
  rotulo: string | ((v: Valores) => string);
  entrada: "escolha" | "texto" | "numero";
  opcoes?: Record<string, string>;
  ajuda?: string;
  /** Vai em "Mais detalhes", que começa fechado. */
  detalhe?: boolean;
  visivel?: (v: Valores) => boolean;
  maximo?: number;
};

export type DoTipo = {
  um: string;
  varios: string;
  feminino?: boolean;
  campos: CampoDoTipo[];
  /** Valores com que o formulário novo começa. */
  iniciais?: Valores;
};

const comMangueira = (v: Valores) => Number(v.mangueiras) > 0;
const naPorta = (v: Valores) => v.tipo === "porta";

export const DA_TELA: Record<Tipo, DoTipo> = {
  extintor: {
    um: "extintor",
    varios: "extintores",
    iniciais: { montagem: "portatil" },
    campos: [
      {
        nome: "agente",
        rotulo: "Agente",
        entrada: "escolha",
        opcoes: AGENTES,
      },
      {
        nome: "carga",
        rotulo: (v) =>
          v.agente ? `Carga (${unidadeDaCarga(v.agente)})` : "Carga",
        entrada: "numero",
      },
      {
        nome: "montagem",
        rotulo: "Montagem",
        entrada: "escolha",
        opcoes: MONTAGENS,
        detalhe: true,
      },
      {
        nome: "capacidadeExtintora",
        rotulo: "Capacidade extintora",
        entrada: "texto",
        ajuda: "Exemplo: 3-A:20-B:C",
        detalhe: true,
        maximo: 60,
      },
      {
        nome: "alturaDaAlca",
        rotulo: "Altura da alça (m)",
        entrada: "numero",
        detalhe: true,
      },
      {
        nome: "distancia",
        rotulo: "Distância até ele (m)",
        entrada: "numero",
        detalhe: true,
      },
      {
        nome: "empresaDeManutencao",
        rotulo: "Empresa de manutenção",
        entrada: "texto",
        detalhe: true,
        maximo: 120,
      },
    ],
  },
  hidrante: {
    um: "hidrante",
    varios: "hidrantes",
    campos: [
      {
        nome: "tipo",
        rotulo: "Tipo",
        entrada: "escolha",
        opcoes: TIPOS_DE_HIDRANTE,
      },
      {
        nome: "mangueiras",
        rotulo: "Quantas mangueiras?",
        entrada: "numero",
        ajuda: "De 0 a 4.",
      },
      {
        nome: "comprimento",
        rotulo: "Comprimento da mangueira (m)",
        entrada: "numero",
        detalhe: true,
        visivel: comMangueira,
      },
      {
        nome: "diametro",
        rotulo: "Diâmetro da mangueira (mm)",
        entrada: "numero",
        detalhe: true,
        visivel: comMangueira,
      },
      {
        nome: "tipoDaMangueira",
        rotulo: "Tipo da mangueira",
        entrada: "escolha",
        opcoes: { "1": "1", "2": "2", "3": "3", "4": "4", "5": "5" },
        detalhe: true,
        visivel: comMangueira,
      },
      {
        nome: "esguicho",
        rotulo: "Esguicho",
        entrada: "escolha",
        opcoes: TEM,
        detalhe: true,
      },
      {
        nome: "chaveStorz",
        rotulo: "Chave Storz",
        entrada: "escolha",
        opcoes: TEM,
        detalhe: true,
      },
      {
        nome: "abrigo",
        rotulo: "Abrigo",
        entrada: "escolha",
        opcoes: TEM,
        detalhe: true,
      },
    ],
  },
  iluminacao: {
    um: "item de iluminação",
    varios: "itens de iluminação",
    campos: [
      {
        nome: "tipo",
        rotulo: "Tipo",
        entrada: "escolha",
        opcoes: TIPOS_DE_ILUMINACAO,
      },
      {
        nome: "bateria",
        rotulo: "Bateria",
        entrada: "texto",
        detalhe: true,
        maximo: 120,
      },
      {
        nome: "autonomiaDoFabricante",
        rotulo: "Autonomia do fabricante (minutos)",
        entrada: "numero",
        detalhe: true,
      },
      {
        nome: "autonomiaObservada",
        rotulo: "Autonomia observada (minutos)",
        entrada: "numero",
        detalhe: true,
      },
    ],
  },
  sinalizacao: {
    um: "placa",
    varios: "placas",
    feminino: true,
    campos: [
      {
        nome: "categoria",
        rotulo: "Categoria",
        entrada: "escolha",
        opcoes: CATEGORIAS_DE_PLACA,
      },
      {
        nome: "mensagem",
        rotulo: "O que a placa mostra",
        entrada: "texto",
        ajuda: "Exemplo: Saída à direita",
        detalhe: true,
        maximo: 120,
      },
      {
        nome: "material",
        rotulo: "Material",
        entrada: "texto",
        detalhe: true,
        maximo: 60,
      },
    ],
  },
  alarme: {
    um: "item de alarme",
    varios: "itens de alarme",
    campos: [
      {
        nome: "tipo",
        rotulo: "Tipo",
        entrada: "escolha",
        opcoes: TIPOS_DE_ALARME,
      },
      {
        nome: "ligacao",
        rotulo: "Ligação",
        entrada: "escolha",
        opcoes: LIGACOES,
        detalhe: true,
      },
      {
        nome: "endereco",
        rotulo: "Endereço no sistema",
        entrada: "texto",
        ajuda: "Exemplo: laço 1, 023",
        detalhe: true,
        maximo: 60,
      },
    ],
  },
  rota: {
    um: "porta ou rota",
    varios: "portas e rotas",
    feminino: true,
    campos: [
      {
        nome: "tipo",
        rotulo: "Tipo",
        entrada: "escolha",
        opcoes: TIPOS_DE_ROTA,
      },
      {
        nome: "largura",
        rotulo: "Largura livre (m)",
        entrada: "numero",
        detalhe: true,
      },
      {
        nome: "classificacao",
        rotulo: "Classificação da porta",
        entrada: "texto",
        ajuda: "Exemplo: P-90",
        detalhe: true,
        visivel: naPorta,
        maximo: 40,
      },
      {
        nome: "antipanico",
        rotulo: "Barra antipânico",
        entrada: "escolha",
        opcoes: TEM,
        detalhe: true,
        visivel: naPorta,
      },
      {
        nome: "vedacao",
        rotulo: "Vedação",
        entrada: "escolha",
        opcoes: TEM,
        detalhe: true,
        visivel: naPorta,
      },
    ],
  },
};

export const tipoDoEndereco = (endereco: string): Tipo | undefined =>
  TIPOS.find((t) => DO_TIPO[t].endereco === endereco);

/** Algum equipamento deste tipo pode ter prazo? Quem decide são as regras. */
export const temPrazo = (tipo: Tipo) =>
  prazosDe(tipo, { mangueiras: 1, agente: "co2", tipo: "central" }).length > 0;

export const enderecoDe = (tipo: Tipo) =>
  `/equipamentos/${DO_TIPO[tipo].endereco}`;

/** "1 extintor", "12 extintores". */
export const contar = (tipo: Tipo, n: number) =>
  `${n} ${n === 1 ? DA_TELA[tipo].um : DA_TELA[tipo].varios}`;

const decimal = new Intl.NumberFormat("pt-BR");

/** O que aparece na ficha: o valor por extenso. Vazio não aparece. */
export function valorDoCampo(campo: CampoDoTipo, valor: unknown): string {
  if (valor === undefined || valor === null || valor === "") return "";
  if (campo.opcoes) return campo.opcoes[String(valor)] ?? String(valor);
  return typeof valor === "number" ? decimal.format(valor) : String(valor);
}

/** A linha "o que é": "Pó ABC, 6 kg". */
export function descrever(tipo: Tipo, a: Record<string, unknown>): string {
  const nome = (mapa: Record<string, string>, v: unknown) =>
    mapa[String(v)] ?? "";
  switch (tipo) {
    case "extintor":
      return [
        nome(AGENTES, a.agente),
        a.carga === undefined
          ? ""
          : `${decimal.format(Number(a.carga))} ${unidadeDaCarga(String(a.agente))}`,
      ]
        .filter(Boolean)
        .join(", ");
    case "hidrante": {
      const n = Number(a.mangueiras);
      const mangueiras =
        n === 0 ? "sem mangueira" : `${n} mangueira${n === 1 ? "" : "s"}`;
      return `${nome(TIPOS_DE_HIDRANTE, a.tipo)}, ${mangueiras}`;
    }
    case "iluminacao":
      return nome(TIPOS_DE_ILUMINACAO, a.tipo);
    case "sinalizacao":
      return [nome(CATEGORIAS_DE_PLACA, a.categoria), a.mensagem]
        .filter(Boolean)
        .join(": ");
    case "alarme":
      return nome(TIPOS_DE_ALARME, a.tipo);
    case "rota":
      return nome(TIPOS_DE_ROTA, a.tipo);
  }
}
