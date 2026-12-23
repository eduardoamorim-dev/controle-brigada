import type { Permissao } from "./permissoes";

// Onde uma permissão vale. Sem unidade e sem edificação = empresa inteira.
export type Alcance = {
  unidadeId: string | null;
  edificacaoId: string | null;
};

export type Concessao = Alcance & { permissao: Permissao };

/** Quem está agindo, já dentro de uma empresa. */
export type Ator = {
  usuarioId: string;
  organizacaoId: string;
  membroId: string;
  concessoes: readonly Concessao[];
};

/** Onde fica o que a pessoa quer ver ou alterar. */
export type Recurso = {
  unidadeId?: string | null;
  edificacaoId?: string | null;
};

function alcanca(concessao: Alcance, recurso: Recurso): boolean {
  // Concessão na empresa inteira cobre qualquer recurso.
  if (!concessao.unidadeId && !concessao.edificacaoId) return true;

  // Concessão em uma edificação: só o que está nela.
  if (concessao.edificacaoId) {
    return recurso.edificacaoId === concessao.edificacaoId;
  }

  // Concessão em uma unidade: tudo o que está na unidade, edificações inclusive.
  return recurso.unidadeId === concessao.unidadeId;
}

/**
 * A única pergunta de autorização do sistema: esta pessoa pode fazer isto
 * aqui? Tudo é negado por padrão; só uma concessão que alcance o recurso
 * libera. Não existe concessão que proíba.
 *
 * Sem `recurso`, a pergunta é "pode em algum lugar da empresa?", útil para
 * decidir se um item de menu aparece. A ação em si deve sempre informar o
 * recurso.
 */
export function pode(
  ator: Ator,
  permissao: Permissao,
  recurso?: Recurso,
): boolean {
  for (const concessao of ator.concessoes) {
    if (concessao.permissao !== permissao) continue;
    if (!recurso) return true;
    if (alcanca(concessao, recurso)) return true;
  }
  return false;
}

/**
 * Trava "ninguém concede o que não tem": para dar uma permissão em um
 * alcance, quem concede precisa tê-la nesse mesmo alcance ou em um maior.
 */
export function podeConceder(
  ator: Ator,
  permissao: Permissao,
  alcance: Alcance,
): boolean {
  return ator.concessoes.some((c) => {
    if (c.permissao !== permissao) return false;
    if (!c.unidadeId && !c.edificacaoId) return true;
    if (c.edificacaoId) return alcance.edificacaoId === c.edificacaoId;
    return alcance.unidadeId === c.unidadeId;
  });
}

export class AcessoNegado extends Error {
  constructor(public readonly permissao: Permissao) {
    super("Você não tem permissão para fazer isso.");
    this.name = "AcessoNegado";
  }
}

/** Como `pode`, mas interrompe a ação quando a resposta é não. */
export function exigir(
  ator: Ator,
  permissao: Permissao,
  recurso?: Recurso,
): void {
  if (!pode(ator, permissao, recurso)) throw new AcessoNegado(permissao);
}
