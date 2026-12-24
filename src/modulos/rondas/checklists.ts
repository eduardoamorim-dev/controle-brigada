// Os seis checklists de partida e a pergunta "este item vale para este
// equipamento?", a mesma na tela e no servidor. O conteúdo é o da seção 3 de
// docs/design/rondas.md e precisa ser conferido por um responsável técnico.
import {
  AGENTES,
  type Atributos,
  MONTAGENS,
  TIPOS_DE_ALARME,
  TIPOS_DE_HIDRANTE,
  TIPOS_DE_ILUMINACAO,
  TIPOS_DE_ROTA,
} from "@/modulos/equipamentos/atributos";
import type { Prazo, Tipo } from "@/modulos/equipamentos/regras";

/**
 * Uma condição sobre um campo do equipamento. É dado, não código, porque a
 * empresa edita o checklist e ele fica gravado em versões.
 */
export type Condicao = { campo: string; em?: string[]; fora?: string[] };

export type Item = {
  /** Não muda entre versões: é por ele que se sabe que o problema é o mesmo. */
  id: string;
  pergunta: string;
  comoVerificar: string;
  problema: string;
  critico: boolean;
  /** Vazio: todos. Com várias, todas precisam valer. */
  vale: Condicao[];
  /** Pergunta de prazo: a tela acrescenta a data do cadastro. */
  prazo?: Prazo;
};

/**
 * Campo desconhecido (vazio ou "não sei") faz a pergunta: perguntar a mais é
 * melhor que deixar de conferir. PROVISÓRIO.
 */
function vale(condicao: Condicao, atributos: Atributos): boolean {
  const bruto = atributos[condicao.campo];
  if (bruto === undefined || bruto === "nao_sei") return true;
  // Quantidade de mangueiras: só importa ter ou não ter.
  const valor =
    condicao.campo === "mangueiras"
      ? Number(bruto) > 0
        ? "tem"
        : "nao_tem"
      : String(bruto);
  if (condicao.em) return condicao.em.includes(valor);
  return !condicao.fora?.includes(valor);
}

export const itensQueValem = (itens: Item[], atributos: Atributos) =>
  itens.filter((i) => i.vale.every((c) => vale(c, atributos)));

/** Os campos que o "vale para" de cada tipo pode usar, com os valores. */
export const VALE_PARA: Record<Tipo, Record<string, string[]>> = {
  extintor: {
    agente: Object.keys(AGENTES),
    montagem: Object.keys(MONTAGENS),
  },
  hidrante: {
    tipo: Object.keys(TIPOS_DE_HIDRANTE),
    mangueiras: ["tem", "nao_tem"],
    abrigo: ["tem", "nao_tem"],
  },
  iluminacao: { tipo: Object.keys(TIPOS_DE_ILUMINACAO) },
  sinalizacao: {},
  alarme: { tipo: Object.keys(TIPOS_DE_ALARME) },
  rota: {
    tipo: Object.keys(TIPOS_DE_ROTA),
    antipanico: ["tem", "nao_tem"],
  },
};

/** Todas as combinações possíveis de um tipo, para conferir ao publicar. */
function variantes(tipo: Tipo): Atributos[] {
  return Object.entries(VALE_PARA[tipo]).reduce<Atributos[]>(
    (antes, [campo, valores]) =>
      antes.flatMap((a) =>
        valores.map((v) => ({
          ...a,
          [campo]:
            campo === "mangueiras" ? (v === "tem" ? 1 : 0) : (v as string),
        })),
      ),
    [{}],
  );
}

export const ITENS_POR_CHECKLIST = 30;

/** O que impede publicar, ou null. */
export function problemaDoChecklist(tipo: Tipo, itens: Item[]): string | null {
  if (itens.length < 1 || itens.length > ITENS_POR_CHECKLIST) {
    return `O checklist precisa ter de 1 a ${ITENS_POR_CHECKLIST} perguntas.`;
  }
  const vistas = new Set<string>();
  for (const i of itens) {
    const pergunta = i.pergunta.trim().toLocaleLowerCase("pt-BR");
    if (vistas.has(pergunta)) return "Já existe esta pergunta no checklist.";
    vistas.add(pergunta);
  }
  const sem = variantes(tipo).find((v) => itensQueValem(itens, v).length === 0);
  if (!sem) return null;
  return `Nenhuma pergunta vale para: ${Object.values(sem).join(", ")}.`;
}

type Curto = [
  id: string,
  pergunta: string,
  comoVerificar: string,
  problema: string,
  critico: 0 | 1,
  vale?: Condicao[],
  prazo?: Prazo,
];

const de = (lista: Curto[]): Item[] =>
  lista.map(
    ([id, pergunta, comoVerificar, problema, critico, vale = [], prazo]) => ({
      id,
      pergunta,
      comoVerificar,
      problema,
      critico: critico === 1,
      vale,
      ...(prazo && { prazo }),
    }),
  );

