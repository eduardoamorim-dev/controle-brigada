// As regras dos equipamentos, sem banco e sem servidor: a tela usa as mesmas
// para sugerir datas e conferir o que foi digitado (docs/design/equipamentos.md).

export const TIPOS = [
  "extintor",
  "hidrante",
  "iluminacao",
  "sinalizacao",
  "alarme",
  "rota",
] as const;
export type Tipo = (typeof TIPOS)[number];

export const DO_TIPO: Record<
  Tipo,
  {
    endereco: string;
    nome: string;
    prefixo: string;
    /** Como contar: "1 extintor", "12 extintores". */
    um: string;
    varios: string;
    /** Para concordar: "1 luminária adicionada". */
    feminino?: true;
  }
> = {
  extintor: {
    endereco: "extintores",
    nome: "Extintores",
    prefixo: "EXT",
    um: "extintor",
    varios: "extintores",
  },
  hidrante: {
    endereco: "hidrantes",
    nome: "Hidrantes e mangueiras",
    prefixo: "HID",
    um: "hidrante",
    varios: "hidrantes",
  },
  iluminacao: {
    endereco: "iluminacao",
    nome: "Iluminação de emergência",
    prefixo: "ILU",
    um: "luminária",
    varios: "luminárias",
    feminino: true,
  },
  sinalizacao: {
    endereco: "sinalizacao",
    nome: "Sinalização",
    prefixo: "SIN",
    um: "placa",
    varios: "placas",
    feminino: true,
  },
  alarme: {
    endereco: "alarme",
    nome: "Alarme e detecção",
    prefixo: "ALA",
    um: "aparelho de alarme",
    varios: "aparelhos de alarme",
  },
  rota: {
    endereco: "portas-e-rotas",
    nome: "Portas corta-fogo e rotas de fuga",
    prefixo: "ROT",
    um: "porta ou rota",
    varios: "portas e rotas",
    feminino: true,
  },
};

export const SITUACOES = ["em_uso", "manutencao", "retirado"] as const;
export type Situacao = (typeof SITUACOES)[number];

export const MOTIVOS_DE_RETIRADA = [
  "condenado",
  "substituido",
  "vendido",
  "perdido",
  "engano",
  "outro",
] as const;
export type MotivoDeRetirada = (typeof MOTIVOS_DE_RETIRADA)[number];

export const CADASTRO_POR_VEZ = 50;
export const SELECAO_POR_VEZ = 100;
export const EQUIPAMENTOS_POR_EMPRESA = 20_000;
export const DIAS_DE_AVISO = 30;
export const POR_PAGINA = 50;

/** As colunas pelas quais a lista aceita ordenar. Fora daqui, vale a padrão. */
export const COLUNAS_DE_ORDEM = [
  "codigo",
  "tipo",
  "predio",
  "prazo",
  "inspecao",
] as const;
export type ColunaDeOrdem = (typeof COLUNAS_DE_ORDEM)[number];
export type OrdemDaLista = { por: ColunaDeOrdem; sentido: "asc" | "desc" };

/** A ordem pedida, se for uma das aceitas. Vem do endereço: torta, é ignorada. */
export function lerOrdem(valor: unknown): OrdemDaLista | null {
  if (!valor || typeof valor !== "object") return null;
  const { por, sentido } = valor as Record<string, unknown>;
  const coluna = COLUNAS_DE_ORDEM.find((c) => c === por);
  if (!coluna) return null;
  return { por: coluna, sentido: sentido === "desc" ? "desc" : "asc" };
}

// ---------------------------------------------------------------- datas

/** Datas sem hora, sempre "AAAA-MM-DD": comparam como texto. */
export type Data = string;

const BRASILIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** O único "hoje" do sistema. */
export const hojeEmBrasilia = (agora = new Date()): Data =>
  BRASILIA.format(agora);

const emUtc = (data: Data) => Date.parse(`${data}T00:00:00Z`);
const deUtc = (ms: number): Data => new Date(ms).toISOString().slice(0, 10);

export function ehData(valor: string): boolean {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(valor)) return false;
  const ms = emUtc(valor);
  // O Date aceita 31/02 e anda para março: confere voltando.
  return !Number.isNaN(ms) && deUtc(ms) === valor;
}

export const diasEntre = (de: Data, ate: Data) =>
  Math.round((emUtc(ate) - emUtc(de)) / 86_400_000);

export const somarDias = (data: Data, dias: number) =>
  deUtc(emUtc(data) + dias * 86_400_000);

/** Se o dia não existe no mês de chegada, vale o último: 29/02 + 1 ano = 28/02. */
export function somarMeses(data: Data, meses: number): Data {
  const [ano, mes, dia] = data.split("-").map(Number);
  const alvo = mes - 1 + meses;
  const ultimo = new Date(Date.UTC(ano, alvo + 1, 0)).getUTCDate();
  return deUtc(Date.UTC(ano, alvo, Math.min(dia, ultimo)));
}

// ---------------------------------------------------------------- prazos

export const PRAZOS = [
  "recarga",
  "teste_hidrostatico",
  "inspecao_co2",
  "ensaio_mangueira",
  "bateria",
] as const;
export type Prazo = (typeof PRAZOS)[number];

