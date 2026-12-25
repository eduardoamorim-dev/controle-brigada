import "server-only";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { ACOES } from "@/modulos/auditoria/catalogo";
import { linhaCsv, MARCA_UTF8 } from "@/modulos/auditoria/csv";
import { mascararCpf } from "@/modulos/identidade/cpf";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { auditar } from "./comandos";
import { type Dono, emTransacao, RecusaDoComando } from "./dono";
import {
  ATRIBUTOS,
  CHAVES_DA_CONDICAO,
  CHAVES_DA_RESPOSTA,
  CHAVES_DO_ITEM,
  EXPORTADAS,
  type Formato,
  type Tabela,
} from "./exportacao-lista";
import { confirmou, entrarNaEmpresa, escolher } from "./suspensao";
import { paraOTerminal } from "./texto";

// Exporta os dados de uma empresa para uma pasta de CSVs. Comando do dono, sem
// argumento. Vale para empresa suspensa. O arquivo sai SEM cifra: quem roda
// compacta com 7-Zip e senha (README).

/** Quem pediu: escolha fechada, para a trilha. */
export const PEDIDOS = [
  "um Master da empresa",
  "autoridade (ordem ou ofício)",
  "outro",
] as const;

export const PEDIDO_INVALIDO =
  "Escolha um dos números da lista. Nada foi feito.";
export const PASTA_INVALIDA =
  "A pasta não existe (ou não é uma pasta). Nada foi feito.";
export const PASTA_EM_REPOSITORIO =
  "Essa pasta está dentro de um repositório git, e o repositório é público. Escolha outra. Nada foi feito.";
export const INTERROMPIDA = "Interrompido. Nada foi exportado.";

/** Linhas lidas do banco de cada vez. */
const BLOCO = 1_000;
/** O que o comando cria numa pasta, inclusive o que se compactou depois. */
const EXPORTACAO =
  /^exportacao-[0-9a-f-]{36}-\d{8}-\d{6}(\.incompleta|\.7z|\.zip)?$/;

// ---------------------------------------------------------------- a consulta

/**
 * A ÚNICA função que monta consulta de exportação, e ela sempre filtra pela
 * empresa ($1): na tabela e nos dois lados de cada junção. Não basta o
 * contexto: o dono de desenvolvimento é superusuário (regra nenhuma vale), e
 * mesmo o dono comum enxerga todas as empresas em `organizacao` e as linhas sem
 * empresa em `auditoria`.
 */
export function consultaDe(t: Tabela): string {
  const de = (c: string) => `t."${c}"`;
  const campos = t.colunas.map((c) => `${de(c)}::text as "${c}"`);
  const juncoes: string[] = [];
  for (const [coluna, nome] of Object.entries(t.autores ?? {})) {
    const m = `m_${nome}`;
    const u = `u_${nome}`;
    juncoes.push(
      `left join public.membro ${m} on ${m}.organizacao_id = $1 and ${m}.usuario_id = ${de(coluna)}`,
      `left join public."user" ${u} on ${u}.id = ${m}.usuario_id`,
    );
    campos.push(
      `${m}.id::text as "${nome}_membro_id"`,
      // Autor que não é desta empresa: sem id e sem nome, como na tela.
      `case when ${de(coluna)} is null then null else coalesce(${m}.nome, ${u}.name, 'saiu ou suporte') end as "${nome}_nome"`,
    );
  }
  for (const c of Object.keys(t.dentro ?? {})) {
    campos.push(`${de(c)}::text as "${c}"`);
  }
  if (t.tabela === "membro") {
    juncoes.push(`left join public."user" u on u.id = t.usuario_id`);
    campos.push(
      `coalesce(t.nome, u.name) as "nome"`,
      `case when u.tipo_conta = 'cpf' or u.email like '%@interno.invalid' then null else u.email end as "email"`,
      `u.tipo_conta as "tipo_conta"`,
      // Sai daqui inteiro e é mascarado antes de ir para o arquivo.
      `case when u.tipo_conta = 'cpf' then u.username end as "cpf"`,
    );
  }
  if (t.tabela === "auditoria") {
    campos.push(
      // Pode ser o id de uma CONTA, que aqui é um uuid como qualquer item:
      // pelo formato não se distingue. Sai em branco se for de alguma conta.
      // A consulta só pergunta se existe; nada de `user` sai dela.
      `case when t.alvo_tipo is distinct from 'usuario' and not exists (select 1 from public."user" x where x.id = t.alvo_id) then t.alvo_id end as "alvo_id"`,
    );
  }
  const filtro = t.tabela === "organizacao" ? "t.id" : "t.organizacao_id";
  return `select ${campos.join(", ")} from public."${t.tabela}" t ${juncoes.join(" ")} where ${filtro} = $1 order by ${t.ordem.map(de).join(", ")}`;
}

