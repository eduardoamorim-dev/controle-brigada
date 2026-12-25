// Mostra a auditoria da plataforma (linhas sem empresa). Uso:
//   pnpm auditoria:plataforma
import { lerAuditoriaDaPlataforma } from "@/modulos/plataforma/comandos";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(lerAuditoriaDaPlataforma);
