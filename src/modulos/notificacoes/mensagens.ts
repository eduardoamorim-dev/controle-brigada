import type { Mensagem } from "./porta";

// Textos dos e-mails. De propósito, nada do que foi digitado no cadastro
// entra aqui: o endereço pode não ser de quem digitou, e um "nome" escrito por
// terceiro viraria recado nosso na caixa de outra pessoa.

type Corpo = {
  para: string;
  assunto: string;
  paragrafos: string[];
  links: { texto: string; url: string }[];
  rodape: string;
};

function montar({ para, assunto, paragrafos, links, rodape }: Corpo): Mensagem {
  return {
    para,
    assunto,
    texto: [
      ...paragrafos,
      ...links.map((l) => `${l.texto}:\n${l.url}`),
      rodape,
    ].join("\n\n"),
    html: [
      ...paragrafos.map((p) => `<p>${p}</p>`),
      ...links.map((l) => `<p><a href="${l.url}">${l.texto}</a></p>`),
      `<p>${rodape}</p>`,
    ].join("\n"),
  };
}

export function emailDeConfirmacao(para: string, url: string): Mensagem {
  return montar({
    para,
    assunto: "Confirme seu e-mail no Controle de Brigada",
    paragrafos: [
      "Falta um passo para a sua conta funcionar: confirmar este e-mail.",
      "Só confirme se foi você que acabou de se cadastrar. O link vale por 24 horas e só funciona uma vez.",
    ],
    links: [{ texto: "Confirmar meu e-mail", url }],
    rodape:
      "Se não foi você, ignore esta mensagem e não abra o link: sem a confirmação, a conta não funciona.",
  });
}

export function emailDeTentativaDeCadastro(
  para: string,
  urls: { entrar: string; recuperar: string },
): Mensagem {
  return montar({
    para,
    assunto: "Tentativa de cadastro no Controle de Brigada",
    paragrafos: [
      "Alguém tentou criar uma conta com este e-mail, que já tem cadastro. Nada mudou na sua conta.",
      "Se foi você, entre com a sua senha. Se não lembra, recupere.",
    ],
    links: [
      { texto: "Entrar", url: urls.entrar },
      { texto: "Recuperar a senha", url: urls.recuperar },
    ],
    rodape: "Se não foi você, não precisa fazer nada.",
  });
}

export function emailDeRedefinicao(para: string, url: string): Mensagem {
  return montar({
    para,
    assunto: "Redefinir a senha do Controle de Brigada",
    paragrafos: [
      "Recebemos um pedido para criar uma senha nova nesta conta.",
      "O link vale por 15 minutos e só funciona uma vez.",
    ],
    links: [{ texto: "Criar uma senha nova", url }],
    rodape: "Se não foi você, ignore esta mensagem: a senha não muda.",
  });
}

export function emailDeSenhaTrocada(para: string, url: string): Mensagem {
  return montar({
    para,
    assunto: "Sua senha do Controle de Brigada foi trocada",
    paragrafos: ["A senha da sua conta acabou de ser trocada."],
    links: [{ texto: "Não foi você? Recupere a conta", url }],
    rodape: "Se foi você, não precisa fazer nada.",
  });
}

// Sem o nome da empresa, pela mesma regra do alto do arquivo: ele é digitado
// por quem convida. A tela do link mostra qual é a empresa.
export function emailDeConvite(para: string, url: string): Mensagem {
  return montar({
    para,
    assunto: "Convite para o Controle de Brigada",
    paragrafos: [
      "Uma empresa convidou você para a equipe dela no Controle de Brigada.",
      "O link vale por 7 dias e só funciona uma vez.",
    ],
    links: [{ texto: "Ver o convite", url }],
    rodape: "Se não esperava este convite, ignore esta mensagem.",
  });
}
