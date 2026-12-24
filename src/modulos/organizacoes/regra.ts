import { z } from "zod";
import { temControle } from "@/modulos/identidade/caracteres";

/** Recusa esperada: a mensagem vai para a tela como está. */
export class RegraDeNegocio extends Error {
  constructor(
    mensagem: string,
    /** Nome do campo do formulário, quando o problema é em um só. */
    readonly campo?: string,
  ) {
    super(mensagem);
    this.name = "RegraDeNegocio";
  }
}

// Regras que o cadastro por CPF e o convite por e-mail têm em comum.
export const JA_ESTA_NA_EMPRESA = "Esta pessoa já está na lista da empresa.";
/** Conta de CPF não tem como recuperar a senha: não pode ser dona de empresa. */
export const SO_COM_EMAIL =
  "Para criar uma empresa, crie uma conta com o seu e-mail.";
export const SEM_MASTER_COM_EMAIL =
  "A empresa precisa de pelo menos um Master que entre com e-mail.";
/** Pessoa sem cargo não acessa nada: escolher um faz parte de adicionar. */
export const SEM_CARGO = "Escolha o cargo.";
export const EMPRESA_OCUPADA =
  "Há outra alteração grande sendo gravada na empresa. Tente de novo.";

export const esquemaDoNome = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .refine((v) => !temControle(v));
