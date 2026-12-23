// A porta de envio de e-mail. O resto do sistema só conhece isto; quem envia
// de verdade é um adaptador (resend.ts), e os testes usam outro (memoria.ts).

export type Mensagem = {
  para: string;
  assunto: string;
  texto: string;
  html: string;
};

export type EnviadorDeEmail = {
  enviar(mensagem: Mensagem): Promise<void>;
};

/** Falha de envio. Nunca leva destinatário, corpo, link nem resposta. */
export class ErroDeEnvio extends Error {
  constructor(motivo: string) {
    super(`Falha no envio de e-mail (${motivo})`);
    this.name = "ErroDeEnvio";
  }
}
