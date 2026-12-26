// Muda um anunciante, ou apaga o contato dele. Uso:
//   pnpm anunciantes:editar
import { editarAnunciante } from "@/modulos/plataforma/anunciantes";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(editarAnunciante);
