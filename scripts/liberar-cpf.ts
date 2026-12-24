// Libera um CPF travado, apagando a conta de CPF (vale em produção). Uso:
//   pnpm superadmin:liberar-cpf
import { liberarCpfNoTerminal } from "@/modulos/organizacoes/liberacao-de-cpf";
import { executar } from "./terminal";

executar(liberarCpfNoTerminal);
