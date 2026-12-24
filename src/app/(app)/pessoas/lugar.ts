// Onde um cargo vale, do jeito que a tela fala disso. Sem "use client": o menu,
// montado no servidor, usa o mesmo texto da lista.
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import type { CargoDaTela } from "./tipos";

/**
 * `empresa`, `unidade:<id>` ou `edificacao:<id>`. A empresa inteira tem nome
 * próprio: vazio é "ainda não escolheu", e nunca vai para o servidor, que
 * entenderia a empresa inteira.
 */
export type Chave = string;
export const EMPRESA: Chave = "empresa";
export const ESCOLHA_ONDE = "Escolha onde vale.";

type Par = { unidadeId: string | null; edificacaoId: string | null };
type OndePosso = CargoDaTela["ondePosso"];

/** O prédio vem com os dois ids; vale o dele. */
export const chaveDe = ({ unidadeId, edificacaoId }: Par): Chave =>
  edificacaoId
    ? `edificacao:${edificacaoId}`
    : unidadeId
      ? `unidade:${unidadeId}`
      : EMPRESA;

/** Os dois campos do formulário; o servidor recusa os dois preenchidos. */
export function camposDoLugar(chave: Chave) {
  const [tipo, id = ""] = chave.split(":");
  return {
    unidadeId: tipo === "unidade" ? id : "",
    edificacaoId: tipo === "edificacao" ? id : "",
  };
}

/** `cargoId`, `cargoId|unidade|id` ou `cargoId|edificacao|id`. */
export const noPedido = (cargoId: string, chave: Chave) =>
  chave === EMPRESA ? cargoId : `${cargoId}|${chave.replace(":", "|")}`;

export function podeNo(onde: OndePosso, chave: Chave): boolean {
  const [tipo, id] = chave.split(":");
  if (chave === EMPRESA) return onde.empresa;
  if (tipo === "unidade") return onde.unidades.includes(id);
  return tipo === "edificacao" && onde.edificacoes.includes(id);
}

export const podeEmAlgum = (onde: OndePosso) =>
  onde.empresa || onde.unidades.length > 0 || onde.edificacoes.length > 0;

/** Uma unidade com um prédio só: não há o que escolher. */
export const umLugarSo = ({ unidades }: LugaresParaCargo) =>
  unidades.length <= 1 && (unidades[0]?.edificacoes.length ?? 0) <= 1;

/**
 * O lugar que vale no formulário de quem adiciona ou convida. O escolhido fica,
 * se o cargo puder ser dado ali; senão volta a `inicial`.
 */
export function lugarEfetivo(
  cargo: CargoDaTela | undefined,
  lugares: LugaresParaCargo,
  escolhido: Chave,
  { inicial = EMPRESA, semprePergunta = false } = {},
): { mostra: boolean; chave: Chave } {
  if (!cargo) return { mostra: false, chave: "" };
  // O Master vale sempre na empresa inteira.
  if (cargo.master) return { mostra: false, chave: EMPRESA };
  if (!semprePergunta && umLugarSo(lugares) && cargo.ondePosso.empresa) {
    return { mostra: false, chave: EMPRESA };
  }
  const vale = (c: Chave) => podeNo(cargo.ondePosso, c);
  return {
    mostra: true,
    chave: vale(escolhido) ? escolhido : vale(inicial) ? inicial : "",
  };
}

export type Opcao = {
  chave: Chave;
  nome: string;
  /** Da edificação: a chave da unidade dela. */
  dentroDe?: Chave;
};

/** Os lugares em que este cargo pode ser dado por quem está na tela. */
export function opcoesDe(lugares: LugaresParaCargo, onde: OndePosso): Opcao[] {
  const opcoes: Opcao[] = [];
  if (lugares.empresaInteira && onde.empresa) {
    opcoes.push({ chave: EMPRESA, nome: "Empresa inteira" });
  }
  for (const u of lugares.unidades) {
    const daUnidade = `unidade:${u.id}`;
    if (u.posso && onde.unidades.includes(u.id)) {
      opcoes.push({ chave: daUnidade, nome: u.nome });
    }
    for (const e of u.edificacoes) {
      if (!onde.edificacoes.includes(e.id)) continue;
      opcoes.push({
        chave: `edificacao:${e.id}`,
        nome: `${u.nome} › ${e.nome}`,
        dentroDe: daUnidade,
      });
    }
  }
  return opcoes;
}

export type CargoNoTexto = {
  nome: string;
  /** Nulo na empresa inteira. */
  lugar: string | null;
};

/**
 * `Auditor, Brigadista · Sede`; dois lugares ou mais, `Brigadista · 2 lugares`.
 * O mesmo cargo na empresa inteira e num lugar lê-se só o maior.
 */
export function resumoDosCargos(cargos: CargoNoTexto[]): string {
  const porNome = new Map<string, Set<string | null>>();
  for (const { nome, lugar } of cargos) {
    porNome.set(nome, (porNome.get(nome) ?? new Set()).add(lugar));
  }
  return [...porNome]
    .sort(([, a], [, b]) => Number(b.has(null)) - Number(a.has(null)))
    .map(([nome, lugares]) =>
      lugares.has(null)
        ? nome
        : lugares.size === 1
          ? `${nome} · ${[...lugares][0]}`
          : `${nome} · ${lugares.size} lugares`,
    )
    .join(", ");
}

const rotulos: Partial<Record<Permissao, string>> = Object.assign(
  {},
  ...Object.values(CATALOGO).map((area) => area.permissoes),
);

const emFrase = (permissoes: Permissao[]) =>
  permissoes
    .map((p) => (rotulos[p] ?? p).replace(/^./, (l) => l.toLowerCase()))
    .join(", ");

/** O que o cargo perde fora da empresa inteira. Avisa e deixa salvar. */
export function avisosDoLugar(
  cargo: CargoDaTela,
  chaves: Iterable<Chave>,
  unidadesInteiras: Chave[] = [],
  lugares?: LugaresParaCargo,
): string[] {
  const escolhidas = [...chaves].filter((c) => c && c !== EMPRESA);
  if (escolhidas.length === 0) return [];
  const avisos: string[] = [];
  const { soNaEmpresa, naoEmEdificacao } = cargo;
  if (soNaEmpresa.length > 3) {
    avisos.push(
      `${soNaEmpresa.length} permissões deste cargo só valem na empresa inteira.`,
    );
  } else if (soNaEmpresa.length > 0) {
    avisos.push(`Só valem na empresa inteira: ${emFrase(soNaEmpresa)}.`);
  }
  // Prédio escolhido sem a unidade toda dele.
  const soPredio = escolhidas.some((chave) => {
    const [tipo, id] = chave.split(":");
    if (tipo !== "edificacao") return false;
    const dona = lugares?.unidades.find((u) =>
      u.edificacoes.some((e) => e.id === id),
    );
    return !unidadesInteiras.includes(`unidade:${dona?.id}`);
  });
  if (soPredio && naoEmEdificacao.length > 0) {
    avisos.push(
      `Só vale na unidade toda ou na empresa inteira: ${emFrase(naoEmEdificacao)}.`,
    );
  }
  return avisos;
}
