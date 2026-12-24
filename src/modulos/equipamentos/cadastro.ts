import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import type { Transacao } from "@/db/cliente";
import { temControle } from "@/modulos/identidade/caracteres";
import { naFila } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { DADO, lerAtributos, TEXTO_LIVRE } from "./atributos";
import {
  acharUm,
  anotar,
  auditar,
  destino,
  EDITAR,
  exigirEmAlgumLugar,
  exigirNaoRetirado,
  guardarEnvio,
  jaEnviado,
  lerChave,
  lerId,
  SEM_ESTE,
} from "./comum";
import {
  CADASTRO_POR_VEZ,
  chaveDoCodigo,
  conferirDatas,
  type Data,
  DO_TIPO,
  EQUIPAMENTOS_POR_EMPRESA,
  ehCodigo,
  faixaDeCodigos,
  hojeEmBrasilia,
  ordemDoCodigo,
  type Prazo,
  prazosDe,
  TIPOS,
  type Tipo,
} from "./regras";
import { equipamento, prazo } from "./schema";

export type Datas = { feitoEm?: string | null; venceEm?: string | null };

export type NovosEquipamentos = {
  /** Um uuid por formulário aberto: o mesmo envio de novo não cria outra vez. */
  chave: string;
  tipo: string;
  quantidade: number;
  codigo: string;
  localId: string;
  atributos: Record<string, unknown>;
  referencia?: string;
  observacao?: string;
  prazos?: Partial<Record<Prazo, Datas>>;
  /** O que muda de um para outro, na ordem dos códigos. */
  cada?: { referencia?: string; selo?: string }[];
};

export function lerTexto(
  valor: string | undefined,
  maximo: number,
  campo: string,
): string | null {
  const limpo = valor?.trim() ?? "";
  // A observação pode ter mais de uma linha.
  if (limpo.length > maximo || temControle(limpo.replace(/[\r\n]/g, " "))) {
    throw new RegraDeNegocio(`Use no máximo ${maximo} letras.`, campo);
  }
  return limpo || null;
}

function lerCodigo(valor: string): string {
  const codigo = valor.trim();
  if (!codigo) throw new RegraDeNegocio("Informe um código.", "codigo");
  if (!ehCodigo(codigo)) {
    throw new RegraDeNegocio(
      "Use até 30 letras sem acento, números, ponto, hífen ou barra.",
      "codigo",
    );
  }
  return codigo;
}

function atributosDe(tipo: Tipo, dados: unknown) {
  const lido = lerAtributos(tipo, dados);
  if ("campo" in lido) {
    throw new RegraDeNegocio(lido.mensagem, `${DADO}${lido.campo}`);
  }
  return lido.atributos;
}

const comPrefixo = (atributos: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(atributos).map(([k, v]) => [`${DADO}${k}`, v]),
  );

/** Só o que mudou: antes e depois, ou só "mudou" no texto livre. */
function diferencas(
  antes: Record<string, unknown>,
  depois: Record<string, unknown>,
) {
  return Object.fromEntries(
    Object.keys({ ...antes, ...depois })
      .filter((k) => (antes[k] ?? null) !== (depois[k] ?? null))
      .map((k) => [
        k,
        TEXTO_LIVRE.has(k)
          ? { mudou: true }
          : { antes: antes[k] ?? null, depois: depois[k] ?? null },
      ]),
  );
}

/** O próximo número do prefixo do tipo, contando os retirados. */
export async function proximoNumero(
  tx: Transacao,
  tipo: Tipo,
): Promise<string> {
  const { prefixo } = DO_TIPO[tipo];
  // Até 6 algarismos: um EXT-999999999999 digitado à mão não arrasta a
  // sequência para lá.
  const padrao = `^${prefixo}-[0-9]{1,6}$`;
  const [linha] = await tx
    .select({
      maior: sql<
        string | null
      >`max(substring(${equipamento.codigoChave} from '[0-9]+$')::int)`,
    })
    .from(equipamento)
    .where(sql`${equipamento.codigoChave} ~ ${padrao}`);
  let proximo = Number(linha.maior ?? 0) + 1;
  // Acima dos 6 algarismos pode haver uma sequência já usada.
  if (proximo > 999_999) proximo = await primeiroLivreNoAlto(tx, prefixo);
  return `${prefixo}-${String(proximo).padStart(3, "0")}`;
}

/**
 * O primeiro número livre de um milhão para cima, em uma consulta só. Procurar
 * um por um, com milhares usados, segurava a fila da empresa por meio minuto.
 */
async function primeiroLivreNoAlto(
  tx: Transacao,
  prefixo: string,
): Promise<number> {
  const padrao = `^${prefixo}-[1-9][0-9]{6,14}$`;
  // "lead" acha o fim da primeira sequência com uma ordenação; um "not exists"
  // viraria um laço dentro de outro quando a estatística está velha.
  const { rows } = await tx.execute(sql`
    with usados as (
      select substring(${equipamento.codigoChave} from '[0-9]+$')::bigint as n
        from ${equipamento}
       where ${equipamento.codigoChave} ~ ${padrao}
    ), pares as (
      select n, lead(n) over (order by n) as seguinte from usados
    )
    select case
      when exists (select 1 from usados where n = 1000000)
      then (select min(n) + 1 from pares where seguinte is distinct from n + 1)
      else 1000000
    end::text as livre`);
  return Number((rows[0] as { livre: string }).livre);
}

