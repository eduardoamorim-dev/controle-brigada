import "server-only";
import { inArray } from "drizzle-orm";
import { comContexto, type Transacao } from "@/db/cliente";
import { atasDaPessoa } from "@/modulos/atas/consulta";
import { registrarUmaVezPorDia } from "@/modulos/auditoria/registrar";
import { ehId } from "@/modulos/comum/id";
import {
  type Data,
  hojeEmBrasilia,
  somarMeses,
} from "@/modulos/equipamentos/regras";
import {
  contadorDasFichas,
  descreverEspera,
  reservarTentativa,
} from "@/modulos/identidade/limite";
import { importantesPorLerDe } from "@/modulos/mural/consulta";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Lugar } from "@/modulos/organizacoes/lugar-do-cargo";
import { emailDaPessoa } from "@/modulos/organizacoes/pessoas";
import type { Ator } from "@/modulos/organizacoes/pode";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import { edificacao, unidade } from "@/modulos/organizacoes/schema";
import { inspecoesDaPessoa } from "@/modulos/rondas/consulta";
import { pessoaVista } from "@/modulos/treinamentos/comum";
import { certificados, turmasDaPessoa } from "@/modulos/treinamentos/consulta";
import { cargosDaPessoa } from "./consulta";

// A ficha de uma pessoa da brigada: uma página só de leitura que junta o que
// os módulos já mostram sobre ela.
//
// A regra que não se quebra: a ficha não inventa visibilidade. Aqui não há
// regra de quem vê o quê; cada bloco chama uma função do módulo de origem, que
// é quem decide, item a item, com a regra da tela dele. O que quem pede não vê
// não aparece e não entra em número nenhum.
//
// PROVISÓRIO, até o dono confirmar (a opção conservadora em cada ponto):
// 1. abre a ficha de outra pessoa só quem já a vê com brigada.ver;
// 2. a própria pessoa tem ficha, com o que já é dela;
// 3. se assinou a ata, só para quem cuida daquela ata;
// 4. aviso por ler, só dos avisos de que quem pede cuida;
// 5. inspeções dos últimos três meses de ronda: não há índice por quem fez;
// 6. o que não se vê não entra em número nenhum (sem "e mais N");
// 7. não-conformidades e deliberações em nome da pessoa ficam de fora;
// 8. e-mail só para quem já o vê em Pessoas; CPF nunca;
// 9. não exporta nem imprime;
// 10. abrir a ficha de OUTRA pessoa fica na auditoria, uma linha por quem
//     abriu, pessoa e dia, só com o id dela; abrir a própria não fica;
// 11. quem foi cadastrado e ainda não entrou tem ficha, marcada, como na
//     Brigada por lugar; convite por e-mail ainda não aceito não é pessoa da
//     empresa e não tem ficha.
//
// A gravação da abertura não pode derrubar a leitura: corre num ponto de
// retorno próprio, como os blocos, e se falhar a ficha sai assim mesmo, com o
// erro no registro do servidor.

export const ITENS_POR_BLOCO = 20;
export const MESES_DE_INSPECOES = 3;

/**
 * Null: quem pede não tem aquele módulo em lugar nenhum, e a tela não mostra o
 * bloco. `falhou`: a leitura deu erro; os outros blocos continuam.
 */
type Bloco<T> = T | { falhou: true } | null;

const falhou = <T>(b: Bloco<T>): b is { falhou: true } =>
  b !== null && typeof b === "object" && "falhou" in b;

/** O mês da ronda de hoje e os anteriores: "2026-12", "2026-11", "2026-10". */
export const mesesDeRonda = (hoje: Data, quantos = MESES_DE_INSPECOES) =>
  Array.from({ length: quantos }, (_, i) =>
    somarMeses(`${hoje.slice(0, 7)}-01`, -i).slice(0, 7),
  );

/** O campo da recusa do freio, para a tela reconhecer e mostrar a frase. */
export const MUITAS_FICHAS = "muitas_fichas";

/**
 * Null: a pessoa não existe, é de outra empresa ou quem pede não a vê, sem
 * diferença. Lança `RegraDeNegocio` com o campo `MUITAS_FICHAS` quando quem
 * pede abriu fichas demais em pouco tempo.
 */
