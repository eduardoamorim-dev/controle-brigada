// A planilha de importação: as colunas de cada tipo, a conferência das linhas
// e o modelo para baixar. Sem servidor: a tela usa o modelo e os tetos.
import { montarCsv } from "@/modulos/auditoria/csv";
import {
  AGENTES,
  type Atributos,
  CATEGORIAS_DE_PLACA,
  ESQUEMAS,
  foraDeUso,
  LIGACOES,
  MONTAGENS,
  TEM,
  TIPOS_DE_ALARME,
  TIPOS_DE_HIDRANTE,
  TIPOS_DE_ILUMINACAO,
  TIPOS_DE_ROTA,
} from "./atributos";
import { ArquivoRecusado, decodificar, lerCsv } from "./csv";
import {
  chaveDoCodigo,
  conferirDatas,
  type Data,
  DO_PRAZO,
  DO_TIPO,
  ehCodigo,
  ehData,
  type Prazo,
  prazosDe,
  type Tipo,
} from "./regras";

// PROVISÓRIOS, até o dono confirmar.
export const LINHAS_POR_PLANILHA = 200;
export const BYTES_DA_PLANILHA = 1_000_000;
export const IMPORTADOS_POR_PESSOA_POR_DIA = 1_000;
/** Conferir diz quais códigos já existem na empresa: não pode ser sem fim. */
export const CONFERENCIAS_POR_PESSOA_POR_DIA = 60;
/** A tela não precisa de mais do que isto para a pessoa começar a corrigir. */
export const ERROS_MOSTRADOS = 200;

type Opcoes = Record<string, string>;
type Coluna = { titulo: string; exemplo: string } & (
  | { de: "codigo" | "referencia" | "observacao" }
  | { de: "atributo"; campo: string; opcoes?: Opcoes }
  | { de: "prazo"; prazo: Prazo; data: "feitoEm" | "venceEm" }
);

const dado = (
  campo: string,
  titulo: string,
  exemplo: string,
  opcoes?: Opcoes,
): Coluna => ({ de: "atributo", campo, titulo, exemplo, opcoes });

const CINCO = { "1": "1", "2": "2", "3": "3", "4": "4", "5": "5" };

// Os títulos são os rótulos do formulário de cadastro.
const DADOS: Record<Tipo, Coluna[]> = {
  extintor: [
    dado("agente", "Agente", "Pó ABC", AGENTES),
    dado("carga", "Carga (kg ou L)", "6"),
    dado("montagem", "Montagem", "Portátil", MONTAGENS),
    dado("capacidadeExtintora", "Capacidade extintora", "2-A:20-B:C"),
    dado("selo", "Selo", ""),
    dado("alturaDaAlca", "Altura da alça (m)", "1,6"),
    dado("distancia", "Distância até ele (m)", "10"),
    dado("empresaDeManutencao", "Empresa de manutenção", ""),
  ],
  hidrante: [
    dado("tipo", "Tipo", "Parede", TIPOS_DE_HIDRANTE),
    dado("mangueiras", "Quantas mangueiras?", "2"),
    dado("comprimento", "Comprimento da mangueira (m)", "15"),
    dado("diametro", "Diâmetro da mangueira (mm)", "40"),
    dado("tipoDaMangueira", "Tipo da mangueira", "2", CINCO),
    dado("esguicho", "Esguicho", "Tem", TEM),
    dado("chaveStorz", "Chave Storz", "Tem", TEM),
    dado("abrigo", "Abrigo", "Tem", TEM),
  ],
  iluminacao: [
    dado("tipo", "Tipo", "Bloco autônomo", TIPOS_DE_ILUMINACAO),
    dado("bateria", "Bateria", "6 V 4,5 Ah"),
    dado("autonomiaDoFabricante", "Autonomia do fabricante (minutos)", "120"),
    dado("autonomiaObservada", "Autonomia observada (minutos)", ""),
  ],
  sinalizacao: [
    dado("categoria", "Categoria", "Orientação", CATEGORIAS_DE_PLACA),
    dado("mensagem", "O que a placa mostra", "Saída"),
    dado("material", "Material", "PVC fotoluminescente"),
  ],
  alarme: [
    dado("tipo", "Tipo", "Acionador manual", TIPOS_DE_ALARME),
    dado("ligacao", "Ligação", "Convencional", LIGACOES),
    dado("endereco", "Endereço no sistema", ""),
  ],
  rota: [
    dado("tipo", "Tipo", "Porta corta-fogo", TIPOS_DE_ROTA),
    dado("largura", "Largura livre (m)", "0,9"),
    dado("classificacao", "Classificação da porta", "P-90"),
    dado("antipanico", "Barra antipânico", "Tem", TEM),
    dado("vedacao", "Vedação", "Tem", TEM),
  ],
};

