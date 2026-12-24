// Os campos próprios de cada tipo, guardados em JSON. Sem servidor: a tela pode
// usar as mesmas listas.
import { z } from "zod";
import { temControle } from "@/modulos/identidade/caracteres";
import type { Tipo } from "./regras";

export const AGENTES = {
  agua: "Água",
  espuma: "Espuma",
  po_bc: "Pó BC",
  po_abc: "Pó ABC",
  co2: "CO₂",
  po_d: "Pó classe D",
  classe_k: "Classe K",
  agente_limpo: "Agente limpo",
} as const;

export const unidadeDaCarga = (agente: string) =>
  ["agua", "espuma", "classe_k"].includes(agente) ? "L" : "kg";

const chaves = <T extends Record<string, string>>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const MONTAGENS = { portatil: "Portátil", rodas: "Sobre rodas" };
export const TIPOS_DE_HIDRANTE = {
  parede: "Parede",
  recalque: "Recalque",
  externo: "Externo",
};
export const TEM = { tem: "Tem", nao_tem: "Não tem", nao_sei: "Não sei" };
export const TIPOS_DE_ILUMINACAO = {
  bloco: "Bloco autônomo",
  placa: "Placa de saída iluminada",
};
export const CATEGORIAS_DE_PLACA = {
  orientacao: "Orientação",
  proibicao: "Proibição",
  alerta: "Alerta",
  equipamento: "Equipamento",
  outra: "Outra",
};
export const TIPOS_DE_ALARME = {
  central: "Central",
  fumaca: "Detector de fumaça",
  temperatura: "Detector de temperatura",
  chama: "Detector de chama",
  acionador: "Acionador manual",
  sirene: "Sirene",
};
export const LIGACOES = {
  enderecavel: "Endereçável",
  convencional: "Convencional",
  sem_fio: "Sem fio",
};
export const TIPOS_DE_ROTA = {
  porta: "Porta corta-fogo",
  corredor: "Corredor",
  escada: "Escada",
  rampa: "Rampa",
  saida: "Saída",
  ponto_de_encontro: "Ponto de encontro",
};

/**
 * Os campos em que se escreve o que quiser. O conteúdo deles não vai para o
 * histórico nem para a auditoria, que não se apagam: alguém pode digitar ali um
 * CPF. PROVISÓRIO.
 */
export const TEXTO_LIVRE: ReadonlySet<string> = new Set([
  "referencia",
  "observacao",
  ...[
    "capacidadeExtintora",
    "selo",
    "empresaDeManutencao",
    "bateria",
    "mensagem",
    "material",
    "endereco",
    "classificacao",
  ].map((c) => `dado.${c}`),
]);

/** Campo de formulário: vazio é "não informado". */
const vazio = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const texto = (maximo: number) =>
  z.preprocess(
    vazio,
    z
      .string()
      .trim()
      .max(maximo, `Use no máximo ${maximo} letras.`)
      .refine((v) => !temControle(v), "Há um caractere que não vale.")
      .optional(),
  );

const RECADO_DO_NUMERO = "Informe um número válido.";
const numero = z
  .number(RECADO_DO_NUMERO)
  .positive(RECADO_DO_NUMERO)
  .max(100_000, RECADO_DO_NUMERO);
// Aceita a vírgula decimal, que é como se escreve aqui.
const comPonto = (v: unknown) => {
  const limpo = vazio(v);
  return typeof limpo === "string" ? Number(limpo.replace(",", ".")) : limpo;
};
const medida = z.preprocess(comPonto, numero.optional());

const escolha = <T extends Record<string, string>>(o: T, recado: string) =>
  z.enum(chaves(o), recado);
const opcional = <T extends Record<string, string>>(o: T) =>
  z.preprocess(vazio, z.enum(chaves(o), "Escolha uma opção.").optional());

// z.object descarta o que não conhece: nada a mais entra no JSON.
export const ESQUEMAS = {
  extintor: z.object({
    agente: escolha(AGENTES, "Escolha o agente."),
    carga: z.preprocess(comPonto, numero),
    montagem: z.preprocess(
      vazio,
      z.enum(chaves(MONTAGENS), "Escolha a montagem.").default("portatil"),
    ),
    capacidadeExtintora: texto(60),
    selo: texto(40),
    alturaDaAlca: medida,
    distancia: medida,
    empresaDeManutencao: texto(120),
  }),
  hidrante: z.object({
    tipo: escolha(TIPOS_DE_HIDRANTE, "Escolha o tipo."),
    mangueiras: z.preprocess(
      (v) => (typeof vazio(v) === "string" ? Number(v) : vazio(v)),
      z
        .number("Informe quantas mangueiras, de 0 a 4.")
        .int("Informe quantas mangueiras, de 0 a 4.")
        .min(0, "Informe quantas mangueiras, de 0 a 4.")
        .max(4, "Informe quantas mangueiras, de 0 a 4."),
    ),
    comprimento: medida,
    diametro: medida,
    tipoDaMangueira: z.preprocess(
      vazio,
      z.enum(["1", "2", "3", "4", "5"], "Escolha o tipo.").optional(),
    ),
    esguicho: opcional(TEM),
    chaveStorz: opcional(TEM),
    abrigo: opcional(TEM),
  }),
  iluminacao: z.object({
    tipo: escolha(TIPOS_DE_ILUMINACAO, "Escolha o tipo."),
    bateria: texto(120),
    autonomiaDoFabricante: medida,
    autonomiaObservada: medida,
  }),
  sinalizacao: z.object({
    categoria: escolha(CATEGORIAS_DE_PLACA, "Escolha a categoria."),
    mensagem: texto(120),
    material: texto(60),
  }),
  alarme: z.object({
    tipo: escolha(TIPOS_DE_ALARME, "Escolha o tipo."),
    ligacao: opcional(LIGACOES),
    endereco: texto(60),
  }),
  rota: z.object({
    tipo: escolha(TIPOS_DE_ROTA, "Escolha o tipo."),
    largura: medida,
    classificacao: texto(40),
    antipanico: opcional(TEM),
    vedacao: opcional(TEM),
  }),
} satisfies Record<Tipo, z.ZodType>;

export type Atributos = Record<string, string | number>;

/**
 * No formulário os campos do tipo vêm com este começo: "tipo" sozinho já é o
 * tipo do equipamento, e hidrante, alarme, iluminação e rota têm o seu.
 */
export const DADO = "dado.";

/** Lê o que veio da tela. A falha diz o campo. */
export function lerAtributos(
  tipo: Tipo,
  dados: unknown,
): { atributos: Atributos } | { campo: string; mensagem: string } {
  const lido = ESQUEMAS[tipo].safeParse(dados ?? {});
  if (!lido.success) {
    const [falha] = lido.error.issues;
    return { campo: String(falha.path[0] ?? "tipo"), mensagem: falha.message };
  }
  const atributos = Object.fromEntries(
    Object.entries(lido.data).filter(([, v]) => v !== undefined),
  ) as Atributos;
  for (const campo of foraDeUso(tipo, atributos)) delete atributos[campo];
  return { atributos };
}

/** Sem mangueira, o que é dela não se guarda; o resto da porta só na porta. */
export function foraDeUso(tipo: Tipo, atributos: Record<string, unknown>) {
  return tipo === "hidrante" && atributos.mangueiras === 0
    ? ["comprimento", "diametro", "tipoDaMangueira"]
    : tipo === "rota" && atributos.tipo !== "porta"
      ? ["classificacao", "antipanico", "vedacao"]
      : [];
}

const decimal = new Intl.NumberFormat("pt-BR");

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
