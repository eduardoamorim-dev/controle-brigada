// A marca do aparelho: diz, SEM servidor, de que conta é o que está guardado
// para usar sem sinal. Quem a põe é a página da ronda, com a sessão conferida,
// ao guardar um pavimento. Quem a lê é a página sem sessão, que abre sem rede.
//
// Não é sessão: nunca vai ao servidor, e o servidor não confia nela. Só deixa
// ler o pacote e escrever na fila daquela conta, neste aparelho. Leva só o
// necessário: nada de nome, e-mail ou empresa por extenso. Uma conta por
// aparelho, a última que entrou.

export type MarcaDoAparelho = {
  /** Opaca, por pessoa e empresa: a chave do que a tela guarda. */
  chaveLocal: string;
  /** Para a página de verdade achar os rascunhos da pessoa. */
  usuarioId: string;
  /** Vale até o pacote mais novo vencer (ISO). */
  ate: string;
};

const CHAVE = "brigada:sem-sinal:marca";

type Gaveta = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** O `localStorage`, ou nada onde ele não existe ou está bloqueado. */
function gaveta(): Gaveta | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

const texto = (v: unknown): v is string => typeof v === "string" && v !== "";

/** A marca que vale agora. Vencida ou estragada: some, e a resposta é nada. */
export function lerMarca(
  agora = Date.now(),
  onde = gaveta(),
): MarcaDoAparelho | null {
  if (!onde) return null;
  try {
    const cru = onde.getItem(CHAVE);
    if (!cru) return null;
    const m: unknown = JSON.parse(cru);
    if (
      typeof m === "object" &&
      m !== null &&
      "chaveLocal" in m &&
      "usuarioId" in m &&
      "ate" in m &&
      texto(m.chaveLocal) &&
      texto(m.usuarioId) &&
      texto(m.ate) &&
      Date.parse(m.ate) > agora
    ) {
      return { chaveLocal: m.chaveLocal, usuarioId: m.usuarioId, ate: m.ate };
    }
    onde.removeItem(CHAVE);
    return null;
  } catch {
    return null;
  }
}

/**
 * Põe a marca desta conta. Da mesma conta, fica a validade mais longa (o
 * pacote mais novo); de outra conta, a antiga é substituída. Devolve se
 * gravou: o aparelho pode não deixar.
 */
