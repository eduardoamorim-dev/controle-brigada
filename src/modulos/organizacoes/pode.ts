import type { Permissao } from "./permissoes";

declare const lidoDoBanco: unique symbol;

/**
 * Uma edificação com a unidade em que ela está de verdade. É um tipo opaco: só
 * `alcanceDaEdificacao()` e `alcanceDaLinha()` o produzem, do que está no banco. Assim ninguém monta o par
 * com dois ids vindos do navegador, o compilador não deixa.
 */
export type AlcanceDaEdificacao = {
  readonly unidadeId: string;
  readonly edificacaoId: string;
  readonly [lidoDoBanco]: true;
};

// Onde se quer conceder. Sem unidade e sem edificação = empresa inteira.
export type Alcance =
  | { unidadeId: string | null; edificacaoId: null }
  | AlcanceDaEdificacao;

/** Uma permissão já gravada. O par foi conferido pelo banco (FK composta). */
export type Concessao = {
  permissao: Permissao;
  unidadeId: string | null;
  edificacaoId: string | null;
};

/** Quem está agindo, já dentro de uma empresa. */
export type Ator = {
  usuarioId: string;
  organizacaoId: string;
  membroId: string;
  concessoes: readonly Concessao[];
};

/** Onde fica o que a pessoa quer ver ou alterar. */
export type Recurso =
  | { unidadeId?: string | null; edificacaoId?: null }
  | AlcanceDaEdificacao;

type Lugar = { unidadeId?: string | null; edificacaoId?: string | null };

/** Uma edificação sempre fica em uma unidade: sem ela, o par não faz sentido. */
function coerente({ unidadeId, edificacaoId }: Lugar): boolean {
  return !edificacaoId || Boolean(unidadeId);
}

// Que a edificação é da unidade, quem garante é o banco (FK composta, nas
// concessões) e o tipo AlcanceDaEdificacao (no recurso). A conferência de
// coerência continua aqui para o caso de um dado chegar torto.
function alcanca(concessao: Lugar, recurso: Lugar): boolean {
  if (!coerente(concessao) || !coerente(recurso)) return false;

  // Concessão na empresa inteira cobre qualquer recurso.
  if (!concessao.unidadeId) return true;

  // Concessão em uma unidade: tudo o que está na unidade, edificações inclusive.
  if (recurso.unidadeId !== concessao.unidadeId) return false;

  // Concessão em uma edificação: só o que está nela.
  return (
    !concessao.edificacaoId || recurso.edificacaoId === concessao.edificacaoId
  );
}

/**
 * Quem muda ou retira um equipamento precisa vê-lo: sem isto, a pessoa
 * cadastraria e não acharia o que cadastrou. PROVISÓRIO.
 */
const TAMBEM_DA: Partial<Record<Permissao, readonly Permissao[]>> = {
  "equipamentos.ver": ["equipamentos.editar", "equipamentos.excluir"],
};

/** As concessões que dão esta permissão, direta ou por incluí-la. */
export function concessoesPara(ator: Ator, permissao: Permissao) {
  const incluem = TAMBEM_DA[permissao] ?? [];
  return ator.concessoes.filter(
    (c) => c.permissao === permissao || incluem.includes(c.permissao),
  );
}

/**
 * A única pergunta de autorização do sistema: esta pessoa pode fazer isto
 * aqui? Tudo é negado por padrão; só uma concessão que alcance o recurso
 * libera. Não existe concessão que proíba.
 *
 * Sem `recurso`, a pergunta é "pode em algum lugar da empresa?", útil para
 * decidir se um item de menu aparece. A ação em si deve sempre informar o
 * recurso.
 *
 * Só olha o alcance, não se o lugar está arquivado. Quem grava em um lugar
 * confere isso à parte (ver src/modulos/estrutura); equipamentos e rondas vão
 * precisar fazer o mesmo.
 */
export function pode(
  ator: Ator,
  permissao: Permissao,
  recurso?: Recurso,
): boolean {
  for (const concessao of concessoesPara(ator, permissao)) {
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
  // O alcance pedido é tratado como um recurso: quem alcança, pode conceder.
  return concessoesPara(ator, permissao).some((c) => alcanca(c, alcance));
}

export class AcessoNegado extends Error {
  constructor(public readonly permissao: Permissao) {
    super("Você não tem permissão para fazer isso.");
    this.name = "AcessoNegado";
  }
}

/**
 * Como `pode`, mas interrompe a ação quando a resposta é não. O recurso é
 * obrigatório: para a empresa inteira, passe `{}`.
 */
export function exigir(
  ator: Ator,
  permissao: Permissao,
  recurso: Recurso,
): void {
  if (!pode(ator, permissao, recurso)) throw new AcessoNegado(permissao);
}
