/** O que a tela diz quando o arquivo não vira uma foto que se possa enviar. */
export class FotoRecusada extends Error {}

const LADO = 1600;
const ENTRADA = 20 * 1024 * 1024;

/** Onde o `createImageBitmap` falha (Safari antigo), uma `<img>` resolve. */
async function abrir(arquivo: File) {
  try {
    return await createImageBitmap(arquivo, {
      imageOrientation: "from-image",
    });
  } catch {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * Reduz a foto no aparelho antes de enviar. O desenho no canvas já a deixa em
 * pé (o servidor corta os metadados, inclusive a orientação) e sem localização.
 */
export async function reduzirFoto(arquivo: File, maximo: number) {
  if (arquivo.size > ENTRADA) {
    throw new FotoRecusada("Esta foto é grande demais. Tire outra.");
  }
  const naoAbre = () =>
    new FotoRecusada(
      "Este arquivo não é uma foto que o sistema abre. Tire outra.",
    );
  const imagem = await abrir(arquivo).catch(() => {
    throw naoAbre();
  });
  const canvas = document.createElement("canvas");
  try {
    // Se ainda ficar grande, baixa a qualidade e depois o tamanho.
    for (const [lado, qualidade] of [
      [LADO, 0.82],
      [LADO, 0.65],
      [1200, 0.65],
      [800, 0.6],
    ]) {
      const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
      canvas.width = Math.max(1, Math.round(imagem.width * escala));
      canvas.height = Math.max(1, Math.round(imagem.height * escala));
      const tinta = canvas.getContext("2d");
      if (!tinta) throw naoAbre();
      // PNG com fundo transparente viraria preto no JPEG.
      tinta.fillStyle = "white";
      tinta.fillRect(0, 0, canvas.width, canvas.height);
      tinta.drawImage(imagem, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) =>
        canvas.toBlob(ok, "image/jpeg", qualidade),
      );
      if (blob && blob.size <= maximo) return blob;
    }
    throw new FotoRecusada("Esta foto é grande demais. Tire outra.");
  } finally {
    if (imagem instanceof ImageBitmap) imagem.close();
  }
}
