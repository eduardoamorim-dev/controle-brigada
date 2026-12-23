import { LogOut } from "lucide-react";
import { type ReactNode, Suspense } from "react";
import { sair } from "@/modulos/identidade/acoes";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { AlternarTema } from "@/ui/alternar-tema";
import { Simbolo } from "@/ui/marca";
import { type ItemDeMenu, Navegacao } from "./navegacao";

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? "") : "";
  return (primeira + ultima).toUpperCase();
}

// Só o conteúdo do menu depende de quem está logado. A moldura da tela é
// fixa e aparece na hora; o menu e a página chegam em seguida, cada um no
// seu tempo.
async function Lateral() {
  const { ator, organizacao, usuario, cargos } = await exigirContexto();

  // O menu só mostra o que a pessoa pode abrir. Isso é conforto, não
  // segurança: cada página confere a permissão de novo.
  const itens: ItemDeMenu[] = [
    { href: "/painel", rotulo: "Painel", icone: "painel" },
  ];
  if (pode(ator, "empresa.cargos")) {
    itens.push({
      href: "/empresa/cargos",
      rotulo: "Cargos e permissões",
      icone: "cargos",
    });
  }

  return (
    <>
      <div className="flex items-center gap-2.5 px-1.5 pt-1.5">
        <Simbolo className="size-7 shrink-0" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">
            {organizacao.nome}
          </p>
          <p className="truncate text-xs text-texto-suave">
            Controle de Brigada
          </p>
        </div>
      </div>

      <Navegacao itens={itens} />

      <div className="mt-auto flex items-center gap-2.5 border-t border-linha px-1.5 pt-3">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-acao-suave text-xs font-semibold text-acao"
        >
          {iniciais(usuario.nome)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">
            {usuario.nome}
          </p>
          <p className="truncate text-xs text-texto-suave">
            {cargos.join(", ") || "Sem cargo"}
          </p>
        </div>
        <AlternarTema />
        <form action={sair}>
          <button
            type="submit"
            aria-label="Sair"
            title="Sair"
            className="inline-flex size-9 items-center justify-center rounded-controle text-texto-suave transition-colors duration-150 hover:bg-linha/50 hover:text-texto"
          >
            <LogOut className="size-[18px]" aria-hidden="true" />
          </button>
        </form>
      </div>
    </>
  );
}

function LateralCarregando() {
  return (
    <div className="animate-pulse px-1.5 pt-1.5" aria-hidden="true">
      <div className="flex items-center gap-2.5">
        <Simbolo className="size-7 shrink-0 opacity-40" />
        <div className="h-3.5 w-28 rounded bg-linha" />
      </div>
      <div className="mt-7 grid gap-2">
        <div className="h-8 rounded-controle bg-linha/70" />
        <div className="h-8 rounded-controle bg-linha/40" />
      </div>
    </div>
  );
}

export default function LayoutDoApp({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh md:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-6 border-b border-linha bg-fundo-recuo p-3 md:border-r md:border-b-0">
        <Suspense fallback={<LateralCarregando />}>
          <Lateral />
        </Suspense>
      </aside>

      <main className="min-w-0 px-5 py-8 sm:px-10 sm:py-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
