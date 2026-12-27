"use server";

import { arvoreDaEdificacao } from "@/modulos/estrutura/consulta";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { agir as agirCom, texto, textos } from "@/modulos/organizacoes/agir";
import { AcessoNegado, type Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { DADO } from "./atributos";
import { adicionarEquipamentos, editarEquipamento } from "./cadastro";
import {
  JaGravado,
  MUDOU,
  Retirado,
  SEM_ESTE,
  SemPermissaoNoItem,
} from "./comum";
import * as consulta from "./consulta";
import { conferirPlanilha, importarPlanilha, type Previa } from "./importacao";
import * as operacoes from "./operacoes";
import { BYTES_DA_PLANILHA } from "./planilha";
import {
  type OrdemDaLista,
  PRAZOS,
  recadoDaImportacao,
  recadoDoCadastro,
  recadoDoServico,
  SELECAO_POR_VEZ,
  TIPOS,
} from "./regras";

// Tudo o que é exportado daqui é endereço público. As consultas ficam em
// consulta.ts e são chamadas pela página; no fim deste arquivo, as poucas que a
// tela pede depois de aberta.

export type EstadoDeEquipamentos = EstadoDoFormulario & {
  /**
   * O primeiro envio desta chave já valeu e este era diferente: mostrar o erro,
   * trocar a chave e deixar a pessoa conferir.
   */
  jaGravado?: true;
  /**
   * Vem com o `erro` que uma releitura resolve, para a tela não o reconhecer
   * pela frase. "versao": mudou desde que a tela leu. "indisponivel": o item
   * sumiu, saiu do alcance ou foi retirado de uso. "permissao": vê o item, mas não pode mexer nele.
   *
   * Atenção: quem perdeu a permissão em TODO lugar recebe a frase SEM código.
   * A tela não pode decidir se relê olhando só este campo.
   */
  recusa?: "versao" | "indisponivel" | "permissao";
  /** Do que acabou de ser criado, para acender na lista. */
  ids?: string[];
  /** Os códigos criados, na mesma ordem dos ids, para o recado. */
  codigos?: string[];
  /** Da importação: o que a conferência achou. Com erros, nada foi gravado. */
  previa?: Previa;
};

const PAGINA = "/equipamentos";

// Pela frase, que é uma constante do servidor: assim o código vale para todo
// lugar que a lança, hoje e depois.
const RECUSAS: Record<string, EstadoDeEquipamentos["recusa"]> = {
  [MUDOU]: "versao",
  [SEM_ESTE]: "indisponivel",
};

async function agir(
  operacao: (ator: Ator, ip: string) => Promise<EstadoDeEquipamentos>,
  valores?: Record<string, string>,
) {
  // O código desta não sai da frase: a mesma frase responde a quem não pode em
  // lugar nenhum e a quem escolheu um destino onde não pode, sem item no meio.
  let semPermissaoNoItem = false;
  // Nem a do retirado: a frase diz o código do item.
  let retirado = false;
  const resposta = await agirCom<EstadoDeEquipamentos>(
    PAGINA,
    async (ator, ip) => {
      try {
        return await operacao(ator, ip);
      } catch (erro) {
        semPermissaoNoItem = erro instanceof SemPermissaoNoItem;
        retirado = erro instanceof Retirado;
        if (!(erro instanceof JaGravado)) throw erro;
        return { erro: erro.message, jaGravado: true, valores };
      }
    },
    valores,
  );
  const recusa = semPermissaoNoItem
    ? "permissao"
    : retirado
      ? "indisponivel"
      : resposta.erro
        ? RECUSAS[resposta.erro]
        : undefined;
  return recusa ? { ...resposta, recusa } : resposta;
}

/** Os campos de texto como vieram, para a tela não perder o que foi digitado. */
const digitado = (f: FormData) =>
  Object.fromEntries(
    [...f.entries()].filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );

const dadosDoTipo = (valores: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(valores)
      .filter(([nome]) => nome.startsWith(DADO))
      .map(([nome, valor]) => [nome.slice(DADO.length), valor]),
  );

const datasDe = (f: FormData) =>
  Object.fromEntries(
    PRAZOS.map((p) => [
      p,
      {
        feitoEm: texto(f, `${p}.feitoEm`),
        venceEm: texto(f, `${p}.venceEm`),
      },
    ]),
  );

/**
 * Campos: `chave` (um uuid por formulário), `tipo`, `quantidade`, `codigo`,
 * `localId`, `referencia`, `observacao`, os do tipo como `dado.<campo>` (ver
 * atributos.ts; o erro volta com o mesmo nome),
 * `<prazo>.feitoEm`, `<prazo>.venceEm` e, um por equipamento e na ordem,
 * `cada.referencia` e `cada.selo`.
 */
export async function adicionar(_a: EstadoDeEquipamentos, f: FormData) {
  const valores = digitado(f);
  return agir(async (ator, ip) => {
    const referencias = textos(f, "cada.referencia");
    const selos = textos(f, "cada.selo");
    const tipo = TIPOS.find((t) => t === texto(f, "tipo"));
    const { ids, codigos } = await adicionarEquipamentos(
      ator,
      {
        chave: texto(f, "chave"),
        tipo: texto(f, "tipo"),
        quantidade: Number(texto(f, "quantidade") || "1"),
        codigo: texto(f, "codigo"),
        localId: texto(f, "localId"),
        atributos: dadosDoTipo(valores),
        referencia: texto(f, "referencia"),
        observacao: texto(f, "observacao"),
        prazos: datasDe(f),
        cada: Array.from(
          // Um a mais que o teto já basta para recusar.
          { length: Math.min(Math.max(referencias.length, selos.length), 51) },
          (_, i) => ({ referencia: referencias[i], selo: selos[i] }),
        ),
      },
      ip,
    );
    // Sem tipo válido o cadastro já teria recusado.
    const escolhido = texto(f, `${DADO}tipo`);
    return {
      aviso: tipo && recadoDoCadastro(tipo, codigos.length, escolhido),
      ids,
      codigos,
    };
  }, valores);
}

/** O arquivo do formulário, recusado pelo tamanho antes de ser lido. */
async function planilhaDe(f: FormData) {
  const arquivo = f.get("arquivo");
  if (!(arquivo instanceof Blob) || arquivo.size === 0) {
    throw new RegraDeNegocio("Escolha o arquivo da planilha.", "arquivo");
  }
  if (arquivo.size > BYTES_DA_PLANILHA) {
    throw new RegraDeNegocio(
      "O arquivo passa de 1 MB. Divida a planilha em arquivos menores.",
      "arquivo",
    );
  }
  return {
    tipo: texto(f, "tipo"),
    localId: texto(f, "localId"),
    arquivo: new Uint8Array(await arquivo.arrayBuffer()),
  };
}

/**
 * Primeira etapa da importação: confere e não grava. Campos: `tipo`,
 * `localId` e `arquivo` (CSV). Devolve `previa`; o que recusa o arquivo
 * inteiro volta em `campos.arquivo`, e o local, em `campos.localId`.
 */
export async function conferirImportacao(
  _a: EstadoDeEquipamentos,
  f: FormData,
): Promise<EstadoDeEquipamentos> {
  // Sem o `agir` daqui: nada mudou, a página não precisa reler.
  const { ator } = await exigirContexto();
  const ip = await ipDaRequisicao();
  try {
    return { previa: await conferirPlanilha(ator, await planilhaDe(f), ip) };
  } catch (erro) {
    if (erro instanceof RegraDeNegocio && erro.campo) {
      return { campos: { [erro.campo]: erro.message } };
    }
    if (erro instanceof RegraDeNegocio || erro instanceof AcessoNegado) {
      return { erro: erro.message };
    }
    throw erro;
  }
}

/**
 * Segunda etapa: o MESMO arquivo de novo, com `chave` (um uuid por
 * conferência aprovada). Grava tudo ou nada. Se o arquivo ou o banco mudaram
 * e há erro, devolve `previa` e não grava.
 */
export async function importarEquipamentos(
  _a: EstadoDeEquipamentos,
  f: FormData,
) {
  return agir(async (ator, ip) => {
    const planilha = await planilhaDe(f);
    const feito = await importarPlanilha(
      ator,
      { ...planilha, chave: texto(f, "chave") },
      ip,
    );
    if ("previa" in feito) return { previa: feito.previa };
    const tipo = TIPOS.find((t) => t === planilha.tipo);
    return {
      aviso: tipo && recadoDaImportacao(tipo, feito.codigos.length),
      ids: feito.ids,
      codigos: feito.codigos,
    };
  });
}

/** Campos: `id`, `versao`, `codigo`, `referencia`, `observacao` e `dado.<campo>`. */
export async function editar(_a: EstadoDeEquipamentos, f: FormData) {
  const valores = digitado(f);
  return agir(async (ator, ip) => {
    const r = await editarEquipamento(
      ator,
      texto(f, "id"),
      {
        versao: Number(texto(f, "versao")),
        codigo: texto(f, "codigo"),
        referencia: texto(f, "referencia"),
        observacao: texto(f, "observacao"),
        atributos: dadosDoTipo(valores),
      },
      ip,
    );
    const aviso = r.mudouCodigo
      ? "Alterações salvas. A etiqueta colada no equipamento ainda tem o código antigo."
      : "Alterações salvas.";
    return { aviso };
  }, valores);
}

/**
 * Campos: `id` (um por equipamento), `servico` (um por prazo marcado),
 * `feitoEm`, `<prazo>.venceEm`, `empresa`, `voltouAoUso` ("on").
 */
export async function registrarServico(_a: EstadoDeEquipamentos, f: FormData) {
  const valores = digitado(f);
  return agir(async (ator, ip) => {
    const servicos = textos(f, "servico")
      .slice(0, PRAZOS.length + 1)
      .map((p) => ({ prazo: p, venceEm: texto(f, `${p}.venceEm`) }));
    await operacoes.registrarServico(
      ator,
      {
        chave: texto(f, "chave"),
        ids: textos(f, "id").slice(0, SELECAO_POR_VEZ + 1),
        feitoEm: texto(f, "feitoEm"),
        servicos,
        empresa: texto(f, "empresa"),
        voltouAoUso: texto(f, "voltouAoUso") === "on",
      },
      ip,
    );
    return { aviso: recadoDoServico(servicos) };
  }, valores);
}

/** Campos: `id`, `versao`, `prazo`, `feitoEm`, `venceEm`. */
export async function corrigirData(_a: EstadoDeEquipamentos, f: FormData) {
  const valores = digitado(f);
  return agir(async (ator, ip) => {
    await operacoes.corrigirData(
      ator,
      texto(f, "id"),
      {
        versao: Number(texto(f, "versao")),
        prazo: texto(f, "prazo"),
        feitoEm: texto(f, "feitoEm"),
        venceEm: texto(f, "venceEm"),
      },
      ip,
    );
    return { aviso: "Data salva." };
  }, valores);
}

/** Campos: `chave`, `item` ("id:versao", um por equipamento), `localId`, `referencia`. */
export async function mover(_a: EstadoDeEquipamentos, f: FormData) {
  return agir(async (ator, ip) => {
    const itens = textos(f, "item")
      .slice(0, SELECAO_POR_VEZ + 1)
      .map((v) => {
        const [id, versao] = v.split(":");
        return { id, versao: Number(versao) };
      });
    const r = await operacoes.moverEquipamentos(
      ator,
      {
        chave: texto(f, "chave"),
        itens,
        localId: texto(f, "localId"),
        referencia: texto(f, "referencia"),
      },
      ip,
    );
    const quem =
      r.quantidade === 1
        ? `${r.codigos[0]} agora está`
        : `${r.quantidade} equipamentos agora estão`;
    return { aviso: `${quem} em ${r.onde}.` };
  });
}

const um = (f: FormData) => ({
  id: texto(f, "id"),
  versao: Number(texto(f, "versao")),
});

/** Campos: `id`, `versao`, `empresa`. */
export async function enviarParaManutencao(
  _a: EstadoDeEquipamentos,
  f: FormData,
) {
  return agir(async (ator, ip) => {
    const { id, versao } = um(f);
    const dados = { versao, empresa: texto(f, "empresa") };
    const r = await operacoes.enviarParaManutencao(ator, id, dados, ip);
    return { aviso: `${r.codigo} em manutenção.` };
  });
}

/** Campos: `id`, `versao`. */
export async function voltarDaManutencao(
  _a: EstadoDeEquipamentos,
  f: FormData,
) {
  return agir(async (ator, ip) => {
    const { id, versao } = um(f);
    const r = await operacoes.voltarDaManutencao(ator, id, { versao }, ip);
    return { aviso: `${r.codigo} voltou da manutenção.` };
  });
}

/** Campos: `id`, `versao`, `motivo`, `observacao`. */
export async function retirar(_a: EstadoDeEquipamentos, f: FormData) {
  const valores = digitado(f);
  return agir(async (ator, ip) => {
    const { id, versao } = um(f);
    const dados = {
      versao,
      motivo: texto(f, "motivo"),
      observacao: texto(f, "observacao"),
    };
    const r = await operacoes.retirarDeUso(ator, id, dados, ip);
    return { aviso: `${r.codigo} retirado de uso.` };
  }, valores);
}

/** Campos: `id`, `versao`, `localId` e `referencia` (só para mudar de lugar). */
export async function voltarAoUso(_a: EstadoDeEquipamentos, f: FormData) {
  return agir(async (ator, ip) => {
    const { id, versao } = um(f);
    const dados = {
      versao,
      localId: texto(f, "localId"),
      referencia: texto(f, "referencia"),
    };
    const r = await operacoes.voltarAoUso(ator, id, dados, ip);
    return { aviso: `${r.codigo} voltou ao uso em ${r.onde}.` };
  });
}

// ---------------------------------------------------------------- leituras
// Pedidas depois de a página aberta. Cada uma confere o alcance por dentro.

/** "todos" é a aba sem tipo (null). Qualquer outra coisa não vale. */
const tipoPedido = (tipo: string) =>
  tipo === "todos" ? null : TIPOS.find((t) => t === tipo);

/** "Mostrar mais" pede a página seguinte, com os filtros e a busca da tela. */
export async function listarMaisEquipamentos(
  tipo: string,
  filtros: consulta.Filtros,
  pagina = 0,
  // A coluna clicada. Vem do navegador: a consulta só aceita as da lista.
  ordem?: OrdemDaLista | null,
) {
  const { ator } = await exigirContexto();
  const qual = tipoPedido(tipo);
  if (qual === undefined) return null;
  return consulta.listarEquipamentos(ator, qual, filtros ?? {}, {
    pagina: Number(pagina),
    ordem,
  });
}

/** "Marcar os N": até 100 do que o filtro alcança, na ordem da lista. */
export async function marcarDoFiltro(
  tipo: string,
  filtros: consulta.Filtros,
  ordem?: OrdemDaLista | null,
) {
  const { ator } = await exigirContexto();
  const qual = tipoPedido(tipo);
  if (qual === undefined) return null;
  return consulta.equipamentosParaMarcar(ator, qual, filtros ?? {}, { ordem });
}

/** Os recém-criados que ficaram fora da página: até 50, na ordem do código. */
export async function equipamentosPorIds(tipo: string, ids: string[]) {
  const { ator } = await exigirContexto();
  const qual = tipoPedido(tipo);
  return qual === undefined ? [] : consulta.equipamentosPorIds(ator, qual, ids);
}

/** O campo Local: até 20, em todos os prédios em que a pessoa pode ali. */
export async function procurarLocais(
  texto: string,
  para: consulta.Para = "editar",
) {
  const { ator } = await exigirContexto();
  // O texto vai como veio: a consulta confere o tipo.
  return consulta.procurarLocais(ator, texto, para);
}

export async function maisHistorico(id: string, pagina = 0) {
  const { ator } = await exigirContexto();
  return consulta.historicoDoEquipamento(ator, String(id), {
    pagina: Number(pagina),
  });
}

/**
 * Os locais ativos de uma edificação, em árvore, para "Escolher o local" e para
 * o filtro Local. `para`: "ver" (filtro), "editar" (cadastrar, mover) ou
 * "excluir" (voltar ao uso em outro lugar). Null se a pessoa não pode ali.
 */
export async function locaisDaEdificacao(
  edificacaoId: string,
  para: consulta.Para = "editar",
) {
  const { ator } = await exigirContexto();
  const podeAli = await consulta.edificacoesParaEquipamentos(ator, para);
  if (!podeAli.some((e) => e.id === edificacaoId)) return null;
  const arvore = await arvoreDaEdificacao(ator, edificacaoId);
  return arvore?.edificacao.locais ?? null;
}
