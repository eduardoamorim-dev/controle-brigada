"use server";

import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { comContexto, db, type Transacao } from "@/db/cliente";
import { env } from "@/env";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import {
  destinoDepoisDeEntrar,
  esquecerVolta,
} from "@/modulos/etiquetas/destino";
import { enviarDepois } from "@/modulos/notificacoes/enviar";
import * as convites from "@/modulos/organizacoes/convites";
import { vinculosDe } from "@/modulos/organizacoes/equipe";
import { RegraDeNegocio, SO_COM_EMAIL } from "@/modulos/organizacoes/regra";
import { membro } from "@/modulos/organizacoes/schema";
import { criarOrganizacao } from "@/modulos/organizacoes/servico";
import {
  apagarAparelhos,
  aparelhoConhecido,
  lembrarAparelho,
  lerTokens,
} from "./aparelho";
import { auth, TAMANHO_MAXIMO_DA_SENHA, TAMANHO_MINIMO_DA_SENHA } from "./auth";
import { reenviarSePendente, registrarCadastro } from "./cadastro";
import { temControle } from "./caracteres";
import { confirmarPorLink } from "./confirmacao";
import { contaDeCpf, ehEmailInterno } from "./conta-cpf";
import { cookieDoAparelho } from "./cookie-do-aparelho";
import { cookieDoCadastro } from "./cookie-do-cadastro";
import { cpfValido, limparCpf, pareceEmail } from "./cpf";
import { enviarComCota } from "./envio-com-cota";
import { codigoDaRecusa, SENHA_ERRADA } from "./erro-de-autenticacao";
import { ipDaRequisicao } from "./ip";
import {
  confirmarFalha,
  contadorDaConta,
  contadorDaNovaSenha,
  contadorDaTrocaDeSenha,
  contadorDoAparelho,
  contadorDoCadastro,
  contadorDoDestinatario,
  contadorDoDestinatarioPorIp,
  contadorDoIp,
  contadorDoPedidoDeSenha,
  contadorDoReenvio,
  contadoresDoPedidoDeSenha,
  descreverEspera,
  devolverTentativas,
  limparTentativas,
  type Reserva,
  reservarTentativa,
} from "./limite";
import { esperarOPiso } from "./piso";
import {
  avisarSenhaTrocada,
  enviarLinkDeSenha,
  linkDeSenhaVale,
  redefinirSenha,
} from "./redefinicao";
import { account, redefinicaoSenha, session, user } from "./schema";
import {
  hashDaConta,
  hashDoLogin,
  manterSessao,
  travarConta,
} from "./senha-em-vigor";
import { exigirUsuario, obterSessao } from "./sessao";
import { novoToken, resumoDoToken } from "./token-de-link";

export type EstadoDoFormulario = {
  erro?: string;
  /** Erros por campo, pelo `name` do campo. */
  campos?: Record<string, string>;
  /** O que a pessoa digitou, para o formulário não voltar vazio. Nunca a senha. */
  valores?: Record<string, string>;
  /** Recado que não é erro. */
  aviso?: string;
  /** Para a tela escolher o que oferecer, sem ler o texto do erro. */
  motivo?:
    | "link-invalido"
    | "muitas-tentativas"
    | "criar-senha"
    // Só em criar empresa: a conta é de CPF.
    | "so-com-email"
    // Só no convite.
    | "entrar"
    | "outra-conta"
    | "outra-empresa"
    | "sem-senha"
    /** Entrou na conta, mas o aceite falhou. */
    | "entrou";
};

function texto(formulario: FormData, nome: string): string {
  const valor = formulario.get(nome);
  if (typeof valor !== "string" || temControle(valor.trim())) return "";
  return valor.trim();
}

function senhaDe(formulario: FormData, nome: string): string {
  // Senha não passa por trim: espaço pode fazer parte dela.
  const valor = formulario.get(nome);
  return typeof valor === "string" ? valor : "";
}

function errosPorCampo(erro: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const problema of erro.issues) {
    const nome = String(problema.path[0] ?? "");
    if (nome && !campos[nome]) campos[nome] = problema.message;
  }
  return campos;
}

// A mesma frase para conta inexistente, senha errada e CPF inválido:
// a tela nunca revela se um e-mail ou CPF tem cadastro.
// A segunda frase aparece em toda recusa: ajuda quem acabou de se cadastrar sem
// dizer se este e-mail está esperando confirmação.
const ENTRADA_RECUSADA =
  "E-mail, CPF ou senha incorretos. Se acabou de criar a conta, confirme o e-mail antes de entrar.";

