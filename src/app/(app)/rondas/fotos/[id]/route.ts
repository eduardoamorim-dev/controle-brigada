import { exigirContexto } from "@/modulos/identidade/sessao";
import { AcessoNegado } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { lerFoto } from "@/modulos/rondas/fotos";

const naoEncontrada = () => new Response(null, { status: 404 });

/**
 * Os bytes de uma foto, para quem pode ver a inspeção ou a não-conformidade
 * dela. Nada é guardado em cache: a permissão pode acabar a qualquer momento.
 */
export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { ator } = await exigirContexto();
  const { id } = await params;
  try {
    const foto = await lerFoto(ator, id);
    if (!foto) return naoEncontrada();
    return new Response(new Uint8Array(foto.dados), {
      headers: {
        "Content-Type": foto.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (erro) {
    // Endereço torto ou sem permissão: igual a não existir.
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return naoEncontrada();
    }
    throw erro;
  }
}
