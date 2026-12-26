import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/env";
import { AcessoNegado } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";

/**
 * Onde os arquivos das fotos ficam (e, depois, os anexos). A chave é montada
 * pelo servidor (`<empresa>/<foto>`); nada dela vem do navegador.
 *
 * Gancho para o R2: outra implementação desta interface, com as credenciais em
 * variáveis de ambiente, escolhida em `armazenamento()`. O R2 ainda não está
 * ligado no projeto: criar conta e credencial é decisão do dono.
 */
export type Armazenamento = {
  /** Nunca grava por cima: chave já usada é erro. */
  guardar(chave: string, dados: Buffer): Promise<void>;
  ler(chave: string): Promise<Buffer | null>;
  apagar(chave: string): Promise<void>;
  /**
   * Endereço assinado para o navegador ler direto, que vale só `segundos`
   * (obrigatório: há assinador cujo padrão é um dia). Null: não há, e quem
   * chama entrega os bytes. Só depois de conferida a permissão.
   */
  enderecoDeLeitura(chave: string, segundos: number): Promise<string | null>;
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Dois uuids, sem ponto nem barra a mais: não se sai da pasta. */
const CHAVE = new RegExp(`^${UUID}/${UUID}$`);

/** Disco local, para desenvolvimento e testes. Fora de `public`. */
export function emDisco(pasta: string): Armazenamento {
  const caminho = (chave: string) => {
    if (!CHAVE.test(chave)) throw new Error("chave de arquivo inválida");
    return path.join(pasta, chave);
  };
  return {
    async guardar(chave, dados) {
      const destino = caminho(chave);
      await mkdir(path.dirname(destino), { recursive: true });
      // A pasta se ignora sozinha no git: foto de prédio não se commita.
      // Nunca por cima de um .gitignore que já exista na pasta.
      await writeFile(path.join(pasta, ".gitignore"), "*\n", {
        flag: "wx",
      }).catch((erro: { code?: string }) => {
        if (erro.code !== "EEXIST") throw erro;
      });
      await writeFile(destino, dados, { flag: "wx" });
    },
    async ler(chave) {
      try {
        return await readFile(caminho(chave));
      } catch (erro) {
        if ((erro as { code?: string }).code === "ENOENT") return null;
        throw erro;
      }
    },
    async apagar(chave) {
      await rm(caminho(chave), { force: true });
    },
    // No disco quem entrega é o próprio servidor. A chave se confere igual.
    async enderecoDeLeitura(chave) {
      caminho(chave);
      return null;
    },
  };
}

/**
 * Grava o arquivo e depois a linha do banco. Se a linha for RECUSADA (a
 * transação certamente não foi confirmada), o arquivo sai. Em qualquer outro
 * erro ele fica: a conexão pode ter caído depois do commit, e apagar deixaria
 * a linha apontando para nada. O arquivo que sobrar sem linha é da varredura.
 */
export async function comArquivo<T>(
  onde: Armazenamento,
  chave: string,
  dados: Buffer,
  gravarLinha: () => Promise<T>,
): Promise<T> {
  await onde.guardar(chave, dados);
  try {
    return await gravarLinha();
  } catch (erro) {
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      // Falhar aqui não pode esconder a recusa, que é o que a pessoa precisa ler.
      await onde.apagar(chave).catch(() => {
        console.error("armazenamento: arquivo recusado não pôde ser apagado");
      });
    }
    throw erro;
  }
}

/** A pasta das fotos no disco, escolhida pela variável FOTOS_PASTA. */
export const pastaDasFotos = () =>
  // A pasta só se sabe na hora: sem o aviso, o Turbopack leva o projeto inteiro
  // para o pacote da rota das fotos.
  path.resolve(/* turbopackIgnore: true */ env.FOTOS_PASTA ?? ".fotos-locais");

/**
 * Sem o R2 configurado, o disco, também em produção: sem isso nenhum "não
 * conforme" se salvaria. Não serve para hospedagem sem disco persistente (ver
 * o README e src/instrumentation.ts). PROVISÓRIO.
 */
export function armazenamento(): Armazenamento {
  return emDisco(pastaDasFotos());
}