export function porMarca(
  nova: MarcaDoAparelho,
  agora = Date.now(),
  onde = gaveta(),
): boolean {
  if (!onde) return false;
  try {
    const antiga = lerMarca(agora, onde);
    const ate =
      antiga?.chaveLocal === nova.chaveLocal &&
      Date.parse(antiga.ate) > Date.parse(nova.ate)
        ? antiga.ate
        : nova.ate;
    onde.setItem(
      CHAVE,
      JSON.stringify({
        chaveLocal: nova.chaveLocal,
        usuarioId: nova.usuarioId,
        ate,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function apagarMarca(onde = gaveta()) {
  try {
    onde?.removeItem(CHAVE);
  } catch {
    // Sem o que fazer: o aparelho não deixou.
  }
}

/**
 * Outra conta entrou neste aparelho: a marca de quem veio antes some, para o
 * aparelho nunca abrir sem rede em nome de quem não é o último que entrou.
 */
export function apagarMarcaDeOutraConta(
  chaveLocal: string,
  agora = Date.now(),
  onde = gaveta(),
) {
  const marca = lerMarca(agora, onde);
  if (marca && marca.chaveLocal !== chaveLocal) apagarMarca(onde);
}

/**
 * Esta página descobriu que a sessão já não é da conta dela (a fila foi
 * recusada com "outra conta"). Se a marca do aparelho ainda é a DESTA página,
 * ela some: o aparelho não abre mais sem rede em nome de quem não está
 * aberto. Se a marca já é de outra conta, é de quem entrou depois e guardou
 * um pavimento: fica, porque é por ela que a página sem internet se guia.
 */
export function apagarMarcaDestaConta(
  chaveLocal: string,
  agora = Date.now(),
  onde = gaveta(),
) {
  const marca = lerMarca(agora, onde);
  if (marca && marca.chaveLocal === chaveLocal) apagarMarca(onde);
}

/**
 * A MARCA VOLTA quando a ronda abre, com a sessão conferida pelo servidor, e
 * este aparelho ainda guarda um pavimento válido DESTA conta. Acontece com
 * quem saiu sem o aparelho deixar apagar ("Sair mesmo assim") e entrou de
 * novo: o pavimento aparece como guardado, mas a marca tinha saído no Sair, e
 * sem ela a página sem internet diria que não há nada guardado.
 *
 * Nunca marca por pacote de outra conta nem por pacote vencido, e nunca
 * passa por cima da marca de outra conta: essa só some pela limpeza da
 * abertura, que confere antes de quem é a sessão. Devolve se repôs.
 */
export function reporMarca(
  conta: { chaveLocal: string; usuarioId: string },
  pacotes: Iterable<{ chaveLocal: string; valeAte: string }>,
  agora = Date.now(),
  onde = gaveta(),
): boolean {
  let ate: string | undefined;
  for (const p of pacotes) {
    if (p.chaveLocal !== conta.chaveLocal) continue;
    const vale = Date.parse(p.valeAte);
    if (!(vale > agora)) continue;
    if (!ate || vale > Date.parse(ate)) ate = p.valeAte;
  }
  if (!ate) return false;
  const marca = lerMarca(agora, onde);
  if (marca && marca.chaveLocal !== conta.chaveLocal) return false;
  return porMarca({ ...conta, ate }, agora, onde);
}

/**
 * A marca no Sair do menu da conta, em dois momentos.
 *
 * "pediu": a pessoa apertou Sair e a sessão AINDA não encerrou (pode nem
 * encerrar: sem conexão, ou o servidor não respondeu). Sai só a marca da
 * conta desta página. Se a página é de uma conta anterior e a marca já é de
 * quem entrou depois, ela fica: a conta dessa pessoa continua aberta, e é
 * pela marca que a página sem internet acha o pavimento guardado dela. Sem
 * saber de que conta a página é, sai a que houver (o lado seguro).
 *
 * "encerrou": o servidor encerrou a sessão que estava aberta neste aparelho,
 * de quem quer que fosse. Aí a marca sai, seja de quem for.
 */
export function marcaNoSair(
  momento: "pediu" | "encerrou",
  contaDaPagina: string | undefined,
  agora = Date.now(),
  onde = gaveta(),
) {
  if (momento === "pediu" && contaDaPagina) {
    apagarMarcaDestaConta(contaDaPagina, agora, onde);
  } else {
    apagarMarca(onde);
  }
}

/**
 * Quantos dias a página sem sessão trabalha aberta sem ser recarregada. Uma
 * aba que nunca fecha fica na versão em que abriu, e um conserto na página
 * não chega a ela. O service worker tem o mesmo prazo para a cópia guardada.
 */
export const DIAS_COM_A_PAGINA_ABERTA = 7;

/** A página foi aberta há tempo demais para continuar trabalhando? */
export function abertaHaTempoDemais(abertaEm: number, agora: number): boolean {
  // Relógio que andou para trás também não serve: na dúvida, recusa.
  const decorrido = agora - abertaEm;
  return !(
    decorrido >= 0 && decorrido < DIAS_COM_A_PAGINA_ABERTA * 24 * 60 * 60 * 1000
  );
}

/**
 * `reporMarca` só na PRIMEIRA leitura dos pacotes depois de cada resposta do
 * servidor, nunca nas releituras. A resposta do servidor é a prova de que a
 * conta desta página é a que está aberta; depois dela, não se sabe.
 *
 * Dois caminhos reliam sem perguntar ao servidor, e repunham a marca de uma
 * conta cuja sessão acabou sem Sair, com outra conta já aberta no aparelho:
 * a aba parada, que relê quando outra aba mexe na guarda; e a volta pelo
 * histórico, em que o Next mostra de novo a página que tinha guardado
 * escondida e religa os efeitos dela, com os mesmos dados de antes.
 *
 * `carga` é o objeto de dados que o servidor mandou: o mesmo objeto enquanto
 * a página não é pedida de novo, um objeto novo a cada resposta. `gastas`
 * lembra as cargas cuja vez já foi usada, e mora FORA do componente: na volta
 * pelo histórico o Next monta a página de novo (estado e `useRef` nascem do
 * zero, medido) com a carga que tinha guardado. A mesma carga não marca duas
 * vezes; abrir a ronda de novo, ou recarregar, traz outra, e a vez recomeça.
 * `WeakSet`: a carga que o Next larga some daqui sozinha.
 *
 * O pacote que só chega depois da primeira leitura (a pessoa guarda o
 * pavimento com a página aberta) não precisa disto: quem marca é o guardar.
 *
 * `lembraSaida`: a aba lembra uma saída, e ali a página pode ser de uma conta
 * que já não está aberta. Não marca, e a vez se gasta do mesmo jeito.
 */
export function reporMarcaNaAbertura(
  gastas: WeakSet<object>,
  carga: object,
  conta: { chaveLocal: string; usuarioId: string },
  pacotes: Iterable<{ chaveLocal: string; valeAte: string }>,
  lembraSaida: boolean,
  agora = Date.now(),
  onde = gaveta(),
): boolean {
  if (gastas.has(carga)) return false;
  gastas.add(carga);
  if (lembraSaida) return false;
  return reporMarca(conta, pacotes, agora, onde);
}