function muitasTentativas(espera: number): string {
  return `Muitas tentativas. Tente de novo em ${descreverEspera(espera)}.`;
}

/**
 * A falha não foi da senha: a tentativa não conta. Se o próprio banco estiver
 * fora, o erro que importa é o original, não o desta devolução.
 */
async function naoContar(reservas: Reserva[]): Promise<void> {
  await devolverTentativas(reservas).catch(() => {});
}

async function tokensDoAparelho(): Promise<string[]> {
  const { nome } = cookieDoAparelho(env.NODE_ENV === "production");
  return lerTokens((await cookies()).get(nome)?.value);
}

async function gravarAparelho(valor: string): Promise<void> {
  const cookie = cookieDoAparelho(env.NODE_ENV === "production");
  (await cookies()).set(cookie.nome, valor, cookie.opcoes);
}

/**
 * Guarda o aparelho depois da entrada. Se falhar, a pessoa entra do mesmo
 * jeito: a sessão já foi criada.
 */
async function lembrar(usuarioId: string, tokens: string[]): Promise<void> {
  try {
    const valor = await lembrarAparelho(usuarioId, tokens);
    if (valor) await gravarAparelho(valor);
  } catch (erro) {
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[aparelho] não foi possível lembrar (${tipo})`);
  }
}

/**
 * False se a senha mudou enquanto a sessão era criada; aí a sessão e o cookie
 * saem. Se nem der para conferir, o cookie sai do mesmo jeito. Se continua, o
 * aparelho já fica lembrado, na mesma transação da conferência.
 */
async function sessaoContinua(
  usuarioId: string,
  token: string | null,
  hashConferido: string | null,
  aparelhos: string[],
): Promise<boolean> {
  let resultado: Awaited<ReturnType<typeof manterSessao>> | null = null;
  try {
    if (token) {
      resultado = await manterSessao(
        usuarioId,
        token,
        hashConferido,
        aparelhos,
      );
    }
  } finally {
    if (!resultado?.continua) {
      const { name, attributes } = (await auth.$context).authCookies
        .sessionToken;
      // Gravar vazio, e não delete(): o prefixo __Secure- exige os atributos.
      (await cookies()).set(name, "", {
        ...(attributes as Record<string, unknown>),
        maxAge: 0,
      });
    }
  }
  if (resultado?.aparelho) await gravarAparelho(resultado.aparelho);
  return Boolean(resultado?.continua);
}

export async function entrar(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const entrada = await autenticar(formulario);
  if ("recusa" in entrada) return entrada.recusa;
  redirect(await destinoDepoisDeEntrar(entrada.usuarioId));
}

/**
 * A entrada inteira, sem o redirect: limites, trava da conta e aparelho. É o
 * único caminho para abrir sessão com senha. Não é exportada: o convite a usa
 * sem sair da própria tela.
 */
async function autenticar(
  formulario: FormData,
): Promise<{ usuarioId: string } | { recusa: EstadoDoFormulario }> {
  const identificador = texto(formulario, "identificador");
  const senha = senhaDe(formulario, "senha");
  const valores = { identificador };

  // Identificador com caractere de controle não é erro de preenchimento: segue
  // como um identificador malformado, com a frase de sempre, contando no IP.
  // Olha o mesmo valor que texto(): tabulação colada nas pontas não conta.
  const bruto = formulario.get("identificador");
  const adulterado = typeof bruto === "string" && temControle(bruto.trim());
  if ((!identificador && !adulterado) || !senha) {
    return {
      recusa: { erro: "Informe seu e-mail ou CPF e a senha.", valores },
    };
  }

  const porEmail = pareceEmail(identificador);
  const cpf = limparCpf(identificador);
  const login = porEmail ? identificador.toLowerCase() : cpf;
  const bemFormado =
    !adulterado &&
    (porEmail ? z.email().safeParse(login).success : cpfValido(cpf));

  const ip = await ipDaRequisicao();
  const origem = contadorDoIp(ip);

  const tokens = await tokensDoAparelho();
  const aparelho = await aparelhoConhecido(tokens, login, porEmail);

  // Aparelho conhecido desta conta: só o contador dele. Senão, o da conta e o
  // do IP. Identificador malformado não pode ter conta; ainda assim conta para
  // o IP, para não servir de teste grátis. Toda saída daqui em diante liquida
  // a reserva: confirma a falha ou devolve.
  const conta = aparelho
    ? contadorDoAparelho(aparelho)
    : contadorDaConta(login);
  const contadores = aparelho
    ? [conta]
    : bemFormado
      ? [origem, conta]
      : [origem];
  const tentativa = await reservarTentativa(...contadores);
  if (!tentativa.liberado) {
    return { recusa: { erro: muitasTentativas(tentativa.espera), valores } };
  }
  // Senha longa demais nunca é a certa. Recusada antes da biblioteca, com a
  // mesma resposta, exista a conta ou não.
  if (!bemFormado || senha.length > TAMANHO_MAXIMO_DA_SENHA) {
    await confirmarFalha(tentativa.reservas);
    return { recusa: { erro: ENTRADA_RECUSADA, valores } };
  }

  // Lido ANTES de a senha ser conferida (ver senha-em-vigor.ts).
  let hashConferido = await hashDoLogin(login, porEmail);
  const deCpf = porEmail ? null : await contaDeCpf(login);

  let usuarioId: string;
  let token: string | null;
  try {
    const cabecalhos = await headers();
    if (deCpf) {
      // A biblioteca recusa e-mail não confirmado, e o desta conta nunca é.
      hashConferido = deCpf.hash;
      const { password } = await auth.$context;
      const confere = await password.verify({
        hash: deCpf.hash,
        password: senha,
      });
      // Senha provisória vencida: a mesma frase de senha errada.
      if (!confere || deCpf.vencida) {
        await confirmarFalha(tentativa.reservas);
        return { recusa: { erro: ENTRADA_RECUSADA, valores } };
      }
      const aberta = await auth.api.abrirSessaoConfirmada({
        body: { usuarioId: deCpf.id },
        headers: cabecalhos,
      });
      usuarioId = deCpf.id;
      token = aberta.token;
    } else {
      const entrada = porEmail
        ? await auth.api.signInEmail({
            body: { email: login, password: senha },
            headers: cabecalhos,
          })
        : await auth.api.signInUsername({
            body: { username: login, password: senha },
            headers: cabecalhos,
          });
      usuarioId = entrada.user.id;
      token = entrada.token;
    }
  } catch (erro) {
    const codigo = codigoDaRecusa(erro);
    if (codigo && SENHA_ERRADA.has(codigo)) {
      await confirmarFalha(tentativa.reservas);
      return { recusa: { erro: ENTRADA_RECUSADA, valores } };
    }
    await naoContar(tentativa.reservas);
    if (!codigo) throw erro;
    console.error(`[entrar] falha na autenticação (${codigo})`);
    return {
      recusa: {
        erro: "Não foi possível entrar agora. Tente de novo.",
        valores,
      },
    };
  }

  if (!(await sessaoContinua(usuarioId, token, hashConferido, tokens))) {
    await confirmarFalha(tentativa.reservas);
    return { recusa: { erro: ENTRADA_RECUSADA, valores } };
  }

  await limparTentativas(conta);
  await devolverTentativas(
    tentativa.reservas.filter((r) => r.contador.chave === origem.chave),
  );
  return { usuarioId };
}

const esquemaDeCadastro = z.object({
  nome: z.string().min(2, "Informe seu nome.").max(120),
  email: z
    .email("Informe um e-mail válido.")
    .max(254)
    .refine((v) => !ehEmailInterno(v), "Informe um e-mail válido."),
  senha: z
    .string()
    .min(
      TAMANHO_MINIMO_DA_SENHA,
      `Use pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`,
    )
    .max(
      TAMANHO_MAXIMO_DA_SENHA,
      `Use no máximo ${TAMANHO_MAXIMO_DA_SENHA} caracteres.`,
    ),
});

export async function criarConta(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const valores = {
    nome: texto(formulario, "nome"),
    email: texto(formulario, "email"),
  };
  const lido = esquemaDeCadastro.safeParse({
    ...valores,
    senha: senhaDe(formulario, "senha"),
  });
  if (!lido.success) return { campos: errosPorCampo(lido.error), valores };

  // Todo cadastro conta, com sucesso ou não: é um limite de volume.
  const tentativa = await reservarTentativa(
    contadorDoCadastro(await ipDaRequisicao()),
  );
  if (!tentativa.liberado) {
    return {
      erro: `Muitos cadastros deste endereço. Tente de novo em ${descreverEspera(tentativa.espera)}.`,
      valores,
    };
  }

  const inicio = Date.now();
  const email = lido.data.email.toLowerCase();
  const marca = novoToken();
  const doCadastro = cookieDoCadastro(env.NODE_ENV === "production");
  (await cookies()).set(doCadastro.nome, marca, doCadastro.opcoes);
  await semRevelar(async () => {
    await registrarCadastro({
      nome: lido.data.nome,
      email,
      senha: lido.data.senha,
      cadastroHash: resumoDoToken(marca),
      cabecalhos: await headers(),
      envio: await reservarEnvio(email),
    });
  });
  await esperarOPiso(inicio);

  // Sempre a mesma resposta, com e sem cadastro anterior.
  redirect("/confira-seu-email");
}

/**
 * Conta o e-mail que vai sair, por origem e no total do destinatário. Null se
 * a cota acabou.
 */
async function reservarEnvio(email: string): Promise<Reserva[] | null> {
  const envio = await reservarTentativa(
    contadorDoDestinatarioPorIp(email, await ipDaRequisicao()),
    contadorDoDestinatario(email),
  );
  return envio.liberado ? envio.reservas : null;
}

/**
 * Uma falha que só acontece para e-mail novo (ou só para antigo) contaria quem
 * tem conta. Por isso nenhuma muda a resposta. No log, só o tipo do erro.
 */
async function semRevelar(trabalho: () => Promise<void>): Promise<void> {
  try {
    await trabalho();
  } catch (erro) {
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[cadastro] falhou (${tipo})`);
  }
}

