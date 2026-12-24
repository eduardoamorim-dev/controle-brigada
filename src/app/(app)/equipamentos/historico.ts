// Cada linha do histórico em uma frase. Os dados vêm do banco como JSON solto:
// o que não for reconhecido fica de fora, sem quebrar a ficha.

import {
  DO_PRAZO,
  type MotivoDeRetirada,
  PRAZOS,
  type Prazo,
} from "@/modulos/equipamentos/regras";
import { dataPorExtenso, MOTIVOS } from "./textos";

type Dados = Record<string, unknown> | null;

const texto = (v: unknown) => (typeof v === "string" ? v : "");
const data = (v: unknown) => (texto(v) ? dataPorExtenso(texto(v)) : "sem data");
const nomeDoPrazo = (v: unknown) =>
  PRAZOS.includes(v as Prazo) ? DO_PRAZO[v as Prazo].nome : "Prazo";

/** Unidade, edificação e caminho, como eram no dia. */
function endereco(v: unknown): string {
  const e = v as { edificacao?: string; caminho?: string[] } | null | undefined;
  if (!e?.caminho) return "";
  return [e.edificacao, ...e.caminho].filter(Boolean).join(" › ");
}

const FEITO: Record<Prazo, string> = {
  recarga: "Recarga feita",
  teste_hidrostatico: "Teste hidrostático feito",
  inspecao_co2: "Inspeção técnica feita",
  ensaio_mangueira: "Ensaio da mangueira feito",
  bateria: "Bateria trocada",
};

export function frasesDoEvento(acao: string, dados: Dados): string[] {
  switch (acao) {
    case "cadastrado":
      return ["Cadastrado."];
    case "editado": {
      // Só o que mudou; o texto livre vem sem o conteúdo.
      const mudancas = (dados?.mudancas ?? {}) as Record<
        string,
        { antes?: unknown; depois?: unknown }
      >;
      const { codigo, ...resto } = mudancas;
      return [
        ...(codigo
          ? [
              `Código mudou de ${texto(codigo.antes)} para ${texto(codigo.depois)}.`,
            ]
          : []),
        ...(Object.keys(resto).length > 0 || !codigo
          ? ["Dados alterados."]
          : []),
      ];
    }
    case "servico": {
      const servicos = Array.isArray(dados?.servicos) ? dados.servicos : [];
      const por = dados?.empresa ? `, por ${texto(dados.empresa)}` : "";
      return [
        ...servicos.map(
          (s: { prazo?: Prazo; feitoEm?: string }) =>
            `${s.prazo && FEITO[s.prazo] ? FEITO[s.prazo] : "Serviço feito"} em ${data(s.feitoEm)}${por}.`,
        ),
        ...(dados?.voltouAoUso ? ["Voltou ao uso."] : []),
      ];
    }
    case "data_corrigida": {
      const antes = (dados?.antes ?? {}) as Record<string, unknown>;
      const depois = (dados?.depois ?? {}) as Record<string, unknown>;
      return [
        `${nomeDoPrazo(dados?.prazo)}: data corrigida.`,
        `Antes: feito ${data(antes.feitoEm)}, vence ${data(antes.venceEm)}.`,
        `Agora: feito ${data(depois.feitoEm)}, vence ${data(depois.venceEm)}.`,
      ];
    }
    case "movido":
      return [
        `Movido de ${endereco(dados?.de)} para ${endereco(dados?.para)}.`,
      ];
    case "manutencao":
      return [
        dados?.empresa
          ? `Enviado para manutenção, para ${texto(dados.empresa)}.`
          : "Enviado para manutenção.",
      ];
    case "voltou_da_manutencao":
      return ["Voltou da manutenção."];
    case "retirado":
      return [
        `Retirado de uso: ${MOTIVOS[dados?.motivo as MotivoDeRetirada] ?? "sem motivo"}.`,
      ];
    case "voltou_ao_uso":
      return [
        dados?.para
          ? `Voltou ao uso, agora em ${endereco(dados.para)}.`
          : "Voltou ao uso.",
      ];
    default:
      return ["Alterado."];
  }
}
