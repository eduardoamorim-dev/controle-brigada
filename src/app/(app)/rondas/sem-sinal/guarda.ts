// O que a ronda sem sinal guarda NESTE aparelho (IndexedDB): o pacote do
// pavimento, baixado com sinal, e a fila das inspeções concluídas sem sinal.
//
// Tudo é separado por `chaveLocal`, um texto opaco por pessoa e empresa que o
// servidor entrega: quem entra com outra conta não lê nem envia o que é desta.
// Aqui não entra nome, CPF nem dado de outra pessoa: o pacote já vem sem isso.

import type { PedidoDeInspecao } from "@/modulos/rondas/inspecao";
import type { PacoteDoPavimento, RecusaDaFila } from "@/modulos/rondas/pacote";
import type { ItemDaTela } from "../rascunho";

const BANCO = "brigada-sem-sinal";
const PACOTES = "pacotes";
const FILA = "fila";

export type PacoteGuardado = {
  /** `chaveLocal:rondaId:pavimentoId`. */
  chave: string;
  chaveLocal: string;
  pacote: PacoteDoPavimento;
};

export type NaFila = {
  /** O id da inspeção, criado no aparelho: o mesmo do pedido. */
  id: string;
  chaveLocal: string;
  rondaId: string;
  pavimentoId: string;
  equipamentoId: string;
  codigo: string;
  /** Hora deste aparelho ao concluir. */
  concluidaEm: string;
  /** Depois disto o servidor recusa: vem do pacote. */
  filaAte: string;
  /**
   * O pedido como foi montado ao concluir. Vai igual a cada tentativa: com
   * qualquer campo diferente o servidor responde "já gravada". Null: venceu
   * sem ser enviado, e as respostas foram apagadas.
   */
  pedido: PedidoDeInspecao | null;
  /** As perguntas, para levar as respostas a um rascunho se for recusada. */
  itens: ItemDaTela[];
  estado: "pendente" | "recusada" | "vencida";
  recusa?: RecusaDaFila;
  erro?: string;
  /** Em "já inspecionado": a inspeção que vale. */
  inspecaoId?: string;
  /** Em "ronda fechada": onde gravar no mês novo, se houver. */
  rondaNova?: { id: string; mes: string };
  /**
   * Preenchida na página sem sessão, que abre sem o servidor conferir quem
   * é. Não é enviada sozinha: a dona, logada, confirma ou descarta.
   */
  semSessao?: boolean;
  /** Quando a dona, logada, disse que a inspeção é dela (hora do aparelho). */
  confirmadaEm?: string;
};

/** Feita sem conferir quem era, e a dona ainda não disse que é dela. */
export const esperaConfirmacao = (i: NaFila) =>
  i.estado === "pendente" && Boolean(i.semSessao) && !i.confirmadaEm;

export const chaveDoPacote = (
  chaveLocal: string,
  rondaId: string,
  pavimentoId: string,
) => `${chaveLocal}:${rondaId}:${pavimentoId}`;

/** Navegador sem IndexedDB (ou com ele bloqueado): não se oferece o modo. */
export const temGuarda = () => {
  // Há navegador que, com o armazenamento bloqueado, dá erro só de olhar.
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
};

let aberto: Promise<IDBDatabase> | undefined;

function banco(): Promise<IDBDatabase> {
  aberto ??= new Promise<IDBDatabase>((certo, errado) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => {
      const b = pedido.result;
      b.createObjectStore(PACOTES, { keyPath: "chave" }).createIndex(
        "dono",
        "chaveLocal",
      );
      b.createObjectStore(FILA, { keyPath: "id" }).createIndex(
        "dono",
        "chaveLocal",
      );
    };
    pedido.onsuccess = () => {
      // Outra aba pediu uma versão nova: esta solta o banco.
      pedido.result.onversionchange = () => {
        pedido.result.close();
        aberto = undefined;
      };
      certo(pedido.result);
    };
    pedido.onerror = () => errado(pedido.error);
    pedido.onblocked = () => errado(new Error("bloqueado"));
  }).catch((erro) => {
    // Uma falha ao abrir não fica guardada: a próxima tentativa abre de novo.
    aberto = undefined;
    throw erro;
  });
  return aberto;
}