export async function reenviarConfirmacao(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const valores = { email: texto(formulario, "email") };
  const email = valores.email.toLowerCase();
  if (!z.email().safeParse(email).success) {
    return { campos: { email: "Informe um e-mail válido." }, valores };
  }

  const tentativa = await reservarTentativa(
    contadorDoReenvio(await ipDaRequisicao()),
  );
  if (!tentativa.liberado) {
    return { erro: muitasTentativas(tentativa.espera), valores };
  }

  const inicio = Date.now();
  await semRevelar(async () => {
    await reenviarSePendente(email, await reservarEnvio(email));
  });
  await esperarOPiso(inicio);

  return {
    aviso:
      "Se houver um cadastro esperando confirmação para esse e-mail, enviamos um novo link.",
    valores,
  };
}

const LINK_INVALIDO = "Este link não vale mais. Peça um novo.";

const CRIE_A_SENHA =
  "Este e-mail teve mais de um cadastro. Por segurança, enviamos um link para você criar a sua senha.";

/**
 * Confirma o e-mail, sem pedir senha. Só já entra no navegador que fez o
 * cadastro e com o link ainda novo; nos outros, manda para a entrada. Super
 * admin sempre entra com a senha, e quem está logado em outra conta não é
 * trocado de conta por um link.
 */
