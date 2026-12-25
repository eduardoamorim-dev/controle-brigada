// Onde um cargo vale, e quem, alcançando um lugar, o enxerga. Sem banco, para
// ser testado sozinho.
import type { Permissao } from "./permissoes";
import { type Ator, concessoesPara, pode } from "./pode";

/** Sem unidade e sem edificação = empresa inteira. */
export type Lugar = {
  unidadeId: string | null;
  edificacaoId: string | null;
};

/** Sem a unidade nem a edificação quando é a empresa inteira. */
export function lugarNaAuditoria({ unidadeId, edificacaoId }: Lugar) {
  return {
    ...(unidadeId && { unidadeId }),
    ...(edificacaoId && { edificacaoId }),
  };
}

/** `fora` inclui `dentro`: são o mesmo lugar, ou `fora` é maior. */
export function contem(fora: Lugar, dentro: Lugar): boolean {
  return (
    !fora.unidadeId ||
    (fora.unidadeId === dentro.unidadeId &&
      (!fora.edificacaoId || fora.edificacaoId === dentro.edificacaoId))
  );
}

/** Quem deixa alguém ver os cargos dos outros num lugar. */
const VE_OS_CARGOS = ["brigada.ver", "empresa.atribuir"] as const;

/**
 * PROVISÓRIO, até o dono confirmar (1 e 3): quem alcança só um lugar vê, dos
 * outros, os cargos que **valem** ali, os dados ali, dentro dali ou num lugar
 * maior que o inclui (empresa inteira, unidade toda). O que vale apenas em
 * outro lugar não sai do servidor. E vê as pessoas que têm algum desses.
 */
export function vejoCargoEm(
  ator: Ator,
  lugar: Lugar,
  permissoes: readonly Permissao[] = VE_OS_CARGOS,
): boolean {
  return permissoes.some((p) =>
    concessoesPara(ator, p).some((c) => contem(c, lugar) || contem(lugar, c)),
  );
}

/**
 * "Vejo esta pessoa" como alguém da brigada: é ela mesma, ou quem pede tem
 * brigada.ver na empresa inteira ou num lugar em que algum cargo dela vale. É
 * a conta de quem aparece em Treinamentos, Atas e Mural pelo nome, e de quem
 * tem a ficha aberta para quem pede.
 */
export function vejoAPessoa(
  ator: Ator,
  pessoa: { membroId: string; lugares: readonly Lugar[] },
): boolean {
  return (
    pessoa.membroId === ator.membroId ||
    pode(ator, "brigada.ver", {}) ||
    pessoa.lugares.some((l) => vejoCargoEm(ator, l, ["brigada.ver"]))
  );
}

declare const JA_VISTA: unique symbol;

/**
 * Uma pessoa que alguém JÁ conferiu que quem pede vê (`vejoAPessoa`). As
 * leituras da ficha dela nos outros módulos pedem este tipo, e não um id solto:
 * elas não conferem de novo, e assim não compilam para quem não conferiu. Só
 * `pessoaVista` (treinamentos/comum.ts) fabrica uma.
 */
export type PessoaVista = {
  readonly id: string;
  readonly usuarioId: string;
  readonly [JA_VISTA]: true;
};

/**
 * PROVISÓRIO (2): quem não alcança a empresa inteira escolhe só entre os cargos
 * que pode dar em algum dos lugares dele.
 */
export function soOsQuePossoDar(ator: Ator): boolean {
  return (
    !concessoesPara(ator, "empresa.atribuir").some((c) => !c.unidadeId) &&
    !concessoesPara(ator, "brigada.cadastrar").some((c) => !c.unidadeId) &&
    !concessoesPara(ator, "empresa.convidar").some((c) => !c.unidadeId)
  );
}
