import "server-only";
import { headers } from "next/headers";

/**
 * IP de quem fez a requisição.
 *
 * Em produção o servidor fica atrás do túnel da Cloudflare e não tem porta
 * aberta, então `cf-connecting-ip` é escrito pela Cloudflare e é confiável.
 * Se um dia o servidor ficar exposto direto, este cabeçalho passa a poder
 * ser forjado e esta função precisa mudar.
 */
export async function ipDaRequisicao(): Promise<string> {
  const h = await headers();
  return (
    h.get("cf-connecting-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "desconhecido"
  );
}
