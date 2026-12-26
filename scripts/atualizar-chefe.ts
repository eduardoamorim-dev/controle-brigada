// Dá ao "Chefe de brigada" das empresas que já existem as permissões novas do
// cargo de fábrica. Simula primeiro; só grava com a confirmação. Uso:
//   pnpm cargos:atualizar-chefe
import { atualizarChefe } from "@/modulos/plataforma/cargo-do-chefe";
import { executarComoDono } from "./terminal-do-dono";

executarComoDono(atualizarChefe);