/**
 * Uma transação. Só resolve no `oncomplete`: antes disso o navegador ainda
 * pode desistir de gravar, e a tela não pode dizer "guardado".
 */
async function transacao<T>(
  modo: IDBTransactionMode,
  corpo: (lojas: {
    pacotes: IDBObjectStore;
    fila: IDBObjectStore;
  }) => IDBRequest<T> | undefined,
): Promise<T> {
  const b = await banco();
  return new Promise<T>((certo, errado) => {
    const tx = b.transaction([PACOTES, FILA], modo);
    const pedido = corpo({
      pacotes: tx.objectStore(PACOTES),
      fila: tx.objectStore(FILA),
    });
    tx.oncomplete = () => certo(pedido?.result as T);
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
}

// Quem mostra a fila ouve as mudanças, desta aba e das outras.
const ouvintes = new Set<() => void>();
const canal =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel(BANCO)
    : undefined;
if (canal) {
  canal.onmessage = () => {
    for (const o of ouvintes) o();
  };
}

function avisar() {
  for (const o of ouvintes) o();
  canal?.postMessage("mudou");
}

export function aoMudar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export async function guardarPacote(pacote: PacoteDoPavimento) {
  const guardado: PacoteGuardado = {
    chave: chaveDoPacote(
      pacote.chaveLocal,
      pacote.ronda.id,
      pacote.pavimento.id,
    ),
    chaveLocal: pacote.chaveLocal,
    pacote,
  };
  await transacao("readwrite", (l) => l.pacotes.put(guardado));
  avisar();
}

export async function lerPacote(
  chaveLocal: string,
  rondaId: string,
  pavimentoId: string,
) {
  const achado = await transacao<PacoteGuardado | undefined>("readonly", (l) =>
    l.pacotes.get(chaveDoPacote(chaveLocal, rondaId, pavimentoId)),
  );
  return achado?.pacote;
}

/** Todos os pacotes desta conta neste aparelho, de qualquer ronda. */
export async function pacotesDe(chaveLocal: string) {
  const todos = await transacao<PacoteGuardado[]>("readonly", (l) =>
    l.pacotes.index("dono").getAll(chaveLocal),
  );
  return todos
    .map((p) => p.pacote)
    .filter((p) => (p.versao as number) === VERSAO_QUE_A_TELA_LE);
}

/** O formato de pacote que esta tela sabe ler. */
const VERSAO_QUE_A_TELA_LE = 2;

/** Os pacotes desta conta para uma ronda, por pavimento. */
export async function pacotesDaRonda(chaveLocal: string, rondaId: string) {
  const todos = await transacao<PacoteGuardado[]>("readonly", (l) =>
    l.pacotes.index("dono").getAll(chaveLocal),
  );
  return new Map(
    todos
      // Pacote guardado num formato antigo não serve: a tela pede para
      // guardar de novo.
      .filter(
        (p) =>
          p.pacote.ronda.id === rondaId &&
          (p.pacote.versao as number) === VERSAO_QUE_A_TELA_LE,
      )
      .map((p) => [p.pacote.pavimento.id, p.pacote]),
  );
}

/**
 * O pacote com este equipamento dado como inspecionado, ou `undefined` se não
 * há o que mudar nele.
 */
export function comoInspecionado(
  pacote: PacoteDoPavimento,
  rondaId: string,
  equipamentoId: string,
): PacoteDoPavimento | undefined {
  const falta = (e: PacoteDoPavimento["equipamentos"][number]) =>
    e.id === equipamentoId && !e.jaInspecionado;
  if (pacote.ronda.id !== rondaId || !pacote.equipamentos.some(falta)) return;
  return {
    ...pacote,
    equipamentos: pacote.equipamentos.map((e) =>
      falta(e) ? { ...e, jaInspecionado: true } : e,
    ),
  };
}

/**
 * O servidor tem a inspeção deste equipamento: o pacote guardado deixa de
 * oferecê-lo, sem esperar o "Guardar de novo". Vale para todo pacote da ronda
 * neste aparelho, de qualquer conta: a inspeção é do equipamento.
 */
export async function marcarInspecionado(
  rondaId: string,
  equipamentoId: string,
) {
  const b = await banco();
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([PACOTES], "readwrite");
    const cursor = tx.objectStore(PACOTES).openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      const guardado = c.value as PacoteGuardado;
      const pacote = comoInspecionado(guardado.pacote, rondaId, equipamentoId);
      if (pacote) c.update({ ...guardado, pacote });
      c.continue();
    };
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  avisar();
}

export async function porNaFila(item: NaFila) {
  // `add`, e não `put`: o mesmo id nunca troca de conteúdo.
  await transacao("readwrite", (l) => l.fila.add(item));
  avisar();
}

/** A fila desta conta, na ordem em que as inspeções foram concluídas. */
export async function lerFila(chaveLocal: string) {
  const itens = await transacao<NaFila[]>("readonly", (l) =>
    l.fila.index("dono").getAll(chaveLocal),
  );
  return itens.sort((a, b) => a.concluidaEm.localeCompare(b.concluidaEm));
}

/** Quantas inspeções de OUTRAS contas há neste aparelho. Só o número. */
/** Quantas inspeções há na fila deste aparelho, de qualquer conta. */
export function contarGuardadas() {
  return transacao<number>("readonly", (l) => l.fila.count());
}

export async function contarDeOutrasContas(chaveLocal: string) {
  const [todas, minhas] = await Promise.all([
    transacao<number>("readonly", (l) => l.fila.count()),
    transacao<number>("readonly", (l) =>
      l.fila.index("dono").count(chaveLocal),
    ),
  ]);
  return todas - minhas;
}

export async function mudarNaFila(id: string, mudanca: Partial<NaFila>) {
  const b = await banco();
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([FILA], "readwrite");
    const loja = tx.objectStore(FILA);
    const lido = loja.get(id);
    lido.onsuccess = () => {
      // Já saiu da fila por outra aba: nada a mudar.
      if (lido.result) loja.put({ ...lido.result, ...mudanca, id });
    };
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  avisar();
}

export async function tirarDaFila(id: string) {
  await transacao("readwrite", (l) => l.fila.delete(id));
  avisar();
}

/**
 * Ao sair da conta: o pacote e a fila DESTA conta. Limpa as lojas em vez de
 * apagar o banco, que outra aba aberta poderia segurar.
 */
export async function apagarTudoDe(chaveLocal: string) {
  const b = await banco();
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([PACOTES, FILA], "readwrite");
    for (const nome of [PACOTES, FILA]) {
      const cursor = tx
        .objectStore(nome)
        .index("dono")
        .openCursor(IDBKeyRange.only(chaveLocal));
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        c.delete();
        c.continue();
      };
    }
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  avisar();
}

