// O texto e o destino de "Comece por aqui" (painel-e-alertas.md, 3.1). Sem
// banco e sem React: o servidor escolhe a situação, aqui ela vira frase.

import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import type { ComecePorAqui } from "@/modulos/painel/comece";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import { dataPorExtenso } from "../equipamentos/textos";
import { naAbaVencimentos } from "./_vencimentos/endereco";

export type Cartao = {
  titulo: string;
  texto?: string;
  botao: string;
  href: string;
};

/** "1 equipamento", "4 equipamentos". */
export const conta = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

export const nomeDoTipo = (tipo: Tipo) =>
  DO_TIPO[tipo].nome.toLocaleLowerCase("pt-BR");

export const lista = (nomes: string[]) =>
  new Intl.ListFormat("pt-BR").format(nomes);

/** Leva a unidade escolhida no painel, para o número bater com a lista. */
export function comUnidade(href: string, unidadeId?: string) {
  if (!unidadeId) return href;
  // Escapado: o valor veio do endereço e volta para um link.
  return `${href}${href.includes("?") ? "&" : "?"}unidade=${encodeURIComponent(unidadeId)}`;
}

export function cartaoDoComeco(
  c: ComecePorAqui,
  {
    unidadeId,
    fichas,
  }: {
    unidadeId?: string;
    /** Para um equipamento só: o endereço da ficha, por id. */
    fichas: Map<string, string>;
  },
): Cartao {
  const ncs = (filtro: string) =>
    comUnidade(`/nao-conformidades?${filtro}`, unidadeId);
  const alertas = (filtro: string) =>
    comUnidade(`${naAbaVencimentos()}&${filtro}`, unidadeId);
  /** Com um só item, o botão leva direto a ele. */
  const ficha = (id: string | undefined, senao: string) =>
    (id && fichas.get(id)) || senao;

  switch (c.situacao) {
    case "ronda_fechando":
      return {
        titulo: `A ronda de ${nomeDoTipo(c.tipo)} fecha ${c.dias === 0 ? "hoje" : "amanhã"}`,
        texto: `${c.faltam === 1 ? "Falta" : "Faltam"} ${conta(c.faltam, "equipamento", "equipamentos")}.`,
        botao: c.possoInspecionar ? "Continuar ronda" : "Ver ronda",
        href: `/rondas/${c.rondaId}`,
      };
    case "grave_sem_responsavel":
      return {
        titulo: `${conta(c.total, "não-conformidade", "não-conformidades")} de gravidade alta sem responsável`,
        texto: "Defina quem resolve e até quando.",
        botao: c.unico ? "Definir responsável" : "Definir responsáveis",
        href: c.unico
          ? enderecoDeNc({ item: c.unico.id })
          : ncs("gravidade=alta&sem_responsavel=1"),
      };
    case "minhas_fora_do_prazo":
      return {
        titulo:
          c.total === 1
            ? "1 não-conformidade sua está fora do prazo"
            : `${c.total} não-conformidades suas estão fora do prazo`,
        texto: c.unico
          ? `${c.unico.titulo} · ${c.unico.codigo}`
          : "Comece pela mais antiga.",
        botao: c.unico ? "Abrir não-conformidade" : "Ver as minhas",
        href: c.unico
          ? enderecoDeNc({ item: c.unico.id })
          : ncs("minhas=1&vencidas=1"),
      };
    case "justificativas":
      return {
        titulo:
          c.total === 1
            ? "1 justificativa espera você"
            : `${c.total} justificativas esperam você`,
        texto: "Alguém não conseguiu inspecionar e explicou por quê.",
        botao: "Responder",
        href: c.rondaId ? `/rondas/${c.rondaId}` : alertas("assunto=respostas"),
      };
    case "vencidos":
      return {
        titulo: `${conta(c.total, "equipamento", "equipamentos")} com prazo vencido`,
        texto: "Mande para o serviço, ou registre o que já foi feito.",
        botao: "Ver vencidos",
        href: ficha(c.unico?.id, alertas("assunto=prazos&quando=passou")),
      };
    case "outras_fora_do_prazo":
      return {
        titulo: `${conta(c.total, "não-conformidade", "não-conformidades")} fora do prazo`,
        texto: "Fale com quem ficou responsável, ou mude o prazo.",
        botao: "Ver atrasadas",
        href: c.unico ? enderecoDeNc({ item: c.unico.id }) : ncs("vencidas=1"),
      };
    case "meus_pavimentos": {
      // Só a ronda que o botão abre, a primeira do servidor: as outras estão
      // em "É seu", e somadas aqui pareceriam uma a mais.
      const [r] = c.rondas;
      const oQue = conta(
        r.faltam,
        r.tipo === "extintor" ? "extintor" : "equipamento",
        r.tipo === "extintor" ? "extintores" : "equipamentos",
      );
      return {
        titulo: `${r.faltam === 1 ? "Falta" : "Faltam"} ${oQue} nos seus pavimentos`,
        texto: `${lista(r.pavimentos)}, ${r.unidade}. Fazer até ${r.fazerAte.slice(8)}/${r.fazerAte.slice(5, 7)}.`,
        botao: `${r.comecou ? "Continuar" : "Começar"} ronda de ${nomeDoTipo(r.tipo)}`,
        href: `/rondas/${r.rondaId}`,
      };
    }
    case "minhas_no_prazo":
      return {
        titulo: `${conta(c.total, "não-conformidade", "não-conformidades")} para você resolver`,
        texto: c.ate ? `Até ${dataPorExtenso(c.ate)}.` : undefined,
        botao: c.unico ? "Abrir não-conformidade" : "Ver as minhas",
        href: c.unico ? enderecoDeNc({ item: c.unico.id }) : ncs("minhas=1"),
      };
    case "pavimentos_livres":
      return {
        titulo: `Há pavimentos livres na ronda de ${nomeDoTipo(c.tipo)}`,
        texto: `${c.pavimento}, ${c.faltam === 1 ? "falta" : "faltam"} ${c.faltam}.`,
        botao: "Ver pavimentos livres",
        href: `/rondas/${c.rondaId}?pavimento=todos`,
      };
    case "vencendo":
      return {
        titulo:
          c.total === 1
            ? "1 equipamento vence em até 30 dias"
            : `${c.total} equipamentos vencem em até 30 dias`,
        texto: c.primeiro
          ? `${c.total === 1 ? "É" : "O primeiro é"} o ${c.primeiro.codigo}, em ${dataPorExtenso(c.primeiro.venceEm)}.`
          : undefined,
        botao: "Ver o que vence",
        href: ficha(c.unico?.id, alertas("assunto=prazos&quando=proximos")),
      };
    case "sem_data":
      return {
        titulo: `${conta(c.total, "equipamento", "equipamentos")} sem data de prazo`,
        texto: "Sem a data, o sistema não consegue avisar.",
        botao: "Informar datas",
        href: ficha(c.unico?.id, alertas("assunto=prazos&quando=sem_data")),
      };
  }
}
