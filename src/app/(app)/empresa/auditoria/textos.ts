// O que a lista, os Detalhes e o CSV dizem além das frases. Sem servidor.

import {
  AREAS,
  type Autor,
  type LinhaDeAuditoria,
  type Mudanca,
  type RegistroCompleto,
} from "@/modulos/auditoria/catalogo";
import { somarDias, type Tipo } from "@/modulos/equipamentos/regras";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { DA_TELA } from "../../equipamentos/tipos";
import { fraseDoRegistro } from "./frases";

const fuso = "America/Sao_Paulo";
const DIA = new Intl.DateTimeFormat("en-CA", { timeZone: fuso });
const HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: fuso,
  hour: "2-digit",
  minute: "2-digit",
});
const COM_SEGUNDOS = new Intl.DateTimeFormat("pt-BR", {
  timeZone: fuso,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const SEMANA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  weekday: "long",
});

export const porExtenso = (dia: string) => dia.split("-").reverse().join("/");
/** O dia em Brasília, "2026-12-24", seja qual for o fuso do aparelho. */
export const diaDe = (quando: string) => DIA.format(new Date(quando));
export const horaDe = (quando: string) => HORA.format(new Date(quando));
export const quandoCompleto = (quando: string) =>
  `${porExtenso(diaDe(quando))}, às ${COM_SEGUNDOS.format(new Date(quando))}`;

export function tituloDoDia(dia: string, hoje: string): string {
  const nome =
    dia === hoje
      ? "Hoje"
      : dia === somarDias(hoje, -1)
        ? "Ontem"
        : SEMANA.format(new Date(`${dia}T00:00:00Z`));
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}, ${porExtenso(dia)}`;
}

export function quemFez(autor: Autor): string {
  switch (autor.tipo) {
    case "pessoa":
      return autor.nome ?? "Uma pessoa da equipe";
    case "suspensa":
      return `${autor.nome ?? "Uma pessoa da equipe"} (acesso suspenso)`;
    case "saiu":
      return "Pessoa que saiu da empresa";
    case "sistema":
      return "Sistema";
    case "suporte":
      return "Suporte do Controle de Brigada";
    case "alguem":
      return "Uma pessoa da equipe";
  }
}

export const nomeDaArea = (area: LinhaDeAuditoria["area"]) =>
  area ? AREAS[area].nome : "";

const PERMISSAO = Object.fromEntries(
  Object.values(CATALOGO).flatMap((a) => Object.entries(a.permissoes)),
) as Record<Permissao, string>;
export const nomesDasPermissoes = (lista: Permissao[]) =>
  lista.map((p) => PERMISSAO[p]);

const FIXOS: Record<string, string> = {
  codigo: "Código",
  referencia: "Referência",
  observacao: "Observação",
};

/** "Carga (kg): 4 → 6". Texto livre chega sem o conteúdo: só "mudou". */
export function mudancaEmTexto(m: Mudanca, tipo?: Tipo): string {
  const nome = m.campo.replace(/^dado\./, "");
  const campos = tipo
    ? DA_TELA[tipo].campos
    : Object.values(DA_TELA).flatMap((t) => t.campos);
  const campo = campos.find((c) => c.nome === nome);
  const rotulo =
    FIXOS[m.campo] ??
    (typeof campo?.rotulo === "function" ? campo.rotulo({}) : campo?.rotulo) ??
    "Outro dado";
  if ("mudou" in m) return `${rotulo}: mudou`;
  const valor = (v: string | number | null) =>
    v === null || v === ""
      ? "não informado"
      : (campo?.opcoes?.[String(v)] ??
        (typeof v === "number" ? String(v).replace(".", ",") : v));
  return `${rotulo}: ${valor(m.antes)} → ${valor(m.depois)}`;
}

export const tipoDoRegistro = (r: RegistroCompleto) =>
  r.campos.tipo ?? r.destino?.tipoDeEquipamento;

function antesEDepois(r: RegistroCompleto): [string, string] {
  const junto = (partes: (string | null | undefined)[]) =>
    partes.filter(Boolean).join("; ");
  const permissoes = (rotulo: string, lista?: Permissao[]) =>
    lista?.length ? `${rotulo}: ${nomesDasPermissoes(lista).join(", ")}` : "";
  // O código já está em Antes e Depois; os outros campos vão junto.
  const mudou = (r.mudancas ?? [])
    .filter((m) => m.campo !== "codigo" || !r.antes)
    .map((m) => mudancaEmTexto(m, tipoDoRegistro(r)));
  return [
    junto([r.antes, permissoes("Saíram", r.sairam)]),
    junto([r.depois, permissoes("Entraram", r.entraram), ...mudou]),
  ];
}

export function linhasDoCsv(registros: RegistroCompleto[]): string[][] {
  return [
    [
      "Data",
      "Hora",
      "Quem",
      "Área",
      "O que aconteceu",
      "Antes",
      "Depois",
      "Itens",
    ],
    ...registros.map((r) => [
      porExtenso(diaDe(r.quando)),
      horaDe(r.quando),
      quemFez(r.autor),
      nomeDaArea(r.area),
      [fraseDoRegistro(r.acao, r.campos), ...(r.notas ?? [])].join(". "),
      ...antesEDepois(r),
      (r.itens ?? []).map((i) => i.codigo).join(", "),
    ]),
  ];
}

/** "de 24/11/2026 a 24/12/2026", para a busca e a exportação. */
export function periodoEmTexto(p: {
  periodo: string;
  de: string | null;
  ate: string;
}): string {
  switch (p.periodo) {
    case "hoje":
      return "nos registros de hoje";
    case "7":
      return "nos últimos 7 dias";
    case "30":
      return "nos últimos 30 dias";
    case "12m":
      return "nos últimos 12 meses";
    case "tudo":
      return "desde o começo";
    default:
      return `${p.de ? `de ${porExtenso(p.de)}` : "do começo"} a ${porExtenso(p.ate)}`;
  }
}
