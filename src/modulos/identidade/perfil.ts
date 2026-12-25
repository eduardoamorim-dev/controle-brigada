import "server-only";
import { eq } from "drizzle-orm";
import { comContexto, db } from "@/db/cliente";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import { membro } from "@/modulos/organizacoes/schema";
import { acessoAEmpresa } from "@/modulos/organizacoes/servico";
import { limparCpf } from "./cpf";
import { user } from "./schema";
import { exigirUsuario } from "./sessao";

// O perfil é da própria pessoa: não pede permissão e nunca recebe id de fora.
// PROVISÓRIO: só mostra. Nome, e-mail e matrícula não se editam aqui.

/** Só os dois últimos dígitos: no perfil ninguém precisa conferir o resto. */
const finalDoCpf = (valor: string | null) => {
  const cpf = limparCpf(valor ?? "");
  return cpf.length === 11 ? `***.***.***-${cpf.slice(9)}` : "***";
};

export async function perfilDe(usuarioId: string) {
  const [conta] = await db
    .select({
      nome: user.name,
      email: user.email,
      cpf: user.username,
      tipoConta: user.tipoConta,
    })
    .from(user)
    .where(eq(user.id, usuarioId));
  if (!conta) return null;
  const acesso = await acessoAEmpresa(usuarioId);
  // "Meu perfil" abre para quem é de empresa suspensa, sem nada dela: a conta
  // é da pessoa; o nome e a matrícula na empresa são dado da empresa.
  const contexto = acesso.situacao === "ativa" ? acesso.contexto : null;
  const [naEmpresa] = contexto
    ? await comContexto(contextoDe(contexto.ator), (tx) =>
        tx
          .select({ nome: membro.nome, matricula: membro.matricula })
          .from(membro)
          .where(eq(membro.id, contexto.ator.membroId)),
      )
    : [];
  return {
    // Como a empresa a cadastrou, se cadastrou.
    nome: naEmpresa?.nome ?? conta.nome,
    // O endereço interno da conta de CPF não é coisa para mostrar.
    entrada:
      conta.tipoConta === "cpf"
        ? ({ tipo: "cpf", cpf: finalDoCpf(conta.cpf) } as const)
        : ({ tipo: "email", email: conta.email } as const),
    empresa: contexto
      ? {
          nome: contexto.organizacao.nome,
          matricula: naEmpresa?.matricula ?? null,
          cargos: contexto.cargosComLugar,
        }
      : null,
  };
}

/** O perfil de quem está logado. */
export async function meuPerfil() {
  const usuario = await exigirUsuario();
  return perfilDe(usuario.id);
}
