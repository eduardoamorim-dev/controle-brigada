import { Theme } from "@radix-ui/themes";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Movimento } from "@/ui/movimento";
import { LimparRascunhosVencidos } from "./(app)/rondas/limpar-vencidos";
// A ordem importa: radix.css declara a ordem das camadas e vem primeiro.
import "./radix.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Controle de Brigada",
    template: "%s · Controle de Brigada",
  },
  description:
    "Controle da brigada de incêndio e dos equipamentos preventivos da sua empresa.",
};

export const viewport: Viewport = {
  // Ocupa a tela toda em aparelho com recorte; as barras usam env(safe-area-*).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1012" },
  ],
};

// Roda antes da primeira pintura: aplica o tema escolhido (guardado em
// cookie) ou, sem escolha, o do sistema. Evita o clarão de tema errado. As
// outras duas preferências de tela moram do mesmo jeito, cada uma no seu
// cookie e no seu atributo: a letra compacta e o menu lateral recolhido. O
// valor do cookie tem de ser o inteiro ("compactaa" não liga nada).
// A classe `dark` em <html> é o mesmo aviso para o Radix Themes, que lê o
// tema por classe: sem `appearance` no Theme, o servidor não precisa saber.
const aplicarTema = `(function(){try{var c=document.cookie,d=document.documentElement;var m=c.match(/(?:^|; )tema=(light|dark)(?:;|$)/);var t=m?m[1]:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");d.setAttribute("data-theme",t);d.classList.toggle("dark",t==="dark");if(/(?:^|; )densidade=compacta(?:;|$)/.test(c))d.setAttribute("data-densidade","compacta");if(/(?:^|; )menu=recolhido(?:;|$)/.test(c))d.setAttribute("data-menu","recolhido")}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-BR"
      data-theme="light"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: texto fixo, sem dado de usuário */}
        <script dangerouslySetInnerHTML={{ __html: aplicarTema }} />
      </head>
      {/* O Theme É o <body> (asChild): as janelas e os menus, que o Radix
          desenha direto no <body>, também ficam dentro do tema. Principal
          neutro (gray), cinza slate, canto "large" e escala 100% sempre: a
          densidade vem dos nossos tokens (radix.css). Sem fundo próprio,
          para não cobrir a casca. */}
      <Theme
        asChild
        accentColor="gray"
        grayColor="slate"
        radius="large"
        scaling="100%"
        panelBackground="solid"
        hasBackground={false}
      >
        <body className="min-h-full bg-fundo text-texto">
          <Movimento>{children}</Movimento>
          <LimparRascunhosVencidos />
        </body>
      </Theme>
    </html>
  );
}
