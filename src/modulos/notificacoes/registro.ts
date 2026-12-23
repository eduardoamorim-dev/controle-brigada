import type { EnviadorDeEmail } from "./porta";

/** maria@exemplo.test -> m***@exemplo.test */
export function mascararEmail(email: string): string {
  const [nome, dominio] = email.split("@");
  return dominio ? `${nome.slice(0, 1)}***@${dominio}` : "***";
}

// Desenvolvimento sem chave do Resend: só quem e o quê. O corpo tem o link, e
// o link tem o token, por isso não aparece.
export const enviadorDeRegistro: EnviadorDeEmail = {
  async enviar({ para, assunto }) {
    console.info(
      `[email] não enviado (sem RESEND_API_KEY): "${assunto}" para ${mascararEmail(para)}`,
    );
  },
};
