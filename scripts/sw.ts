// O texto do service worker da ronda sem sinal (public/sw.js), nas duas
// versões: a que DESLIGA (o interruptor) e a que GUARDA. Quem escolhe é a
// publicação, em `scripts/gerar-sw.ts`; nunca vão as duas.
//
// O service worker não sabe quem está logado e não guarda nada que mude de
// uma conta para outra: só arquivos iguais para todo mundo. O que é de uma
// conta fica onde sempre esteve (o pacote e a fila, no IndexedDB).
//
// Regras que este arquivo segura, por exigência da revisão de segurança:
// - alcance só em /rondas/ (o registro é que o declara; aqui só se confere);
// - lista FECHADA de endereços exatos; nada entra no cache por ter passado;
// - só GET; qualquer erro cai para a rede;
// - o documento é buscado SEM credenciais, sem seguir desvio, e só é guardado
//   se for 200, do próprio site, não redirecionado e do endereço exato;
// - nada da área logada: nem HTML, nem navegação interna, nem resposta de ação.

/** O único documento que se guarda: a página sem sessão. */
export const DOCUMENTO = "/rondas/sem-sinal";
/** O alcance do registro. O servidor recusa um mais largo. */
export const ALCANCE = "/rondas/";
/**
 * Quantos dias a página guardada trabalha sem o aparelho ter visto o servidor.
 * Passado isso ela se recusa ("abra com internet para atualizar"): um conserto
 * de segurança na página só chega pela rede, e cópia velha demais não se usa.
 */
export const DIAS_SEM_VER_O_SERVIDOR = 7;
/** Onde, dentro do cache, fica a hora em que o servidor foi visto. */
export const VISTO = "/__brigada-sem-sinal-visto";
/** Todo cache deste service worker começa assim. */
export const PREFIXO_DO_CACHE = "brigada-sem-sinal-";

// Arquivo estático da publicação: nome com resumo do conteúdo, igual para
// todos. Sem consulta, sem "..", sem barra dupla, só as extensões que a
// página usa.
const ESTATICO = /^\/_next\/static\/[A-Za-z0-9_\-.~/]+\.(?:js|css|woff2)$/;

/**
 * Confere a lista dos estáticos que a publicação vai guardar. Lista vazia ou
 * com um endereço fora do permitido derruba a publicação: melhor não publicar
 * do que publicar um service worker que guarda o que não devia, ou nada.
 */
export function conferirLista(estaticos: readonly string[]): string[] {
  if (estaticos.length === 0) {
    throw new Error("service worker: a lista de arquivos saiu vazia");
  }
  for (const endereco of estaticos) {
    if (
      typeof endereco !== "string" ||
      !ESTATICO.test(endereco) ||
      endereco.includes("..") ||
      endereco.includes("//")
    ) {
      throw new Error(
        `service worker: endereço fora da lista permitida: ${String(endereco)}`,
      );
    }
  }
  return [...new Set(estaticos)].sort();
}

/** A identificação da publicação vira parte do nome do cache. */
export function conferirVersao(versao: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(versao)) {
    throw new Error("service worker: identificação da publicação inválida");
  }
  return versao;
}

/**
 * O interruptor. Publicado no lugar do service worker, toma o lugar na hora
 * (não espera as abas fecharem), apaga todos os caches do site e se
 * desregistra. Não responde a pedido nenhum: tudo vai para a rede. Só age
 * quando o aparelho volta a ter rede e visita o sistema.
 */
export function swQueDesliga(): string {
  return `// Controle de Brigada: service worker DESLIGADO.
// Este arquivo existe para limpar os aparelhos: apaga o que foi guardado e
// se desregistra. Não guarda nem responde nada.
self.addEventListener("install", function () {
  self.skipWaiting();
});
self.addEventListener("activate", function (evento) {
  evento.waitUntil(
    caches
      .keys()
      .then(function (nomes) {
        return Promise.all(
          nomes.map(function (nome) {
            return caches.delete(nome);
          }),
        );
      })
      .catch(function () {})
      .then(function () {
        return self.registration.unregister();
      }),
  );
});
`;
}

/**
 * A versão que guarda. `versao` identifica a publicação (um cache por
 * publicação); `estaticos` é a lista fechada, já conferida.
 */
