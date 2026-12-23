import "server-only";
import { after } from "next/server";
import { env } from "@/env";
import { enviadorDeMemoria } from "./memoria";
import { type EnviadorDeEmail, ErroDeEnvio } from "./porta";
import { enviadorDeRegistro } from "./registro";
import { criarEnviadorResend } from "./resend";

function escolher(): EnviadorDeEmail {
  // Em teste, nunca o de verdade, mesmo que haja chave no ambiente.
  if (env.NODE_ENV === "test") return enviadorDeMemoria;
  if (!env.RESEND_API_KEY) return enviadorDeRegistro;
  return criarEnviadorResend({
    chave: env.RESEND_API_KEY,
    remetente: env.EMAIL_REMETENTE,
  });
}

export const enviador = escolher();

const pendentes = new Set<Promise<void>>();

// PENDÊNCIA: after() é melhor esforço. Roda no mesmo processo, não repete e se
// perde se o servidor parar. Quando houver a fila (pg-boss), o envio passa para
// ela, com nova tentativa.
/**
 * Roda o envio depois de a resposta sair. Assim o tempo de resposta não conta
 * se havia e-mail para mandar, e uma falha do provedor não derruba a tela.
 */
export function enviarDepois(tarefa: () => Promise<void>): void {
  const executar = () => {
    const envio: Promise<void> = tarefa()
      .catch((erro: unknown) => {
        // Só a mensagem que nós mesmos montamos, ou o tipo do erro.
        const motivo =
          erro instanceof ErroDeEnvio
            ? erro.message
            : erro instanceof Error
              ? erro.name
              : "desconhecido";
        console.error(`[email] ${motivo}`);
      })
      .finally(() => pendentes.delete(envio));
    pendentes.add(envio);
    return envio;
  };

  try {
    after(executar);
  } catch {
    // Fora de uma requisição (testes, scripts) não há "depois da resposta".
    void executar();
  }
}

/** Para os testes: espera os envios que estão no ar. */
export async function aguardarEnvios(): Promise<void> {
  await Promise.all(pendentes);
}
