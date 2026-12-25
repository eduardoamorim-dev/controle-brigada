import type { NextConfig } from "next";

const emProducao = process.env.NODE_ENV === "production";

// Política de conteúdo com 'unsafe-inline' em script-src, de propósito.
//
// Os scripts dentro da página (o do tema e os do próprio Next) precisam ser
// liberados. A alternativa, um nonce novo por requisição, é incompatível com
// cacheComponents: a casca estática da página é gerada antes de existir
// requisição e não teria o nonce (guia de CSP do Next). Um hash também não
// serve: faria o navegador ignorar o 'unsafe-inline' e barrar os do Next.
//
// Consequência: a CSP não segura um script injetado na página. Por isso é
// PROIBIDO usar dangerouslySetInnerHTML com qualquer dado de usuário; o único
// uso aceito é texto fixo do código.
const politicaDeConteudo = [
  "default-src 'self'",
  // O React usa eval só em desenvolvimento, para montar o rastro dos erros.
  `script-src 'self' 'unsafe-inline'${emProducao ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Ninguém põe o sistema dentro de um quadro em outro site.
  "frame-ancestors 'none'",
  ...(emProducao ? ["upgrade-insecure-requests"] : []),
].join("; ");

const cabecalhosDeSeguranca = [
  { key: "Content-Security-Policy", value: politicaDeConteudo },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // A câmera fica liberada só para o próprio site: a ronda lê etiquetas.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // Só em produção: em localhost, sem HTTPS, atrapalharia.
  ...(emProducao
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

// O service worker da ronda sem sinal (public/sw.js). Vem DEPOIS da regra
// geral em headers(): quando duas regras põem o mesmo cabeçalho, vale a última.
const cabecalhosDoServiceWorker = [
  { key: "Content-Type", value: "application/javascript; charset=utf-8" },
  // Nunca guardado, nem no navegador nem no caminho (CDN): um conserto, ou a
  // versão que desliga tudo, tem de chegar na visita seguinte.
  { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
  // Política própria, mais apertada que a das páginas: sem 'unsafe-inline'.
  {
    key: "Content-Security-Policy",
    value: "default-src 'self'; script-src 'self'",
  },
  // O alcance MÁXIMO que o navegador aceita no registro. Sem este cabeçalho o
  // máximo seria o site inteiro, e só o código da tela seguraria o alcance em
  // /rondas/. Com ele, um registro mais largo é recusado pelo navegador.
  { key: "Service-Worker-Allowed", value: "/rondas/" },
];

// A página da ronda sem sinal. Ela é montada no build e igual para todos, e
// por isso o Next a mandaria com "s-maxage" de um ano: a CDN poderia guardar a
// página de uma publicação antiga, que aponta para arquivos que a publicação
// nova não tem mais. Nenhum cache no caminho, nem no navegador: a única cópia
// que dura é a do service worker, que é trocada junto com a publicação.
// "Não guardar" em vez de "guardar e conferir a cada vez": conferir depende de
// como a CDN está configurada; não guardar, não. (O Next só põe o cabeçalho
// dele quando a resposta ainda não tem um.)
const cabecalhosDaPaginaSemSinal = [
  {
    key: "Cache-Control",
    value: "private, no-cache, no-store, max-age=0, must-revalidate",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // O log de ações em desenvolvimento imprime os argumentos, e neles vai o
  // CPF digitado.
  logging: { serverFunctions: false },
  // A foto da ronda chega por ação, já reduzida no aparelho para até 3 MB; o
  // padrão do Next é 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // A tela precisa saber se o service worker da ronda sem sinal está ligado
  // nesta publicação. Sai da MESMA variável que o gerador do /sw.js lê
  // (scripts/gerar-sw.ts), para não haver duas a combinar; só "ligado" liga.
  // Vai embutida no código da tela na hora do build, igual para todo mundo:
  // a página sem sessão não pode importar @/env.
  env: {
    NEXT_PUBLIC_BRIGADA_SW:
      process.env.BRIGADA_SW === "ligado" ? "ligado" : "desligado",
  },
  async headers() {
    return [
      { source: "/:path*", headers: cabecalhosDeSeguranca },
      { source: "/sw.js", headers: cabecalhosDoServiceWorker },
      { source: "/rondas/sem-sinal", headers: cabecalhosDaPaginaSemSinal },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
