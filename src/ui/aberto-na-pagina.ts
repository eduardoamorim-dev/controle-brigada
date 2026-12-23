import { usePathname } from "next/navigation";
import { useState } from "react";

/**
 * Estado de "aberto" que fecha quando a página muda. O voltar e o avançar do
 * navegador trocam a página sem clique nenhum: sem isto, a gaveta ou o menu
 * continuariam abertos por cima da página nova.
 */
export function useAbertoNaPagina() {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  const [anterior, setAnterior] = useState(caminho);

  // Ajuste durante a renderização: fecha antes de a página nova ser pintada.
  if (anterior !== caminho) {
    setAnterior(caminho);
    setAberto(false);
  }

  return [aberto, setAberto] as const;
}