export async function confirmarEmail(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const conta = await confirmarPorLink(texto(formulario, "token"));
  if (!conta) return { erro: LINK_INVALIDO, motivo: "link-invalido" };

  // Mais de um cadastro neste e-mail: nenhuma das senhas passa a valer. Quem
  // tem a caixa de entrada cria a própria, como no reenvio.
  if (conta.variasSenhas) {
    const ip = await ipDaRequisicao();
    const envio = await reservarTentativa(
      ...contadoresDoPedidoDeSenha(conta.email, ip),
    );
    // Sem cota, não diz que enviou. O link continua valendo.
    if (!envio.liberado) {
      return {
        erro: muitasTentativas(envio.espera),
        motivo: "muitas-tentativas",
      };
    }
    enviarComCota(envio.reservas, () => enviarLinkDeSenha(conta.email));
    return { aviso: CRIE_A_SENHA, motivo: "criar-senha" };
  }
  // Provou o e-mail: erros antigos de entrada deixam de pesar.
  await limparTentativas(contadorDaConta(conta.email));

  const atual = await obterSessao();
  // Logado em outra conta: /entrar devolveria ao painel e o recado se perderia,
  // então ele volta para a própria tela do link.
  if (atual && atual.user.id !== conta.usuarioId) {
    return {
      aviso:
        "E-mail confirmado. Para usar essa outra conta, saia desta e entre com ela.",
    };
  }

  const { nome } = cookieDoCadastro(env.NODE_ENV === "production");
  const marca = (await cookies()).get(nome)?.value;
  const mesmoNavegador =
    Boolean(marca) && conta.cadastroHash === resumoDoToken(marca ?? "");
  let entrou = false;
  if (mesmoNavegador && conta.recente && !conta.superAdmin) {
    // Depois da confirmação, que encerra as sessões antigas. O link já foi
    // gasto: se a sessão não abrir, a pessoa entra com a senha.
    try {
      await auth.api.abrirSessaoConfirmada({
        body: { usuarioId: conta.usuarioId },
        headers: await headers(),
      });
      entrou = true;
    } catch (erro) {
      const tipo = erro instanceof Error ? erro.name : "desconhecido";
      console.error(`[confirmar] não foi possível abrir a sessão (${tipo})`);
    }
  }
  if (!entrou) redirect("/entrar?aviso=email-confirmado");
  await lembrar(conta.usuarioId, await tokensDoAparelho());
  redirect("/painel");
}

