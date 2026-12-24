import { contem, type Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import { type Ator, concessoesPara } from "@/modulos/organizacoes/pode";

// A brigada por lugar: quem tem que cargo em cada unidade e prédio, só de
// leitura, montada com os cargos que a empresa já deu. Sem banco.
//
// É a etapa 0 do organograma. A etapa 1 (postos, quem responde a quem, vaga e
// função) espera o dono; quando vier, entra ao lado desta, que fica como a
// visão "por cargo". Os lugares daqui são os mesmos em que os postos ficarão.
//
// PROVISÓRIO, até o dono confirmar (a opção conservadora em cada ponto):
// 1. vê o cargo de outra pessoa quem tem brigada.ver num lugar em que o cargo
//    vale: o próprio lugar, um dentro dele ou um maior que o inclui (empresa
//    inteira, unidade toda). É a regra da lista de Pessoas, só com brigada.ver;
// 2. quem não tem brigada.ver vê só os próprios cargos e os lugares deles;
// 3. o que vale só em outro lugar não sai do servidor: nem nome, nem cargo,
//    nem contagem. Os números de cada pessoa são os do que ela vê;
// 4. convite pendente não aparece: só quem já é da empresa;
// 5. pessoa suspensa aparece, marcada;
// 6. lugar arquivado aparece, marcado, enquanto tiver cargo dado nele.

export const PESSOAS_POR_PAGINA = 50;
/** Linhas de lugar e cargo que a árvore lê. Passando disso, ela avisa. */
export const LINHAS_DA_ARVORE = 2_000;
export const BUSCA_MAXIMA = 80;
export const BUSCA_MINIMA = 2;

/**
 * Vejo os cargos dados neste lugar? Vale ali o que foi dado nele, dentro dele
 * ou num lugar maior que o inclui.
 */
export function vejoABrigadaEm(ator: Ator, lugar: Lugar): boolean {
  return concessoesPara(ator, "brigada.ver").some(
    (c) => contem(c, lugar) || contem(lugar, c),
  );
}

/** Vê os cargos de outras pessoas em algum lugar. */
export const veOutrasPessoas = (ator: Ator): boolean =>
  concessoesPara(ator, "brigada.ver").length > 0;

/**
 * A busca como texto simples: sem controle, com os espaços juntos, cortada.
 * Curta demais não filtra (devolve vazio).
 */
export function lerBusca(valor: unknown): string {
  if (typeof valor !== "string") return "";
  const limpa = valor
    // Controle, largura zero e marcas de direção viram espaço.
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, BUSCA_MAXIMA);
  return limpa.length >= BUSCA_MINIMA ? limpa : "";
}

/** O texto da busca como padrão de `ilike`, sem curingas de quem digitou. */
export const padraoDaBusca = (busca: string) =>
  `%${busca.replace(/[\\%_]/g, "\\$&")}%`;
