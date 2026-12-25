import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { comContexto } from "@/db/cliente";
import { emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { registrarAuditoria } from "@/modulos/auditoria/registrar";
import { auditoria } from "@/modulos/auditoria/schema";
import { REGRAS } from "@/modulos/identidade/limite";
import { criarCargo } from "./cargos";
import {
  dadosDaEmpresa,
  EMPRESA_MUDOU,
  editarDadosDaEmpresa,
} from "./dados-da-empresa";
import type { Ator } from "./pode";
import { RegraDeNegocio } from "./regra";
import { atribuicaoCargo, membro, organizacao, unidade } from "./schema";
import { carregarContextoDaEmpresa, criarOrganizacao } from "./servico";

vi.mock("server-only", () => ({}));

// Sem limpar no fim: o banco da rodada é apagado inteiro.
const ip = ipAleatorio();

async function atorDe(usuarioId: string) {
  const contexto = await carregarContextoDaEmpresa(usuarioId);
  if (!contexto) throw new Error("sem contexto");
  return contexto;
}

async function empresa(nome: string) {
  const { id } = await criarContaConfirmada(emailAleatorio(), "senha-longa-1");
  await criarOrganizacao({
    usuarioId: id,
    nomeDaEmpresa: nome,
    nomeDaUnidade: "Matriz",
    ip,
  });
  return (await atorDe(id)).ator;
}

/** Alguém da empresa com as permissões dadas, na empresa inteira. */
async function pessoa(dono: Ator, permissoes: string[], unidadeId?: string) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const { id: usuarioId } = await criarContaConfirmada(
    emailAleatorio(),
    "senha-longa-1",
  );
  const { organizacaoId } = dono;
  await comContexto(dono, async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId })
      .returning();
    await tx
      .insert(atribuicaoCargo)
      .values({ organizacaoId, membroId: m.id, cargoId, unidadeId });
  });
  return (await atorDe(usuarioId)).ator;
}

const recusa = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "ok";
  } catch (erro) {
    return (erro as Error).message;
  }
};

const registros = (ator: Ator) =>
  comContexto(ator, (tx) =>
    tx
      .select({ dados: auditoria.dados, autor: auditoria.atorUsuarioId })
      .from(auditoria)
      .where(eq(auditoria.acao, "empresa.dados_editados")),
  );