const LINK_DE_SENHA_ENVIADO =
  "Se este e-mail tiver conta, você vai receber um link. Ele vale 15 minutos.";

export async function pedirNovaSenha(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const valores = { email: texto(formulario, "email") };
  const email = valores.email.toLowerCase();
  if (!z.email().safeParse(email).success) {
    return { campos: { email: "Informe um e-mail válido." }, valores };
  }

  const ip = await ipDaRequisicao();
  const tentativa = await reservarTentativa(contadorDoPedidoDeSenha(ip));
  if (!tentativa.liberado) {
    const erro = muitasTentativas(tentativa.espera);
    return { erro, motivo: "muitas-tentativas", valores };
  }

  const inicio = Date.now();
  await semRevelar(async () => {
    const envio = await reservarTentativa(
      ...contadoresDoPedidoDeSenha(email, ip),
    );
    // Até a procura pela conta fica para depois da resposta.
    if (envio.liberado) {
      enviarComCota(envio.reservas, () => enviarLinkDeSenha(email));
    }
  });
  await esperarOPiso(inicio);
  return { aviso: LINK_DE_SENHA_ENVIADO, valores };
}

/** Para a tela saber se mostra o formulário. Não gasta o link. */
export async function validarLinkDeSenha(
  token: string,
): Promise<EstadoDoFormulario> {
  // Argumento de ação vem do navegador: pode não ser texto.
  if (typeof token === "string" && (await linkDeSenhaVale(token))) return {};
  return { erro: LINK_INVALIDO, motivo: "link-invalido" };
}

export async function definirNovaSenha(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const token = texto(formulario, "token");
  const senha = senhaDe(formulario, "senha");
  // A regra vem antes: senha recusada não gasta o link.
  const lida = esquemaDeCadastro.shape.senha.safeParse(senha);
  if (!lida.success) {
    return { campos: { senha: lida.error.issues[0].message } };
  }
  const invalido = { erro: LINK_INVALIDO, motivo: "link-invalido" } as const;
  if (!(await linkDeSenhaVale(token))) return invalido;

  const tentativa = await reservarTentativa(contadorDaNovaSenha(token));
  if (!tentativa.liberado) {
    const erro = muitasTentativas(tentativa.espera);
    return { erro, motivo: "muitas-tentativas" };
  }

  const hash = await (await auth.$context).password.hash(senha);
  const conta = await redefinirSenha(token, hash);
  if (!conta) return invalido;

  // Quem se trancou errando a senha antiga precisa conseguir entrar.
  await limparTentativas(contadorDaConta(conta.email));
  if (conta.username) {
    await limparTentativas(contadorDaConta(conta.username));
  }
  enviarDepois(() => avisarSenhaTrocada(conta.email));
  redirect("/entrar?aviso=senha-alterada");
}

const esquemaDaEmpresa = z.object({
  empresa: z.string().min(2, "Informe o nome da empresa.").max(120),
  unidade: z.string().min(2, "Informe o nome da unidade.").max(120),
});

export async function criarEmpresa(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const usuario = await exigirUsuario();

  const valores = {
    empresa: texto(formulario, "empresa"),
    unidade: texto(formulario, "unidade"),
  };
  const lido = esquemaDaEmpresa.safeParse(valores);
  if (!lido.success) return { campos: errosPorCampo(lido.error), valores };

  // Quem já está em uma empresa não cria outra: criarOrganizacao confere
  // dentro da própria transação.
  try {
    await criarOrganizacao({
      usuarioId: usuario.id,
      nomeDaEmpresa: lido.data.empresa,
      nomeDaUnidade: lido.data.unidade,
      ip: await ipDaRequisicao(),
    });
  } catch (erro) {
    if (!(erro instanceof RegraDeNegocio) || erro.message !== SO_COM_EMAIL) {
      throw erro;
    }
    return { erro: erro.message, motivo: "so-com-email", valores };
  }

  redirect("/painel");
}

