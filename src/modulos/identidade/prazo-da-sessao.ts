// Prazo máximo da sessão, contado de quando ela nasceu. Vale com ou sem uso:
// passado o prazo, entra de novo com a senha. Decisão do dono; é aqui que se
// muda.

export type PrazosDaSessao = { comumS: number; superAdminS: number };

export const PRAZOS_DA_SESSAO: PrazosDaSessao = {
  comumS: 60 * 60 * 24 * 7,
  // O dono da plataforma alcança tudo, então a sessão dele dura pouco.
  superAdminS: 60 * 60 * 12,
};

export function passouDoPrazo(
  criadaEm: Date,
  superAdmin: boolean,
  agora: Date = new Date(),
  prazos: PrazosDaSessao = PRAZOS_DA_SESSAO,
): boolean {
  const limiteS = superAdmin ? prazos.superAdminS : prazos.comumS;
  return agora.getTime() - criadaEm.getTime() >= limiteS * 1000;
}