export function swQueGuarda(entrada: {
  versao: string;
  estaticos: readonly string[];
}): string {
  const versao = conferirVersao(entrada.versao);
  const estaticos = conferirLista(entrada.estaticos);
  return `// Controle de Brigada: service worker da ronda sem sinal.
// Guarda UMA página (a que abre sem sessão) e os arquivos estáticos dela,
// iguais para todo mundo. Nada da área logada entra aqui.
var CACHE = ${JSON.stringify(PREFIXO_DO_CACHE + versao)};
var PREFIXO = ${JSON.stringify(PREFIXO_DO_CACHE)};
var DOCUMENTO = ${JSON.stringify(DOCUMENTO)};
var ALCANCE = ${JSON.stringify(ALCANCE)};
var ESTATICOS = ${JSON.stringify(estaticos, null, 2)};
var VISTO = ${JSON.stringify(VISTO)};
var PRAZO = ${DIAS_SEM_VER_O_SERVIDOR} * 24 * 60 * 60 * 1000;

// A hora em que este aparelho viu o servidor pela última vez (ao instalar e a
// cada página de /rondas/ que a rede respondeu). Fica no mesmo cache.
function marcarVisto() {
  return caches.open(CACHE).then(function (cache) {
    return cache.put(VISTO, new Response(String(Date.now())));
  });
}

// Sem a hora, ou com ela ilegível, vale como velho: na dúvida, não se usa.
function velhoDemais() {
  return caches
    .open(CACHE)
    .then(function (cache) {
      return cache.match(VISTO);
    })
    .then(function (guardado) {
      return guardado ? guardado.text() : "";
    })
    .then(function (texto) {
      var visto = Number(texto);
      return !(visto > 0 && Date.now() - visto < PRAZO);
    })
    .catch(function () {
      return true;
    });
}

// O que aparece no lugar da página guardada quando ela está velha demais.
// Texto fixo, igual para todos, sem script e sem cor própria.
function recusa() {
  return new Response(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="color-scheme" content="light dark">' +
      "<title>Ronda sem sinal</title></head>" +
      '<body style="font-family: system-ui, sans-serif; margin: 2rem auto; max-width: 36rem; padding: 0 1rem; line-height: 1.5">' +
      "<h1>Ronda sem sinal</h1>" +
      "<p>Este aparelho está há mais de ${DIAS_SEM_VER_O_SERVIDOR} dias sem abrir o sistema com internet. " +
      "Abra com internet para atualizar; o que estava guardado continua no aparelho.</p>" +
      "</body></html>",
    {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    },
  );
}

// Só entra no cache o que veio do próprio site, com 200, sem desvio e do
// endereço exato que se pediu.
function serve(resposta, caminho) {
  return (
    resposta &&
    resposta.status === 200 &&
    resposta.type === "basic" &&
    !resposta.redirected &&
    new URL(resposta.url).pathname === caminho
  );
}

// Sem credenciais: o que se guarda é o que qualquer pessoa receberia, sem
// cookie de ninguém. Sem seguir desvio: um "vá para a entrada" não vira
// página guardada.
function buscar(caminho) {
  return fetch(caminho, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  }).then(function (resposta) {
    if (!serve(resposta, caminho)) throw new Error("resposta recusada");
    return resposta;
  });
}

// A instalação só termina se TUDO da lista foi guardado. Falhou um, falha a
// instalação, e fica valendo o que havia antes (ou nada).
self.addEventListener("install", function (evento) {
  evento.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(
        [DOCUMENTO].concat(ESTATICOS).map(function (caminho) {
          return buscar(caminho).then(function (resposta) {
            return cache.put(caminho, resposta);
          });
        }),
      ).then(marcarVisto);
    }),
  );
});

// A versão nova não toma a página que está aberta (sem skipWaiting): quem
// está no meio de uma inspeção sem sinal termina na versão em que começou.
// Ao assumir, apaga os caches das publicações anteriores.
self.addEventListener("activate", function (evento) {
  evento.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(
        nomes
          .filter(function (nome) {
            return nome.indexOf(PREFIXO) === 0 && nome !== CACHE;
          })
          .map(function (nome) {
            return caches.delete(nome);
          }),
      );
    }),
  );
});

function doCache(caminho) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(caminho);
  });
}

self.addEventListener("fetch", function (evento) {
  var pedido = evento.request;
  // Só GET. POST (ações do servidor) nunca passa por aqui.
  if (pedido.method !== "GET") return;
  var url;
  try {
    url = new URL(pedido.url);
  } catch (erro) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Abrir uma página de /rondas/: rede primeiro. O guardado só aparece quando
  // a rede FALHA (o pedido não chega). O que o servidor respondeu, inclusive
  // desvio para a entrada e erro, passa como veio.
  if (pedido.mode === "navigate") {
    if (url.pathname.indexOf(ALCANCE) !== 0) return;
    evento.respondWith(
      fetch(pedido).then(
        function (resposta) {
          // A rede respondeu: o servidor foi visto. Anotar não pode atrasar
          // nem derrubar a resposta.
          evento.waitUntil(marcarVisto().catch(function () {}));
          return resposta;
        },
        function () {
          return velhoDemais().then(function (velho) {
            // Cópia velha demais não trabalha: pede internet.
            if (velho) return recusa();
            // Outro endereço de /rondas/: vai para o da página guardada, para
            // o endereço na barra ser o dela.
            if (url.pathname !== DOCUMENTO) {
              return Response.redirect(DOCUMENTO, 302);
            }
            return doCache(DOCUMENTO).then(function (guardado) {
              return guardado || Response.error();
            });
          });
        },
      ),
    );
    return;
  }

  // Os arquivos estáticos da lista, e só eles, sem consulta: rede primeiro, o
  // guardado quando a rede falha. Tudo o mais segue para a rede sem tocar.
  if (url.search === "" && ESTATICOS.indexOf(url.pathname) !== -1) {
    evento.respondWith(
      fetch(pedido).catch(function () {
        return doCache(url.pathname).then(function (guardado) {
          return guardado || Response.error();
        });
      }),
    );
  }
});
`;
}

/** O conteúdo de public/sw.js para esta publicação. */
export function conteudoDoSw(
  entrada:
    | { modo: "desligado" }
    | { modo: "ligado"; versao: string; estaticos: readonly string[] },
): string {
  return entrada.modo === "ligado" ? swQueGuarda(entrada) : swQueDesliga();
}

/**
 * O que a variável da publicação pede. Sem variável, ou com qualquer valor
 * que não seja "ligado", vale o desligado: publicar sem dizer nada nunca liga
 * o service worker que guarda.
 */
export function modoPedido(valor: string | undefined): "ligado" | "desligado" {
  return valor === "ligado" ? "ligado" : "desligado";
}