export const DO_PRAZO: Record<
  Prazo,
  {
    nome: string;
    artigo: string;
    /** Para os recados: "depois da última recarga", "já há uma recarga". */
    oUltimo: string;
    um: string;
    /** Sugestão de vencimento. Null: a pessoa informa. */
    meses: number | null;
    /** O vencimento não pode passar disto. */
    maximoEmMeses?: number;
  }
> = {
  recarga: {
    nome: "Recarga",
    artigo: "A recarga",
    oUltimo: "da última recarga",
    um: "uma recarga",
    meses: 12,
  },
  teste_hidrostatico: {
    nome: "Teste hidrostático",
    artigo: "O teste hidrostático",
    oUltimo: "do último teste hidrostático",
    um: "um teste hidrostático",
    meses: 60,
    maximoEmMeses: 60,
  },
  inspecao_co2: {
    nome: "Inspeção técnica",
    artigo: "A inspeção técnica",
    oUltimo: "da última inspeção",
    um: "uma inspeção",
    meses: 6,
  },
  ensaio_mangueira: {
    nome: "Ensaio da mangueira",
    artigo: "O ensaio da mangueira",
    oUltimo: "do último ensaio",
    um: "um ensaio",
    meses: 12,
  },
  bateria: {
    nome: "Troca da bateria",
    artigo: "A troca da bateria",
    oUltimo: "da última troca",
    um: "uma troca de bateria",
    meses: null,
  },
};

/** Os prazos que este equipamento tem. Lista vazia: não tem etiqueta de prazo. */
export function prazosDe(
  tipo: Tipo,
  atributos: Record<string, unknown>,
): Prazo[] {
  switch (tipo) {
    case "extintor":
      return atributos.agente === "co2"
        ? ["recarga", "teste_hidrostatico", "inspecao_co2"]
        : ["recarga", "teste_hidrostatico"];
    case "hidrante":
      return Number(atributos.mangueiras) > 0 ? ["ensaio_mangueira"] : [];
    case "iluminacao":
      // PROVISÓRIO: o bloco e a placa iluminada têm bateria.
      return ["bateria"];
    case "alarme":
      return atributos.tipo === "central" ? ["bateria"] : [];
    default:
      return [];
  }
}

export function sugerirVencimento(prazo: Prazo, feitoEm: Data): Data | null {
  const { meses } = DO_PRAZO[prazo];
  return meses && ehData(feitoEm) ? somarMeses(feitoEm, meses) : null;
}

/** O serviço maior inclui o menor: o que marcar junto. */
export function marcarJunto(prazo: Prazo): Prazo[] {
  if (prazo === "teste_hidrostatico") return ["recarga", "inspecao_co2"];
  if (prazo === "recarga") return ["inspecao_co2"];
  return [];
}

export const SITUACOES_DE_PRAZO = [
  "vencido",
  "breve",
  "sem_data",
  "em_dia",
] as const;
export type SituacaoDePrazo = (typeof SITUACOES_DE_PRAZO)[number];

/** O último dia que ainda conta como "vence em 30 dias": ele entra. */
export const limiteDoAviso = (hoje: Data) => somarDias(hoje, DIAS_DE_AVISO);

export function situacaoDoPrazo(
  venceEm: Data | null,
  hoje: Data,
): SituacaoDePrazo {
  if (!venceEm) return "sem_data";
  if (venceEm < hoje) return "vencido";
  return venceEm <= limiteDoAviso(hoje) ? "breve" : "em_dia";
}

/**
 * Os grupos da lista, do mais urgente para o menos: cada equipamento entra em um
 * só, o do prazo mais grave. "Sem prazo" é quem não tem nenhum a vencer (e o
 * retirado, que não conta).
 */
export const GRUPOS_DE_PRAZO = [...SITUACOES_DE_PRAZO, "sem_prazo"] as const;
export type GrupoDePrazo = (typeof GRUPOS_DE_PRAZO)[number];

/** A mais grave, que é a que a lista mostra. Null: não há prazo. */
export function pior(situacoes: SituacaoDePrazo[]): SituacaoDePrazo | null {
  return SITUACOES_DE_PRAZO.find((s) => situacoes.includes(s)) ?? null;
}

/** Recusa do par de datas, com o campo; null se vale. */
export function conferirDatas(
  prazo: Prazo,
  { feitoEm, venceEm }: { feitoEm: Data | null; venceEm: Data | null },
  hoje: Data,
): { campo: "feitoEm" | "venceEm"; mensagem: string } | null {
  for (const [campo, data] of [
    ["feitoEm", feitoEm],
    ["venceEm", venceEm],
  ] as const) {
    if (data && !ehData(data)) return { campo, mensagem: "Data inválida." };
  }
  if (feitoEm && feitoEm > hoje) {
    return { campo: "feitoEm", mensagem: "Esta data ainda não chegou." };
  }
  if (!venceEm) return null;
  // Sem a data anterior, o mais tarde que ela pode ter sido é hoje: o limite
  // conta de hoje, senão 2099 passava como "em dia".
  const { maximoEmMeses } = DO_PRAZO[prazo];
  if (maximoEmMeses && venceEm > somarMeses(feitoEm ?? hoje, maximoEmMeses)) {
    return {
      campo: "venceEm",
      mensagem: "O teste hidrostático vale no máximo 5 anos.",
    };
  }
  if (feitoEm && venceEm <= feitoEm) {
    return {
      campo: "venceEm",
      mensagem: `O vencimento precisa ser depois ${DO_PRAZO[prazo].oUltimo}.`,
    };
  }
  return null;
}

