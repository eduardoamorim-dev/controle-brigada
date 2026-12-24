// A etiqueta e a folha (qr-code.md, seções 3 e 4). As medidas são as do papel,
// em milímetros; só bordas e imagens, nada que dependa de "imprimir fundos".

import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import type { Etiqueta } from "@/modulos/etiquetas/impressao";

type Papel = {
  nome: string;
  medidas: string;
  colunas: number;
  linhas: number;
  /** Largura e altura de cada etiqueta, em mm. */
  largura: number;
  altura: number;
  topo: number;
  lado: number;
  qr: number;
  /** Folha adesiva: dá para começar numa etiqueta do meio. */
  adesiva: boolean;
  /** Linha fina para cortar. */
  corte: boolean;
  pagina: { largura: number; altura: number };
};

const A4 = { largura: 210, altura: 297 };
const DE_14 = {
  colunas: 2,
  linhas: 7,
  largura: 99.1,
  altura: 38.1,
  topo: 15.15,
  lado: 4.65,
  qr: 34,
  pagina: A4,
};

export const PAPEIS = {
  comum: {
    ...DE_14,
    nome: "Folha A4 comum, para cortar",
    medidas: "14 por folha, 99,1 × 38,1 mm",
    adesiva: false,
    corte: true,
  },
  adesiva14: {
    ...DE_14,
    nome: "Folha A4 adesiva, 14 por folha",
    medidas: "99,1 × 38,1 mm, 2 colunas de 7",
    adesiva: true,
    corte: false,
  },
  adesiva8: {
    nome: "Folha A4 adesiva, 8 por folha",
    medidas: "99,1 × 67,7 mm, 2 colunas de 4",
    colunas: 2,
    linhas: 4,
    largura: 99.1,
    altura: 67.7,
    topo: 13.1,
    lado: 4.65,
    qr: 50,
    adesiva: true,
    corte: false,
    pagina: A4,
  },
  avulsa: {
    nome: "Etiqueta avulsa",
    medidas: "100 × 50 mm, uma por página",
    colunas: 1,
    linhas: 1,
    largura: 100,
    altura: 50,
    topo: 0,
    lado: 0,
    qr: 40,
    adesiva: false,
    corte: false,
    pagina: { largura: 100, altura: 50 },
  },
} satisfies Record<string, Papel>;

export type NomeDoPapel = keyof typeof PAPEIS;

/** Entre as duas colunas, em mm. */
const VAO = 2.5;

export const porFolha = (p: Papel) => p.colunas * p.linhas;

export const folhasPara = (n: number, p: Papel, inicio: number) =>
  Math.ceil((n + (p.adesiva ? inicio - 1 : 0)) / porFolha(p));

/** "Extintor", e não "Extintores": a etiqueta é de um só. */
const singular = (tipo: Tipo) => {
  const { um } = DO_TIPO[tipo];
  return um.charAt(0).toUpperCase() + um.slice(1);
};

export function Rotulo({
  etiqueta,
  papel,
  empresa,
  teste,
}: {
  etiqueta: Etiqueta;
  papel: Papel;
  empresa?: string;
  teste: boolean;
}) {
  return (
    <div
      className="box-border flex items-center overflow-hidden bg-painel text-texto"
      style={{
        width: `${papel.largura}mm`,
        height: `${papel.altura}mm`,
        padding: "0 2mm",
        gap: "2mm",
        border: papel.corte ? "0.2mm solid var(--texto-suave)" : undefined,
      }}
    >
      {etiqueta.svg && (
        // biome-ignore lint/performance/noImgElement: SVG gerado aqui, em data:, para sair em vetor no papel.
        <img
          alt={`QR Code de ${etiqueta.codigo}`}
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(etiqueta.svg)}`}
          style={{
            width: `${papel.qr}mm`,
            height: `${papel.qr}mm`,
            flex: "none",
          }}
        />
      )}
      <div
        className="min-w-0 flex-1 wrap-anywhere"
        style={{ fontSize: "12pt", lineHeight: 1.2 }}
      >
        {/*
          O código identifica a peça e deve sair inteiro. Na etiqueta alta o QR
          é maior e sobra menos largura, mas há altura para uma quarta linha.
        */}
        <p
          title={etiqueta.codigo}
          className={`font-bold ${papel.altura > 60 ? "line-clamp-4" : "line-clamp-3"}`}
          style={{
            fontSize: etiqueta.codigo.length > 10 ? "14pt" : "22pt",
            lineHeight: 1.1,
          }}
        >
          {etiqueta.codigo}
        </p>
        <p className="font-semibold">
          {singular(etiqueta.tipo)}
          {teste && " · TESTE"}
        </p>
        <p className={empresa ? "line-clamp-1" : "line-clamp-2"}>
          {etiqueta.descricao}
        </p>
        <p className="line-clamp-2">Aponte a câmera do celular</p>
        {empresa && <p className="line-clamp-1">{empresa}</p>}
      </div>
    </div>
  );
}

export function Folhas({
  etiquetas,
  papel,
  inicio,
  empresa,
  teste,
}: {
  etiquetas: Etiqueta[];
  papel: Papel;
  inicio: number;
  empresa?: string;
  teste: boolean;
}) {
  const vagas = papel.adesiva ? inicio - 1 : 0;
  const total = porFolha(papel);
  const posicoes: (Etiqueta | null)[] = [
    ...Array<null>(vagas).fill(null),
    ...etiquetas,
  ];
  const folhas = Array.from(
    { length: Math.ceil(posicoes.length / total) },
    (_, i) => posicoes.slice(i * total, (i + 1) * total),
  );
  return (
    <>
      <style>{`@page { size: ${papel.pagina.largura}mm ${papel.pagina.altura}mm; margin: 0 }`}</style>
      {folhas.map((folha, f) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: as folhas não mudam de ordem.
          key={f}
          className="relative overflow-hidden"
          style={{
            width: `${papel.pagina.largura}mm`,
            // Um fio a menos que o papel: o arredondamento não abre folha em
            // branco.
            height: `${papel.pagina.altura - 0.2}mm`,
            breakAfter: f < folhas.length - 1 ? "page" : "auto",
          }}
        >
          {folha.map(
            (e, i) =>
              e && (
                <div
                  key={e.id}
                  className="absolute"
                  style={{
                    top: `${papel.topo + Math.floor(i / papel.colunas) * papel.altura}mm`,
                    left: `${papel.lado + (i % papel.colunas) * (papel.largura + VAO)}mm`,
                  }}
                >
                  <Rotulo
                    etiqueta={e}
                    papel={papel}
                    empresa={empresa}
                    teste={teste}
                  />
                </div>
              ),
          )}
        </div>
      ))}
    </>
  );
}
