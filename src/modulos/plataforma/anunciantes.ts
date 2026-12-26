import "server-only";
import {
  CATEGORIAS,
  ehMunicipio,
  lerAreas,
  lerCategorias,
  lerCnpj,
  lerData,
  lerSite,
  lerTelefone,
  MAXIMO_DE_AREAS,
  TAMANHOS,
} from "@/modulos/anuncios/regras";
import { temCpf } from "@/modulos/comum/tem-cpf";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { auditar, emailServe } from "./comandos";
import { type Dono, emTransacao } from "./dono";
import { paraOTerminal } from "./texto";

// O cadastro de anunciantes. Não há tela: rodam no servidor, com a conexão do
// dono do banco. O anunciante não tem conta.
//
// Nome do contato, telefone e e-mail de pedidos são dado de PESSOA: não entram
// em argumento, log nem auditoria, nem em pedaço; só aparecem a quem pede para
// ver, e o pedido fica registrado. Tudo se confere aqui antes de gravar, para
// o banco não recusar uma linha (a recusa dele vai para o log com a linha
// inteira dentro).

export const CNPJ_INVALIDO = "Esse CNPJ não confere. Nada foi gravado.";
export const TEM_CPF =
  "Há o que parece um CPF nesse texto: tire o número. Nada foi gravado.";
export const NADA_GRAVADO = "Não confirmado. Nada foi gravado.";
export const NADA_MUDOU = "Nada mudou. Nada foi gravado.";
export const MUDOU_NO_MEIO =
  "O cadastro mudou enquanto você respondia. Nada foi gravado: rode de novo.";
export const NAO_ENCONTRADO = "Anunciante não encontrado.";
export const EMAIL_INVALIDO = "Esse e-mail não serve. Nada foi gravado.";
export const EMAILS_DIFERENTES =
  "Os dois e-mails não conferem. Nada foi gravado.";
export const DATA_INVALIDA =
  "Data inválida: use dia/mês/ano, até hoje. Nada foi gravado.";
export const NAO_CONFERIDO = "código não conferido";

const invalido = (o_que: string) => `${o_que} não serve. Nada foi gravado.`;

type Anunciante = {
  id: string;
  nome: string;
  razao_social: string;
  cnpj: string;
  site: string | null;
  contato_nome: string | null;
  telefone: string | null;
  email_de_pedidos: string | null;
  aceite_em: string | null;
  ativo: boolean;
  versao: number;
  categorias: string[];
  areas: string[];
};

/** As colunas, escritas uma a uma, com as categorias e as áreas juntas. */
const SELECIONAR = `select a.id, a.nome, a.razao_social, a.cnpj, a.site,
    a.contato_nome, a.telefone, a.email_de_pedidos, a.aceite_em::text as aceite_em,
    a.ativo, a.versao,
    array(select c.categoria from public.anunciante_categoria c
           where c.anunciante_id = a.id order by c.categoria) as categorias,
    array(select r.codigo from public.anunciante_area r
           where r.anunciante_id = a.id order by r.codigo) as areas
  from public.anunciante a`;

// ------------------------------------------------------------- perguntas
// Cada uma devolve o valor conferido, ou null depois de dizer por quê.

async function perguntar(terminal: Terminal, pergunta: string) {
  return (await terminal.perguntar(pergunta)).trim();
}

/** Nome sem CPF e que o terminal mostraria como foi digitado. */
async function texto(
  terminal: Terminal,
  pergunta: string,
  o_que: string,
  [minimo, maximo]: readonly [number, number],
): Promise<string | null> {
  const digitado = await perguntar(terminal, pergunta);
  if (temCpf(digitado)) {
    terminal.dizer(TEM_CPF);
    return null;
  }
  // Conta como o banco (caracteres), e não como o JavaScript (unidades).
  const letras = [...digitado].length;
  if (
    letras < minimo ||
    letras > maximo ||
    paraOTerminal(digitado, maximo * 2) !== digitado
  ) {
    terminal.dizer(invalido(`${o_que} (de ${minimo} a ${maximo} letras)`));
    return null;
  }
  return digitado;
}

