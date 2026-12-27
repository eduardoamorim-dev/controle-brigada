// Os nomes do "criar vários andares", de baixo para cima.

export const ESTILOS = [
  { valor: "andar", rotulo: "1º andar, 2º andar" },
  { valor: "pavimento", rotulo: "1º pavimento, 2º pavimento" },
  { valor: "piso", rotulo: "Piso 1, Piso 2" },
] as const;

export type Estilo = (typeof ESTILOS)[number]["valor"];

export type Andar = {
  /** A posição no prédio: não muda quando o estilo do nome muda. */
  chave: string;
  nome: string;
};

export function gerarAndares({
  acima,
  subsolos,
  cobertura,
  estilo,
}: {
  acima: number;
  subsolos: number;
  cobertura: boolean;
  estilo: Estilo;
}): Andar[] {
  const nome = (n: number) =>
    estilo === "piso" ? `Piso ${n}` : `${n}º ${estilo}`;
  return [
    ...Array.from({ length: subsolos }, (_, i) => ({
      chave: `s${subsolos - i}`,
      nome: `${subsolos - i}º subsolo`,
    })),
    { chave: "t", nome: "Térreo" },
    ...Array.from({ length: acima }, (_, i) => ({
      chave: `a${i + 1}`,
      nome: nome(i + 1),
    })),
    ...(cobertura ? [{ chave: "c", nome: "Cobertura" }] : []),
  ];
}

/** "Térreo" e "TERREO" são o mesmo nome, como o servidor compara. */
export const chaveDoNome = (nome: string) =>
  nome
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");

export const linhas = (texto: string) =>
  texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** De 0 a `maximo`; qualquer outra coisa é null. */
export function lerNumero(texto: string, maximo: number): number | null {
  if (!/^\d{1,3}$/.test(texto.trim())) return null;
  const n = Number(texto);
  return n <= maximo ? n : null;
}