/** Os nomes das colunas do arquivo, na ordem. */
export function cabecalhoDe(t: Tabela): string[] {
  return [
    ...t.colunas,
    ...Object.values(t.autores ?? {}).flatMap((n) => [
      `${n}_membro_id`,
      `${n}_nome`,
    ]),
    ...Object.keys(t.dentro ?? {}),
    ...(t.tabela === "membro" ? ["nome", "email", "tipo_conta", "cpf"] : []),
    ...(t.tabela === "auditoria" ? ["alvo_id", "acao_nome"] : []),
  ];
}

// --------------------------------------------------------- dentro dos JSON

const objeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const simples = (v: unknown) =>
  ["string", "number", "boolean"].includes(typeof v);
const textos = (v: unknown) =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string") : null;

/** Só as chaves da lista, e cada uma só com o formato esperado. */
function escolhidas(
  v: unknown,
  chaves: readonly string[],
  valor: (chave: string, v: unknown) => unknown,
) {
  if (!objeto(v)) return null;
  return Object.fromEntries(
    chaves
      .filter((c) => Object.hasOwn(v, c))
      .map((c) => [c, valor(c, v[c])])
      .filter(([, x]) => x !== null && x !== undefined),
  );
}

const soSimples = (_: string, v: unknown) => (simples(v) ? v : null);

export function filtrarJson(formato: Formato, valor: unknown): unknown {
  switch (formato) {
    case "atributos":
      return escolhidas(valor, ATRIBUTOS, soSimples);
    case "textos":
      return textos(valor);
    case "respostas":
      return Array.isArray(valor)
        ? valor.map((r) =>
            escolhidas(r, CHAVES_DA_RESPOSTA, (c, v) =>
              c === "fotoIds" ? textos(v) : soSimples(c, v),
            ),
          )
        : null;
    case "itens":
      return Array.isArray(valor)
        ? valor.map((i) =>
            escolhidas(i, CHAVES_DO_ITEM, (c, v) => {
              if (c !== "vale") return soSimples(c, v);
              return Array.isArray(v)
                ? v.map((condicao) =>
                    escolhidas(condicao, CHAVES_DA_CONDICAO, (k, x) =>
                      k === "campo" ? soSimples(k, x) : textos(x),
                    ),
                  )
                : null;
            }),
          )
        : null;
  }
}

/** A linha do banco, pronta para o arquivo, na ordem do cabeçalho. */
function celulas(
  t: Tabela,
  cabecalho: string[],
  linha: Record<string, string | null>,
): string[] {
  return cabecalho.map((c) => {
    const formato = t.dentro?.[c];
    const bruto = linha[c];
    if (formato) {
      if (bruto === null || bruto === undefined) return "";
      const filtrado = filtrarJson(formato, JSON.parse(bruto));
      return filtrado === null ? "" : JSON.stringify(filtrado);
    }
    if (t.tabela === "membro" && c === "cpf") {
      return bruto ? mascararCpf(bruto) : "";
    }
    if (t.tabela === "auditoria") {
      const acao = linha.acao ?? "";
      if (c === "acao_nome") {
        return Object.hasOwn(ACOES, acao)
          ? ACOES[acao as keyof typeof ACOES].filtro
          : "";
      }
      if (c === "autor_nome" && !bruto) return "sistema ou suporte";
    }
    return bruto ?? "";
  });
}

// ----------------------------------------------------------------- o disco

class Interrompida extends Error {}

