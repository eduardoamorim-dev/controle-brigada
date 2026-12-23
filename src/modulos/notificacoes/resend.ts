import { type EnviadorDeEmail, ErroDeEnvio } from "./porta";

// https://resend.com/docs/api-reference/emails/send-email
// Chamamos a API direto, sem a biblioteca deles: é um pedido só.

/**
 * Sem resposta do Resend: diz se foi nome (ENOTFOUND), conexão ou tempo, só
 * com o código. A mensagem do erro pode repetir o pedido e fica de fora.
 */
function motivoDeRede(erro: unknown): string {
  const { name, cause } = erro as {
    name?: unknown;
    cause?: { code?: unknown };
  };
  const codigo = cause?.code;
  const tipo = typeof name === "string" ? name : "erro";
  return typeof codigo === "string" && /^[A-Z0-9_]{1,40}$/.test(codigo)
    ? `rede ${tipo} ${codigo}`
    : `rede ${tipo}`;
}

export function criarEnviadorResend(opcoes: {
  chave: string;
  remetente: string;
  buscar?: typeof fetch;
}): EnviadorDeEmail {
  const { chave, remetente, buscar = fetch } = opcoes;
  return {
    async enviar({ para, assunto, texto, html }) {
      const pedido = buscar("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${chave}`,
          "Content-Type": "application/json",
          // O Resend recusa (403) pedido sem User-Agent.
          "User-Agent": "controle-brigada/1.0",
        },
        body: JSON.stringify({
          from: remetente,
          to: [para],
          subject: assunto,
          text: texto,
          html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const resposta = await pedido.catch((erro: unknown) => {
        throw new ErroDeEnvio(motivoDeRede(erro));
      });
      if (resposta.ok) return;

      // Do corpo do erro só aproveitamos o nome, e se parecer um nome: a
      // mensagem pode repetir o destinatário.
      const corpo = (await resposta.json().catch(() => null)) as {
        name?: unknown;
      } | null;
      const nome =
        typeof corpo?.name === "string" && /^[a-z_]{1,60}$/.test(corpo.name)
          ? ` ${corpo.name}`
          : "";
      throw new ErroDeEnvio(`${resposta.status}${nome}`);
    },
  };
}