/**
 * Só os pacotes desta conta. A fila fica: é o Sair sem rede, em que a sessão
 * não encerra e as inspeções por enviar não podem se perder.
 */
export async function apagarPacotesDe(chaveLocal: string) {
  const b = await banco();
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([PACOTES], "readwrite");
    const cursor = tx
      .objectStore(PACOTES)
      .index("dono")
      .openCursor(IDBKeyRange.only(chaveLocal));
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      c.delete();
      c.continue();
    };
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  avisar();
}

/** O pacote guardado é de outra conta, e não desta? Sem dono legível, é. */
export const deOutraConta = (guardado: unknown, chaveLocal: string) =>
  (guardado as { chaveLocal?: unknown } | null)?.chaveLocal !== chaveLocal;

/**
 * Os pacotes de TODAS as outras contas. Uma conta por aparelho, a última que
 * entrou: quem entra não vê o pacote da anterior, mas ele ficava guardado até
 * vencer. A fila das outras contas fica: inspeção feita não se perde calada,
 * e só a dona dela consegue enviar.
 */
export async function apagarPacotesDeOutrasContas(chaveLocal: string) {
  const b = await banco();
  let apagados = 0;
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([PACOTES], "readwrite");
    const cursor = tx.objectStore(PACOTES).openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      if (deOutraConta(c.value, chaveLocal)) {
        c.delete();
        apagados += 1;
      }
      c.continue();
    };
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  if (apagados > 0) avisar();
  return apagados;
}