/** Cria o arquivo (nunca por cima de outro), só para o dono, e conta o hash. */
async function arquivoNovo(pasta: string, nome: string) {
  const mao = await open(path.join(pasta, nome), "wx", 0o600);
  const hash = createHash("sha256");
  return {
    async escrever(texto: string) {
      hash.update(texto, "utf8");
      await mao.writeFile(texto, "utf8");
    },
    fechar: () => mao.close(),
    sha256: () => hash.digest("hex"),
  };
}

/** A pasta real (atalho e junção resolvidos), fora de qualquer repositório. */
export async function pastaDeDestino(
  digitada: string,
): Promise<{ pasta: string } | { recusa: string }> {
  let pasta: string;
  try {
    if (!digitada.trim()) return { recusa: PASTA_INVALIDA };
    pasta = await realpath(path.resolve(digitada.trim()));
    if (!(await stat(pasta)).isDirectory()) return { recusa: PASTA_INVALIDA };
  } catch {
    return { recusa: PASTA_INVALIDA };
  }
  // `.git` pode ser pasta ou arquivo (cópia de trabalho).
  for (let p = pasta; ; p = path.dirname(p)) {
    if (existsSync(path.join(p, ".git"))) {
      return { recusa: PASTA_EM_REPOSITORIO };
    }
    if (path.dirname(p) === p) return { pasta };
  }
}

/** Lembra do que ficou de outras vezes. O comando não apaga nada disso. */
async function avisarDeAntigas(terminal: Terminal, pasta: string) {
  const antigas = (await readdir(pasta)).filter((n) => EXPORTACAO.test(n));
  if (antigas.length === 0) return;
  terminal.dizer(
    "Atenção: há exportações anteriores nesta pasta. Apague as que já foram entregues (as .incompleta não servem para nada):",
  );
  for (const nome of antigas) terminal.dizer(`  ${path.join(pasta, nome)}`);
}

// --------------------------------------------------------------- a leitura

/**
 * Lê tudo numa transação só, sem poder gravar, para os arquivos serem um
 * retrato de um mesmo instante. Devolve quantas linhas cada um tem e o hash.
 */
async function gravarArquivos(
  dono: Dono,
  id: string,
  pasta: string,
  parar: () => boolean,
) {
  const arquivos: { nome: string; linhas: number; sha256: string }[] = [];
  let tabela = "";
  await dono.query("begin isolation level repeatable read read only");
  try {
    await dono.query("set local timezone = 'UTC'");
    await dono.query("set local datestyle = 'ISO, YMD'");
    await entrarNaEmpresa(dono, id);
    // `membro` e `convite` têm regras que olham para estes dois: vazios.
    await dono.query(
      "select set_config('app.usuario_id', '', true), set_config('app.convite', '', true)",
    );
    for (const t of EXPORTADAS) {
      tabela = t.tabela;
      const cabecalho = cabecalhoDe(t);
      const nome = `${t.tabela}.csv`;
      const arquivo = await arquivoNovo(pasta, nome);
      let linhas = 0;
      try {
        await arquivo.escrever(MARCA_UTF8 + linhaCsv(cabecalho));
        await dono.query(
          `declare exportacao no scroll cursor for ${consultaDe(t)}`,
          [id],
        );
        for (;;) {
          if (parar()) throw new Interrompida();
          const { rows } = await dono.query<Record<string, string | null>>(
            `fetch ${BLOCO} from exportacao`,
          );
          if (rows.length === 0) break;
          linhas += rows.length;
          await arquivo.escrever(
            rows.map((r) => linhaCsv(celulas(t, cabecalho, r))).join(""),
          );
        }
        await dono.query("close exportacao");
      } finally {
        await arquivo.fechar();
      }
      arquivos.push({ nome, linhas, sha256: arquivo.sha256() });
    }
    await dono.query("commit");
    return arquivos;
  } catch (erro) {
    await dono.query("rollback").catch(() => {});
    if (erro instanceof Interrompida) throw erro;
    // Só a tabela e o código: a mensagem de um erro pode trazer dado.
    const codigo = (erro as { code?: unknown })?.code;
    // RecusaDoComando é o que o terminal do dono mostra por inteiro.
    throw new RecusaDoComando(
      `Falhou na tabela ${tabela || "(início)"}${comCodigo(codigo)}. Nada foi exportado.`,
    );
  }
}

