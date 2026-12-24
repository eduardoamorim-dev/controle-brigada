// Redefine a senha do super admin, no servidor (vale em produção). Uso:
//   pnpm superadmin:senha
import { redefinirSenhaDoSuperAdmin } from "@/modulos/identidade/superadmin";
import { executar } from "./terminal";

executar(redefinirSenhaDoSuperAdmin);
