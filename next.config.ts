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

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // O log de ações em desenvolvimento imprime os argumentos, e neles vai o
  // CPF digitado.
  logging: { serverFunctions: false },
  // A foto da ronda chega por ação, já reduzida no aparelho para até 3 MB; o
  // padrão do Next é 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [{ source: "/:path*", headers: cabecalhosDeSeguranca }];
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