const COM_MANGUEIRA = [{ campo: "mangueiras", em: ["tem"] }];
const PORTA = { campo: "tipo", em: ["porta"] };

export const MODELOS: Record<Tipo, Item[]> = {
  extintor: de([
    [
      "ext-acesso",
      "Está no lugar, à vista e sem nada na frente?",
      "Dá para pegar sem mover nada nem abrir cadeado.",
      "Acesso ao extintor bloqueado",
      1,
    ],
    [
      "ext-placa",
      "A placa do extintor está no lugar e legível?",
      "Procure a placa na parede, acima dele.",
      "Placa do extintor ausente ou ilegível",
      0,
    ],
    [
      "ext-lacre",
      "O lacre está inteiro?",
      "Olhe o lacre da trava. Não puxe.",
      "Lacre rompido",
      1,
    ],
    [
      "ext-ponteiro",
      "O ponteiro está na faixa verde?",
      "Olhe o marcador de pressão, perto da alça.",
      "Ponteiro fora da faixa verde",
      1,
      [{ campo: "agente", fora: ["co2"] }],
    ],
    [
      "ext-recarga",
      "A recarga está dentro do prazo?",
      "Compare a etiqueta com a data do cadastro.",
      "Recarga vencida",
      1,
      [],
      "recarga",
    ],
    [
      "ext-teste",
      "O teste hidrostático está dentro do prazo?",
      "A data fica gravada no cilindro ou na etiqueta.",
      "Teste hidrostático vencido",
      1,
      [],
      "teste_hidrostatico",
    ],
    [
      "ext-cilindro",
      "O cilindro está sem ferrugem, amassado ou furo?",
      "Olhe a volta toda, inclusive embaixo.",
      "Cilindro danificado",
      1,
    ],
    [
      "ext-mangueira",
      "A mangueira e a saída estão inteiras e sem entupimento?",
      "Procure rachadura e dobra. Olhe dentro do bico. Não aperte o gatilho.",
      "Mangueira ou saída danificada",
      1,
    ],
    [
      "ext-quadro",
      "O quadro de instruções está legível?",
      "É o rótulo com o modo de usar.",
      "Quadro de instruções ilegível",
      0,
    ],
    [
      "ext-rodas",
      "As rodas e o suporte funcionam?",
      "Empurre um pouco e veja se anda livre.",
      "Rodas ou suporte com defeito",
      1,
      [{ campo: "montagem", em: ["rodas"] }],
    ],
  ]),
  hidrante: de([
    [
      "hid-acesso",
      "Está livre, à vista e sem nada na frente?",
      "Dá para chegar e abrir sem mover nada.",
      "Acesso ao hidrante bloqueado",
      1,
    ],
    [
      "hid-sinal",
      "A sinalização está no lugar e legível?",
      "Procure a placa ou a pintura.",
      "Sinalização do hidrante ausente ou ilegível",
      0,
    ],
    [
      "hid-abrigo",
      "O abrigo abre fácil e está limpo?",
      "Abra e feche a porta.",
      "Abrigo com defeito",
      0,
      [{ campo: "abrigo", em: ["tem"] }],
    ],
    [
      "hid-mangueiras",
      "As mangueiras estão no lugar, secas e sem furo ou mofo?",
      "Olhe sem desenrolar tudo.",
      "Mangueira ausente ou danificada",
      1,
      COM_MANGUEIRA,
    ],
    [
      "hid-ensaio",
      "O ensaio da mangueira está dentro do prazo?",
      "Compare a etiqueta com a data do cadastro.",
      "Ensaio da mangueira vencido",
      1,
      COM_MANGUEIRA,
      "ensaio_mangueira",
    ],
    [
      "hid-esguicho",
      "O esguicho e a chave de mangueira estão no lugar?",
      "Procure os dois dentro do abrigo.",
      "Esguicho ou chave faltando",
      1,
      COM_MANGUEIRA,
    ],
    [
      "hid-registro",
      "O registro está inteiro e sem vazamento?",
      "Olhe o volante e o chão embaixo. Não abra a água.",
      "Registro com vazamento ou defeito",
      1,
    ],
    [
      "hid-recalque",
      "A tampa abre e a tomada está limpa?",
      "É a caixa na calçada, usada pelos bombeiros.",
      "Recalque obstruído",
      1,
      [{ campo: "tipo", em: ["recalque"] }],
    ],
  ]),
  iluminacao: de([
    [
      "ilu-acende",
      "Acende quando você aperta o botão de teste?",
      "Segure o botão por alguns segundos. Sem botão, marque não se aplica.",
      "Luz de emergência não acende",
      1,
    ],
    [
      "ilu-presa",
      "Está presa, inteira e limpa?",
      "Olhe o suporte e a tampa.",
      "Luz de emergência solta ou danificada",
      0,
    ],
    [
      "ilu-energia",
      "Está ligada na tomada ou na rede?",
      "A luz de carga costuma ficar acesa.",
      "Luz de emergência sem energia",
      1,
    ],
    [
      "ilu-coberta",
      "Nada tapa a luz?",
      "Veja caixas, cortinas e placas.",
      "Luz de emergência encoberta",
      1,
    ],
    [
      "ilu-placa",
      "A indicação de saída está legível?",
      "Leia de longe, do meio do corredor.",
      "Placa de saída ilegível",
      1,
      [{ campo: "tipo", em: ["placa"] }],
    ],
  ]),
  sinalizacao: de([
    [
      "sin-presa",
      "A placa está no lugar e bem presa?",
      "Compare com o local do cadastro.",
      "Placa ausente ou solta",
      1,
    ],
    [
      "sin-visivel",
      "Dá para ver de longe, sem nada na frente?",
      "Olhe do ponto de onde a pessoa viria.",
      "Placa encoberta",
      1,
    ],
    [
      "sin-legivel",
      "Está legível, sem desbotar nem rasgar?",
      "Leia a placa inteira.",
      "Placa ilegível",
      0,
    ],
    [
      "sin-certa",
      "Ela ainda está certa para este lugar?",
      "A seta aponta para uma saída que existe?",
      "Placa com informação errada",
      1,
    ],
  ]),
  alarme: de([
    [
      "ala-central",
      "A central está ligada e sem aviso de falha?",
      "Leia o painel. Não silencie nem reinicie.",
      "Central com falha",
      1,
      [{ campo: "tipo", em: ["central"] }],
    ],
    [
      "ala-bateria",
      "A bateria está dentro do prazo?",
      "Compare a etiqueta com a data do cadastro.",
      "Bateria da central vencida",
      1,
      [{ campo: "tipo", em: ["central"] }],
      "bateria",
    ],
    [
      "ala-acesso",
      "Está livre, à vista e sem nada na frente?",
      "Dá para chegar sem mover nada.",
      "Acesso ao acionador ou à central bloqueado",
      1,
      [{ campo: "tipo", em: ["central", "acionador"] }],
    ],
    [
      "ala-inteiro",
      "Está inteiro e bem preso?",
      "Olhe a tampa, o vidro e os fios.",
      "Item de alarme danificado",
      1,
    ],
    [
      "ala-limpo",
      "Está limpo e sem nada cobrindo?",
      "Procure tinta, poeira, fita ou capa.",
      "Detector coberto ou sujo",
      1,
      [{ campo: "tipo", em: ["fumaca", "temperatura", "chama"] }],
    ],
  ]),
  rota: de([
    [
      "rot-fecha",
      "A porta fecha sozinha e encaixa?",
      "Abra até o fim e solte.",
      "Porta corta-fogo não fecha",
      1,
      [PORTA],
    ],
    [
      "rot-calco",
      "Está sem calço, cadeado ou trava?",
      "Procure calço no chão e corrente.",
      "Porta corta-fogo travada",
      1,
      [PORTA],
    ],
    [
      "rot-barra",
      "A barra antipânico abre com um empurrão?",
      "Empurre com uma mão.",
      "Barra antipânico com defeito",
      1,
      [PORTA, { campo: "antipanico", em: ["tem"] }],
    ],
    [
      "rot-folha",
      "A folha, as dobradiças e a vedação estão inteiras?",
      "Olhe as bordas e a borracha.",
      "Porta corta-fogo danificada",
      1,
      [PORTA],
    ],
    [
      "rot-caminho",
      "O caminho está livre em toda a largura?",
      "Procure caixas, móveis e lixo.",
      "Rota de fuga obstruída",
      1,
      [{ campo: "tipo", fora: ["porta"] }],
    ],
    [
      "rot-piso",
      "O piso e o corrimão estão firmes?",
      "Ande pelo trecho e segure o corrimão.",
      "Piso ou corrimão com defeito",
      1,
      [{ campo: "tipo", em: ["corredor", "escada", "rampa"] }],
    ],
    [
      "rot-saida",
      "A saída abre por dentro, sem chave?",
      "Abra você mesmo.",
      "Saída trancada",
      1,
      [{ campo: "tipo", em: ["saida"] }],
    ],
    [
      "rot-encontro",
      "O ponto de encontro está livre e sinalizado?",
      "Veja se há carros ou material no lugar.",
      "Ponto de encontro ocupado ou sem placa",
      0,
      [{ campo: "tipo", em: ["ponto_de_encontro"] }],
    ],
  ]),
};
