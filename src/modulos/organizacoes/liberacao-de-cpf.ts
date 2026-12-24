import "server-only";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { comContexto, db, type Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { apagarAparelhos } from "@/modulos/identidade/aparelho";
import { cpfValido, limparCpf } from "@/modulos/identidade/cpf";
import { contadorDaConta, limparTentativas } from "@/modulos/identidade/limite";
import { session, user } from "@/modulos/identidade/schema";
import type { Terminal } from "@/modulos/identidade/superadmin";
import { travarConta } from "@/modulos/identidade/trava-da-conta";
import { temMaster, travarEquipe, vinculosDe } from "./equipe";
import { atribuicaoCargo, cargo, convite, membro, organizacao } from "./schema";

// Liberar um CPF travado (ADR-010). A conta de CPF é uma só no sistema todo:
// quando ela prende o número, só o super admin desfaz, apagando a conta. Hoje
// quem chama é o comando no servidor; o botão da área do super admin vai usar
// as mesmas duas funções (procurar e liberar).

export type EmpresaDaConta = {
  organizacaoId: string;
  nome: string;
  /** Apagar a conta deixaria a empresa sem nenhum Master ativo. */
  ficaSemMaster: boolean;
  /** Quantas pessoas há nela além desta conta. */
  outrasPessoas: number;
};

/**
 * As empresas com equipe que quem libera aceitou deixar sem Master. É por
 * empresa: se outra ficar assim depois da consulta, o aceite não a cobre.
 */
export type Consentimento = { semMaster: string[] };

export type ContaDeCpf = {
  contaId: string;
  nomeMascarado: string;
  empresas: EmpresaDaConta[];
};

/** Quem pediu. O botão passa o super admin da sessão; o comando, só a origem. */
export type QuemLibera =
  | { origem: "comando no servidor" }
  | { origem: "tela do super admin"; superAdminId: string; ip: string };

export type Liberacao =
  | "liberada"
  | "nao-encontrada"
  | "sem-permissao"
  // Uma equipe ficaria sem Master e isso não foi aceito.
  | "falta-aceitar"
  // Os vínculos mudaram no meio: procurar de novo.
  | "mudou";

/** "Maria da Silva" vira "M**** d* S****". */
export function mascararNome(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .map((parte) => {
      const [primeira, ...resto] = [...parte];
      return `${primeira ?? ""}${"*".repeat(resto.length)}`;
    })
    .join(" ");
}

/** O que a empresa perde sem esta pessoa. Põe a empresa no contexto da `tx`. */
function situacaoNaEmpresa(
  tx: Transacao,
  contaId: string,
  vinculo: { id: string; organizacaoId: string; situacao: string },
): Promise<EmpresaDaConta> {
  const { id, organizacaoId, situacao } = vinculo;
  return comContexto(
    { usuarioId: contaId, organizacaoId },
    async (interna) => {
      const [empresa] = await interna
        .select({ nome: organizacao.nome })
        .from(organizacao)
        .where(eq(organizacao.id, organizacaoId));
      const [{ outros }] = await interna
        .select({ outros: count() })
        .from(membro)
        .where(ne(membro.id, id));
      let ficaSemMaster = false;
      if (situacao === "ativo" && (await temMaster(interna, id))) {
        const outroMaster = await interna
          .select({ id: membro.id })
          .from(atribuicaoCargo)
          .innerJoin(cargo, eq(cargo.id, atribuicaoCargo.cargoId))
          .innerJoin(membro, eq(membro.id, atribuicaoCargo.membroId))
          .where(
            and(
              eq(cargo.master, true),
              isNull(atribuicaoCargo.unidadeId),
              eq(membro.situacao, "ativo"),
              ne(membro.id, id),
            ),
          )
          .limit(1);
        ficaSemMaster = outroMaster.length === 0;
      }
      return {
        organizacaoId,
        nome: empresa.nome,
        ficaSemMaster,
        outrasPessoas: outros,
      };
    },
    tx,
  );
}

/** Só conta de CPF, nunca de e-mail nem de super admin. */
const liberavel = (c: { tipoConta: string; superAdmin: boolean }) =>
  c.tipoConta === "cpf" && !c.superAdmin;

/** Pela tela, confere no banco: a sessão pode ser de quem já não é. */
async function podePedir(tx: Transacao, quem: QuemLibera): Promise<boolean> {
  if (!("superAdminId" in quem)) return true;
  const [autor] = await tx
    .select({ superAdmin: user.superAdmin })
    .from(user)
    .where(eq(user.id, quem.superAdminId));
  return Boolean(autor?.superAdmin);
}

/** Também só para o super admin: responde de quem é um CPF e onde trabalha. */
export async function procurarContaDeCpf(
  cpfDigitado: string,
  quem: QuemLibera,
): Promise<ContaDeCpf | null> {
  const cpf = limparCpf(cpfDigitado);
  if (!cpfValido(cpf)) return null;
  return db.transaction(async (tx) => {
    if (!(await podePedir(tx, quem))) return null;
    const [conta] = await tx.select().from(user).where(eq(user.username, cpf));
    if (!conta || !liberavel(conta)) return null;
    const vinculos = await vinculosDe(tx, conta.id, { usuarioId: conta.id });
    const empresas: EmpresaDaConta[] = [];
    for (const v of vinculos) {
      empresas.push(await situacaoNaEmpresa(tx, conta.id, v));
    }
    return {
      contaId: conta.id,
      nomeMascarado: mascararNome(conta.name),
      empresas,
    };
  });
}

/**
 * Encerra sessões e aparelhos e apaga a conta, com os vínculos dela. Cada
 * empresa fica com o registro do que aconteceu na dela, sem o CPF e sem saber
 * das outras.
 */
export async function liberarContaDeCpf(
  contaId: string,
  quem: QuemLibera,
  consentimento: Consentimento,
): Promise<Liberacao> {
  const superAdminId = "superAdminId" in quem ? quem.superAdminId : null;
  const ip = "ip" in quem ? quem.ip : undefined;
  let cpfApagado: string | null = null;

  const resultado = await db.transaction(async (tx): Promise<Liberacao> => {
    if (!(await podePedir(tx, quem))) return "sem-permissao";
    const contexto = { usuarioId: contaId };
    // A mesma ordem do resto do sistema: as equipes (sempre na mesma
    // sequência) e só depois a conta. Ao contrário, um aceite de convite ao
    // mesmo tempo travaria os dois.
    const antes = await vinculosDe(tx, contaId, contexto);
    const travadas = antes.map((v) => v.organizacaoId).sort();
    for (const id of travadas) await travarEquipe(tx, id);
    const conta = await travarConta(tx, contaId);
    if (!conta || !liberavel(conta)) return "nao-encontrada";
    const vinculos = await vinculosDe(tx, contaId, contexto);
    if (vinculos.some((v) => !travadas.includes(v.organizacaoId))) {
      return "mudou";
    }

    // Tudo conferido antes da primeira escrita.
    // Defesa para dados antigos: hoje toda empresa tem um Master com e-mail, e
    // uma conta de CPF nunca é o único. Não se recusa, para o CPF não ficar
    // impossível de liberar; mas quem libera precisa saber.
    const semMaster: string[] = [];
    for (const v of vinculos) {
      const empresa = await situacaoNaEmpresa(tx, contaId, v);
      if (!empresa.ficaSemMaster) continue;
      // Sozinha na empresa, ninguém fica órfão.
      if (
        empresa.outrasPessoas > 0 &&
        !consentimento.semMaster.includes(v.organizacaoId)
      ) {
        return "falta-aceitar";
      }
      semMaster.push(v.organizacaoId);
    }

    for (const v of vinculos) {
      await comContexto(
        { usuarioId: contaId, organizacaoId: v.organizacaoId },
        async (interna) => {
          // O convite não sobrevive a quem o fez.
          const cancelados = await interna
            .delete(convite)
            .where(eq(convite.criadoPor, contaId))
            .returning({ id: convite.id });
          // Quem age é a plataforma: a empresa não vê quem nem de onde.
          const comum = {
            organizacaoId: v.organizacaoId,
            atorUsuarioId: null,
          };
          for (const { id } of cancelados) {
            await registrarAuditoria(interna, {
              ...comum,
              acao: "convite.cancelado",
              alvoTipo: "convite",
              alvoId: id,
              dados: { motivo: "a conta de quem convidou foi apagada" },
            });
          }
          await registrarAuditoria(interna, {
            ...comum,
            acao: "pessoa.conta_apagada",
            alvoTipo: "membro",
            alvoId: v.id,
          });
        },
        tx,
      );
    }

    await tx.delete(session).where(eq(session.userId, contaId));
    await apagarAparelhos(contaId, tx);
    await tx.delete(user).where(eq(user.id, contaId));
    await registrarAuditoria(tx, {
      organizacaoId: null,
      atorUsuarioId: superAdminId,
      acao: "superadmin.cpf_liberado",
      alvoTipo: "usuario",
      alvoId: contaId,
      // Só a plataforma lê esta linha: pode dizer quais empresas.
      dados: {
        origem: quem.origem,
        empresas: vinculos.length,
        ...(semMaster.length > 0 && { empresasSemMaster: semMaster }),
      },
      ip,
    });
    cpfApagado = conta.username;
    return "liberada";
  });

  // Senão o próximo cadastro deste CPF herdaria o bloqueio por senha errada.
  // A conta já foi apagada: falhar aqui faria o comando dizer que nada deu certo.
  if (cpfApagado) {
    await limparTentativas(contadorDaConta(cpfApagado)).catch(() => {
      console.error(
        "[cpf] liberado, mas as tentativas de senha não foram zeradas",
      );
    });
  }
  return resultado;
}

const RECADOS: Record<Liberacao, string> = {
  liberada: "CPF liberado. A conta, as sessões e os aparelhos foram apagados.",
  "nao-encontrada": "A conta não existe mais. Nada foi alterado.",
  "sem-permissao": "Só o super admin libera um CPF. Nada foi alterado.",
  "falta-aceitar":
    "Uma empresa ficaria sem Master e isso não foi confirmado. Rode de novo. Nada foi alterado.",
  mudou: "Os vínculos mudaram agora há pouco. Rode de novo. Nada foi alterado.",
};

/** O diálogo do comando. True se o CPF foi liberado. */
export async function liberarCpfNoTerminal(
  terminal: Terminal,
): Promise<boolean> {
  const cpf = await terminal.perguntarEmSegredo("CPF (não aparece na tela): ");
  const quem = { origem: "comando no servidor" } as const;
  const conta = await procurarContaDeCpf(cpf, quem);
  if (!conta) {
    terminal.dizer(
      "Não há conta de CPF que possa ser liberada com esse número. Nada foi alterado.",
    );
    return false;
  }
  terminal.dizer(`Nome: ${conta.nomeMascarado}`);
  if (conta.empresas.length === 0) terminal.dizer("Sem empresa.");
  for (const e of conta.empresas) terminal.dizer(`Empresa: ${e.nome}`);
  for (const e of conta.empresas.filter((e) => e.outrasPessoas === 0)) {
    terminal.dizer(
      `ATENÇÃO: a empresa ${e.nome} vai ficar sem ninguém. Os dados dela continuam guardados, sem acesso.`,
    );
  }
  const orfas = conta.empresas.filter(
    (e) => e.ficaSemMaster && e.outrasPessoas > 0,
  );
  for (const e of orfas) {
    terminal.dizer(
      `ATENÇÃO: a empresa ${e.nome} vai ficar sem Master. Além desta conta, há ${e.outrasPessoas} pessoa(s) nela. Ela já estava fora da regra de ter um Master que entra com e-mail.`,
    );
  }
  const confirmacao = await terminal.perguntar(
    "A conta será apagada e não volta. Digite LIBERAR para confirmar: ",
  );
  if (confirmacao.trim() !== "LIBERAR") {
    terminal.dizer("Não confirmado. Nada foi alterado.");
    return false;
  }
  if (orfas.length > 0) {
    const aceite = await terminal.perguntar(
      "Digite SEM MASTER para aceitar que a empresa fique sem Master: ",
    );
    if (aceite.trim() !== "SEM MASTER") {
      terminal.dizer("Não confirmado. Nada foi alterado.");
      return false;
    }
  }
  const resultado = await liberarContaDeCpf(conta.contaId, quem, {
    semMaster: orfas.map((e) => e.organizacaoId),
  });
  terminal.dizer(RECADOS[resultado]);
  return resultado === "liberada";
}
