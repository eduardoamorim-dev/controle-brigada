import { cpfValido, limparCpf, pareceEmail } from "@/modulos/identidade/cpf";

export type LinhaLida = {
  nome: string;
  /** E-mail ou CPF, como a pessoa escreveu. */
  contato: string;
  /** Veio com os dois: vale o e-mail, e o CPF nem sai do navegador. */
  semCpf: boolean;
};

/** Lê o que veio da planilha (tabulação) ou foi digitado (; ou ,). */
export function lerLista(texto: string): LinhaLida[] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  // Linha de título: fala em nome e em CPF ou e-mail, sem dado nenhum.
  const [primeira] = linhas;
  if (
    primeira &&
    /nome/i.test(primeira) &&
    /cpf|e-?mail/i.test(primeira) &&
    !/@|\d/.test(primeira)
  ) {
    linhas.shift();
  }
  return linhas.map((linha) => {
    const separador = ["\t", ";"].find((s) => linha.includes(s)) ?? ",";
    const [nome = "", ...resto] = linha.split(separador).map((c) => c.trim());
    const email = resto.find(pareceEmail);
    const numero = resto.find((c) => /\d/.test(c) && !pareceEmail(c));
    return {
      nome,
      contato: email ?? numero ?? resto.find(Boolean) ?? "",
      semCpf: Boolean(email && numero),
    };
  });
}

export type Contexto = {
  porEmail: boolean;
  porCpf: boolean;
  /** E-mails que já estão na empresa. */
  naEmpresa: Set<string>;
};

export const chaveDe = (contato: string) =>
  pareceEmail(contato) ? contato.trim().toLowerCase() : limparCpf(contato);

/** O que impede cada linha de ir, na ordem da lista. */
export function problemas(
  linhas: Pick<LinhaLida, "nome" | "contato">[],
  contexto: Contexto,
): (string | undefined)[] {
  const vistas = new Set<string>();
  return linhas.map(({ nome, contato }) => {
    const chave = chaveDe(contato);
    const repetida = vistas.has(chave);
    if (chave) vistas.add(chave);

    if (nome.trim().length < 2) return "Informe o nome da pessoa.";
    if (!contato.trim()) return "Falta o CPF ou o e-mail.";
    if (pareceEmail(contato)) {
      if (!/^\S+@\S+\.\S+$/.test(contato.trim())) {
        return "Informe um e-mail válido.";
      }
      if (!contexto.porEmail) return "Você não pode convidar por e-mail.";
    } else {
      if (!cpfValido(contato)) {
        return "Confira o CPF: algum número está errado.";
      }
      if (!contexto.porCpf) return "Você não pode criar acesso com CPF.";
    }
    if (repetida) return "Esta pessoa aparece duas vezes na lista.";
    if (contexto.naEmpresa.has(chave)) {
      return "Esta pessoa já está na lista da empresa.";
    }
    return undefined;
  });
}

/** O contrário de lerLista: ao voltar, o texto leva as correções já feitas. */
export function escreverLista(
  linhas: Pick<LinhaLida, "nome" | "contato">[],
): string {
  return linhas.map((l) => `${l.nome}\t${l.contato}`).join("\n");
}

/**
 * Quem vai para os cartões e quem vai para a tabela. Fica no cartão quem entrou
 * na conferência com problema e quem passou a ter um: ninguém some da tela.
 */
export function separar<L extends { id: number }>(
  linhas: L[],
  erros: (string | undefined)[],
  comProblema: Set<number>,
): { ruins: L[]; boas: L[] } {
  const ruim = (l: L, i: number) => comProblema.has(l.id) || Boolean(erros[i]);
  return {
    ruins: linhas.filter(ruim),
    boas: linhas.filter((l, i) => !ruim(l, i)),
  };
}
