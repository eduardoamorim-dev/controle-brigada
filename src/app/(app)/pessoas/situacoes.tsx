import {
  Ban,
  CircleAlert,
  CircleCheck,
  Clock,
  type LucideIcon,
  Mail,
} from "lucide-react";
import type { PessoaNaLista } from "@/modulos/organizacoes/lista-de-pessoas";
import type { Pessoa } from "@/modulos/organizacoes/pessoas";
import { Etiqueta } from "@/ui/etiqueta";

// O que a lista e a janela dizem de uma pessoa, num lugar só, para as duas
// usarem as mesmas palavras.

export const semCargo = (p: Pessoa) => p.cargos.length === 0;

type Tom = "neutra" | "atencao" | "critica" | "ok";

// Os nomes são curtos porque cabem numa coluna de largura fixa; a frase
// inteira de cada um fica em `dica`, que a janela mostra.
const SITUACOES: Record<
  Pessoa["situacao"] | "sem-cargo",
  { nome: string; dica?: string; icone: LucideIcon; tom: Tom }
> = {
  "sem-cargo": { nome: "Sem cargo", icone: CircleAlert, tom: "atencao" },
  ativo: { nome: "Ativa", icone: CircleCheck, tom: "ok" },
  "primeiro-acesso": {
    nome: "Não entrou",
    dica: "Falta o primeiro acesso",
    icone: Clock,
    tom: "neutra",
  },
  "convite-enviado": { nome: "Convite enviado", icone: Mail, tom: "neutra" },
  "convite-vencido": { nome: "Convite vencido", icone: Clock, tom: "atencao" },
  "convite-nao-enviado": {
    nome: "Convite não saiu",
    dica: "O convite não saiu",
    icone: CircleAlert,
    tom: "atencao",
  },
  "senha-vencida": {
    nome: "Senha vencida",
    dica: "A senha provisória venceu",
    icone: Clock,
    tom: "atencao",
  },
  "aguardando-senha": {
    nome: "Aguardando senha",
    icone: Clock,
    tom: "atencao",
  },
  suspenso: { nome: "Suspensa", icone: Ban, tom: "neutra" },
};

// "Sem cargo" vence "Ativa" e "Convite enviado"; perde para as outras.
export const situacaoDe = (p: Pessoa) =>
  semCargo(p) && (p.situacao === "ativo" || p.situacao === "convite-enviado")
    ? "sem-cargo"
    : p.situacao;

/** A frase inteira da situação, para onde há espaço. */
export const fraseDaSituacao = (p: Pessoa) => {
  const s = SITUACOES[situacaoDe(p)];
  return s.dica ?? s.nome;
};

/**
 * A situação do acesso. "Ativa" é o normal e sai em texto simples: a etiqueta
 * fica para o que pede atenção ou explica por que a pessoa não entra.
 */
export function SituacaoDaPessoa({ pessoa }: { pessoa: Pessoa }) {
  const qual = situacaoDe(pessoa);
  const { nome, dica, icone, tom } = SITUACOES[qual];
  if (qual === "ativo") return <span className="text-apoio">{nome}</span>;
  return (
    <span title={dica}>
      <Etiqueta tom={tom} icone={icone}>
        {nome}
      </Etiqueta>
    </span>
  );
}

const DO_TREINAMENTO = {
  vencido: { nome: "Vencido", icone: CircleAlert, tom: "critica" },
  breve: { nome: "A vencer", icone: Clock, tom: "atencao" },
  em_dia: { nome: "Em dia", icone: CircleCheck, tom: "ok" },
} as const;

/** Quem lê a tela ouve o que o traço quer dizer. */
export function Traco({ quer }: { quer: string }) {
  return (
    <span className="text-apoio">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{quer}</span>
    </span>
  );
}

/**
 * O pior certificado da pessoa. `null` quer dizer "quem pede não vê" (ou é um
 * convite), e não "sem treinamento": por isso o traço, e nunca uma frase que
 * afirme algo sobre a pessoa.
 */
export function TreinamentoDaPessoa({
  treinamento,
}: {
  treinamento: PessoaNaLista["treinamento"];
}) {
  if (!treinamento) return <Traco quer="sem informação de treinamento" />;
  if (!treinamento.situacao) {
    return <span className="text-apoio">Sem certificado</span>;
  }
  const { nome, icone, tom } = DO_TREINAMENTO[treinamento.situacao];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {nome}
    </Etiqueta>
  );
}

/** "2027-02-07" vira "07/02/2027". */
export const dataCurta = (data: string) => data.split("-").reverse().join("/");

type Cargo = Pessoa["cargos"][number];

/** O prédio leva a unidade na frente: dois prédios podem ter o mesmo nome. */
export const nomeDoLugar = ({ lugar }: Cargo) =>
  lugar.tipo === "empresa"
    ? "Empresa inteira"
    : `${lugar.unidadeNome ? `${lugar.unidadeNome} › ` : ""}${lugar.nome ?? ""}${lugar.arquivado ? " (arquivado)" : ""}`;

const semRepetir = (textos: string[]) => [...new Set(textos)];

/** "Auditor, Brigadista": os cargos que quem pede vê, sem repetir. */
export const cargosDe = (p: Pessoa) =>
  semRepetir(p.cargos.map((c) => c.nome)).join(", ");

/** Onde os cargos valem. Com a empresa inteira, os outros lugares sobram. */
export const lugaresDe = (p: Pessoa) =>
  p.cargos.some((c) => c.lugar.tipo === "empresa")
    ? "Empresa inteira"
    : semRepetir(p.cargos.map(nomeDoLugar)).join(", ");

/** O CPF só vem para o Master, e já mascarado. */
export const contatoDe = (p: Pessoa) => p.email ?? (p.cpf && `CPF ${p.cpf}`);
