import "server-only";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transacao } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { temControle } from "@/modulos/identidade/caracteres";
import { EMPRESA, naEquipe, permissoesDoCargo } from "./equipe";
import { ehPermissao, type Permissao } from "./permissoes";
import { type Ator, exigir, podeConceder } from "./pode";
import { RegraDeNegocio } from "./regra";
import { atribuicaoCargo, cargo, cargoPermissao, convite } from "./schema";
import { versaoDoCargo } from "./versao-do-cargo";

export type DadosDoCargo = {
  nome: string;
  descricao: string;
  permissoes: string[];
};

const semControle = (v: string) => !temControle(v);

function ler(dados: DadosDoCargo) {
  const nome = z
    .string()
    .trim()
    .min(2)
    .max(60)
    .refine(semControle)
    .safeParse(dados.nome);
  if (!nome.success) {
    throw new RegraDeNegocio("Informe o nome do cargo.", "nome");
  }
  const descricao = z
    .string()
    .trim()
    .max(200)
    .refine(semControle)
    .safeParse(dados.descricao);
  if (!descricao.success) {
    throw new RegraDeNegocio("Use no máximo 200 letras.", "descricao");
  }
  if (!dados.permissoes.every(ehPermissao)) {
    throw new RegraDeNegocio("Há uma permissão desconhecida.", "permissoes");
  }
  const marcadas = dados.permissoes as Permissao[];
  // Quem muda ou retira equipamento enxerga: grava o "Ver" junto, para o
  // formulário não mostrar desmarcado o que vale.
  const mexe = marcadas.some(
    (p) => p === "equipamentos.editar" || p === "equipamentos.excluir",
  );
  const permissoes = [
    ...new Set<Permissao>(mexe ? [...marcadas, "equipamentos.ver"] : marcadas),
  ];
  if (permissoes.length === 0) {
    throw new RegraDeNegocio("Marque pelo menos uma permissão.", "permissoes");
  }
  return { nome: nome.data, descricao: descricao.data || null, permissoes };
}

function exigirQueTenha(ator: Ator, permissoes: Permissao[]) {
  if (permissoes.some((p) => !podeConceder(ator, p, EMPRESA))) {
    throw new RegraDeNegocio(
      "Você não pode mexer em permissão que não tem.",
      "permissoes",
    );
  }
}

async function exigirNomeLivre(tx: Transacao, nome: string, menos?: string) {
  const iguais = await tx
    .select({ id: cargo.id })
    .from(cargo)
    .where(sql`lower(${cargo.nome}) = lower(${nome})`);
  if (iguais.some((c) => c.id !== menos)) {
    throw new RegraDeNegocio("Já existe um cargo com este nome.", "nome");
  }
}

async function cargoEditavel(tx: Transacao, cargoId: string) {
  const [atual] = z.guid().safeParse(cargoId).success
    ? await tx.select().from(cargo).where(eq(cargo.id, cargoId))
    : [];
  if (!atual) throw new RegraDeNegocio("Este cargo não existe mais.");
  if (atual.master) {
    throw new RegraDeNegocio("O Master não pode ser alterado nem excluído.");
  }
  return atual;
}

function gravarPermissoes(
  tx: Transacao,
  organizacaoId: string,
  cargoId: string,
  permissoes: Permissao[],
) {
  return tx
    .insert(cargoPermissao)
    .values(
      permissoes.map((permissao) => ({ organizacaoId, cargoId, permissao })),
    );
}

export async function criarCargo(
  ator: Ator,
  dados: DadosDoCargo,
  ip: string,
): Promise<{ id: string }> {
  exigir(ator, "empresa.cargos", {});
  const { nome, descricao, permissoes } = ler(dados);
  const { organizacaoId } = ator;

  return naEquipe(ator, "empresa.cargos", async (tx, _, ator) => {
    exigirQueTenha(ator, permissoes);
    await exigirNomeLivre(tx, nome);
    const [novo] = await tx
      .insert(cargo)
      .values({ organizacaoId, nome, descricao })
      .returning({ id: cargo.id });
    await gravarPermissoes(tx, organizacaoId, novo.id, permissoes);
    await registrarAuditoria(tx, {
      organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "cargo.criado",
      alvoTipo: "cargo",
      alvoId: novo.id,
      // A descrição é texto livre e a auditoria não se apaga: fica de fora.
      dados: { depois: { nome, permissoes } },
      ip,
    });
    return novo;
  });
}