const nomeDeExibicao = (t: Terminal) =>
  texto(t, "Nome de exibição: ", "O nome de exibição", TAMANHOS.nome);
const razaoSocial = (t: Terminal) =>
  texto(t, "Razão social: ", "A razão social", TAMANHOS.razaoSocial);
const nomeDoContato = (t: Terminal) =>
  texto(t, "Nome do contato: ", "O nome do contato", TAMANHOS.contatoNome);

/** Vazio é "sem site" ({ site: null }). */
async function site(terminal: Terminal) {
  const digitado = await perguntar(terminal, "Site (https://, ou vazio): ");
  if (!digitado) return { site: null };
  const lido = temCpf(digitado) ? null : lerSite(digitado);
  if (lido && paraOTerminal(lido, TAMANHOS.site) === lido)
    return { site: lido };
  terminal.dizer(
    invalido(
      "O site (só https:// com um domínio público, sem porta, usuário nem senha, até 200 letras)",
    ),
  );
  return null;
}

/** Vazio é "sem telefone" ({ telefone: null }). */
async function telefone(terminal: Terminal) {
  const digitado = await perguntar(terminal, "Telefone com DDD (ou vazio): ");
  if (!digitado) return { telefone: null };
  const lido = lerTelefone(digitado);
  if (lido) return { telefone: lido };
  terminal.dizer(invalido("O telefone (de 10 a 13 dígitos)"));
  return null;
}

async function categorias(terminal: Terminal) {
  terminal.dizer(
    CATEGORIAS.map(([, nome], i) => `${i + 1}) ${nome}`).join("\n"),
  );
  const lidas = lerCategorias(
    await perguntar(terminal, "Categorias (números, separados por vírgula): "),
  );
  if (!lidas) terminal.dizer(invalido("A lista de categorias"));
  return lidas;
}

async function areas(terminal: Terminal) {
  const lidas = lerAreas(
    await perguntar(
      terminal,
      "Áreas atendidas (UF, ou código de 7 dígitos do município no IBGE, por vírgula): ",
    ),
  );
  if (!lidas) {
    terminal.dizer(invalido(`A lista de áreas (no máximo ${MAXIMO_DE_AREAS})`));
  }
  return lidas;
}

/**
 * O e-mail para onde vão os dados das empresas: duas vezes, e com a data do
 * aceite, que é DAQUELE endereço.
 */
async function emailComAceite(terminal: Terminal) {
  const digitar = async (pergunta: string) =>
    (await perguntar(terminal, pergunta)).toLowerCase();
  const email = await digitar("E-mail para os pedidos: ");
  // Conta caracteres, como o banco: o `length` daria 2 a um emoji.
  if ([...email].length < TAMANHOS.emailDePedidos[0] || !emailServe(email)) {
    terminal.dizer(EMAIL_INVALIDO);
    return null;
  }
  if ((await digitar("Repita o e-mail: ")) !== email) {
    terminal.dizer(EMAILS_DIFERENTES);
    return null;
  }
  const aceite = lerData(
    await perguntar(
      terminal,
      "Data em que aceitaram receber pedidos nesse endereço (dd/mm/aaaa): ",
    ),
  );
  if (!aceite) {
    terminal.dizer(DATA_INVALIDA);
    return null;
  }
  return { email, aceite };
}

/** Grava quem digita o nome de exibição mostrado. */
async function confirmou(terminal: Terminal, nome: string) {
  const digitado = await perguntar(
    terminal,
    "Para confirmar, digite o nome de exibição: ",
  );
  if (digitado && digitado === paraOTerminal(nome, 120).trim()) return true;
  terminal.dizer(NADA_GRAVADO);
  return false;
}

// --------------------------------------------------------------- mostrar

const comAviso = (codigo: string) =>
  ehMunicipio(codigo) ? `${codigo} (${NAO_CONFERIDO})` : codigo;

const nomeDaCategoria = (chave: string) =>
  CATEGORIAS.find(([c]) => c === chave)?.[1] ?? paraOTerminal(chave);

const situacao = (ativo: boolean) => (ativo ? "ativo" : "inativo");
const preenchido = (v: string | null) => (v ? "preenchido" : "vazio");

