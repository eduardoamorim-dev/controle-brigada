// Suspende uma empresa: ninguém dela entra até reativar. Uso:
//   pnpm empresas:suspender
import { suspenderEmpresa } from "@/modulos/plataforma/suspensao";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(suspenderEmpresa);