describe("dados da empresa", () => {
  it("quem pode muda o nome, e a auditoria guarda o antes e o depois", async () => {
    const dono = await empresa("Metalúrgica Antiga");
    const lido = await dadosDaEmpresa(dono);
    expect(lido.nome).toBe("Metalúrgica Antiga");
    expect(
      await editarDadosDaEmpresa(
        dono,
        { nome: "  Metalúrgica   Nova ", versao: lido.versao },
        ip,
      ),
    ).toEqual({ mudou: true, nome: "Metalúrgica Nova" });
    expect((await dadosDaEmpresa(dono)).nome).toBe("Metalúrgica Nova");
    expect((await atorDe(dono.usuarioId)).organizacao.nome).toBe(
      "Metalúrgica Nova",
    );
    const gravados = await registros(dono);
    // Só isto, e o nome como ficou gravado, não como foi digitado.
    expect(gravados).toEqual([
      {
        dados: {
          campos: ["nome"],
          antes: { nome: "Metalúrgica Antiga" },
          depois: { nome: "Metalúrgica Nova" },
        },
        autor: dono.usuarioId,
      },
    ]);
    // E a trilha mostra os dois.
    const trilha = await listarAuditoria(dono, { periodo: "tudo" });
    expect(
      trilha.itens.find((i) => i.acao === "empresa.dados_editados")?.campos,
    ).toMatchObject({ de: "Metalúrgica Antiga", para: "Metalúrgica Nova" });
  });

  it("registro antigo, sem os valores, continua legível", async () => {
    const dono = await empresa("Antes da mudança");
    await comContexto(dono, (tx) =>
      registrarAuditoria(tx, {
        organizacaoId: dono.organizacaoId,
        atorUsuarioId: dono.usuarioId,
        acao: "empresa.dados_editados",
        alvoTipo: "organizacao",
        alvoId: dono.organizacaoId,
        dados: { campos: ["nome"] },
        ip,
      }),
    );
    const trilha = await listarAuditoria(dono, { periodo: "tudo" });
    expect(
      trilha.itens.find((i) => i.acao === "empresa.dados_editados")?.campos,
    ).toMatchObject({ de: null, para: null });
  });

  it("a ficha velha recusa; o mesmo nome não grava nem audita", async () => {
    const dono = await empresa("Padaria");
    const { versao } = await dadosDaEmpresa(dono);
    await editarDadosDaEmpresa(dono, { nome: "Padaria Central", versao }, ip);
    // A outra aba ainda tem o que leu antes.
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(dono, { nome: "Padaria Sul", versao }, ip),
      ),
    ).toBe(EMPRESA_MUDOU);
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(dono, { nome: "Padaria Sul", versao: "" }, ip),
      ),
    ).toBe(EMPRESA_MUDOU);
    const atual = await dadosDaEmpresa(dono);
    expect(
      await editarDadosDaEmpresa(
        dono,
        // Com espaços a mais: é o mesmo nome, e volta limpo para a tela.
        { nome: "  Padaria   Central ", versao: atual.versao },
        ip,
      ),
    ).toEqual({ mudou: false, nome: "Padaria Central" });
    expect(await registros(dono)).toHaveLength(1);
  });

  it("dois ao mesmo tempo: um grava, o outro relê", async () => {
    const dono = await empresa("Oficina");
    const { versao } = await dadosDaEmpresa(dono);
    const r = await Promise.all(
      ["Oficina A", "Oficina B", "Oficina C"].map((nome) =>
        recusa(() => editarDadosDaEmpresa(dono, { nome, versao }, ip)),
      ),
    );
    expect(r.filter((x) => x === "ok")).toHaveLength(1);
    expect(r.filter((x) => x === EMPRESA_MUDOU)).toHaveLength(2);
    expect(await registros(dono)).toHaveLength(1);
  });

  it("nome: tamanho, e nada que não se veja", async () => {
    const dono = await empresa("Hotel");
    const com = async (nome: string) => {
      const { versao } = await dadosDaEmpresa(dono);
      return recusa(() => editarDadosDaEmpresa(dono, { nome, versao }, ip));
    };
    const vazio = "Informe o nome da empresa.";
    expect(await com("")).toBe(vazio);
    expect(await com("A")).toBe(vazio);
    // Largura zero e espaços não fazem um nome.
    expect(await com("\u200b\u200b \u2060")).toBe(vazio);
    expect(await com("Ho\u0000tel")).toBe(vazio);
    expect(await com("x".repeat(121))).toBe("O nome vai até 120 letras.");
    expect(await com("x".repeat(120))).toBe("ok");
    // Os que invertem a leitura e os invisíveis saem do que é gravado.
    expect(await com("Hotel \u202eluzA\u202c\u200b Mar")).toBe("ok");
    expect((await dadosDaEmpresa(dono)).nome).toBe("Hotel luzA Mar");
  });

  it("sem a permissão na empresa inteira, nem lê nem grava", async () => {
    const dono = await empresa("Clínica");
    const { versao } = await dadosDaEmpresa(dono);
    const semPermissao = "Você não tem permissão para fazer isso.";
    const outra = await pessoa(dono, ["empresa.estrutura", "empresa.cargos"]);
    expect(await recusa(() => dadosDaEmpresa(outra))).toBe(semPermissao);
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(outra, { nome: "Tomada", versao }, ip),
      ),
    ).toBe(semPermissao);
    // Só numa unidade não basta: os dados são da empresa inteira.
    const [matriz] = await comContexto(dono, (tx) => tx.select().from(unidade));
    const daUnidade = await pessoa(dono, ["empresa.dados"], matriz.id);
    expect(await recusa(() => dadosDaEmpresa(daUnidade))).toBe(semPermissao);
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(daUnidade, { nome: "Tomada", versao }, ip),
      ),
    ).toBe(semPermissao);
    // Na empresa inteira, sem ser Master, lê e grava.
    const inteira = await pessoa(dono, ["empresa.dados"]);
    expect((await dadosDaEmpresa(inteira)).versao).toBe(versao);
    expect(
      await editarDadosDaEmpresa(inteira, { nome: "Clínica", versao }, ip),
    ).toEqual({ mudou: false, nome: "Clínica" });
    // Com a permissão, grava; perdida enquanto esperava, não grava mais.
    const pode = await pessoa(dono, ["empresa.dados"]);
    await comContexto(dono, (tx) =>
      tx
        .delete(atribuicaoCargo)
        .where(eq(atribuicaoCargo.membroId, pode.membroId)),
    );
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(pode, { nome: "Tomada", versao }, ip),
      ),
    ).toBe(semPermissao);
    expect((await dadosDaEmpresa(dono)).nome).toBe("Clínica");
    expect(await registros(dono)).toEqual([]);
  });

  it("uma empresa não lê nem muda a outra", async () => {
    const a = await empresa("Empresa A");
    const b = await empresa("Empresa B");
    const { versao } = await dadosDaEmpresa(a);
    // A ficha da A, usada pela B, não serve: a B só enxerga a si mesma.
    expect(
      await recusa(() =>
        editarDadosDaEmpresa(b, { nome: "Invadida", versao }, ip),
      ),
    ).toBe(EMPRESA_MUDOU);
    // Direto no banco, com o contexto da B: a regra de isolamento não acha a A.
    const mudadas = await comContexto(b, (tx) =>
      tx
        .update(organizacao)
        .set({ nome: "Invadida" })
        .where(eq(organizacao.id, a.organizacaoId))
        .returning({ id: organizacao.id }),
    );
    expect(mudadas).toEqual([]);
    const vistas = await comContexto(b, (tx) =>
      tx.select({ nome: organizacao.nome }).from(organizacao),
    );
    expect(vistas).toEqual([{ nome: "Empresa B" }]);
    expect((await dadosDaEmpresa(a)).nome).toBe("Empresa A");
  });
});

