// Cadastra um anunciante. Uso:
//   pnpm anunciantes:cadastrar
import { cadastrarAnunciante } from "@/modulos/plataforma/anunciantes";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(cadastrarAnunciante);
