import { afterEach, describe, expect, it, vi } from "vitest";
import { emailDeConfirmacao, emailDeTentativaDeCadastro } from "./mensagens";
import { enviadorDeRegistro, mascararEmail } from "./registro";
import { criarEnviadorResend } from "./resend";

afterEach(() => vi.restoreAllMocks());

const LINK = "https://controlebrigada.tech/confirmar-email#token-secreto";
const mensagem = emailDeConfirmacao("maria@exemplo.test", LINK);

describe("mensagens", () => {
  it("têm texto puro e HTML com o mesmo link", () => {
    expect(mensagem.texto).toContain(LINK);
    expect(mensagem.texto).not.toContain("<");
    expect(mensagem.html).toContain(`href="${LINK}"`);
  });

  it("o aviso de tentativa não leva link de confirmação", () => {
    const aviso = emailDeTentativaDeCadastro("maria@exemplo.test", {
      entrar: "https://controlebrigada.tech/entrar",
      recuperar: "https://controlebrigada.tech/esqueci-a-senha",
    });
    expect(aviso.texto).toContain("Recuperar a senha");
    expect(aviso.texto + aviso.html).not.toContain("confirmar-email");
  });
});

describe("sem chave, em desenvolvimento", () => {
  it("registra só o destinatário mascarado e o assunto", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await enviadorDeRegistro.enviar(mensagem);
    const saida = info.mock.calls.flat().join(" ");
    expect(saida).toContain("m***@exemplo.test");
    expect(saida).toContain(mensagem.assunto);
    expect(saida).not.toContain("maria");
    expect(saida).not.toContain("token-secreto");
    expect(saida).not.toContain("http");
  });

  it("mascara também o que não é e-mail", () => {
    expect(mascararEmail("abc")).toBe("***");
  });
});

describe("adaptador do Resend", () => {
  function comResposta(status: number, corpo: unknown) {
    const buscar = vi.fn(async () => Response.json(corpo, { status }));
    const enviador = criarEnviadorResend({
      chave: "re_chave_de_mentira",
      remetente: "Teste <nao-responda@controlebrigada.tech>",
      buscar: buscar as unknown as typeof fetch,
    });
    return { buscar, enviar: () => enviador.enviar(mensagem) };
  }

  it("monta o pedido como a API espera", async () => {
    const { buscar, enviar } = comResposta(200, { id: "1" });
    await enviar();
    const [url, pedido] = buscar.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(pedido.headers).toMatchObject({
      Authorization: "Bearer re_chave_de_mentira",
      "User-Agent": "controle-brigada/1.0",
    });
    expect(JSON.parse(pedido.body as string)).toEqual({
      from: "Teste <nao-responda@controlebrigada.tech>",
      to: ["maria@exemplo.test"],
      subject: mensagem.assunto,
      text: mensagem.texto,
      html: mensagem.html,
    });
  });

  it("sem resposta, o erro leva o tipo e o código da causa, só isso", async () => {
    const falha = new TypeError(`fetch failed maria@exemplo.test ${LINK}`, {
      cause: { code: "ENOTFOUND" },
    });
    const enviador = criarEnviadorResend({
      chave: "re_chave_de_mentira",
      remetente: "x@controlebrigada.tech",
      buscar: (async () => {
        throw falha;
      }) as unknown as typeof fetch,
    });
    await expect(enviador.enviar(mensagem)).rejects.toThrow(
      /^Falha no envio de e-mail \(rede TypeError ENOTFOUND\)$/,
    );
  });

  it("desiste depois de 10 segundos", async () => {
    const prazo = vi.spyOn(AbortSignal, "timeout");
    const { buscar, enviar } = comResposta(200, { id: "1" });
    await enviar();
    expect(prazo).toHaveBeenCalledWith(10_000);
    const [, pedido] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(pedido.signal).toBe(prazo.mock.results[0].value);
  });

  it("um nome de erro que não parece nome fica de fora", async () => {
    const { enviar } = comResposta(422, {
      name: "maria@exemplo.test recusada",
    });
    await expect(enviar()).rejects.toThrow(
      /^Falha no envio de e-mail \(422\)$/,
    );
  });

  it("o erro leva status e nome, nada do corpo", async () => {
    const { enviar } = comResposta(403, {
      name: "validation_error",
      message: `recusado maria@exemplo.test ${LINK}`,
    });
    await expect(enviar()).rejects.toThrow(
      /^Falha no envio de e-mail \(403 validation_error\)$/,
    );
  });
});