async function exigirCodigosLivres(
  tx: Transacao,
  codigos: string[],
  menos?: string,
) {
  const [usado] = await tx
    .select({ codigo: equipamento.codigo })
    .from(equipamento)
    .where(
      and(
        inArray(equipamento.codigoChave, codigos.map(chaveDoCodigo)),
        menos ? ne(equipamento.id, menos) : undefined,
      ),
    )
    .limit(1);
  if (!usado) return;
  throw new RegraDeNegocio(
    `O código ${usado.codigo} já está em uso.`,
    "codigo",
  );
}

/** As chaves dos códigos que já existem na empresa, em uso ou retirados. */
export async function codigosEmUso(
  tx: Transacao,
  codigos: string[],
): Promise<Set<string>> {
  if (codigos.length === 0) return new Set();
  const usados = await tx
    .select({ chave: equipamento.codigoChave })
    .from(equipamento)
    .where(inArray(equipamento.codigoChave, codigos.map(chaveDoCodigo)));
  return new Set(usados.map((u) => u.chave));
}

export async function exigirQueCaibam(tx: Transacao, quantidade: number) {
  const jaTem = await tx.$count(equipamento);
  if (jaTem + quantidade > EQUIPAMENTOS_POR_EMPRESA) {
    throw new RegraDeNegocio(
      "A empresa pode ter até 20.000 equipamentos, contando os retirados.",
    );
  }
}

export type Novo = {
  tipo: Tipo;
  codigo: string;
  localId: string;
  edificacaoId: string;
  referencia: string | null;
  observacao: string | null;
  atributos: Record<string, string | number>;
  prazos: { tipo: Prazo; feitoEm: string | null; venceEm: string | null }[];
};

/**
 * Grava equipamentos já conferidos, com os prazos e a linha "cadastrado" do
 * histórico de cada um. O cadastro pela tela e a importação passam por aqui:
 * o que nasce de um jeito nasce igual do outro.
 */
export async function inserir(
  tx: Transacao,
  ator: Ator,
  novos: Novo[],
): Promise<string[]> {
  const { organizacaoId } = ator;
  const ids = novos.map(() => randomUUID());
  await tx.insert(equipamento).values(
    novos.map(({ prazos: _, codigo, ...novo }, i) => ({
      ...novo,
      id: ids[i],
      organizacaoId,
      codigo,
      codigoChave: chaveDoCodigo(codigo),
      codigoOrdem: ordemDoCodigo(codigo),
      qr: randomBytes(12).toString("base64url"),
    })),
  );
  const prazos = novos.flatMap((novo, i) =>
    novo.prazos.map((p) => ({ ...p, organizacaoId, equipamentoId: ids[i] })),
  );
  if (prazos.length > 0) await tx.insert(prazo).values(prazos);
  await anotar(
    tx,
    ator,
    "cadastrado",
    ids.map((equipamentoId) => ({ equipamentoId })),
  );
  return ids;
}

