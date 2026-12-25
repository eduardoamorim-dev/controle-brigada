// Apaga uma conta de super admin; quem remove prova com a senha dele. Uso:
//   pnpm superadmin:remover
import { removerSuperAdmin } from "@/modulos/plataforma/comandos";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(removerSuperAdmin);
