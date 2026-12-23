import "server-only";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/cliente";
import { auth } from "./auth";
import {
  credencialDoReenvio,
  enviarAvisoDeTentativa,
  enviarLinkDeConfirmacao,
  guardarSemEnviar,
  prepararLinkDeConfirmacao,
} from "./confirmacao";
import { enviarComCota } from "./envio-com-cota";
import { devolverTentativas, type Reserva } from "./limite";
import { semNadaPreso } from "./pendencia";
import { enviarLinkDeSenha } from "./redefinicao";
import { account, user } from "./schema";

// O cadastro por e-mail. Quem olha de fora não distingue os casos: e-mail
// novo, já confirmado ou ainda esperando confirmação recebem a mesma resposta,
// e todos custam um hash de senha. A diferença só aparece na caixa de entrada.

async function contaDe(email: string) {
  const [conta] = await db.select().from(user).where(eq(user.email, email));
  return conta;
}

/** O hash que o cadastro acabou de gravar, para não calcular outro. */
async function hashGravado(usuarioId: string): Promise<string> {
  const [linha] = await db
    .select({ hash: account.password })
    .from(account)
    .where(
      and(eq(account.userId, usuarioId), eq(account.providerId, "credential")),
    );
  if (!linha?.hash) throw new Error("cadastro sem senha");
  return linha.hash;
}

/**
 * Cria a conta, ou junta mais um cadastro pendente a ela, e agenda o e-mail que
 * couber. `envio` é a cota do destinatário já reservada: sem ela, o sistema
 * serviria para lotar a caixa de alguém.
 */
export async function registrarCadastro(dados: {
  nome: string;
  email: string;
  senha: string;
  /** Resumo da marca gravada no navegador (cookie-do-cadastro.ts). */
  cadastroHash: string;
  cabecalhos: Headers;
  envio: Reserva[] | null;
}): Promise<void> {
  const { nome, email, senha, cadastroHash, cabecalhos, envio } = dados;

  let conta = await contaDe(email);
  if (!conta) {
    let criada: string | undefined;
    let falha: unknown;
    try {
      const resposta = await auth.api.signUpEmail({
        body: { name: nome, email, password: senha },
        headers: cabecalhos,
      });
      criada = resposta.user.id;
    } catch (erro) {
      if (!(erro instanceof APIError)) throw erro;
      falha = erro;
    }
    conta = await contaDe(email);
    // Não criou e não há conta: foi falha de verdade.
    if (!conta) throw falha ?? new Error("cadastro sem conta");
    if (conta.id === criada) {
      const nova = { id: conta.id, email };
      if (envio) {
        enviarComCota(envio, async () => {
          const hashDaSenha = await hashGravado(nova.id);
          await enviarLinkDeConfirmacao(nova, {
            nome,
            hashDaSenha,
            cadastroHash,
          });
        });
      }
      return;
    }
    // Outro pedido com o mesmo e-mail chegou antes: segue como conta existente.
  }

  // Todo caminho paga um hash, para o tempo não contar qual foi.
  const hashDaSenha = await (await auth.$context).password.hash(senha);
  const existente = { id: conta.id, email };
  const credencial = { nome, hashDaSenha, cadastroHash };

  if (!(await semNadaPreso(db, conta))) {
    if (envio) enviarComCota(envio, () => enviarAvisoDeTentativa(email));
  } else if (envio) {
    // A linha é gravada antes da resposta: é ela que diz que há mais de uma
    // senha. Só o envio fica para depois.
    let enviar: () => Promise<void>;
    try {
      enviar = await prepararLinkDeConfirmacao(existente, credencial);
    } catch (erro) {
      await devolverTentativas(envio);
      throw erro;
    }
    enviarComCota(envio, enviar);
  } else {
    await guardarSemEnviar(existente.id, credencial);
  }
}

/**
 * Reenvia o link, se houver cadastro esperando confirmação. Se mais de um
 * cadastro foi feito com este e-mail, vai o link de criar a senha: quem tem a
 * caixa de entrada escolhe a própria.
 */
export async function reenviarSePendente(
  email: string,
  envio: Reserva[] | null,
): Promise<void> {
  const conta = await contaDe(email);
  if (!envio || !conta || conta.emailVerified || conta.username) return;
  const pendente = { id: conta.id, email };
  enviarComCota(envio, async () => {
    const credencial = await credencialDoReenvio(pendente.id);
    if (credencial) {
      await enviarLinkDeConfirmacao(pendente, credencial, { copia: true });
    } else await enviarLinkDeSenha(email);
  });
}
