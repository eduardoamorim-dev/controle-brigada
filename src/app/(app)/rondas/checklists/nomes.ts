import {
  AGENTES,
  MONTAGENS,
  TEM,
  TIPOS_DE_ALARME,
  TIPOS_DE_HIDRANTE,
  TIPOS_DE_ILUMINACAO,
  TIPOS_DE_ROTA,
} from "@/modulos/equipamentos/atributos";
import { TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import { type Item, VALE_PARA } from "@/modulos/rondas/checklists";
import { enderecoDe } from "../../equipamentos/tipos";

export const apelidoDe = (tipo: Tipo) =>
  enderecoDe(tipo).split("/").pop() ?? tipo;
export const tipoDoApelido = (apelido: string) =>
  TIPOS.find((t) => apelidoDe(t) === apelido);

export const NOME_DO_CAMPO: Record<string, string> = {
  agente: "Agente",
  montagem: "Montagem",
  tipo: "Tipo",
  mangueiras: "Mangueiras",
  abrigo: "Abrigo",
  antipanico: "Barra antipânico",
};

const VALORES: Record<Tipo, Record<string, Record<string, string>>> = {
  extintor: { agente: AGENTES, montagem: MONTAGENS },
  hidrante: { tipo: TIPOS_DE_HIDRANTE, mangueiras: TEM, abrigo: TEM },
  iluminacao: { tipo: TIPOS_DE_ILUMINACAO },
  sinalizacao: {},
  alarme: { tipo: TIPOS_DE_ALARME },
  rota: { tipo: TIPOS_DE_ROTA, antipanico: TEM },
};

export const nomeDoValor = (tipo: Tipo, campo: string, valor: string) =>
  VALORES[tipo][campo]?.[valor] ?? valor;

/** Os valores de um campo em que a pergunta é feita. */
export function marcadosDe(item: Item, tipo: Tipo, campo: string): string[] {
  const todos = VALE_PARA[tipo][campo];
  const condicao = item.vale.find((c) => c.campo === campo);
  if (!condicao) return todos;
  return condicao.em ?? todos.filter((v) => !condicao.fora?.includes(v));
}

/** "Todos", ou "Agente: CO₂, Pó ABC · Montagem: Sobre rodas". */
export function valeParaNaTela(item: Item, tipo: Tipo) {
  if (item.vale.length === 0) return "Todos";
  return item.vale
    .map((c) => {
      const nomes = (c.em ?? c.fora ?? []).map((v) =>
        nomeDoValor(tipo, c.campo, v),
      );
      return `${NOME_DO_CAMPO[c.campo] ?? c.campo}${c.fora ? " (menos)" : ""}: ${nomes.join(", ")}`;
    })
    .join(" · ");
}

export type Mudanca = { id: string; texto: string };

/** O que o rascunho muda em relação à versão em vigor. */
export function mudancas(antes: Item[], depois: Item[]) {
  const velhos = new Map(antes.map((i) => [i.id, i]));
  const novos = new Set(depois.map((i) => i.id));
  const lista: Mudanca[] = [];
  const criticosQueSaem: string[] = [];
  for (const i of depois) {
    const velho = velhos.get(i.id);
    if (!velho) lista.push({ id: i.id, texto: `Entra: ${i.pergunta}` });
    else if (chave(velho) !== chave(i)) {
      lista.push({ id: i.id, texto: `Muda: ${i.pergunta}` });
      if (velho.critico && !i.critico) criticosQueSaem.push(velho.pergunta);
    }
  }
  for (const i of antes) {
    if (novos.has(i.id)) continue;
    lista.push({ id: i.id, texto: `Sai: ${i.pergunta}` });
    if (i.critico) criticosQueSaem.push(i.pergunta);
  }
  const ordem = (itens: Item[], outros: Set<string>) =>
    itens.filter((i) => outros.has(i.id)).map((i) => i.id);
  if (
    ordem(antes, novos).join() !== ordem(depois, new Set(velhos.keys())).join()
  ) {
    lista.push({ id: "ordem", texto: "A ordem das perguntas muda" });
  }
  return { lista, criticosQueSaem };
}

/** O banco não guarda a ordem das chaves: compara campo a campo. */
const chave = (i: Item) =>
  JSON.stringify([
    i.pergunta,
    i.comoVerificar,
    i.problema,
    i.critico,
    i.vale.map((c) => [c.campo, c.em, c.fora]),
  ]);