describe("o freio dos dados da empresa", () => {
  const { limite } = REGRAS.dadosDaEmpresa;
  const RECUSA =
    /^muitas_gravacoes: Você gravou os dados da empresa vezes demais em pouco tempo\. Tente de novo em \d+ (segundos?|minutos?)\.$/;
  const gravar = (quem: Ator, nome: string, versao: string) =>
    editarDadosDaEmpresa(quem, { nome, versao }, ip).then(
      (r) => (r.mudou ? "gravou" : "igual"),
      (erro: unknown) =>
        erro instanceof RegraDeNegocio && erro.campo
          ? `${erro.campo}: ${erro.message}`
          : (erro as Error).message,
    );
  const nomeDe = (dono: Ator) =>
    comContexto(dono, async (tx) => {
      const [o] = await tx
        .select({ nome: organizacao.nome })
        .from(organizacao)
        .where(eq(organizacao.id, dono.organizacaoId));
      return o.nome;
    });
  const edicoes = (dono: Ator) =>
    comContexto(dono, (tx) =>
      tx.$count(auditoria, eq(auditoria.acao, "empresa.dados_editados")),
    );

  it("em laço: dez gravam, a seguinte ouve a frase e não muda nada; a colega segue", async () => {
    const dono = await empresa("Laço 0");
    const colega = await pessoa(dono, ["empresa.dados"]);
    for (let i = 1; i <= limite; i++) {
      const { versao } = await dadosDaEmpresa(dono);
      expect(await gravar(dono, `Laço ${i}`, versao)).toBe("gravou");
    }
    const { versao } = await dadosDaEmpresa(dono);
    expect(await gravar(dono, "Laço a mais", versao)).toMatch(RECUSA);
    expect(await nomeDe(dono)).toBe(`Laço ${limite}`);
    expect(await edicoes(dono)).toBe(limite);
    // O freio é de quem grava: a colega, com a mesma permissão, grava.
    expect(await gravar(colega, "Da colega", versao)).toBe("gravou");
    expect(await nomeDe(dono)).toBe("Da colega");
  });

  it("muitas de uma vez: só as do limite chegam à fila, e uma grava", async () => {
    const dono = await empresa("Juntas 0");
    const { versao } = await dadosDaEmpresa(dono);
    // Em levas de seis, e não as dezoito de uma vez: cada chamada junta pede
    // uma conexão, e com a bateria inteira rodando o servidor não tem dez
    // sobrando (a chamada que não conecta não é freada nem grava, e a conta
    // saía errada). A segunda leva atravessa o limite com as seis juntas.
    const respostas: string[] = [];
    for (let leva = 0; leva < 3; leva++) {
      respostas.push(
        ...(await Promise.all(
          Array.from({ length: 6 }, (_, i) =>
            gravar(dono, `Juntas ${leva * 6 + i + 1}`, versao),
          ),
        )),
      );
    }
    expect(limite + 8).toBe(18);
    // Nenhuma resposta fora das três esperadas: erro de conexão aparece aqui,
    // com o texto dele, e não como recusa a menos.
    expect(
      respostas.filter(
        (r) => r !== "gravou" && r !== EMPRESA_MUDOU && !RECUSA.test(r),
      ),
    ).toEqual([]);
    const freadas = respostas.filter((r) => RECUSA.test(r));
    expect(freadas).toHaveLength(8);
    // Das que passaram, uma grava e as outras releem: a regra de antes.
    const passaram = respostas.filter((r) => !RECUSA.test(r));
    expect(passaram.filter((r) => r === "gravou")).toHaveLength(1);
    expect(passaram.filter((r) => r === EMPRESA_MUDOU)).toHaveLength(
      limite - 1,
    );
    expect(await edicoes(dono)).toBe(1);
  });

  it("só conta quem pode e mandou nome válido; o mesmo nome conta", async () => {
    const dono = await empresa("Conta 0");
    const semPermissao = await pessoa(dono, ["brigada.ver"]);
    const { versao } = await dadosDaEmpresa(dono);
    // Nada disto gasta vaga: recusa antes do freio.
    for (let i = 0; i < limite + 2; i++) {
      expect(await gravar(dono, "x", versao)).toBe(
        "nome: Informe o nome da empresa.",
      );
      expect(await gravar(semPermissao, "Outro", versao)).toBe(
        "Você não tem permissão para fazer isso.",
      );
    }
    // Gravar o mesmo nome não muda nada, mas ocupa a fila: conta.
    for (let i = 0; i < limite; i++) {
      expect(await gravar(dono, "Conta 0", versao)).toBe("igual");
    }
    expect(await gravar(dono, "Conta 1", versao)).toMatch(RECUSA);
    expect(await nomeDe(dono)).toBe("Conta 0");
  });
});
