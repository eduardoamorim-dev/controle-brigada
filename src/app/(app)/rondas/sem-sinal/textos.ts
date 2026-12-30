// As frases da ronda sem sinal que mudam conforme o que se SABE. Ficam aqui,
// fora das telas, para terem teste: a tela não pode afirmar o que não sabe.

/**
 * O que falta numa pergunta para a inspeção poder ser concluída. `resposta`:
 * nenhuma marcada. `porque`: "não se aplica" num item crítico sem o motivo.
 */
export function oQueFalta(
  dada: { resposta: string; porque?: string } | undefined,
  critico: boolean,
): "resposta" | "porque" | undefined {
  if (!dada) return "resposta";
  if (
    dada.resposta === "nao_se_aplica" &&
    critico &&
    (dada.porque ?? "").trim().length < 3
  ) {
    return "porque";
  }
  return undefined;
}

/** O endereço que abre sem internet, quando o aparelho o guardou. */
export const ENDERECO_SEM_SINAL = "/rondas/sem-sinal";

/**
 * A primeira frase da janela de inspecionar sem sinal.
 * Na página sem sessão não se fala de conexão: o navegador diz "há conexão"
 * até com o servidor fora do ar, e ali nada é enviado de qualquer jeito.
 */
export function avisoDoModo(caso: {
  semSessao: boolean;
  conectado: boolean;
}): string {
  if (caso.semSessao) {
    return "O que você concluir fica guardado neste aparelho. Só é enviado depois que a pessoa dona da conta entrar, com internet, e confirmar.";
  }
  return caso.conectado
    ? "Há conexão agora. Aqui valem as mesmas regras de quando não há: o que você concluir fica guardado neste aparelho e é enviado em seguida."
    : "Sem conexão. O que você concluir fica guardado neste aparelho e é enviado quando o sinal voltar.";
}

/**
 * O que acontece se a página fechar. `abreSemRede`: este aparelho já guardou
 * a página que abre sem internet (o service worker está ativo).
 */
export function avisoDeFechar(caso: {
  semSessao: boolean;
  abreSemRede: boolean;
}): string {
  if (!caso.abreSemRede) {
    return "Não feche nem recarregue esta página sem sinal: ela não abre de novo sem internet.";
  }
  return caso.semSessao
    ? "Se esta página fechar, ela abre de novo sem internet; as respostas pela metade se perdem, o que foi concluído fica guardado."
    : `Se esta página fechar sem sinal, abra ${ENDERECO_SEM_SINAL}: o pavimento guardado abre lá, sem internet. Respostas pela metade ficam nesta página.`;
}
