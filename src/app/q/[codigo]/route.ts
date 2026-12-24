import { responderEtiqueta } from "@/modulos/etiquetas/destino";

// O endereço impresso na etiqueta. A resposta inteira é decidida no módulo:
// a mesma para tudo que a pessoa não pode ver.
export async function GET(_pedido: Request, ctx: RouteContext<"/q/[codigo]">) {
  const { codigo } = await ctx.params;
  return responderEtiqueta(codigo);
}
