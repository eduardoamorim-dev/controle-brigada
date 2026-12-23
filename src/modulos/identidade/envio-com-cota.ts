import "server-only";
import { enviarDepois } from "@/modulos/notificacoes/enviar";
import { devolverTentativas, type Reserva } from "./limite";

/** Envia depois da resposta. Se o provedor falhar, a cota volta. */
export function enviarComCota(
  envio: Reserva[],
  tarefa: () => Promise<void>,
): void {
  enviarDepois(async () => {
    try {
      await tarefa();
    } catch (erro) {
      await devolverTentativas(envio);
      throw erro;
    }
  });
}