/** Todos os prazos que o tipo pode ter; quais valem depende da linha. */
const PRAZOS_DO_TIPO: Record<Tipo, Prazo[]> = {
  extintor: ["recarga", "teste_hidrostatico", "inspecao_co2"],
  hidrante: ["ensaio_mangueira"],
  iluminacao: ["bateria"],
  sinalizacao: [],
  alarme: ["bateria"],
  rota: [],
};

// As datas do exemplo: passadas, para a linha do modelo passar na conferência.
const EXEMPLO_DE_DATAS: Partial<
  Record<Tipo, Partial<Record<Prazo, string[]>>>
> = {
  extintor: {
    recarga: ["10/01/2026", "10/01/2027"],
    teste_hidrostatico: ["10/01/2026", "10/01/2031"],
  },
  hidrante: { ensaio_mangueira: ["10/01/2026", "10/01/2027"] },
  iluminacao: { bateria: ["10/01/2026", "10/01/2028"] },
};

/** As colunas da planilha deste tipo, na ordem do modelo. */
export function colunasDe(tipo: Tipo): Coluna[] {
  return [
    { de: "codigo", titulo: "Código", exemplo: `${DO_TIPO[tipo].prefixo}-001` },
    { de: "referencia", titulo: "Referência", exemplo: "Ao lado da porta" },
    ...DADOS[tipo],
    ...PRAZOS_DO_TIPO[tipo].flatMap((prazo): Coluna[] => {
      const { nome } = DO_PRAZO[prazo];
      const [feito = "", vence = ""] = EXEMPLO_DE_DATAS[tipo]?.[prazo] ?? [];
      return [
        {
          de: "prazo",
          prazo,
          data: "feitoEm",
          titulo: `${nome}: data`,
          exemplo: feito,
        },
        {
          de: "prazo",
          prazo,
          data: "venceEm",
          titulo: `${nome}: vencimento`,
          exemplo: vence,
        },
      ];
    }),
    { de: "observacao", titulo: "Observação", exemplo: "" },
  ];
}

/**
 * O modelo para baixar: o cabeçalho e uma linha de exemplo, no formato que o
 * Excel em português abre direito (marca de acentos, ";" e CRLF).
 */
export function modeloDaPlanilha(tipo: Tipo): {
  nome: string;
  conteudo: string;
} {
  const colunas = colunasDe(tipo);
  return {
    nome: `modelo-${DO_TIPO[tipo].endereco}.csv`,
    conteudo: montarCsv([
      colunas.map((c) => c.titulo),
      colunas.map((c) => c.exemplo),
    ]),
  };
}

/**
 * Para comparar título e opção sem caixa, acento, unidade entre parênteses
 * nem pontuação: "Altura da alça (m)" e "altura da alca" são a mesma coluna, e
 * "CO2" é "CO₂".
 */