export async function editarCargo(
  ator: Ator,
  cargoId: string,
  /** `versao` que a tela leu: recusa se outra pessoa salvou depois. */
  dados: DadosDoCargo & { versao: string },
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.cargos", {});
  const { nome, descricao, permissoes } = ler(dados);
  const { organizacaoId } = ator;

  await naEquipe(ator, "empresa.cargos", async (tx, _, ator) => {
    const atual = await cargoEditavel(tx, cargoId);
    const antes = await permissoesDoCargo(tx, atual);
    if (dados.versao !== versaoDoCargo({ ...atual, permissoes: antes })) {
      throw new RegraDeNegocio(
        "Este cargo mudou enquanto você editava. Recarregue a página para ver como ficou.",
      );
    }
    // Só o que muda precisa ser seu: dá para renomear um cargo maior que você.
    // Cargo antigo com Editar ou Retirar e sem Ver: o Ver que o servidor
    // acrescenta não muda o que o cargo faz, então não é cobrado de quem edita.
    const jaVia = antes.some(
      (p) => p === "equipamentos.editar" || p === "equipamentos.excluir",
    );
    exigirQueTenha(ator, [
      ...permissoes.filter(
        (p) => !antes.includes(p) && !(jaVia && p === "equipamentos.ver"),
      ),
      ...antes.filter((p) => !permissoes.includes(p)),
    ]);
    await exigirNomeLivre(tx, nome, cargoId);
    await tx
      .update(cargo)
      .set({ nome, descricao })
      .where(eq(cargo.id, cargoId));
    await tx.delete(cargoPermissao).where(eq(cargoPermissao.cargoId, cargoId));
    await gravarPermissoes(tx, organizacaoId, cargoId, permissoes);
    await registrarAuditoria(tx, {
      organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "cargo.editado",
      alvoTipo: "cargo",
      alvoId: cargoId,
      dados: {
        ...(descricao !== atual.descricao && { descricaoMudou: true }),
        antes: {
          nome: atual.nome,
          permissoes: antes,
        },
        depois: { nome, permissoes },
      },
      ip,
    });
  });
}

/**
 * Cargo em uso não some: quem o tem (ou foi convidado com ele) precisa ser
 * movido antes. A chave estrangeira com RESTRICT garante o mesmo no banco.
 */
export async function excluirCargo(
  ator: Ator,
  cargoId: string,
  ip: string,
): Promise<void> {
  exigir(ator, "empresa.cargos", {});

  await naEquipe(ator, "empresa.cargos", async (tx, _, ator) => {
    const atual = await cargoEditavel(tx, cargoId);
    const antes = await permissoesDoCargo(tx, atual);
    exigirQueTenha(ator, antes);

    const atribuicoes = await tx
      .select({ membroId: atribuicaoCargo.membroId })
      .from(atribuicaoCargo)
      .where(eq(atribuicaoCargo.cargoId, cargoId));
    const pessoas = new Set(atribuicoes.map((a) => a.membroId)).size;
    if (pessoas > 0) {
      throw new RegraDeNegocio(
        `${pessoas === 1 ? "1 pessoa tem" : `${pessoas} pessoas têm`} este cargo. Dê outro cargo antes de excluir.`,
      );
    }
    if (await tx.$count(convite, eq(convite.cargoId, cargoId))) {
      throw new RegraDeNegocio(
        "Há convites pendentes com este cargo. Cancele ou mude o cargo deles antes.",
      );
    }
    await tx.delete(cargo).where(eq(cargo.id, cargoId));
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "cargo.excluido",
      alvoTipo: "cargo",
      alvoId: cargoId,
      dados: {
        antes: {
          nome: atual.nome,
          permissoes: antes,
        },
      },
      ip,
    });
  });
}