/**
 * Avisos que não impedem de salvar, para a tela mostrar junto da recarga.
 * `cadastro`: é equipamento entrando, que pode ser novo.
 */
export function avisosDaRecarga({
  agente,
  feitoEm,
  venceEm,
  testeVenceEm,
  cadastro = false,
}: {
  agente?: string;
  feitoEm?: Data | null;
  venceEm?: Data | null;
  testeVenceEm?: Data | null;
  cadastro?: boolean;
}): string[] {
  const avisos: string[] = [];
  const doze = feitoEm && ehData(feitoEm) ? somarMeses(feitoEm, 12) : undefined;
  if (doze && venceEm && venceEm > doze) {
    avisos.push(
      "Passa de 12 meses. Use só se estiver na etiqueta ou na garantia.",
    );
  }
  if (agente === "co2" && venceEm && testeVenceEm && venceEm > testeVenceEm) {
    avisos.push(
      "A recarga passa da data do teste hidrostático. Confira na etiqueta.",
    );
  }
  if (cadastro && doze && venceEm === doze) {
    avisos.push(
      "Se for novo e a garantia do fabricante for maior que 12 meses, use o fim da garantia.",
    );
  }
  return avisos;
}

/** "Serviço registrado. A recarga vence em 23/12/2027." */
export function recadoDoServico(
  servicos: { prazo: string; venceEm: string }[],
): string {
  // PRAZOS está na ordem de importância: a recarga primeiro.
  const qual = PRAZOS.find((p) => servicos.some((s) => s.prazo === p));
  const venceEm = servicos.find((s) => s.prazo === qual)?.venceEm;
  if (!qual || !venceEm) return "Serviço registrado.";
  const data = venceEm.split("-").reverse().join("/");
  return `Serviço registrado. ${DO_PRAZO[qual].artigo} vence em ${data}.`;
}

/**
 * O recado repete o botão: no alarme é "aparelho", e em portas e rotas vale o
 * que a pessoa escolheu. `escolhido` é o campo "tipo" do formulário.
 */
function comoNoBotao(tipo: Tipo, escolhido?: string) {
  if (tipo === "alarme") return { um: "aparelho", varios: "aparelhos" };
  // Corredor, escada, rampa e o resto são rota.
  if (tipo === "rota" && escolhido) {
    const um = escolhido === "porta" ? "porta" : "rota";
    return { um, varios: `${um}s`, feminino: true };
  }
  return DO_TIPO[tipo];
}

/** "12 extintores adicionados." */
export function recadoDoCadastro(
  tipo: Tipo,
  quantidade: number,
  escolhido?: string,
): string {
  const { um, varios, feminino } = comoNoBotao(tipo, escolhido);
  const adicionado = feminino ? "adicionada" : "adicionado";
  return quantidade === 1
    ? `1 ${um} ${adicionado}.`
    : `${quantidade} ${varios} ${adicionado}s.`;
}

export function recadoDaImportacao(tipo: Tipo, quantidade: number): string {
  const { um, varios, feminino } = DO_TIPO[tipo];
  const importado = feminino ? "importada" : "importado";
  return quantidade === 1
    ? `1 ${um} ${importado}.`
    : `${quantidade} ${varios} ${importado}s.`;
}

// ---------------------------------------------------------------- códigos

/** Só ASCII, para o banco e o JavaScript concordarem sobre maiúsculas. */
const CODIGO = /^[A-Za-z0-9./-]{1,30}$/;

export const ehCodigo = (valor: string) => CODIGO.test(valor);

/** O que não se repete na empresa. */
export const chaveDoCodigo = (codigo: string) => codigo.toUpperCase();

/** Ordena 9 antes de 10: cada número vira um bloco de largura fixa. */
export const ordemDoCodigo = (codigo: string) =>
  chaveDoCodigo(codigo).replace(/\d+/g, (n) => n.padStart(30, "0"));

/**
 * "EXT-013", 3 → EXT-013, EXT-014, EXT-015. Null se não termina em número ou
 * se a faixa não cabe nos 30 caracteres.
 */
export function faixaDeCodigos(
  primeiro: string,
  quantidade: number,
): string[] | null {
  if (quantidade === 1) return [primeiro];
  const fim = primeiro.match(/\d{1,12}$/)?.[0];
  if (!fim) return null;
  const antes = primeiro.slice(0, -fim.length);
  const codigos = Array.from(
    { length: quantidade },
    (_, i) => antes + String(Number(fim) + i).padStart(fim.length, "0"),
  );
  return codigos.every(ehCodigo) ? codigos : null;
}