/**
 * Quem foi cadastrado por CPF passa a ser membro ativo ao criar a própria
 * senha. Cada vínculo é gravado com a empresa dele no contexto.
 */
async function ativarNoPrimeiroAcesso(tx: Transacao, usuarioId: string) {
  const ip = await ipDaRequisicao();
  const vinculos = await vinculosDe(tx, usuarioId, { usuarioId });
  for (const { id, organizacaoId, situacao } of vinculos) {
    if (situacao !== "convidado") continue;
    await comContexto(
      { usuarioId, organizacaoId },
      async (interna) => {
        await interna
          .update(membro)
          .set({ situacao: "ativo" })
          .where(eq(membro.id, id));
        await registrarAuditoria(interna, {
          organizacaoId,
          atorUsuarioId: usuarioId,
          acao: "pessoa.primeiro_acesso",
          alvoTipo: "membro",
          alvoId: id,
          ip,
        });
      },
      tx,
    );
  }
}

const IGUAL_A_PROVISORIA = "A senha nova precisa ser diferente da provisória.";
// No perfil a senha atual não é provisória.
const IGUAL_A_ATUAL = "A senha nova precisa ser diferente da atual.";

const esquemaDeTroca = z
  .object({
    atual: z.string().min(1, "Informe a senha atual."),
    nova: z
      .string()
      .min(
        TAMANHO_MINIMO_DA_SENHA,
        `Use pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`,
      )
      .max(
        TAMANHO_MAXIMO_DA_SENHA,
        `Use no máximo ${TAMANHO_MAXIMO_DA_SENHA} caracteres.`,
      ),
  })
  .refine((d) => d.atual !== d.nova, {
    path: ["nova"],
    message: IGUAL_A_PROVISORIA,
  });

export async function trocarSenha(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  return trocarASenha(formulario, destinoDepoisDeEntrar);
}

/**
 * A mesma troca, pedida no perfil: volta ao perfil com o aviso. Tudo o mais é
 * igual, inclusive derrubar as outras sessões e esquecer os aparelhos.
 */
export async function trocarSenhaNoPerfil(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const resposta = await trocarASenha(
    formulario,
    async () => "/perfil?aviso=senha-alterada",
  );
  return resposta.campos?.nova === IGUAL_A_PROVISORIA
    ? { ...resposta, campos: { ...resposta.campos, nova: IGUAL_A_ATUAL } }
    : resposta;
}

