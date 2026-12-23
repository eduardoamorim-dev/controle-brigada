import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";

// Aparece no lugar da página enquanto os dados dela chegam. Como fica
// abaixo do menu, a troca de página é imediata: o menu não pisca.
export default function Carregando({ comBotao }: { comBotao?: boolean }) {
  return (
    <div className="animate-pulse" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando comBotao={comBotao} />
      <div className="mt-secao grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-grade">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-56 rounded-cartao border border-linha bg-fundo-recuo"
          />
        ))}
      </div>
    </div>
  );
}
