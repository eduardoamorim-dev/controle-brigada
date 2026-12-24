// Confere o que foi enviado pelos bytes, nunca pelo nome ou pelo tipo que o
// navegador diz, e tira o que identifica onde e por quem a foto foi feita.
import { BYTES_DA_FOTO, PIXELS_DA_FOTO } from "./regras";

export type Imagem = {
  mime: "image/jpeg" | "image/png";
  largura: number;
  altura: number;
  /** Sem EXIF, localização, comentários. */
  dados: Buffer;
};

const NAO_E_FOTO =
  "Este arquivo não é uma foto que o sistema abre. Tire outra.";
const GRANDE = "Esta foto é grande demais. Tire outra.";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Só os blocos que desenham a imagem; o resto é metadado. */
const BLOCOS_DO_PNG = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
]);

function limparPng(d: Buffer): Omit<Imagem, "mime"> | null {
  const partes: Buffer[] = [PNG];
  let largura = 0;
  let altura = 0;
  for (let i = 8; i + 12 <= d.length; ) {
    const tamanho = d.readUInt32BE(i);
    const fim = i + 12 + tamanho;
    const nome = d.toString("latin1", i + 4, i + 8);
    if (fim > d.length) return null;
    // As medidas são as do primeiro bloco, e só há um: com dois, quem abre a
    // imagem poderia usar o outro.
    if ((nome === "IHDR") !== (i === 8)) return null;
    if (nome === "IHDR") {
      if (tamanho !== 13) return null;
      largura = d.readUInt32BE(i + 8);
      altura = d.readUInt32BE(i + 12);
    }
    if (nome === "IEND" && tamanho !== 0) return null;
    if (BLOCOS_DO_PNG.has(nome)) partes.push(d.subarray(i, fim));
    // O que vem depois do fim não é imagem.
    if (nome === "IEND") {
      return { largura, altura, dados: Buffer.concat(partes) };
    }
    i = fim;
  }
  return null;
}

/** Marcadores de início de quadro, onde estão as medidas. */
const ehQuadro = (m: number) =>
  m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

/**
 * Onde acabam os dados comprimidos. Neles um 0xFF vem seguido de 0x00 ou de um
 * marcador de reinício; qualquer outro par é o marcador seguinte.
 */
function fimDosDados(d: Buffer, de: number) {
  for (let i = d.indexOf(0xff, de); i >= 0; i = d.indexOf(0xff, i + 1)) {
    const m = d[i + 1];
    if (m !== 0x00 && m !== 0xff && !(m >= 0xd0 && m <= 0xd7)) return i;
  }
  return d.length;
}

/** Tabelas, reinício, leitura: o que desenha, além do quadro. */
const PERMITIDOS = new Set([0xc4, 0xcc, 0xda, 0xdb, 0xdd]);

/** Só o cabeçalho JFIF, sem a miniatura que ele pode carregar. */
function app0Basico(segmento: Buffer): Buffer | null {
  if (segmento.toString("latin1", 4, 9) !== "JFIF\0") return null;
  if (segmento.length < 18) return null;
  const basico = Buffer.from(segmento.subarray(0, 18));
  basico.writeUInt16BE(16, 2);
  basico[16] = 0;
  basico[17] = 0;
  return basico;
}

function limparJpeg(d: Buffer): Omit<Imagem, "mime"> | null {
  const partes: Buffer[] = [d.subarray(0, 2)];
  let largura = 0;
  let altura = 0;
  let quadros = 0;
  let i = 2;
  while (i + 4 <= d.length) {
    if (d[i] !== 0xff) return null;
    const marcador = d[i + 1];
    if (marcador === 0xff) {
      i += 1;
      continue;
    }
    const fim = i + 2 + d.readUInt16BE(i + 2);
    if (fim > d.length || fim < i + 4) return null;
    // APP1 a APP15 (EXIF, localização) e comentário ficam de fora.
    const metadado =
      (marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe;
    if (ehQuadro(marcador)) {
      quadros += 1;
      // Com dois quadros, as medidas conferidas podem não ser as usadas.
      if (quadros > 1 || fim < i + 9) return null;
      altura = d.readUInt16BE(i + 5);
      largura = d.readUInt16BE(i + 7);
      partes.push(d.subarray(i, fim));
    } else if (marcador === 0xe0) {
      const basico = app0Basico(d.subarray(i, fim));
      if (basico) partes.push(basico);
    } else if (PERMITIDOS.has(marcador)) {
      partes.push(d.subarray(i, fim));
    } else if (!metadado) {
      return null;
    }
    i = fim;
    if (marcador === 0xda) {
      // Depois do cabeçalho vêm os dados comprimidos, até o próximo marcador.
      const proximo = fimDosDados(d, i);
      partes.push(d.subarray(i, proximo));
      i = proximo;
    }
    // Acaba no primeiro fim de imagem: o que os celulares anexam depois (outra
    // foto, com a localização dela) não entra.
    if (d[i] === 0xff && d[i + 1] === 0xd9) {
      if (quadros === 0) return null;
      partes.push(d.subarray(i, i + 2));
      return { largura, altura, dados: Buffer.concat(partes) };
    }
  }
  return null;
}

/** A foto pronta para guardar, ou o recado da recusa. */
export function lerImagem(dados: Buffer): Imagem | { erro: string } {
  if (dados.length > BYTES_DA_FOTO) return { erro: GRANDE };
  const jpeg = dados[0] === 0xff && dados[1] === 0xd8 && dados[2] === 0xff;
  const png = dados.subarray(0, 8).equals(PNG);
  const lida = jpeg ? limparJpeg(dados) : png ? limparPng(dados) : null;
  if (!lida || lida.largura < 1 || lida.altura < 1) {
    return { erro: NAO_E_FOTO };
  }
  if (lida.largura * lida.altura > PIXELS_DA_FOTO) return { erro: GRANDE };
  return { mime: jpeg ? "image/jpeg" : "image/png", ...lida };
}
