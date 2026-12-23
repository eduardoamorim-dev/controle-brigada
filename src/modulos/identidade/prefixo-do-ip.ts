import { isIPv4, isIPv6 } from "node:net";

/**
 * O endereço como o limite de tentativas o enxerga.
 *
 * Uma conexão IPv6 costuma receber um bloco /64 inteiro e pode trocar de
 * endereço a cada pedido. Por isso contamos o bloco, não o endereço. IPv4
 * escrito dentro de IPv6 (::ffff:1.2.3.4) volta a ser IPv4.
 */
export function prefixoDoIp(ip: string): string {
  const limpo = ip.trim().toLowerCase().split("%")[0];
  if (isIPv4(limpo)) return limpo;
  // Tudo o que não é endereço divide o mesmo contador.
  if (!isIPv6(limpo)) return "desconhecido";

  const g = grupos(limpo);
  const mapeado = g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff;
  if (mapeado) {
    return [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff].join(".");
  }
  return `${g
    .slice(0, 4)
    .map((n) => n.toString(16))
    .join(":")}::/64`;
}

/** Os 8 grupos de um IPv6 já validado, com o "::" expandido. */
function grupos(ip: string): number[] {
  const ler = (parte: string): number[] =>
    parte === ""
      ? []
      : parte.split(":").flatMap((grupo) => {
          if (!grupo.includes(".")) return [Number.parseInt(grupo, 16)];
          const [a, b, c, d] = grupo.split(".").map(Number);
          return [(a << 8) | b, (c << 8) | d];
        });

  const [antes, depois] = ip.split("::");
  const inicio = ler(antes);
  if (depois === undefined) return inicio;
  const fim = ler(depois);
  const zeros = new Array<number>(8 - inicio.length - fim.length).fill(0);
  return [...inicio, ...zeros, ...fim];
}
