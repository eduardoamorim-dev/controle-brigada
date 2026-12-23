// O cadastro e o reenvio demoram pelo menos isto, para as poucas consultas a
// mais de um caso ou de outro sumirem no tempo de resposta.
export const PISO_DO_CADASTRO_MS = 1000;

/** Espera o que falta para o piso, contado de `inicio`. */
export async function esperarOPiso(inicio: number): Promise<void> {
  const resta = PISO_DO_CADASTRO_MS - (Date.now() - inicio);
  if (resta > 0) await new Promise((pronto) => setTimeout(pronto, resta));
}