/** O código do banco ou do disco, se tiver cara de código. */
const comCodigo = (codigo: unknown) =>
  typeof codigo === "string" && /^[0-9A-Z_]{3,30}$/.test(codigo)
    ? ` (${codigo})`
    : "";

function leiame(
  empresa: { id: string; nome: string },
  quando: string,
  arquivos: { nome: string; linhas: number; sha256: string }[],
) {
  return [
    "Dados de uma empresa no Controle de Brigada",
    "",
    `Empresa: ${paraOTerminal(empresa.nome, 120)}`,
    `Id: ${empresa.id}`,
    `Gerado em: ${quando} (UTC)`,
    "",
    "Um arquivo por tabela. Separador ';', texto em UTF-8. Datas e horas em UTC.",
    "Uma célula que começaria com =, +, - ou @ ganha um apóstrofo na frente, para a planilha não a executar como fórmula. Vale também para número negativo.",
    "O Excel mostra no máximo 32.767 letras por célula: o arquivo está inteiro, a tela dele não.",
    "Algumas colunas trazem listas e campos em JSON.",
    "CPF sai mascarado. As fotos não vêm: foto.csv lista o que existe.",
    "Textos escritos pelas pessoas (observações, atas, avisos) podem citar terceiros.",
    "",
    "Arquivos (linhas, SHA-256):",
    ...arquivos.map((a) => `${a.nome}  ${a.linhas}  ${a.sha256}`),
    "",
  ].join("\r\n");
}

// --------------------------------------------------------------- o comando

async function mostrarMasters(terminal: Terminal, dono: Dono, id: string) {
  const masters = await emTransacao(dono, async () => {
    await entrarNaEmpresa(dono, id);
    const { rows } = await dono.query<{ nome: string; email: string }>(
      `select distinct coalesce(m.nome, u.name) as nome, u.email
         from public.atribuicao_cargo a
         join public.cargo c
           on c.organizacao_id = $1 and c.id = a.cargo_id and c.master
         join public.membro m
           on m.organizacao_id = $1 and m.id = a.membro_id
          and m.situacao = 'ativo'
         join public."user" u on u.id = m.usuario_id and u.tipo_conta = 'email'
        where a.organizacao_id = $1
        order by 1, 2`,
      [id],
    );
    return rows;
  });
  terminal.dizer(
    masters.length
      ? "Masters ativos (confirme que o pedido veio de um deles):"
      : "Nenhum Master ativo com e-mail.",
  );
  for (const m of masters) {
    terminal.dizer(
      `  ${paraOTerminal(m.nome, 80)} <${paraOTerminal(m.email, 120)}>`,
    );
  }
}

