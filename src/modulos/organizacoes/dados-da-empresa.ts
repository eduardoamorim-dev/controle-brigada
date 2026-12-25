import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { comContexto } from "@/db/cliente";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { temControle } from "@/modulos/identidade/caracteres";
import {
  contadorDosDadosDaEmpresa,
  descreverEspera,
  reservarTentativa,
} from "@/modulos/identidade/limite";
import { contextoDe, naFila } from "./equipe";
import { type Ator, exigir } from "./pode";
import { RegraDeNegocio } from "./regra";
import { organizacao } from "./schema";

// Os dados da empresa: hoje só o nome. PROVISÓRIO: CNPJ, cidade e UF entram
// depois, com migração. Para isso bastam três lugares: `Dados`, `ler` e
// `CAMPOS`; a ficha de versão, a comparação e a auditoria saem deles.

/** Só quem pode editar os dados os lê aqui. PROVISÓRIO. */
const EDITAR = "empresa.dados";

export const EMPRESA_MUDOU =
  "Os dados da empresa mudaram enquanto você editava. Recarregue a página para ver como ficaram.";

/** O campo da recusa do freio. */
export const MUITAS_GRAVACOES = "muitas_gravacoes";

export type Dados = { nome: string };
export const CAMPOS = ["nome"] as const satisfies readonly (keyof Dados)[];

/**
 * A empresa não tem coluna de versão (seria migração). A ficha é um resumo do
 * que a tela leu: se outra pessoa gravou no meio, não bate. Quem mudou e
 * desmudou (A, B, A) passa, e não faz mal: o que a tela leu é o que está lá.
 */
export const versaoDosDados = (d: Dados) =>
  createHash("sha256")
    .update(JSON.stringify(CAMPOS.map((c) => d[c])))
    .digest("hex")
    .slice(0, 16);

const INVISIVEIS = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

function lerNome(valor: unknown): string {
  // Nome de empresa é texto simples: sem os caracteres que não se veem nem os
  // que invertem a leitura, e com os espaços dobrados em um.
  const nome =
    typeof valor === "string"
      ? valor.replace(INVISIVEIS, "").replace(/\s+/gu, " ").trim()
      : "";
  if (nome.length < 2 || temControle(nome)) {
    throw new RegraDeNegocio("Informe o nome da empresa.", "nome");
  }
  if (nome.length > 120) {
    throw new RegraDeNegocio("O nome vai até 120 letras.", "nome");
  }
  return nome;
}

const ler = (dados: { nome: unknown }): Dados => ({
  nome: lerNome(dados.nome),
});

export async function dadosDaEmpresa(ator: Ator) {
  exigir(ator, EDITAR, {});
  return comContexto(contextoDe(ator), async (tx) => {
    const [atual] = await tx
      .select({ nome: organizacao.nome })
      .from(organizacao)
      .where(eq(organizacao.id, ator.organizacaoId));
    return { ...atual, versao: versaoDosDados(atual) };
  });
}

export async function editarDadosDaEmpresa(
  ator: Ator,
  dados: { nome: string; versao: string },
  ip: string,
): Promise<{ mudou: boolean } & Dados> {
  exigir(ator, EDITAR, {});
  const novos = ler(dados);
  // O freio vem antes da fila de gravação da empresa, e só conta quem pode
  // editar e mandou um nome válido. Conta toda tentativa, grave ou não: a que
  // não grava também ocupa a fila.
  const freio = await reservarTentativa(contadorDosDadosDaEmpresa(ator));
  if (!freio.liberado) {
    throw new RegraDeNegocio(
      `Você gravou os dados da empresa vezes demais em pouco tempo. Tente de novo em ${descreverEspera(freio.espera)}.`,
      MUITAS_GRAVACOES,
    );
  }
  return naFila(ator, async (tx, ator) => {
    // De novo, com as permissões lidas já na fila.
    exigir(ator, EDITAR, {});
    const [atual] = await tx
      .select({ nome: organizacao.nome })
      .from(organizacao)
      .where(eq(organizacao.id, ator.organizacaoId));
    if (!atual || dados.versao !== versaoDosDados(atual)) {
      throw new RegraDeNegocio(EMPRESA_MUDOU);
    }
    const mudaram = CAMPOS.filter((c) => novos[c] !== atual[c]);
    // Com o que ficou gravado: a tela troca "  Acme  " pelo nome limpo.
    if (mudaram.length === 0) return { mudou: false, ...novos };
    const gravadas = await tx
      .update(organizacao)
      .set(novos)
      .where(eq(organizacao.id, ator.organizacaoId))
      .returning({ id: organizacao.id });
    // A regra de isolamento recusa em silêncio: zero linhas, sem erro.
    if (gravadas.length !== 1) throw new RegraDeNegocio(EMPRESA_MUDOU);
    await registrarAuditoria(tx, {
      organizacaoId: ator.organizacaoId,
      atorUsuarioId: ator.usuarioId,
      acao: "empresa.dados_editados",
      alvoTipo: "organizacao",
      alvoId: ator.organizacaoId,
      // O nome da empresa não é segredo: fica o antes e o depois do que mudou.
      dados: {
        campos: mudaram,
        antes: Object.fromEntries(mudaram.map((c) => [c, atual[c]])),
        depois: Object.fromEntries(mudaram.map((c) => [c, novos[c]])),
      },
      ip,
    });
    return { mudou: true, ...novos };
  });
}
