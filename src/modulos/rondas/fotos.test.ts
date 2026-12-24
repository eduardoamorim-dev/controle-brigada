import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { emDisco } from "./armazenamento";
import { lerImagem } from "./imagem";

vi.mock("server-only", () => ({}));

const bloco = (marcador: number, corpo: Buffer) => {
  const cabeca = Buffer.from([0xff, marcador, 0, 0]);
  cabeca.writeUInt16BE(corpo.length + 2, 2);
  return Buffer.concat([cabeca, corpo]);
};

/** Um JPEG mínimo de w×h, com EXIF e comentário. */
function jpeg(w: number, h: number) {
  const quadro = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  quadro.writeUInt16BE(h, 1);
  quadro.writeUInt16BE(w, 3);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    bloco(0xe1, Buffer.from("Exif\0\0GPS-SEGREDO")),
    bloco(0xfe, Buffer.from("COMENTARIO")),
    bloco(0xc0, quadro),
    bloco(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0x34, 0xff, 0xd9]),
    Buffer.from("SOBRA-DEPOIS-DO-FIM"),
  ]);
}

describe("foto", () => {
  it("tira a localização, o comentário e o que vem depois do fim", () => {
    const lida = lerImagem(jpeg(1600, 1200));
    expect(lida).toMatchObject({
      mime: "image/jpeg",
      largura: 1600,
      altura: 1200,
    });
    const texto = "dados" in lida ? lida.dados.toString("latin1") : "";
    expect(texto).not.toMatch(/GPS|COMENTARIO|SOBRA/);
    expect(texto.endsWith("\xff\xd9")).toBe(true);
  });

  it("não leva a segunda imagem que o celular anexa", () => {
    const duas = Buffer.concat([jpeg(1600, 1200), jpeg(160, 120)]);
    const lida = lerImagem(duas);
    expect(lida).toMatchObject({ largura: 1600, altura: 1200 });
    const texto = "dados" in lida ? lida.dados.toString("latin1") : "";
    expect(texto).not.toMatch(/GPS/);
    expect(texto.split("\xff\xd9")).toHaveLength(2);
  });

  it("recusa duas medidas, fim com conteúdo e marcador estranho", () => {
    const bom = jpeg(10, 10);
    const meio = bom.indexOf(Buffer.from([0xff, 0xc0]));
    const com = (extra: Buffer) =>
      Buffer.concat([bom.subarray(0, meio), extra, bom.subarray(meio)]);
    const quadro = bloco(
      0xc0,
      Buffer.from([8, 255, 255, 255, 255, 1, 1, 17, 0]),
    );
    expect(lerImagem(com(quadro))).toHaveProperty("erro");
    for (const marcador of [0x05, 0xf0, 0xfd]) {
      expect(lerImagem(com(bloco(marcador, Buffer.from("x"))))).toHaveProperty(
        "erro",
      );
    }
    const miniatura = lerImagem(
      com(bloco(0xe0, Buffer.from("JFXX\0MINIATURA"))),
    );
    const comJfif = lerImagem(
      com(
        bloco(
          0xe0,
          Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01MINIATURA"),
        ),
      ),
    );
    for (const lida of [miniatura, comJfif]) {
      const texto = "dados" in lida ? lida.dados.toString("latin1") : "erro";
      expect(texto).not.toMatch(/MINIATURA|erro/);
    }

    const png = (...blocos: [string, Buffer][]) =>
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        ...blocos.map(([nome, corpo]) => {
          const tamanho = Buffer.alloc(4);
          tamanho.writeUInt32BE(corpo.length);
          return Buffer.concat([
            tamanho,
            Buffer.from(nome),
            corpo,
            Buffer.alloc(4),
          ]);
        }),
      ]);
    const medidas = (n: number) => {
      const b = Buffer.alloc(13);
      b.writeUInt32BE(n, 0);
      b.writeUInt32BE(n, 4);
      return b;
    };
    const vazio = Buffer.alloc(0);
    expect(
      lerImagem(png(["IHDR", medidas(1)], ["IEND", vazio])),
    ).toHaveProperty("largura", 1);
    expect(
      lerImagem(
        png(["IHDR", medidas(60000)], ["IHDR", medidas(1)], ["IEND", vazio]),
      ),
    ).toHaveProperty("erro");
    expect(
      lerImagem(png(["IHDR", medidas(1)], ["IEND", Buffer.from("x")])),
    ).toHaveProperty("erro");
  });

  it("vale o que os bytes são, não o que o nome diz", () => {
    for (const falso of [
      Buffer.from("<svg onload=alert(1)>"),
      Buffer.from("GIF89a..........."),
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(0),
    ]) {
      expect(lerImagem(falso)).toHaveProperty("erro");
    }
  });

  it("recusa o que é grande demais antes de guardar", () => {
    expect(lerImagem(jpeg(8000, 8000))).toEqual({
      erro: "Esta foto é grande demais. Tire outra.",
    });
    expect(lerImagem(Buffer.alloc(3 * 1024 * 1024 + 1))).toHaveProperty("erro");
  });
});

describe("disco", () => {
  it("guarda, lê, apaga e não sai da pasta", async () => {
    const pasta = await mkdtemp(path.join(tmpdir(), "fotos-"));
    const disco = emDisco(pasta);
    const chave = `${randomUUID()}/${randomUUID()}`;
    await disco.guardar(chave, Buffer.from("x"));
    expect(await disco.ler(chave)).toEqual(Buffer.from("x"));
    expect(await readFile(path.join(pasta, ".gitignore"), "utf8")).toBe("*\n");
    await disco.apagar(chave);
    expect(await disco.ler(chave)).toBeNull();
    await expect(disco.ler("../../.env.local")).rejects.toThrow("inválida");
    await rm(pasta, { recursive: true, force: true });
  });
});