export async function fichaDoBrigadista(
  ator: Ator,
  membroId: string,
  ip: string,
  hoje: Data = hojeEmBrasilia(),
) {
  if (!ehId(membroId)) return null;
  const id = membroId.toLowerCase();
  // O freio vem antes de qualquer leitura, e conta toda abertura: a da própria
  // ficha, a que não abre e a de quem não existe custam e respondem igual. É
  // de quem pede: um laço de aberturas não atrasa os colegas.
  const freio = await reservarTentativa(contadorDasFichas(ator));
  if (!freio.liberado) {
    throw new RegraDeNegocio(
      `Você abriu fichas demais em pouco tempo. Tente de novo em ${descreverEspera(freio.espera)}.`,
      MUITAS_FICHAS,
    );
  }
  return comContexto(contextoDe(ator), async (tx) => {
    // A mesma conta de "vejo esta pessoa" das outras telas, só para ela. As
    // leituras abaixo só aceitam a pessoa que saiu daqui.
    const p = await pessoaVista(tx, ator, id);
    if (!p) return null;

    // Cada bloco num ponto de retorno próprio: se um falha, o banco desfaz só
    // ele e a transação segue para os outros.
    const bloco = async <T>(
      nome: string,
      ler: (sp: Transacao) => Promise<T>,
    ): Promise<T | { falhou: true }> => {
      try {
        return await tx.transaction((sp) => ler(sp));
      } catch (erro) {
        // Só o nome do bloco e o tipo do erro: a mensagem pode trazer dado.
        console.error(
          `[ficha] o bloco "${nome}" falhou:`,
          erro instanceof Error ? erro.name : "erro",
        );
        return { falhou: true };
      }
    };

    const cargos = await bloco("cargos", (sp) => cargosDaPessoa(sp, ator, p));
    const certificadosDela = await bloco("certificados", async (sp) =>
      (await certificados(sp, ator, hoje, p.id))
        .map(({ membroId: _dela, ...c }) => c)
        .sort((a, b) => a.tipo.localeCompare(b.tipo, "pt-BR")),
    );
    const turmas = await bloco("turmas", (sp) =>
      turmasDaPessoa(sp, ator, p, ITENS_POR_BLOCO),
    );
    const atas = await bloco("atas", (sp) =>
      atasDaPessoa(sp, ator, p, ITENS_POR_BLOCO),
    );
    const inspecoes = await bloco("inspecoes", (sp) =>
      inspecoesDaPessoa(sp, ator, p, mesesDeRonda(hoje), ITENS_POR_BLOCO),
    );
    const avisos = await bloco("avisos", (sp) =>
      importantesPorLerDe(sp, ator, p, hoje),
    );
    const email = await bloco("email", (sp) => emailDaPessoa(sp, ator, p));

    // Os nomes só dos lugares que aparecem.
    const citados: Lugar[] = [
      ...(falhou(cargos) ? [] : cargos),
      ...(falhou(turmas) ? [] : turmas.itens),
      ...(falhou(atas) ? [] : atas.itens),
      ...(falhou(inspecoes) || !inspecoes ? [] : inspecoes.itens),
      ...(falhou(avisos) ? [] : avisos.slice(0, ITENS_POR_BLOCO)),
    ];
    const ids = (campo: keyof Lugar) => [
      ...new Set(citados.flatMap((l) => l[campo] ?? [])),
    ];
    const nomes = await bloco("lugares", async (sp) => {
      const unidades = ids("unidadeId");
      const predios = ids("edificacaoId");
      return new Map<string, string>([
        ...(unidades.length
          ? await sp
              .select({ id: unidade.id, nome: unidade.nome })
              .from(unidade)
              .where(inArray(unidade.id, unidades))
          : []
        ).map((u) => [u.id, u.nome] as const),
        ...(predios.length
          ? await sp
              .select({ id: edificacao.id, nome: edificacao.nome })
              .from(edificacao)
              .where(inArray(edificacao.id, predios))
          : []
        ).map((e) => [e.id, e.nome] as const),
      ]);
    });
    /** Null na empresa inteira e, se os nomes falharam, em todo lugar. */
    const lugar = ({ unidadeId, edificacaoId }: Lugar): string | null =>
      falhou(nomes)
        ? null
        : [nomes.get(unidadeId ?? ""), nomes.get(edificacaoId ?? "")]
            .filter(Boolean)
            .join(" > ") || null;
    const comLugar = <T extends Lugar>(itens: T[]) =>
      itens.map((i) => ({ ...i, lugar: lugar(i) }));

    // Por último: a gravação pega uma trava que dura até o fim da transação,
    // e aqui já não falta leitura nenhuma.
    if (p.id !== ator.membroId) {
      await bloco("auditoria", (sp) =>
        registrarUmaVezPorDia(sp, {
          organizacaoId: ator.organizacaoId,
          atorUsuarioId: ator.usuarioId,
          acao: "pessoa.ficha_aberta",
          alvoTipo: "membro",
          alvoId: p.id,
          ip,
        }),
      );
    }

    return {
      pessoa: {
        membroId: p.id,
        nome: p.nome,
        situacao: p.suspensa
          ? ("suspensa" as const)
          : p.convidada
            ? ("convidada" as const)
            : ("ativa" as const),
        euMesmo: p.id === ator.membroId,
        /** Null: quem pede não vê contatos, ou a pessoa entra por CPF. */
        email: falhou(email) ? null : email,
      },
      cargos: falhou(cargos)
        ? cargos
        : { total: cargos.length, itens: comLugar(cargos) },
      certificados: falhou(certificadosDela)
        ? certificadosDela
        : { total: certificadosDela.length, itens: certificadosDela },
      turmas: falhou(turmas)
        ? turmas
        : { total: turmas.total, itens: comLugar(turmas.itens) },
      atas: falhou(atas)
        ? atas
        : { total: atas.total, itens: comLugar(atas.itens) },
      inspecoes:
        falhou(inspecoes) || !inspecoes
          ? inspecoes
          : { ...inspecoes, itens: comLugar(inspecoes.itens) },
      avisos: falhou(avisos)
        ? avisos
        : {
            total: avisos.length,
            itens: comLugar(avisos.slice(0, ITENS_POR_BLOCO)),
          },
    };
  });
}

export type FichaDoBrigadista = NonNullable<
  Awaited<ReturnType<typeof fichaDoBrigadista>>
>;
