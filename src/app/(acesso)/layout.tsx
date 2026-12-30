import { ClipboardCheck, QrCode, Users } from "lucide-react";
import type { ReactNode } from "react";
import { AlternarTema } from "@/ui/alternar-tema";
import { Marca } from "@/ui/marca";
import { SemBarraDeBaixo } from "./sem-barra-de-baixo";

const destaques = [
  {
    icone: QrCode,
    titulo: "Ronda pelo celular",
    texto:
      "O brigadista aponta a câmera para a etiqueta e responde o checklist ali mesmo.",
  },
  {
    icone: ClipboardCheck,
    titulo: "Nada vence sem aviso",
    texto:
      "Recargas, testes e documentos com prazo aparecem antes de virar problema.",
  },
  {
    icone: Users,
    titulo: "A brigada em um lugar só",
    texto: "Quem faz parte, quem treinou e quem responde por cada pavimento.",
  },
];

export default function LayoutDeAcesso({ children }: { children: ReactNode }) {
  return (
    // A entrada não segue a densidade guardada no aparelho: controle de 48
    // (altura de toque) e letra de 16 sempre. São as medidas que os
    // componentes leem; com a compacta, letra e campos sairiam em 14 e 36.
    <div className="grid min-h-dvh grid-cols-1 [--medida-controle:3rem] [--medida-entrelinha:1.5rem] [--medida-letra:1rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex min-w-0 flex-col px-pagina pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Sem a folga da barra de baixo enquanto uma tela de acesso está à
            vista (e só enquanto está). */}
        <SemBarraDeBaixo />
        <header className="flex items-center justify-between gap-3">
          <Marca />
          <AlternarTema />
        </header>
        <main className="flex flex-1 items-start justify-center py-10 md:items-center">
          <div className="w-full min-w-0 max-w-acesso">{children}</div>
        </main>
      </div>

      <aside className="hidden border-l border-borda bg-recuado lg:flex lg:items-center lg:px-10">
        <div className="max-w-md">
          <p className="text-titulo">
            A segurança contra incêndio da sua empresa, em dia.
          </p>
          <ul className="mt-10 grid grid-cols-1 gap-6">
            {destaques.map(({ icone: Icone, titulo, texto }) => (
              <li key={titulo} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-controle border border-borda bg-recuado text-apoio">
                  <Icone className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium">{titulo}</p>
                  <p className="mt-1 text-corpo text-apoio">{texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
