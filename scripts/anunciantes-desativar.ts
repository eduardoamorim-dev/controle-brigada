// Desativa um anunciante, sem apagar. Uso:
//   pnpm anunciantes:desativar
import { desativarAnunciante } from "@/modulos/plataforma/anunciantes";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(desativarAnunciante);
