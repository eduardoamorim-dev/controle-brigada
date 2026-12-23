import { ClipboardCheck, QrCode, Users } from "lucide-react";
import type { ReactNode } from "react";
import { AlternarTema } from "@/ui/alternar-tema";
import { Marca } from "@/ui/marca";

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
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <header className="flex items-center justify-between">
          <Marca />
          <AlternarTema />
        </header>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
      </div>

      <aside className="hidden border-l border-linha bg-fundo-recuo lg:flex lg:items-center lg:px-14">
        <div className="max-w-md">
          <p className="text-[28px] font-semibold leading-tight tracking-tight">
            A segurança contra incêndio da sua empresa, em dia.
          </p>
          <ul className="mt-10 grid gap-7">
            {destaques.map(({ icone: Icone, titulo, texto }) => (
              <li key={titulo} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-controle border border-linha bg-painel text-acao">
                  <Icone className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium">{titulo}</p>
                  <p className="mt-1 text-sm leading-relaxed text-texto-suave">
                    {texto}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
