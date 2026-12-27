// Cada linha do histórico em uma frase. Os dados vêm do banco como JSON solto:
// o que não for reconhecido fica de fora, sem quebrar a ficha.

import {
  DO_PRAZO,
  type MotivoDeRetirada,
  PRAZOS,
  type Prazo,
} from "@/modulos/equipamentos/regras";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import {
  MOTIVOS_SEM_ACESSO,
  type MotivoSemAcesso,
} from "@/modulos/rondas/regras";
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

const MES = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const problemas = (v: unknown) =>
  Array.isArray(v) ? v.map(texto).filter(Boolean) : [];

const resultado = (n: number) =>
  n === 0
    ? "conforme"
    : `${n} ${n === 1 ? "item não conforme" : "itens não conformes"}`;

/** O registro a que a linha leva, quando há um. */
export function enderecoDoEvento(acao: string, dados: Dados): string | null {
  const alvo = (id: unknown, caminho: string) =>
    texto(id) ? `${caminho}/${texto(id)}` : null;
  if (acao === "inspecionado" || acao === "inspecionado_de_novo") {
    return alvo(dados?.inspecaoId, "/rondas/inspecoes");
  }
  if (dados?.oculto) return null;
  if (acao === "nao_inspecionado") return alvo(dados?.rondaId, "/rondas");
  // A não-conformidade abre em janela, por cima da lista.
  if (acao.startsWith("nc_")) {
    return texto(dados?.ncId)
      ? enderecoDeNc({ item: texto(dados?.ncId) })
      : null;
  }
  return null;
}

export function frasesDoEvento(acao: string, dados: Dados): string[] {
  // O servidor manda só isto a quem não pode ver o conteúdo.
  if (dados?.oculto) {
    if (acao.startsWith("nc_")) return ["Houve uma não-conformidade."];
    // Sem acesso, justificativa e mês sem inspeção não são inspeção.
    return [
      acao.startsWith("inspecionado")
        ? "Houve uma inspeção."
        : "Houve um registro de ronda.",
    ];
  }
  switch (acao) {
    case "cadastrado":
      return ["Cadastrado."];
    case "etiqueta_impressa":
      return ["Etiqueta impressa."];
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
    case "inspecionado":
    case "inspecionado_de_novo": {
      const nomes = problemas(dados?.problemas);
      const feito = acao === "inspecionado" ? "" : " de novo";
      const antes = texto(dados?.substituida);
      return [
        `Inspecionado${feito}: ${resultado(nomes.length)}.`,
        ...nomes.map((n) => `${n}.`),
        ...(antes
          ? [
              `A inspeção de ${new Date(antes).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} foi substituída.`,
            ]
          : []),
      ];
    }
    case "sem_acesso": {
      const motivo = MOTIVOS_SEM_ACESSO[dados?.motivo as MotivoSemAcesso];
      return [
        motivo
          ? `Sem acesso: ${motivo.toLocaleLowerCase("pt-BR")}.`
          : "Sem acesso.",
      ];
    }
    case "justificativa_aceita":
      return ["Justificativa aceita."];
    case "justificativa_recusada":
      return ["Justificativa recusada."];
    case "nao_inspecionado": {
      const mes = texto(dados?.mes);
      return [
        mes
          ? `Não foi inspecionado em ${MES.format(new Date(`${mes.slice(0, 7)}-01T00:00:00Z`))}.`
          : "Não foi inspecionado.",
      ];
    }
    case "nc_aberta": {
      const problema = texto(dados?.problema);
      return [
        `Não-conformidade nº ${dados?.numero} aberta${problema ? `: ${problema.toLocaleLowerCase("pt-BR")}` : ""}.`,
      ];
    }
    case "nc_concluida":
      return [`Não-conformidade nº ${dados?.numero} concluída.`];
    case "nc_reaberta":
      return [`Não-conformidade nº ${dados?.numero} reaberta.`];
    default:
      return ["Alterado."];
  }
}
