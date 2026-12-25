// O que a página de quem está sem empresa mostra. Fica separado da página
// para a ordem das perguntas ter teste: a conta da plataforma vem primeiro,
// porque ela pode ter e-mail e cairia no formulário de criar empresa.

export type OQueMostrar =
  /** Conta que não participa de empresas: só um recado e o Sair. */
  | "nao_usa_por_aqui"
  /** Conta de CPF: depende da empresa que a cadastrou. */
  | "so_cpf"
  /** Conta comum sem empresa: pode criar a sua. */
  | "criar_empresa";

export function oQueMostrar(conta: {
  /** A marca do banco, lida por `contaDaPlataforma`. */
  daPlataforma: boolean;
  /** Conta de CPF vem sem e-mail na sessão. */
  temEmail: boolean;
}): OQueMostrar {
  if (conta.daPlataforma) return "nao_usa_por_aqui";
  if (!conta.temEmail) return "so_cpf";
  return "criar_empresa";
}
