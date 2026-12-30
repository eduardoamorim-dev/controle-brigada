// A saída da conta, dita às outras abas deste navegador. A sessão é uma só
// para todas elas: quando a pessoa sai numa, as outras ficam com a tela de
// uma conta que já não está aberta. A janela "sem sinal" não fala com o
// servidor, então não descobriria sozinha, e seguiria guardando rascunho e
// fila em nome de quem saiu.
//
// O recado não leva nada: nem conta, nem empresa. Quem ouve já sabe de quem é
// a aba.

const CANAL = "brigada:saida-da-conta";

const temCanal = () => typeof BroadcastChannel !== "undefined";

/** A conta saiu nesta aba: as outras ficam sabendo. */
export function avisarQueAContaSaiu() {
  if (!temCanal()) return;
  try {
    const canal = new BroadcastChannel(CANAL);
    canal.postMessage("saiu");
    canal.close();
  } catch {
    // Sem canal o aviso não sai: as outras abas ficam como eram antes.
  }
}

/** Chama `ouvinte` quando a conta sai em OUTRA aba. Devolve como parar. */
export function aoSairEmOutraAba(ouvinte: () => void) {
  if (!temCanal()) return () => {};
  try {
    const canal = new BroadcastChannel(CANAL);
    canal.onmessage = () => ouvinte();
    return () => canal.close();
  } catch {
    return () => {};
  }
}
