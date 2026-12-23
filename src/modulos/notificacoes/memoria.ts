import type { EnviadorDeEmail, Mensagem } from "./porta";

// Adaptador dos testes: nada sai da máquina.
export const caixaDeSaida: Mensagem[] = [];

export const enviadorDeMemoria: EnviadorDeEmail = {
  async enviar(mensagem) {
    caixaDeSaida.push(mensagem);
  },
};
