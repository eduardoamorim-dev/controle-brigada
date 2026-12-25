// Cria uma conta de super admin (vale em produção). Uso:
//   pnpm superadmin:criar
import { criarSuperAdmin } from "@/modulos/plataforma/comandos";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(criarSuperAdmin);
