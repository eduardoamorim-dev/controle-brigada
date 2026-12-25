// Lista as empresas (id, nome, criada em) e deixa rastro na auditoria. Uso:
//   pnpm empresas:listar
import { listarEmpresas } from "@/modulos/plataforma/comandos";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(listarEmpresas);
