// A saída da conta, dita às outras abas deste navegador. A sessão é uma só
// para todas elas: quando a pessoa sai numa, as outras ficam com a tela de
// uma conta que já não está aberta. A janela "sem sinal" não fala com o
// servidor, então não descobriria sozinha, e seguiria guardando rascunho e
// fila em nome de quem saiu.
//
// Dois recados passam pelo canal:
//   "saiu":   a sessão encerrou numa aba. As outras LEMBRAM disso: a janela
//             sem sinal aberta depois (o pacote pode ter ficado no aparelho,
//             quando ele não deixa apagar) fica sabendo ao começar a ouvir.
//   "entrou": a área logada abriu numa aba, com a chave da conta (um texto
//             opaco, por pessoa e empresa; nada de nome ou e-mail). A aba
//             que é DA MESMA conta esquece a saída: a pessoa saiu e entrou
//             de novo, e a aba que ficou parada volta a valer. A aba de
//             outra conta continua lembrando: a conta dela não está aberta.
//
// A lembrança mora na memória da página e some quando ela recarrega.

const CANAL = "brigada:saida-da-conta";

/** Esta aba, enquanto a página não recarrega: ela não ouve a si mesma. */
const ESTA_ABA = Math.random().toString(36).slice(2);

type Recado =
  | { tipo: "saiu"; de: string }
  | { tipo: "entrou"; de: string; chave: string };

/**
 * `aoVivo`: o recado chegou agora, com o ouvinte já ouvindo. `false`: a conta
 * tinha saído antes, e o ouvinte só está sendo posto a par.
 */
type Ouvinte = (aoVivo: boolean) => void;

let saiu = false;
/** De que conta é esta aba: a última que abriu a área logada aqui. */
let contaDestaAba: string | undefined;
const ouvintes = new Set<Ouvinte>();
let canal: BroadcastChannel | undefined;

/** Liga o ouvido desta aba, uma vez. Sem canal no navegador, não liga. */
function ligar() {
  if (canal || typeof BroadcastChannel === "undefined") return;
  try {
    canal = new BroadcastChannel(CANAL);
    canal.onmessage = (evento) => {
      const recado = evento.data as Recado | undefined;
      if (!recado || recado.de === ESTA_ABA) return;
      if (recado.tipo === "saiu") {
        saiu = true;
        for (const ouvinte of [...ouvintes]) ouvinte(true);
      } else if (recado.tipo === "entrou" && recado.chave === contaDestaAba) {
        saiu = false;
      }
    };
    // Fora do navegador (nos testes), o ouvido não segura o processo aberto.
    (canal as { unref?: () => void }).unref?.();
  } catch {
    // Sem canal: as abas ficam como eram antes de existir o recado.
  }
}

function dizer(recado: Recado) {
  ligar();
  try {
    canal?.postMessage(recado);
  } catch {
    // Sem canal o recado não sai: as outras abas ficam como eram antes.
  }
}

// Desde que a página carrega, e não só quando a janela sem sinal abre: o
// recado pode chegar antes dela.
if (typeof window !== "undefined") ligar();

/** A conta saiu nesta aba: as outras ficam sabendo. */
export function avisarQueAContaSaiu() {
  dizer({ tipo: "saiu", de: ESTA_ABA });
}

/**
 * A área logada abriu nesta aba, com esta conta. Aqui, uma saída ouvida antes
 * já não vale (entrar de novo nem sempre recarrega a página). E as outras
 * abas DESTA conta ficam sabendo que ela está aberta de novo.
 */
export function contaAberta(chaveLocal: string) {
  contaDestaAba = chaveLocal;
  saiu = false;
  dizer({ tipo: "entrou", de: ESTA_ABA, chave: chaveLocal });
}

/**
 * Chama `ouvinte(true)` quando a conta sai em OUTRA aba, e `ouvinte(false)`
 * logo em seguida se ela já tinha saído antes de ele começar a ouvir (e não
 * entrou de novo). Devolve como parar.
 */
export function aoSairEmOutraAba(ouvinte: Ouvinte) {
  ligar();
  ouvintes.add(ouvinte);
  if (saiu) {
    queueMicrotask(() => {
      // Entre o pedido e esta volta a conta pode ter entrado de novo.
      if (saiu && ouvintes.has(ouvinte)) ouvinte(false);
    });
  }
  return () => {
    ouvintes.delete(ouvinte);
  };
}
