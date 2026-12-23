import { limparCpf } from "@/modulos/identidade/cpf";

/** 123.456.789-09, pondo os pontos enquanto a pessoa digita. */
export function mascaraDeCpf(valor: string): string {
  const d = limparCpf(valor).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}
