// Escreve public/sw.js para esta publicação. Roda no build, depois do
// `next build`. O arquivo gerado NÃO entra no git.
//
// A variável BRIGADA_SW escolhe a versão:
// - "ligado": o service worker que guarda a página sem sessão e os estáticos
//   dela (a lista sai do HTML que o build deixou pronto);
// - qualquer outra coisa, ou nada: o que DESLIGA (apaga os caches e se
//   desregistra). Publicar sem dizer nada nunca liga.
//
// Em desenvolvimento não se gera nada: /sw.js não existe e a tela não
// registra service worker.
//
// Falha o build, sem escrever o arquivo, se a lista de arquivos sair vazia ou
// trouxer endereço fora do permitido.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { conteudoDoSw, modoPedido } from "./sw";

/** A página sem sessão como o `next build` a deixou pronta. */
const PAGINA_PRONTA = [".next", "server", "app", "rondas", "sem-sinal.html"];

/**
 * Todo endereço de /_next/static/ que aparece no HTML, inclusive dentro do
 * texto embutido (onde as aspas vêm com barra invertida). Medido em produção
 * (T-113): é a única fonte que dá a lista inteira; os manifestos do Next dão
 * de menos ou de mais. Os nomes mudam de um build para outro, por isso a
 * lista é sempre a DESTE build.
 *
 * O endereço vai até o primeiro caractere que o encerra (aspa, barra
 * invertida, espaço, <, >, parêntese). Não se corta em caractere estranho:
 * um "?" ou "%" fica no endereço, e a conferência da lista derruba o build.
 */
export function estaticosDoHtml(html: string): string[] {
  return [...new Set(html.match(/\/_next\/static\/[^"'`\\\s<>()]+/g) ?? [])];
}

/** Os arquivos estáticos que a página sem sessão pede, tirados da publicação. */
function estaticosDaPublicacao(raiz: string): string[] {
  let html: string;
  try {
    html = readFileSync(join(raiz, ...PAGINA_PRONTA), "utf8");
  } catch {
    throw new Error(
      `service worker: não achei ${PAGINA_PRONTA.join("/")}; rode depois do next build`,
    );
  }
  return estaticosDoHtml(html);
}

/** A identificação desta publicação, que o `next build` escreve. */
function versaoDaPublicacao(raiz: string): string {
  try {
    return readFileSync(join(raiz, ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    throw new Error(
      "service worker: não achei .next/BUILD_ID; rode depois do next build",
    );
  }
}

/** Gera o arquivo e diz qual versão saiu. Lança sem escrever se algo falha. */
export function gerar(
  raiz: string,
  variavel: string | undefined,
  fontes = { estaticos: estaticosDaPublicacao, versao: versaoDaPublicacao },
): "ligado" | "desligado" {
  const modo = modoPedido(variavel);
  // Monta tudo antes de escrever: com erro, nada chega ao disco.
  const conteudo =
    modo === "ligado"
      ? conteudoDoSw({
          modo,
          versao: fontes.versao(raiz),
          estaticos: fontes.estaticos(raiz),
        })
      : conteudoDoSw({ modo });
  mkdirSync(join(raiz, "public"), { recursive: true });
  writeFileSync(join(raiz, "public", "sw.js"), conteudo, "utf8");
  return modo;
}

// Só quando chamado direto (`node --import tsx scripts/gerar-sw.ts`).
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const modo = gerar(process.cwd(), process.env.BRIGADA_SW);
  console.log(`public/sw.js: service worker ${modo}`);
}
