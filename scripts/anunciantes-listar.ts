// Lista os anunciantes, sem dado de pessoa. Uso:
//   pnpm anunciantes:listar
import { listarAnunciantes } from "@/modulos/plataforma/anunciantes";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(listarAnunciantes);