const chaveDe = (texto: string) =>
  // Nenhum título nem opção chega perto disto, e o texto vem de fora: uma
  // célula de 1 MB não pode custar o trabalho de normalizar.
  texto.length > MAIOR_NOME
    ? null
    : texto
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        // Sem "(" dentro: milhares de parênteses abertos fariam a busca
        // recomeçar a cada um.
        .replace(/\([^()]*\)/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
const MAIOR_NOME = 80;

/** O que veio escrito na planilha, para mostrar de volta sem estragar a tela. */
const citar = (texto: string) =>
  texto
    .replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .trim()
    .slice(0, 40);

export type ErroDaPlanilha = {
  /** A linha na planilha: o cabeçalho é a 1. */
  linha: number;
  /** O título da coluna, como no modelo. Null: é da linha inteira. */
  coluna: string | null;
  mensagem: string;
};

export type LinhaDaPlanilha = {
  linha: number;
  codigo: string;
  referencia: string | null;
  observacao: string | null;
  atributos: Atributos;
  prazos: { tipo: Prazo; feitoEm: Data | null; venceEm: Data | null }[];
};

export type Lida = {
  /** Quantas linhas de equipamento o arquivo tem, certas ou não. */
  total: number;
  /** Só as que passaram em tudo. */
  linhas: LinhaDaPlanilha[];
  erros: ErroDaPlanilha[];
  /** Todo código bem escrito, mesmo de linha com outro erro: para o banco dizer de uma vez quais já existem. */
  codigos: { linha: number; codigo: string }[];
};

const INVISIVEL = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const CONTROLE = /\p{Cc}/u;
/** O que a planilha executa. O "-" passa: código e número podem começar assim. */
const FORMULA = /^[=+@]/;

/** O que vale para qualquer célula, antes de saber de que coluna é. */
function recusaDaCelula(valor: string, variasLinhas: boolean): string | null {
  if (INVISIVEL.test(valor)) {
    return "Há um caractere invisível nesta célula. Apague e digite de novo.";
  }
  if (CONTROLE.test(variasLinhas ? valor.replace(/\r?\n/g, " ") : valor)) {
    return variasLinhas
      ? "Há um caractere que não vale."
      : "Esta célula não pode ter quebra de linha nem tabulação.";
  }
  // "＝" de largura inteira também vira fórmula em algumas planilhas.
  if (FORMULA.test(valor.normalize("NFKC").trimStart())) {
    return "Esta célula começa com =, + ou @, que a planilha lê como fórmula. Apague o sinal.";
  }
  return null;
}

function lerData(valor: string): Data | null | undefined {
  if (!valor) return null;
  const br = valor.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = br
    ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`
    : valor;
  return ehData(iso) ? iso : undefined;
}

/** O cabeçalho: em que posição do arquivo está cada coluna do tipo. */
function lerCabecalho(tipo: Tipo, celulas: string[]): (Coluna | null)[] {
  const colunas = colunasDe(tipo);
  const porChave = new Map(colunas.map((c) => [chaveDe(c.titulo), c]));
  const vistas = new Set<Coluna>();
  const posicoes = celulas.map((celula) => {
    // Coluna sem título: o Excel deixa algumas no fim. Só não pode ter dado.
    if (celula.trim() === "") return null;
    const coluna = porChave.get(chaveDe(celula) ?? "");
    if (!coluna) {
      throw new ArquivoRecusado(
        `A coluna "${citar(celula)}" não é da planilha de ${DO_TIPO[tipo].varios}. Baixe o modelo e use os títulos dele.`,
      );
    }
    if (vistas.has(coluna)) {
      throw new ArquivoRecusado(
        `A coluna "${coluna.titulo}" aparece duas vezes.`,
      );
    }
    vistas.add(coluna);
    return coluna;
  });
  // Sem a coluna, toda linha daria o mesmo erro: melhor dizer uma vez.
  const exigidos = new Set(
    ESQUEMAS[tipo].safeParse({}).error?.issues.map((i) => String(i.path[0])),
  );
  const falta = colunas.find(
    (c) =>
      !vistas.has(c) &&
      (c.de === "codigo" || (c.de === "atributo" && exigidos.has(c.campo))),
  );
  if (falta) {
    throw new ArquivoRecusado(
      `Falta a coluna "${falta.titulo}". Baixe o modelo e use os títulos dele.`,
    );
  }
  return posicoes;
}

/**
 * Lê o arquivo inteiro e confere tudo o que não depende do banco. Lança
 * `ArquivoRecusado` quando o problema é do arquivo, não de uma linha.
 */
export function lerPlanilha(tipo: Tipo, bytes: Uint8Array, hoje: Data): Lida {
  // Antes de decodificar: o tamanho é o freio do trabalho todo.
  if (bytes.length > BYTES_DA_PLANILHA) {
    throw new ArquivoRecusado(
      "O arquivo passa de 1 MB. Divida a planilha em arquivos menores.",
    );
  }
  const [cabecalho, ...registros] = lerCsv(
    decodificar(bytes),
    LINHAS_POR_PLANILHA + 1,
  );
  if (!cabecalho) throw new ArquivoRecusado("O arquivo está vazio.");
  const posicoes = lerCabecalho(tipo, cabecalho.celulas);
  if (registros.length === 0) {
    throw new ArquivoRecusado(
      "A planilha só tem o cabeçalho. Preencha uma linha por equipamento.",
    );
  }
  if (registros.length > LINHAS_POR_PLANILHA) {
    throw new ArquivoRecusado(
      `A planilha tem mais de ${LINHAS_POR_PLANILHA} linhas. Divida em arquivos menores.`,
    );
  }

  const erros: ErroDaPlanilha[] = [];
  const linhas: LinhaDaPlanilha[] = [];
  const ondeEsta = new Map<string, number>();
  const codigos: Lida["codigos"] = [];

  for (const { linha, celulas } of registros) {
    const antes = erros.length;
    // Um erro por célula: o primeiro já diz o que corrigir. E uma linha com
    // milhares de células a mais ganha um erro só.
    const acusadas = new Set<string | null>();
    const erro = (coluna: Coluna | null, mensagem: string) => {
      const titulo = coluna?.titulo ?? null;
      if (acusadas.has(titulo)) return;
      acusadas.add(titulo);
      erros.push({ linha, coluna: titulo, mensagem });
    };

    const valores = new Map<Coluna, string>();
    celulas.forEach((celula, i) => {
      const coluna = posicoes[i] ?? null;
      const valor = celula.trim();
      if (!coluna) {
        if (valor) erro(null, "Há uma célula preenchida em coluna sem título.");
        return;
      }
      const recusa = recusaDaCelula(valor, coluna.de === "observacao");
      if (recusa) erro(coluna, recusa);
      else valores.set(coluna, valor);
    });

    let codigo = "";
    let referencia: string | null = null;
    let observacao: string | null = null;
    const brutos: Record<string, string> = {};
    const datas = new Map<
      Prazo,
      { feitoEm: Data | null; venceEm: Data | null }
    >();
    const doPrazo = new Map<string, Coluna>();
    const doCampo = new Map<string, Coluna>();

    for (const coluna of posicoes) {
      if (!coluna) continue;
      const valor = valores.get(coluna) ?? "";
      switch (coluna.de) {
        case "codigo": {
          // Com erro na célula, a falta do código seria um segundo recado.
          if (!valores.has(coluna)) break;
          if (!valor) erro(coluna, "Informe um código.");
          else if (!ehCodigo(valor)) {
            erro(
              coluna,
              "Use até 30 letras sem acento, números, ponto, hífen ou barra.",
            );
          } else codigo = valor;
          break;
        }
        case "referencia":
        case "observacao": {
          const maximo = coluna.de === "referencia" ? 120 : 500;
          if (valor.length > maximo) {
            erro(coluna, `Use no máximo ${maximo} letras.`);
          } else if (coluna.de === "referencia") referencia = valor || null;
          else observacao = valor || null;
          break;
        }
        case "atributo": {
          doCampo.set(coluna.campo, coluna);
          if (!coluna.opcoes || !valor) {
            brutos[coluna.campo] = valor;
            break;
          }
          const procurada = chaveDe(valor);
          const achada =
            procurada === null
              ? undefined
              : Object.entries(coluna.opcoes).find(
                  ([chave, nome]) =>
                    chaveDe(chave) === procurada || chaveDe(nome) === procurada,
                );
          if (achada) brutos[coluna.campo] = achada[0];
          else {
            erro(
              coluna,
              `Use um destes: ${Object.values(coluna.opcoes).join(", ")}.`,
            );
          }
          break;
        }
        case "prazo": {
          doPrazo.set(`${coluna.prazo}.${coluna.data}`, coluna);
          const data = lerData(valor);
          if (data === undefined) {
            erro(coluna, "Use a data assim: 31/12/2026.");
            break;
          }
          const par = datas.get(coluna.prazo) ?? {
            feitoEm: null,
            venceEm: null,
          };
          par[coluna.data] = data;
          datas.set(coluna.prazo, par);
          break;
        }
      }
    }

    // As regras de cada campo são as do formulário; aqui saem todas as falhas.
    const lido = ESQUEMAS[tipo].safeParse(brutos);
    let atributos: Atributos = {};
    if (!lido.success) {
      for (const falha of lido.error.issues) {
        erro(doCampo.get(String(falha.path[0])) ?? null, falha.message);
      }
    } else {
      atributos = Object.fromEntries(
        Object.entries(lido.data).filter(([, v]) => v !== undefined),
      ) as Atributos;
      // O formulário esconde estes campos; a planilha não tem como: avisa em
      // vez de jogar fora calada.
      for (const campo of foraDeUso(tipo, atributos)) {
        if (brutos[campo]) {
          erro(
            doCampo.get(campo) ?? null,
            "Deixe vazio: não vale para este equipamento.",
          );
        }
        delete atributos[campo];
      }
    }

    const prazos: LinhaDaPlanilha["prazos"] = [];
    if (lido.success) {
      const valem = prazosDe(tipo, atributos);
      for (const [prazo, par] of datas) {
        if (valem.includes(prazo)) continue;
        for (const data of ["feitoEm", "venceEm"] as const) {
          if (par[data]) {
            erro(
              doPrazo.get(`${prazo}.${data}`) ?? null,
              "Deixe vazio: este equipamento não tem este prazo.",
            );
          }
        }
      }
      for (const prazo of valem) {
        const par = datas.get(prazo) ?? { feitoEm: null, venceEm: null };
        const falha = conferirDatas(prazo, par, hoje);
        if (falha) {
          erro(doPrazo.get(`${prazo}.${falha.campo}`) ?? null, falha.mensagem);
        }
        prazos.push({ tipo: prazo, ...par });
      }
    }

    if (codigo) {
      const chave = chaveDoCodigo(codigo);
      const outra = ondeEsta.get(chave);
      const doCodigo = posicoes.find((c) => c?.de === "codigo") ?? null;
      if (outra === undefined) {
        ondeEsta.set(chave, linha);
        codigos.push({ linha, codigo });
      } else {
        erro(doCodigo, `Este código já está na linha ${outra}.`);
        // Na primeira também: a pessoa não sabe qual das duas está errada.
        const jaDito = erros.some(
          (e) => e.linha === outra && e.coluna === (doCodigo?.titulo ?? null),
        );
        if (!jaDito) {
          erros.push({
            linha: outra,
            coluna: doCodigo?.titulo ?? null,
            mensagem: `Este código se repete na linha ${linha}.`,
          });
        }
      }
    }

    if (erros.length === antes) {
      linhas.push({ linha, codigo, referencia, observacao, atributos, prazos });
    }
  }

  erros.sort((a, b) => a.linha - b.linha);
  // Linha que ganhou erro depois (o código repetido mais abaixo) não vale.
  const comErro = new Set(erros.map((e) => e.linha));
  return {
    total: registros.length,
    linhas: linhas.filter((l) => !comErro.has(l.linha)),
    erros,
    codigos,
  };
}