/** Um ou vários iguais no mesmo local. Ou entram todos, ou nenhum. */
export async function adicionarEquipamentos(
  ator: Ator,
  dados: NovosEquipamentos,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
): Promise<{ ids: string[]; codigos: string[] }> {
  exigirEmAlgumLugar(ator, EDITAR);
  const { quantidade } = dados;
  if (
    !Number.isInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > CADASTRO_POR_VEZ ||
    (dados.cada?.length ?? 0) > CADASTRO_POR_VEZ
  ) {
    throw new RegraDeNegocio("Informe um número de 1 a 50.", "quantidade");
  }
  const chave = lerChave(dados.chave);
  const tipo = TIPOS.find((t) => t === dados.tipo);
  if (!tipo) throw new RegraDeNegocio("Escolha o tipo.", "tipo");
  const localId = lerId(dados.localId, "Escolha o local.", "localId");
  const atributos = atributosDe(tipo, dados.atributos);
  const referencia = lerTexto(dados.referencia, 120, "referencia");
  const observacao = lerTexto(dados.observacao, 500, "observacao");
  const primeiro = lerCodigo(dados.codigo);
  const codigos = faixaDeCodigos(primeiro, quantidade);
  if (!codigos) {
    throw new RegraDeNegocio(
      /\d$/.test(primeiro)
        ? "Com esta quantidade, os códigos passam de 30 letras. Use um código mais curto."
        : "Para adicionar vários, o código precisa terminar em número.",
      "codigo",
    );
  }
  const cada = codigos.map((codigo, i) => {
    // O erro diz de qual dos vários é.
    const ler = (campo: "selo" | "referencia", maximo: number) => {
      try {
        return lerTexto(dados.cada?.[i]?.[campo], maximo, campo);
      } catch (erro) {
        if (!(erro instanceof RegraDeNegocio)) throw erro;
        throw new RegraDeNegocio(
          `${codigo}: ${erro.message}`,
          `cada.${i}.${campo}`,
        );
      }
    };
    const selo = tipo === "extintor" ? ler("selo", 40) : null;
    return {
      referencia: ler("referencia", 120) ?? referencia,
      atributos: selo ? { ...atributos, selo } : atributos,
    };
  });
  const prazos = prazosDe(tipo, atributos).map((qual) => {
    const feitoEm = dados.prazos?.[qual]?.feitoEm || null;
    const venceEm = dados.prazos?.[qual]?.venceEm || null;
    const falha = conferirDatas(qual, { feitoEm, venceEm }, hoje);
    if (falha) {
      throw new RegraDeNegocio(falha.mensagem, `${qual}.${falha.campo}`);
    }
    return { tipo: qual, feitoEm, venceEm };
  });

  const pedido = {
    chave,
    acao: "adicionar",
    destinoId: localId,
    conteudo: { tipo, codigos, atributos, observacao, cada, prazos },
  } as const;

  return naFila(ator, async (tx, ator) => {
    const repetido = await jaEnviado(tx, ator, pedido);
    if (repetido) return { ids: repetido.ids, codigos: repetido.codigos };

    const onde = await destino(tx, ator, EDITAR, localId);
    await exigirQueCaibam(tx, quantidade);
    await exigirCodigosLivres(tx, codigos);

    const ids = await inserir(
      tx,
      ator,
      codigos.map((codigo, i) => ({
        ...cada[i],
        tipo,
        codigo,
        localId,
        edificacaoId: onde.edificacaoId,
        observacao,
        prazos,
      })),
    );
    await guardarEnvio(tx, ator, pedido, ids, codigos);
    await auditar(tx, ator, ip, "equipamento.adicionado", ids, {
      tipo,
      codigos,
      localId,
    });
    return { ids, codigos };
  });
}

export type Edicao = {
  versao: number;
  codigo: string;
  referencia?: string;
  observacao?: string;
  atributos: Record<string, unknown>;
};

/** Corrige os dados. O tipo não muda; prazo muda por serviço ou correção. */
export async function editarEquipamento(
  ator: Ator,
  id: string,
  dados: Edicao,
  ip: string,
): Promise<{ codigo: string; mudouCodigo: boolean }> {
  exigirEmAlgumLugar(ator, EDITAR);
  lerId(id, SEM_ESTE);
  const codigo = lerCodigo(dados.codigo);
  const referencia = lerTexto(dados.referencia, 120, "referencia");
  const observacao = lerTexto(dados.observacao, 500, "observacao");

  return naFila(ator, async (tx, ator) => {
    const atual = await acharUm(tx, ator, EDITAR, id, dados.versao);
    exigirNaoRetirado([atual]);
    const atributos = atributosDe(atual.tipo, dados.atributos);
    const mudouCodigo = codigo !== atual.codigo;
    const mudancas = diferencas(
      {
        codigo: atual.codigo,
        referencia: atual.referencia,
        observacao: atual.observacao,
        ...comPrefixo(atual.atributos),
      },
      { codigo, referencia, observacao, ...comPrefixo(atributos) },
    );
    // Salvar sem mudar nada não conta como edição.
    if (Object.keys(mudancas).length === 0) return { codigo, mudouCodigo };
    if (mudouCodigo) {
      await exigirCodigosLivres(tx, [codigo], id);
    }
    await tx
      .update(equipamento)
      .set({
        codigo,
        codigoChave: chaveDoCodigo(codigo),
        codigoOrdem: ordemDoCodigo(codigo),
        referencia,
        observacao,
        atributos,
        versao: atual.versao + 1,
      })
      .where(eq(equipamento.id, id));

    // O conjunto de prazos segue os dados (CO₂, mangueiras, central).
    const quais = prazosDe(atual.tipo, atributos);
    await tx
      .update(prazo)
      .set({ ativo: false })
      .where(
        and(
          eq(prazo.equipamentoId, id),
          quais.length > 0 ? notInArray(prazo.tipo, quais) : undefined,
        ),
      );
    if (quais.length > 0) {
      await tx
        .insert(prazo)
        .values(
          quais.map((tipo) => ({
            organizacaoId: ator.organizacaoId,
            equipamentoId: id,
            tipo,
          })),
        )
        .onConflictDoUpdate({
          target: [prazo.equipamentoId, prazo.tipo],
          set: { ativo: true },
        });
    }
    const dadosDoEvento = { mudancas };
    await anotar(tx, ator, "editado", [
      { equipamentoId: id, dados: dadosDoEvento },
    ]);
    await auditar(tx, ator, ip, "equipamento.editado", [id], dadosDoEvento);
    return { codigo, mudouCodigo };
  });
}