// Sem `export`: neste arquivo, tudo o que se exporta vira endereço público.
async function trocarASenha(
  formulario: FormData,
  destino: (usuarioId: string) => Promise<string>,
): Promise<EstadoDoFormulario> {
  const sessao = await obterSessao();
  if (!sessao) redirect("/entrar");

  const lido = esquemaDeTroca.safeParse({
    atual: senhaDe(formulario, "atual"),
    nova: senhaDe(formulario, "nova"),
  });
  if (!lido.success) return { campos: errosPorCampo(lido.error) };

  const contador = contadorDaTrocaDeSenha(sessao.session.id);
  const tentativa = await reservarTentativa(contador);
  if (!tentativa.liberado) {
    return { erro: muitasTentativas(tentativa.espera) };
  }

  const atualRecusada = { campos: { atual: "Senha atual incorreta." } };
  // Contada como tentativa, sem chegar a conferir.
  if (lido.data.atual.length > TAMANHO_MAXIMO_DA_SENHA) return atualRecusada;

  const usuarioId = sessao.user.id;
  const { password } = await auth.$context;
  let resultado: "trocada" | "recusada" | "sem-sessao";
  let hashNovo: string;
  try {
    hashNovo = await password.hash(lido.data.nova);
    // Conferir e gravar sob a trava da conta: uma redefinição que termine no
    // meio não é desfeita por quem só sabia a senha antiga.
    resultado = await db.transaction(async (tx) => {
      const conta = await travarConta(tx, usuarioId);
      const viva = await tx.$count(session, eq(session.id, sessao.session.id));
      if (!viva) return "sem-sessao";
      // A provisória venceu com a sessão aberta: não serve mais nem para
      // trocar. A sessão acaba aqui.
      const ate = conta?.senhaProvisoriaAte;
      if (conta?.trocarSenha && ate && ate.getTime() <= Date.now()) {
        await tx.delete(session).where(eq(session.userId, usuarioId));
        return "sem-sessao";
      }
      const hash = await hashDaConta(tx, usuarioId);
      const confere =
        hash !== null &&
        (await password.verify({ hash, password: lido.data.atual }));
      if (!confere) return "recusada";
      await tx
        .update(account)
        .set({ password: hashNovo, updatedAt: new Date() })
        .where(
          and(
            eq(account.userId, usuarioId),
            eq(account.providerId, "credential"),
          ),
        );
      // Quem conhecia a senha anterior perde qualquer sessão aberta, e nenhum
      // aparelho antigo continua valendo.
      await tx.delete(session).where(eq(session.userId, usuarioId));
      await apagarAparelhos(usuarioId, tx);
      await tx
        .update(user)
        .set({ trocarSenha: false, senhaProvisoriaAte: null })
        .where(eq(user.id, usuarioId));
      await ativarNoPrimeiroAcesso(tx, usuarioId);
      // Um link de senha pedido antes não vale sobre a senha nova.
      await tx
        .delete(redefinicaoSenha)
        .where(eq(redefinicaoSenha.usuarioId, usuarioId));
      return "trocada";
    });
  } catch (erro) {
    await naoContar(tentativa.reservas);
    throw erro;
  }
  if (resultado === "sem-sessao") redirect("/entrar");
  if (resultado === "recusada") return atualRecusada;

  await limparTentativas(contador);
  // Conta só com CPF tem endereço interno, nunca confirmado.
  const { email } = sessao.user;
  if (sessao.user.emailVerified) enviarDepois(() => avisarSenhaTrocada(email));

  // Sessão nova para este navegador, já com a senha nova, conferida como na
  // entrada.
  let token: string | null = null;
  try {
    const cabecalhos = await headers();
    const entrada =
      sessao.user.tipoConta === "cpf"
        ? await auth.api.abrirSessaoConfirmada({
            body: { usuarioId },
            headers: cabecalhos,
          })
        : await auth.api.signInEmail({
            body: { email, password: lido.data.nova },
            headers: cabecalhos,
          });
    token = entrada.token;
  } catch (erro) {
    const codigo = codigoDaRecusa(erro);
    if (!codigo) throw erro;
    console.error(`[trocar-senha] não abriu a sessão nova (${codigo})`);
  }
  // Os aparelhos antigos já foram apagados: este, que acabou de provar a senha,
  // volta a ser conhecido. É assim que o brigadista passa a ser no 1º acesso.
  const aparelhos = await tokensDoAparelho();
  if (!(await sessaoContinua(usuarioId, token, hashNovo, aparelhos))) {
    redirect("/entrar?aviso=senha-alterada");
  }
  redirect(await destino(usuarioId));
}

/** Para a tela do convite saber o que mostrar. Não gasta o link. */
export async function verConvite(token: string): Promise<
  | {
      empresa: string;
      email: string;
      nome: string;
      modo:
        | "criar-conta"
        | "entrar"
        | "aceitar"
        | "outra-conta"
        | "outra-empresa";
      /** Só em "outra-conta". Null é conta de CPF, sem e-mail para mostrar. */
      contaEmUso?: string | null;
    }
  | EstadoDoFormulario
> {
  const sessao = await obterSessao();
  const convite =
    typeof token === "string"
      ? await convites.lerConvite(token, sessao?.user.id)
      : null;
  if (!convite) return { erro: LINK_INVALIDO, motivo: "link-invalido" };
  const { temConta, emOutraEmpresa, ...dados } = convite;
  if (!sessao) return { ...dados, modo: temConta ? "entrar" : "criar-conta" };
  if (sessao.user.email !== convite.email) {
    const { tipoConta, email } = sessao.user;
    const contaEmUso = tipoConta === "cpf" ? null : email;
    return { ...dados, modo: "outra-conta", contaEmUso };
  }
  return { ...dados, modo: emOutraEmpresa ? "outra-empresa" : "aceitar" };
}

const RECADO_DO_ACEITE = {
  entrar: "Este e-mail já tem conta. Entre com ela e abra o link de novo.",
  "outra-conta":
    "O convite é para outro e-mail. Saia desta conta e abra o link de novo.",
  "sem-senha": "Informe o seu nome e crie uma senha.",
  "outra-empresa":
    "Você já faz parte de outra empresa. Por enquanto, cada conta participa de uma só.",
} as const;

