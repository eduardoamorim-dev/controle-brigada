// Aparece no lugar da página enquanto os dados dela chegam. Como fica
// abaixo do menu, a troca de página é imediata: o menu não pisca.
export default function Carregando() {
  return (
    <div
      className="mx-auto w-full max-w-lista animate-pulse"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Carregando</span>
      <div className="h-4 w-32 rounded bg-linha" />
      <div className="mt-3 h-8 w-64 max-w-full rounded bg-linha" />
      <div className="mt-10 h-56 rounded-cartao border border-linha bg-fundo-recuo" />
    </div>
  );
}