/**
 * Quantas inspeções ainda têm respostas guardadas e até quando vale a que
 * vence primeiro. Só números. Serve a quem não entra no sistema, como na
 * empresa suspensa.
 */
export function resumirGuardadas(
  itens: readonly Pick<NaFila, "pedido" | "filaAte">[],
) {
  const comRespostas = itens.filter((i) => i.pedido);
  const ate = comRespostas
    .map((i) => i.filaAte)
    .filter((iso) => !Number.isNaN(Date.parse(iso)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  return { quantas: comRespostas.length, ate };
}

/**
 * O resumo do que esta conta tem no aparelho. Não envia nada; faz a limpeza
 * de sempre do que venceu.
 */
export async function resumoDoAparelho(chaveLocal: string) {
  await limparVencidos().catch(() => {});
  return resumirGuardadas(await lerFila(chaveLocal));
}

/**
 * Todos os pacotes do aparelho (nenhuma conta tem a chave vazia). É o Sair de
 * uma tela que não sabe a chave da conta. A fila fica.
 */
export const apagarTodosOsPacotes = () => apagarPacotesDeOutrasContas("");

/**
 * O que passou do prazo, de qualquer conta. O pacote some: é só leitura, e
 * vencido não serve para começar inspeção. A inspeção da fila que venceu perde
 * as respostas, mas a linha fica à vista até a pessoa dispensar: nenhuma some
 * calada.
 */
export async function limparVencidos(agora = Date.now()) {
  const b = await banco();
  let mudou = false;
  await new Promise<void>((certo, errado) => {
    const tx = b.transaction([PACOTES, FILA], "readwrite");
    const pacotes = tx.objectStore(PACOTES).openCursor();
    pacotes.onsuccess = () => {
      const c = pacotes.result;
      if (!c) return;
      const p = c.value as PacoteGuardado;
      if (Date.parse(p.pacote.valeAte) < agora) {
        c.delete();
        mudou = true;
      }
      c.continue();
    };
    const fila = tx.objectStore(FILA).openCursor();
    fila.onsuccess = () => {
      const c = fila.result;
      if (!c) return;
      const item = c.value as NaFila;
      if (item.estado !== "vencida" && Date.parse(item.filaAte) < agora) {
        const vencida: NaFila = {
          ...item,
          estado: "vencida",
          pedido: null,
          itens: [],
          recusa: undefined,
          erro: undefined,
        };
        c.update(vencida);
        mudou = true;
      }
      c.continue();
    };
    tx.oncomplete = () => certo();
    tx.onerror = () => errado(tx.error);
    tx.onabort = () => errado(tx.error ?? new Error("interrompido"));
  });
  if (mudou) avisar();
}

// A conta de agora, para o Sair (que mora acima do menu e não recebe a
// sessão) saber de quem é o que vai apagar. Quem a define é o aviso da fila.
let contaDeAgora: string | undefined;
export const definirConta = (chaveLocal: string | undefined) => {
  contaDeAgora = chaveLocal;
};
export const contaAtual = () => contaDeAgora;