/** Tudo, menos o dado de pessoa: dele só se diz se há. */
function mostrar(terminal: Terminal, a: Anunciante) {
  for (const linha of [
    `Id: ${a.id}`,
    `Nome de exibição: ${paraOTerminal(a.nome)}`,
    `Razão social: ${paraOTerminal(a.razao_social, 200)}`,
    `CNPJ: ${paraOTerminal(a.cnpj)}`,
    `Situação: ${situacao(a.ativo)}`,
    `Categorias: ${a.categorias.map(nomeDaCategoria).join("; ")}`,
    `Áreas: ${a.areas.map((c) => comAviso(paraOTerminal(c))).join(", ")}`,
    `Site: ${a.site ? paraOTerminal(a.site, 200) : "vazio"}`,
    `Nome do contato: ${preenchido(a.contato_nome)}`,
    `Telefone: ${preenchido(a.telefone)}`,
    `E-mail de pedidos: ${preenchido(a.email_de_pedidos)}`,
    `Aceite em: ${a.aceite_em ? paraOTerminal(a.aceite_em) : "vazio"}`,
  ]) {
    terminal.dizer(linha);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function escolher(
  terminal: Terminal,
  dono: Dono,
): Promise<Anunciante | null> {
  const id = (
    await perguntar(
      terminal,
      "Id do anunciante (veja em pnpm anunciantes:listar): ",
    )
  ).toLowerCase();
  const [achado] = UUID.test(id)
    ? (await dono.query<Anunciante>(`${SELECIONAR} where a.id = $1`, [id])).rows
    : [];
  if (!achado) {
    terminal.dizer(NAO_ENCONTRADO);
    return null;
  }
  mostrar(terminal, achado);
  return achado;
}

// --------------------------------------------------------------- gravar

class NaoGravou extends Error {}

type Acao =
  | "plataforma.anunciante_cadastrado"
  | "plataforma.anunciante_alterado"
  | "plataforma.anunciante_desativado"
  | "plataforma.anunciante_reativado"
  | "plataforma.anunciante_contato_visto";

/**
 * A linha da trilha. `motivo` é montado AQUI, só com nomes de campos e códigos
 * de categoria e de área: nunca valor de contato, nem texto digitado.
 */
const registrar = (dono: Dono, id: string, acao: Acao, motivo = "") =>
  auditar(dono, {
    acao,
    atorUsuarioId: null,
    alvoTipo: "anunciante",
    alvoId: id,
    dados: motivo ? { motivo } : {},
  });

/**
 * Muda a linha que foi mostrada, e só ela: se mudou desde então, nada se
 * grava. `colunas` é escrito neste arquivo; o que se digitou vai nos valores.
 */
async function alterar(
  dono: Dono,
  a: Anunciante,
  colunas: Record<string, unknown>,
) {
  const nomes = Object.keys(colunas);
  const { rowCount } = await dono.query(
    `update public.anunciante
        set ${[...nomes.map((n, i) => `${n} = $${i + 3}`), "versao = versao + 1"].join(", ")}
      where id = $1 and versao = $2`,
    [a.id, a.versao, ...Object.values(colunas)],
  );
  if (rowCount !== 1) throw new NaoGravou();
}

/** Uma transação; "mudou no meio" vira frase, o resto sobe (só o código). */
async function gravar(
  terminal: Terminal,
  dono: Dono,
  fazer: () => Promise<void>,
): Promise<boolean> {
  try {
    await emTransacao(dono, fazer);
    return true;
  } catch (erro) {
    if (!(erro instanceof NaoGravou)) throw erro;
    terminal.dizer(MUDOU_NO_MEIO);
    return false;
  }
}

const LISTAS = {
  categorias: ["anunciante_categoria", "categoria"],
  areas: ["anunciante_area", "codigo"],
} as const;

async function trocarLista(
  dono: Dono,
  id: string,
  qual: keyof typeof LISTAS,
  valores: string[],
) {
  const [tabela, coluna] = LISTAS[qual];
  await dono.query(`delete from public.${tabela} where anunciante_id = $1`, [
    id,
  ]);
  await dono.query(
    `insert into public.${tabela} (anunciante_id, ${coluna})
     select $1, v from unnest($2::text[]) as v`,
    [id, valores],
  );
}

/** "+a +b -c", ou vazio se as duas listas são iguais. */
function diferenca(antes: string[], depois: string[]) {
  return [
    ...depois.filter((v) => !antes.includes(v)).map((v) => `+${v}`),
    ...antes.filter((v) => !depois.includes(v)).map((v) => `-${v}`),
  ].join(" ");
}

// ------------------------------------------------------------- cadastrar

async function jaExiste(terminal: Terminal, dono: Dono, cnpj: string) {
  const {
    rows: [outro],
  } = await dono.query<{ id: string; ativo: boolean }>(
    "select id, ativo from public.anunciante where cnpj = $1",
    [cnpj],
  );
  if (outro) {
    terminal.dizer(
      `Já existe anunciante com esse CNPJ: ${outro.id} (${situacao(outro.ativo)}). Nada foi gravado.`,
    );
  }
  return Boolean(outro);
}

export async function cadastrarAnunciante(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const cnpj = lerCnpj(await perguntar(terminal, "CNPJ: "));
  if (!cnpj) {
    terminal.dizer(CNPJ_INVALIDO);
    return false;
  }
  if (await jaExiste(terminal, dono, cnpj)) return false;
  const nome = await nomeDeExibicao(terminal);
  if (nome === null) return false;
  const razao = await razaoSocial(terminal);
  if (razao === null) return false;
  const pagina = await site(terminal);
  if (!pagina) return false;
  const escolhidas = await categorias(terminal);
  if (!escolhidas) return false;
  const atendidas = await areas(terminal);
  if (!atendidas) return false;
  const contato = await nomeDoContato(terminal);
  if (contato === null) return false;
  const numero = await telefone(terminal);
  if (!numero) return false;
  const pedidos = await emailComAceite(terminal);
  if (!pedidos) return false;

  terminal.dizer(`Nome de exibição: ${paraOTerminal(nome)}`);
  terminal.dizer(`CNPJ: ${cnpj}`);
  terminal.dizer(`Categorias: ${escolhidas.map(nomeDaCategoria).join("; ")}`);
  terminal.dizer(`Áreas: ${atendidas.map(comAviso).join(", ")}`);
  if (!(await confirmou(terminal, nome))) return false;

  let id: string | undefined;
  await emTransacao(dono, async () => {
    // CNPJ cadastrado enquanto se respondia: zero linhas, sem erro do banco.
    const { rows } = await dono.query<{ id: string }>(
      `insert into public.anunciante
         (nome, razao_social, cnpj, site, contato_nome, telefone,
          email_de_pedidos, aceite_em)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (cnpj) do nothing
       returning id`,
      [
        nome,
        razao,
        cnpj,
        pagina.site,
        contato,
        numero.telefone,
        pedidos.email,
        pedidos.aceite,
      ],
    );
    id = rows[0]?.id;
    if (!id) return;
    await trocarLista(dono, id, "categorias", escolhidas);
    await trocarLista(dono, id, "areas", atendidas);
    await registrar(
      dono,
      id,
      "plataforma.anunciante_cadastrado",
      `categorias: ${escolhidas.join(", ")}; áreas: ${atendidas.join(", ")}`,
    );
  });
  if (!id) {
    await jaExiste(terminal, dono, cnpj);
    return false;
  }
  terminal.dizer(`Anunciante cadastrado: ${id}`);
  return true;
}

// ---------------------------------------------------------------- listar

/** Sem dado de pessoa nem de empresa cliente: por isso não grava trilha. */
export async function listarAnunciantes(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const { rows } = await dono.query<
    Pick<Anunciante, "id" | "nome" | "ativo" | "categorias" | "areas">
  >(
    `select a.id, a.nome, a.ativo,
       array(select c.categoria from public.anunciante_categoria c
              where c.anunciante_id = a.id order by c.categoria) as categorias,
       array(select r.codigo from public.anunciante_area r
              where r.anunciante_id = a.id order by r.codigo) as areas
     from public.anunciante a
     order by a.nome, a.id`,
  );
  if (rows.length === 0) terminal.dizer("Nenhum anunciante cadastrado.");
  for (const a of rows) {
    terminal.dizer(
      `${a.id}  ${paraOTerminal(a.nome, 80)}  [${situacao(a.ativo)}]  ${a.categorias.map((c) => paraOTerminal(c)).join(",")}  ${paraOTerminal(a.areas.join(","), 200)}`,
    );
  }
  return true;
}

// ---------------------------------------------------------------- editar

export const MENU =
  "1) nome de exibição  2) razão social  3) site  4) categorias  5) áreas  6) nome do contato  7) telefone  8) e-mail de pedidos  9) apagar o contato  0) sair";

type Mudanca = {
  colunas?: Record<string, unknown>;
  lista?: [keyof typeof LISTAS, string[]];
  /** Só nomes de campos e códigos. */
  motivo: string;
};

/** Null: recusado (já dito) ou nada a mudar. */
async function mudancaDe(
  terminal: Terminal,
  a: Anunciante,
  opcao: string,
): Promise<Mudanca | "igual" | null> {
  const campo = (
    coluna: string,
    antes: string | null,
    depois: string | null,
    motivo: string,
  ) =>
    antes === depois
      ? ("igual" as const)
      : { colunas: { [coluna]: depois }, motivo };
  if (opcao === "1") {
    const v = await nomeDeExibicao(terminal);
    return v === null ? null : campo("nome", a.nome, v, "nome de exibição");
  }
  if (opcao === "2") {
    const v = await razaoSocial(terminal);
    return v === null
      ? null
      : campo("razao_social", a.razao_social, v, "razão social");
  }
  if (opcao === "3") {
    const v = await site(terminal);
    return v && campo("site", a.site, v.site, "site");
  }
  if (opcao === "4") {
    const v = await categorias(terminal);
    if (!v) return null;
    const mudou = diferenca(a.categorias, v);
    return mudou
      ? { lista: ["categorias", v], motivo: `categorias ${mudou}` }
      : "igual";
  }
  if (opcao === "5") {
    const v = await areas(terminal);
    if (!v) return null;
    const mudou = diferenca(a.areas, v);
    if (!mudou) return "igual";
    terminal.dizer(`Áreas: ${v.map(comAviso).join(", ")}`);
    return { lista: ["areas", v], motivo: `áreas ${mudou}` };
  }
  if (opcao === "6") {
    const v = await nomeDoContato(terminal);
    return v === null
      ? null
      : campo("contato_nome", a.contato_nome, v, "nome do contato");
  }
  if (opcao === "7") {
    const v = await telefone(terminal);
    return v && campo("telefone", a.telefone, v.telefone, "telefone");
  }
  // Trocar o endereço pede o aceite dele, mesmo que a data seja a mesma.
  const v = await emailComAceite(terminal);
  if (!v) return null;
  if (v.email === a.email_de_pedidos && v.aceite === a.aceite_em) {
    return "igual";
  }
  return {
    colunas: { email_de_pedidos: v.email, aceite_em: v.aceite },
    // O e-mail sempre primeiro: a leitura da trilha corta texto longo.
    motivo:
      v.email === a.email_de_pedidos ? "data do aceite" : "e-mail de pedidos",
  };
}

/**
 * Apaga o contato a pedido da pessoa: e-mail de pedidos (com o aceite dele),
 * nome e telefone. Sem e-mail não se recebe pedido: o ativo é desativado.
 */
async function apagarContato(
  terminal: Terminal,
  dono: Dono,
  a: Anunciante,
): Promise<boolean> {
  const tem = [
    a.email_de_pedidos && "e-mail de pedidos apagado",
    a.contato_nome && "nome do contato apagado",
    a.telefone && "telefone apagado",
  ].filter(Boolean);
  if (tem.length === 0) {
    terminal.dizer(NADA_MUDOU);
    return false;
  }
  if (a.ativo) {
    terminal.dizer(
      "Sem e-mail de pedidos o anunciante não fica ativo: ele será DESATIVADO.",
    );
  }
  if (!(await confirmou(terminal, a.nome))) return false;
  const feito = await gravar(terminal, dono, async () => {
    await alterar(dono, a, {
      email_de_pedidos: null,
      aceite_em: null,
      contato_nome: null,
      telefone: null,
      ativo: false,
    });
    await registrar(
      dono,
      a.id,
      "plataforma.anunciante_alterado",
      tem.join("; "),
    );
    if (a.ativo) {
      await registrar(dono, a.id, "plataforma.anunciante_desativado");
    }
  });
  if (feito) terminal.dizer("Contato apagado.");
  return feito;
}

export async function editarAnunciante(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const a = await escolher(terminal, dono);
  if (!a) return false;
  const ver = await perguntar(
    terminal,
    "Mostrar o contato? Fica registrado. (s/N): ",
  );
  if (ver.toLowerCase() === "s") {
    // O registro vem ANTES: sem ele, nada aparece.
    await emTransacao(dono, () =>
      registrar(dono, a.id, "plataforma.anunciante_contato_visto"),
    );
    terminal.dizer(`Nome do contato: ${paraOTerminal(a.contato_nome)}`);
    terminal.dizer(`Telefone: ${paraOTerminal(a.telefone)}`);
    terminal.dizer(
      `E-mail de pedidos: ${paraOTerminal(a.email_de_pedidos, 254)}`,
    );
  }
  terminal.dizer(MENU);
  const opcao = await perguntar(terminal, "O que mudar (número): ");
  if (opcao === "0" || opcao === "") return true;
  if (opcao === "9") return apagarContato(terminal, dono, a);
  if (!/^[1-8]$/.test(opcao)) {
    terminal.dizer(invalido("Essa opção"));
    return false;
  }
  const mudanca = await mudancaDe(terminal, a, opcao);
  if (mudanca === null) return false;
  if (mudanca === "igual") {
    terminal.dizer(NADA_MUDOU);
    return false;
  }
  if (!(await confirmou(terminal, a.nome))) return false;
  const feito = await gravar(terminal, dono, async () => {
    await alterar(dono, a, mudanca.colunas ?? {});
    if (mudanca.lista) await trocarLista(dono, a.id, ...mudanca.lista);
    await registrar(
      dono,
      a.id,
      "plataforma.anunciante_alterado",
      mudanca.motivo,
    );
  });
  if (feito) terminal.dizer("Gravado.");
  return feito;
}

// ------------------------------------------------- desativar e reativar

export async function desativarAnunciante(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const a = await escolher(terminal, dono);
  if (!a) return false;
  if (!a.ativo) {
    terminal.dizer("Já está inativo. Nada foi feito.");
    return false;
  }
  if (!(await confirmou(terminal, a.nome))) return false;
  const feito = await gravar(terminal, dono, async () => {
    await alterar(dono, a, { ativo: false });
    await registrar(dono, a.id, "plataforma.anunciante_desativado");
  });
  if (feito) terminal.dizer("Desativado. O cadastro continua guardado.");
  return feito;
}

export async function reativarAnunciante(
  terminal: Terminal,
  dono: Dono,
): Promise<boolean> {
  const a = await escolher(terminal, dono);
  if (!a) return false;
  if (a.ativo) {
    terminal.dizer("Já está ativo. Nada foi feito.");
    return false;
  }
  const falta = !a.email_de_pedidos || !a.aceite_em;
  const pedidos = falta ? await emailComAceite(terminal) : null;
  if (falta && !pedidos) return false;
  if (!(await confirmou(terminal, a.nome))) return false;
  const feito = await gravar(terminal, dono, async () => {
    await alterar(dono, a, {
      ...(pedidos && {
        email_de_pedidos: pedidos.email,
        aceite_em: pedidos.aceite,
      }),
      ativo: true,
    });
    await registrar(
      dono,
      a.id,
      "plataforma.anunciante_reativado",
      pedidos ? "e-mail de pedidos" : "",
    );
  });
  if (feito) terminal.dizer("Reativado.");
  return feito;
}