/** Campos: `token` e, para quem ainda não tem conta, `nome` e `senha`. */
export async function aceitarConvite(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const token = texto(formulario, "token");
  const invalido = { erro: LINK_INVALIDO, motivo: "link-invalido" } as const;
  const convite = await convites.lerConvite(token);
  if (!convite) return invalido;

  const sessao = await obterSessao();
  let nome: string | undefined;
  let hashDaSenha: string | undefined;
  // Para devolver à tela e à cota se o aceite não chegar a acontecer.
  let valores: { nome: string } | undefined;
  let reservas: Reserva[] = [];
  if (!sessao && !convite.temConta) {
    valores = { nome: texto(formulario, "nome") };
    const lido = esquemaDeCadastro
      .pick({ nome: true, senha: true })
      .safeParse({ ...valores, senha: senhaDe(formulario, "senha") });
    if (!lido.success) return { campos: errosPorCampo(lido.error), valores };
    const tentativa = await reservarTentativa(contadorDaNovaSenha(token));
    if (!tentativa.liberado) {
      return { erro: muitasTentativas(tentativa.espera), valores };
    }
    reservas = tentativa.reservas;
    nome = lido.data.nome;
    hashDaSenha = await (await auth.$context).password.hash(lido.data.senha);
  }

  let aceite: convites.Aceite | null;
  try {
    aceite = await convites.aceitarConvite({
      token,
      logadoComo: sessao?.user.id,
      nome,
      hashDaSenha,
      ip: await ipDaRequisicao(),
    });
  } catch (erro) {
    // A fila da empresa está cheia, por exemplo: a tentativa não foi da pessoa.
    if (erro instanceof RegraDeNegocio) {
      await naoContar(reservas);
      return { erro: erro.message, valores };
    }
    throw erro;
  }
  if (!aceite) return invalido;
  if (aceite.resultado !== "aceito") {
    const motivo = aceite.resultado;
    return { erro: RECADO_DO_ACEITE[motivo], motivo };
  }

  if (!sessao) {
    await limparTentativas(contadorDaConta(convite.email));
    // O link já foi gasto: se a sessão não abrir, a pessoa entra com a senha.
    try {
      await auth.api.abrirSessaoConfirmada({
        body: { usuarioId: aceite.usuarioId },
        headers: await headers(),
      });
    } catch (erro) {
      const tipo = erro instanceof Error ? erro.name : "desconhecido";
      console.error(`[convite] não foi possível abrir a sessão (${tipo})`);
      redirect("/entrar?aviso=convite-aceito");
    }
    await lembrar(aceite.usuarioId, await tokensDoAparelho());
  }
  redirect("/painel");
}

/**
 * Campos: `token` e `senha`. Entra na conta do e-mail convidado e aceita, sem
 * tirar a pessoa da tela. O e-mail vem do convite, nunca do navegador.
 */
export async function entrarEAceitarConvite(
  _anterior: EstadoDoFormulario,
  formulario: FormData,
): Promise<EstadoDoFormulario> {
  const token = texto(formulario, "token");
  const invalido = { erro: LINK_INVALIDO, motivo: "link-invalido" } as const;
  const convite = await convites.lerConvite(token);
  if (!convite) return invalido;
  // Já há alguém neste navegador: não se troca de conta por baixo.
  if (await obterSessao()) {
    const motivo = "outra-conta";
    return { erro: RECADO_DO_ACEITE[motivo], motivo };
  }

  const dados = new FormData();
  dados.set("identificador", convite.email);
  dados.set("senha", senhaDe(formulario, "senha"));
  const entrada = await autenticar(dados);
  // Sem `valores`: a tela não tem campo de e-mail para preencher.
  if ("recusa" in entrada) return { erro: entrada.recusa.erro };

  let aceite: convites.Aceite | null;
  try {
    aceite = await convites.aceitarConvite({
      token,
      logadoComo: entrada.usuarioId,
      ip: await ipDaRequisicao(),
    });
  } catch (erro) {
    // A sessão já abriu: lançar esconderia isso da tela.
    const tipo = erro instanceof Error ? erro.name : "desconhecido";
    console.error(`[convite] entrou, mas não aceitou (${tipo})`);
    return {
      erro: "Você já entrou. Falta aceitar o convite.",
      motivo: "entrou",
    };
  }
  if (!aceite) return invalido;
  if (aceite.resultado !== "aceito") {
    const motivo = aceite.resultado;
    return { erro: RECADO_DO_ACEITE[motivo], motivo };
  }
  redirect("/painel");
}

/** Como `sair`, para a tela do convite, que não pode perder o token. */
export async function sairSemRedirecionar(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  await esquecerVolta();
}

export async function sair(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  await esquecerVolta();
  redirect("/entrar");
}
