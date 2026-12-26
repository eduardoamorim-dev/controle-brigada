import "server-only";
import { comContexto, type Transacao } from "@/db/cliente";
import { type Data, hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { contarNaoLidos } from "@/modulos/mural/consulta";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { ncsAbertasNoMenu, rondasDoMesNoMenu } from "@/modulos/rondas/contagem";
import { hojeDasRondas } from "@/modulos/rondas/regras";

// Os contadores do menu novo. Aparecem em toda página: uma transação só, três
// contas feitas no banco, nenhuma gravação.

export type ContadoresDoMenu = {
  /**
   * Null: a pessoa não vê rondas, ou não há ronda do mês à vista (o menu não
   * mostra selo). "falhou": a conta deu erro.
   */
  rondas: { concluidas: number; total: number } | null | "falhou";
  /** Null: a pessoa não vê não-conformidades. */
  ncsAbertas: number | null | "falhou";
  avisosPorLer: number | "falhou";
};

/**
 * Cada conta num ponto de retorno próprio: se uma falha, o banco desfaz só ela
 * e o menu mostra as outras.
 */
async function parte<T>(
  tx: Transacao,
  nome: string,
  ler: (sp: Transacao) => Promise<T>,
): Promise<T | "falhou"> {
  try {
    return await tx.transaction((sp) => ler(sp));
  } catch (erro) {
    // Só o nome da parte e o tipo do erro: a mensagem pode trazer dado.
    console.error(
      `[menu] o contador "${nome}" falhou:`,
      erro instanceof Error ? erro.name : "erro",
    );
    return "falhou";
  }
}

export async function contadoresDoMenu(
  ator: Ator,
  hoje: Data = hojeEmBrasilia(),
  dasRondas: Data = hojeDasRondas(),
): Promise<ContadoresDoMenu> {
  return comContexto(contextoDe(ator), async (tx) => ({
    rondas: await parte(tx, "rondas", (sp) =>
      rondasDoMesNoMenu(sp, ator, dasRondas),
    ),
    ncsAbertas: await parte(tx, "não-conformidades", (sp) =>
      ncsAbertasNoMenu(sp, ator),
    ),
    avisosPorLer: await parte(tx, "mural", (sp) =>
      contarNaoLidos(sp, ator, hoje),
    ),
  }));
}