const carimbo = (d: Date) =>
  d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export async function exportarEmpresa(
  terminal: Terminal,
  dono: Dono,
  /** Verdadeiro quando quem roda mandou parar (Ctrl+C). */
  parar: () => boolean = () => false,
  /** Trocado só no teste, para o apagar falhar. */
  remover: typeof rm = rm,
): Promise<boolean> {
  const empresa = await escolher(terminal, dono);
  if (!empresa) return false;
  await mostrarMasters(terminal, dono, empresa.id);
  terminal.dizer(PEDIDOS.map((p, i) => `${i + 1}) ${p}`).join("  "));
  const escolha = (await terminal.perguntar("Quem pediu (número): ")).trim();
  const pedido = /^[1-9]$/.test(escolha)
    ? PEDIDOS[Number(escolha) - 1]
    : undefined;
  if (!pedido) {
    terminal.dizer(PEDIDO_INVALIDO);
    return false;
  }
  const destino = await pastaDeDestino(
    await terminal.perguntar(
      "Pasta onde gravar (do seu usuário, em disco cifrado, fora de nuvem sincronizada): ",
    ),
  );
  if ("recusa" in destino) {
    terminal.dizer(destino.recusa);
    return false;
  }
  await avisarDeAntigas(terminal, destino.pasta);
  if (!(await confirmou(terminal, empresa.nome))) return false;

  const agora = new Date();
  const final = path.join(
    destino.pasta,
    `exportacao-${empresa.id}-${carimbo(agora)}`,
  );
  const parcial = `${final}.incompleta`;
  // No Windows o modo não vale: por isso a pasta do próprio usuário.
  await mkdir(parcial, { mode: 0o700 });

  /** Falso: ficou no disco, e nenhuma frase depois pode dizer que saiu. */
  const apagar = async () => {
    try {
      await remover(parcial, { recursive: true, force: true });
      return true;
    } catch {
      terminal.dizer(`Não consegui apagar. Apague à mão: ${parcial}`);
      return false;
    }
  };
  const conferirParada = () => {
    if (parar()) throw new Interrompida();
  };

  // Daqui em diante um erro não diz se o rastro ficou: o banco pode ter
  // confirmado e a resposta ter se perdido.
  let confirmando = false;
  try {
    const arquivos = await gravarArquivos(dono, empresa.id, parcial, parar);
    const guia = await arquivoNovo(parcial, "LEIAME.txt");
    try {
      await guia.escrever(leiame(empresa, agora.toISOString(), arquivos));
    } finally {
      await guia.fechar();
    }
    const linhas = arquivos.reduce((n, a) => n + a.linhas, 0);
    conferirParada();
    // O rastro vem ANTES do nome final: pasta com nome final sempre tem trilha.
    await emTransacao(dono, async () => {
      await entrarNaEmpresa(dono, empresa.id);
      // A linha da empresa: sem autor, sem IP e sem quem pediu.
      await dono.query(
        `insert into public.auditoria
           (organizacao_id, acao, alvo_tipo, alvo_id)
         values ($1, 'empresa.dados_exportados', 'organizacao', $2)`,
        [empresa.id, empresa.id],
      );
      await entrarNaEmpresa(dono, "");
      await auditar(dono, {
        acao: "plataforma.dados_exportados",
        atorUsuarioId: null,
        alvoTipo: "organizacao",
        alvoId: empresa.id,
        // Em `motivo`, que é o que `auditoria:plataforma` mostra.
        dados: {
          motivo: `pedido por ${pedido}; ${linhas} linhas em ${arquivos.length} arquivos; LEIAME sha256 ${guia.sha256()}`,
          quantas: linhas,
        },
      });
      // Último passo da transação: o que falhar agora é o `commit`.
      confirmando = true;
    });
    try {
      await rename(parcial, final);
    } catch {
      terminal.dizer(
        `Exportado e registrado, mas não consegui tirar o ".incompleta" do nome. A pasta é: ${parcial}`,
      );
      return false;
    }
    terminal.dizer(`${linhas} linhas em ${arquivos.length} arquivos.`);
    terminal.dizer(`Pasta: ${final}`);
    terminal.dizer(
      "Agora compacte com 7-Zip (7z, AES-256, cifrando os nomes), com a senha digitada na pergunta do programa, e APAGUE a pasta aberta. Ver o README.",
    );
    return true;
  } catch (erro) {
    const apagou = await apagar();
    const sobra = `A pasta com os dados CONTINUA no disco: apague ${parcial}.`;
    if (erro instanceof Interrompida) {
      terminal.dizer(apagou ? INTERROMPIDA : `Interrompido. ${sobra}`);
      return false;
    }
    if (erro instanceof RecusaDoComando) {
      if (apagou) throw erro;
      // A frase da leitura termina em "Nada foi exportado".
      throw new RecusaDoComando(
        `${erro.message.replace(" Nada foi exportado.", "")} ${sobra}`,
      );
    }
    // Disco cheio, sem permissão, trilha recusada: só o código.
    const codigo = comCodigo((erro as { code?: unknown })?.code);
    if (confirmando) {
      throw new RecusaDoComando(
        `Falhou ao confirmar o registro${codigo}. ${apagou ? "A pasta foi apagada e nada foi entregue" : sobra.replace(/\.$/, "")}, mas o registro da exportação pode ter sido gravado: confira com pnpm auditoria:plataforma.`,
      );
    }
    throw new RecusaDoComando(
      `Falhou${codigo}. ${apagou ? "Nada foi exportado." : sobra}`,
    );
  }
}
