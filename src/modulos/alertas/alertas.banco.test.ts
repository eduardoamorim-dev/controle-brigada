import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import "@/db/teste/ambiente";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { comContexto, semLacoAninhado, type Transacao } from "@/db/cliente";
import { emailAleatorio, ipAleatorio } from "@/db/teste/dados";
import { urlDoDono } from "@/db/teste/endereco";
import { criarContaConfirmada } from "@/db/teste/pessoa";
import {
  contarAlertas,
  levantar,
  listarAlertas,
} from "@/modulos/alertas/consulta";
import {
  equipamentosParaMarcar,
  listarEquipamentos,
  procurarLocais,
  resumoPorTipo,
} from "@/modulos/equipamentos/consulta";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { criarEdificacao } from "@/modulos/estrutura/edificacoes";
import { local } from "@/modulos/estrutura/schema";
import { criarUnidade } from "@/modulos/estrutura/unidades";
import { criarCargo } from "@/modulos/organizacoes/cargos";
import { contextoDe } from "@/modulos/organizacoes/equipe";
import type { Ator } from "@/modulos/organizacoes/pode";
import { atribuicaoCargo, membro } from "@/modulos/organizacoes/schema";
import {
  carregarContextoDaEmpresa,
  criarOrganizacao,
} from "@/modulos/organizacoes/servico";
import { painel } from "@/modulos/painel/consulta";
import { porPredio } from "@/modulos/painel/inicio";
import {
  contarRondasComFalta,
  esperandoVoce,
  listarNaoConformidades,
  listarRondas,
  telaDaRonda,
} from "@/modulos/rondas/consulta";
import { vigente } from "@/modulos/rondas/modelos";
import { criarProgramacoes } from "@/modulos/rondas/planejamento";
import { hojeDasRondas } from "@/modulos/rondas/regras";
import { checklist } from "@/modulos/rondas/schema";
import {
  justificativasEsperando,
  ncsAbertas,
  problemasSemDecisao,
  rondasAbertas,
} from "./dados";
import type { numerosDosAlertas } from "./regras";

vi.mock("server-only", () => ({}));

const ip = ipAleatorio();

// Sem limpar no fim: o banco da rodada é apagado inteiro (banco-temporario.ts).
// Apagar 20 mil equipamentos um a um levava 37 s sozinho, e passava dos 60 s com
// a bateria toda.

const TABELAS = [
  "equipamento",
  "inspecao",
  "justificativa",
  "nao_conformidade",
];

async function comoDono(comando: string) {
  const dono = new Client({ connectionString: urlDoDono() });
  await dono.connect();
  try {
    await dono.query(comando);
  } finally {
    await dono.end();
  }
}

type Numeros = ReturnType<typeof numerosDosAlertas>;

/** A conta do resumo da aba Vencimentos, somada à mão. */
const soma = ({ numeros: n }: { numeros: Numeros }) =>
  n.vencidos +
  n.atrasados +
  n.proximos +
  n.justificativasEsperando +
  n.problemasSemDecisao +
  n.gravesNoPrazo;

/** Alguém que só alcança um prédio. */
function soDe(dono: Ator, edificacaoId: string) {
  return comCargo(dono, edificacaoId, [
    "equipamentos.ver",
    "rondas.ver",
    "rondas.inspecionar",
    "rondas.aceitar_justificativa",
    "nao_conformidades.ver",
    "nao_conformidades.abrir",
  ]);
}

/** Alguém com um cargo num prédio. */
async function comCargo(
  dono: Ator,
  edificacaoId: string,
  permissoes: string[],
) {
  const { id: cargoId } = await criarCargo(
    dono,
    { nome: `Cargo ${randomUUID().slice(0, 8)}`, descricao: "", permissoes },
    ip,
  );
  const conta = await criarContaConfirmada(emailAleatorio(), "x".repeat(20));
  const { organizacaoId } = dono;
  const [matriz] = await estruturaDaEmpresa(dono);
  await comContexto(contextoDe(dono), async (tx) => {
    const [m] = await tx
      .insert(membro)
      .values({ organizacaoId, usuarioId: conta.id })
      .returning();
    await tx.insert(atribuicaoCargo).values({
      organizacaoId,
      membroId: m.id,
      cargoId,
      unidadeId: matriz.id,
      edificacaoId,
    });
  });
  const contexto = await carregarContextoDaEmpresa(conta.id);
  if (!contexto) throw new Error("sem empresa");
  return contexto.ator;
}

/**
 * Uma empresa com `n` equipamentos, semeada direto no banco: não-conformidade
 * em 3 de cada 10 (nesses, também uma justificativa recusada), justificativa
 * esperando em 2 e inspeção com falha em 5.
 */
async function empresa(n: number) {
  const conta = await criarContaConfirmada(emailAleatorio(), "x".repeat(20));
  await criarOrganizacao({
    usuarioId: conta.id,
    nomeDaEmpresa: "Alertas",
    nomeDaUnidade: "Matriz",
    ip,
  });
  const contexto = await carregarContextoDaEmpresa(conta.id);
  if (!contexto) throw new Error("sem empresa");
  const { ator } = contexto;
  const [matriz] = await estruturaDaEmpresa(ator);
  const { id: predio } = await criarEdificacao(
    ator,
    { unidadeId: matriz.id, nome: "Sede", pavimentos: ["Térreo"] },
    ip,
  );
  const org = ator.organizacaoId;
  const marca = randomUUID().slice(0, 8);
  await comContexto(contextoDe(ator), async (tx) => {
    const [terreo] = await tx
      .select()
      .from(local)
      .where(eq(local.edificacaoId, predio));
    await tx.execute(sql`insert into equipamento (organizacao_id,
        edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem,
        atributos, qr)
      select ${org}, ${predio}, ${terreo.id}, 'extintor', 'E-' || i,
        'E-' || i, lpad(i::text, 8, '0'), '{}', ${marca} || '-' || i
        from generate_series(1, ${sql.raw(String(n))}) i`);
  });
  await criarProgramacoes(
    ator,
    {
      tipos: ["extintor"],
      unidadeId: matriz.id,
      edificacaoIds: null,
      repeticao: 1,
      dia: null,
    },
    ip,
  );
  const [ronda] = (await listarRondas(ator)).rondas;
  /** Os equipamentos de resto `de` até `ate` na divisão por 10. */
  const alguns = (de: number, ate: number) =>
    sql.raw(`(select * from (select *, row_number() over (order by id) as i
      from equipamento) x where i % 10 between ${de} and ${ate}) e`);
  await comContexto(contextoDe(ator), async (tx) => {
    // A versão 1 do checklist, que diz quais itens são críticos.
    await vigente(tx, ator, "extintor");
    await tx.execute(sql`insert into nao_conformidade (organizacao_id, numero,
        equipamento_id, edificacao_id, titulo, gravidade, aberta_por)
      select organizacao_id, i, id, edificacao_id, 'Lacre', 'alta',
        ${ator.usuarioId} from ${alguns(0, 2)}`);
    await tx.execute(sql`insert into justificativa (id, organizacao_id,
        ronda_id, equipamento_id, edificacao_id, motivo, por_usuario_id, resumo)
      select gen_random_uuid(), organizacao_id, ${ronda.id}::uuid, id,
        edificacao_id, 'outro', ${ator.usuarioId}, 'x' from ${alguns(3, 4)}`);
    await tx.execute(sql`insert into justificativa (id, organizacao_id,
        ronda_id, equipamento_id, edificacao_id, motivo, por_usuario_id,
        resumo, situacao)
      select gen_random_uuid(), organizacao_id, ${ronda.id}::uuid, id,
        edificacao_id, 'outro', ${ator.usuarioId}, 'x', 'recusada'
        from ${alguns(0, 2)}`);
    await tx.execute(sql`insert into inspecao (id, organizacao_id, ronda_id,
        equipamento_id, edificacao_id, pavimento_id, checklist_versao,
        respostas, nao_conformes, ator_usuario_id, comecou_em, aberta, resumo)
      select gen_random_uuid(), organizacao_id, ${ronda.id}::uuid, id,
        edificacao_id, local_id, 1,
        '[{"itemId":"ext-placa","resposta":"nao_conforme"}]', 1,
        ${ator.usuarioId}, now(), 'lista', 'x' from ${alguns(5, 9)}`);
  });
  return ator;
}

/**
 * Uma empresa de 10 mil equipamentos que a estatística do banco não conhece: ela
 * é feita antes, com uma empresa pequena. `soltar` libera o `analyze`.
 */
async function comEstatisticaVelha(
  tabelas: string[],
  semear?: (ator: Ator) => Promise<void>,
) {
  const autovacuum = (como: string) =>
    comoDono(tabelas.map((t) => `alter table ${t} ${como}`).join(";"));
  await autovacuum("set (autovacuum_enabled = false)");
  onTestFinished(() => autovacuum("reset (autovacuum_enabled)"));
  await empresa(30);
  await comoDono(`analyze ${tabelas.join(", ")}`);
  // Os arquivos de teste rodam juntos, no mesmo banco: um `analyze` de outro no
  // meio do caminho traria a empresa grande para a estatística, e o teste
  // passaria sem testar nada. Esta trava faz o `analyze` esperar, e deixa ler e
  // gravar.
  const trava = new Client({ connectionString: urlDoDono() });
  await trava.connect();
  let travado = true;
  const soltar = async () => {
    if (!travado) return;
    travado = false;
    await trava.end();
  };
  onTestFinished(soltar);
  await trava.query(
    `begin; lock table ${tabelas.join(", ")} in share update exclusive mode`,
  );
  const ator = await empresa(10_000);
  await semear?.(ator);
  return { ator, soltar };
}

describe("alertas, painel e listas com a estatística velha", () => {
  it("não viram um laço de milhões de voltas, e devolvem o mesmo", async () => {
    const { ator, soltar } = await comEstatisticaVelha(TABELAS);

    const ler = <T>(f: (tx: Transacao, ids: string[]) => Promise<T>) =>
      comContexto(contextoDe(ator), async (tx) => {
        const ids = (await rondasAbertas(tx, hojeDasRondas())).map((r) => r.id);
        return f(tx, ids);
      });
    const leituras = {
      ncs: () => ler((tx) => ncsAbertas(tx, ator, {})),
      justificativas: () =>
        ler((tx, ids) => justificativasEsperando(tx, ator, {}, ids)),
      problemas: () => ler((tx, ids) => problemasSemDecisao(tx, ator, {}, ids)),
      naoConformidades: async () => {
        const r = await listarNaoConformidades(ator);
        return [...r.itens, r.numeros, r.opcoes, { temMais: r.temMais }];
      },
      // As telas inteiras: o painel tem uma junção só dele, a das recusadas.
      painel: async () => {
        const r = await painel(ator);
        return [r.seu?.recusadas, r.atencao];
      },
      alertas: async () => {
        const r = await listarAlertas(ator);
        return [r.numeros, r.total, r.itens];
      },
      // Com filtro, são duas leituras: a das abas e a da lista.
      filtrados: async () => {
        const r = await listarAlertas(ator, { tipo: "extintor" });
        return [r.abas, r.grupos, r.total, r.itens];
      },
      agrupadas: async () => {
        const r = await listarNaoConformidades(ator, { porSituacao: true });
        return [...r.itens, r.grupos, { total: r.total }];
      },
      equipamentos: async () => {
        const r = await listarEquipamentos(ator, "extintor");
        return [...r.itens, r.grupos, { total: r.totalSemFiltro }];
      },
      esperando: async () => {
        const [aberta] = await ler(async (_, ids) => ids);
        const r = await esperandoVoce(ator, aberta);
        return [...r.justificativas, ...r.falhas];
      },
      sino: async () => [await contarAlertas(ator)],
    };
    const ordenado = (l: unknown[]) => l.map((x) => JSON.stringify(x)).sort();
    const lerTudo = async (limite?: number) => {
      const saidas: Record<string, string[]> = {};
      for (const [nome, f] of Object.entries(leituras)) {
        const antes = performance.now();
        const lida = await f();
        // As listas com ordem têm de sair na mesma; as sem ordem, só iguais.
        saidas[nome] =
          /naoConformidades|agrupadas|equipamentos|esperando|painel|alertas|filtrados/.test(
            nome,
          )
            ? lida.map((x) => JSON.stringify(x))
            : ordenado(lida);
        let ms = Math.round(performance.now() - antes);
        // "esperando" certo leva 0,4 s, 1,8 s com três cópias juntas, e já deu
        // um pico de 3,9 s; sem uma das duas proteções dele, de 4 a 4,9 s; sem
        // as duas, 12 s. Os números se encostam, e um limite maior deixaria
        // passar a falta de uma. A carga é passageira e a falta da proteção
        // não: passando do limite, vale a menor de três leituras.
        for (let i = 1; i < 3 && nome === "esperando"; i++) {
          if (!limite || ms < limite) break;
          const deNovo = performance.now();
          await f();
          ms = Math.min(ms, Math.round(performance.now() - deNovo));
        }
        console.log(`[alertas] ${nome}: ${ms} ms`);
        if (limite)
          expect(ms, nome).toBeLessThan(
            // São poucas: sem o conserto levam 1,3 s, e com ele 30 ms.
            nome === "justificativas"
              ? 800
              : // As telas inteiras sofrem com a carga da bateria: certas, levam
                // de 0,5 a 2,3 s; sem a proteção, de 13 a 40 s.
                /^(painel|alertas|filtrados)$/.test(nome)
                ? 8_000
                : limite,
          );
      }
      return saidas;
    };

    // A ronda atrasada entra na contagem do sino em qualquer dia do mês.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update ronda set fazer_ate = current_date - 2`),
    );
    const velha = await lerTudo(2_000);
    expect(velha.ncs).toHaveLength(3_000);
    expect(velha.justificativas).toHaveLength(2_000);
    expect(velha.problemas).toHaveLength(5_000);
    expect(velha.naoConformidades.length).toBeGreaterThan(50);
    expect(velha.esperando).toHaveLength(100);
    expect(JSON.parse(velha.painel[0])).toHaveLength(3_000);
    await soltar();
    await comoDono(`analyze ${TABELAS.join(", ")}`);
    expect(await lerTudo()).toEqual(velha);
  }, 240_000);

  it("com centenas de prédios, a lista de equipamentos não entra em laço", async () => {
    const tabelas = [...TABELAS, "edificacao"];
    const { ator, soltar } = await comEstatisticaVelha(
      tabelas,
      async (ator) => {
        const [matriz] = await estruturaDaEmpresa(ator);
        await comContexto(contextoDe(ator), async (tx) => {
          // A semeadura também sofre com a estatística velha: sem isto, leva mais de
          // um minuto, com a trava do `analyze` na mão.
          await tx.execute(sql`set local enable_nestloop = off`);
          await tx.execute(sql`insert into edificacao (organizacao_id,
            unidade_id, nome, ordem)
          select ${ator.organizacaoId}, ${matriz.id}::uuid, 'P ' || i, i
            from generate_series(1, 599) i`);
          await tx.execute(sql`insert into local (organizacao_id, edificacao_id,
            tipo, nome, ordem)
          select organizacao_id, id, 'pavimento', 'Térreo', 0 from edificacao
           where nome like 'P %'`);
          // Os equipamentos espalhados pelos 600, cada um com a sua recarga.
          await tx.execute(sql`with l as (
            select id, edificacao_id, row_number() over (order by id) - 1 as n
              from local),
          e as (select id, row_number() over (order by id) as i
              from equipamento)
          update equipamento q
             set local_id = l.id, edificacao_id = l.edificacao_id
            from e, l where q.id = e.id and l.n = e.i % 600`);
          await tx.execute(sql`insert into prazo (organizacao_id, equipamento_id,
            tipo, vence_em)
          select organizacao_id, id, 'recarga',
            current_date + (row_number() over (order by id))::int % 90 - 30
            from equipamento`);
        });
      },
    );

    const leituras = {
      lista: async () => {
        const r = await listarEquipamentos(ator, "extintor");
        return [r.itens, r.total, r.totalSemFiltro, r.grupos, r.contagens];
      },
      cartoes: () => resumoPorTipo(ator),
      todos: async () => {
        const r = await listarEquipamentos(ator, null);
        return [r.itens, r.total, r.totalSemFiltro, r.grupos, r.contagens];
      },
      marcar: () => equipamentosParaMarcar(ator, null),
      locais: () => procurarLocais(ator, "p 5 terreo"),
      porPredio: () => porPredio(ator),
      sino: () => contarAlertas(ator),
    };
    const lerTudo = async (limite?: number) => {
      const saidas: unknown[] = [];
      for (const [nome, f] of Object.entries(leituras)) {
        const antes = performance.now();
        saidas.push(await f());
        const ms = Math.round(performance.now() - antes);
        console.log(`[prédios] ${nome}: ${ms} ms`);
        // Sem o conserto em qualquer uma das consultas, passa de 1,4 s.
        // O sino lê os equipamentos da ronda: sem a proteção dele, mais de 2 s.
        if (limite)
          expect(ms, nome).toBeLessThan(nome === "sino" ? 1_500 : limite);
      }
      return saidas;
    };
    // A ronda atrasada entra na contagem do sino em qualquer dia do mês.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update ronda set fazer_ate = current_date - 2`),
    );
    const velha = await lerTudo(900);
    await soltar();
    await comoDono(`analyze ${tabelas.join(", ")}`);
    expect(await lerTudo()).toEqual(velha);
  }, 240_000);

  it("o número do sino é a soma do resumo da aba, e contar não abre o mês", async () => {
    const ator = await empresa(10);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    const outra = await empresa(10);
    const soNoPredio = await soDe(ator, sede);
    const semAlertas = await comCargo(ator, sede, ["rondas.inspecionar"]);
    const soVe = await comCargo(ator, sede, ["equipamentos.ver"]);
    // Tem o que alertar, mas o painel dele é o de quem faz: sem "Alertas".
    const soFaz = await comCargo(ator, sede, [
      "rondas.ver",
      "rondas.inspecionar",
    ]);
    const daOutra = await listarAlertas(outra);
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update ronda set fazer_ate = current_date - 2`),
    );
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`insert into prazo (organizacao_id, equipamento_id, tipo,
          vence_em)
        select organizacao_id, id, t, case t when 'recarga'
            then current_date - 3 end
          from equipamento, (values ('recarga'), ('teste_hidrostatico')) x(t)`),
    );
    // O que NÃO é alerta: prazo longe, prazo desligado, equipamento retirado.
    const org = `organizacao_id = '${ator.organizacaoId}'`;
    const de = (codigos: string) =>
      `(select id from equipamento where ${org} and codigo in (${codigos}))`;
    await comoDono(`delete from prazo where tipo = 'teste_hidrostatico'
        and equipamento_id in ${de("'E-1', 'E-2'")};
      update prazo set vence_em = current_date + 400
        where equipamento_id in ${de("'E-1'")};
      update prazo set ativo = false where equipamento_id in ${de("'E-2'")};
      update equipamento set situacao = 'retirado', retirado_em = current_date,
        retirado_motivo = 'condenado' where ${org} and codigo = 'E-3'`);
    await comContexto(contextoDe(ator), async (tx) => {
      // Média sem prazo, média no futuro e concluída não contam; vencida, sim.
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade, prazo,
          situacao, concluida_em, aberta_por)
        select organizacao_id, n, id, edificacao_id, 'x', g,
          current_date + d, s, case s when 'concluida' then now() end,
          ${ator.usuarioId}
          from equipamento, (values (101, 'media', null::int, 'aberta'),
            (102, 'media', 30, 'aberta'), (103, 'media', -3, 'aberta'),
            (104, 'alta', -3, 'concluida')) x(n, g, d, s)
         where codigo = 'E-4'`);
    });
    const tudo = await listarAlertas(ator);
    const das = async (assunto: string) =>
      (await listarAlertas(ator, { assunto })).total;
    // Sete dos dez equipamentos; três das semeadas e a média vencida.
    expect([await das("prazos"), await das("nao_conformidades")]).toEqual([
      7, 4,
    ]);
    expect(await contarAlertas(ator)).toBe(soma(tudo));
    // Os três que pedem ação sem ter data.
    expect(tudo.numeros.justificativasEsperando).toBeGreaterThan(0);
    expect(tudo.numeros.problemasSemDecisao).toBeGreaterThan(0);
    expect(tudo.numeros.gravesNoPrazo).toBeGreaterThan(0);
    expect((await listarAlertas(soFaz)).total).toBeGreaterThan(0);
    expect(await contarAlertas(soFaz)).toBeNull();
    const totais: number[] = [];
    for (const quem of [ator, soNoPredio, soVe, outra]) {
      const lida = await listarAlertas(quem);
      expect(await contarAlertas(quem), quem.membroId).toBe(soma(lida));
      totais.push(soma(lida));
    }
    // Cada um conta o seu: o que entrou numa empresa não chega à outra.
    expect(totais[0]).toBeGreaterThan(totais[2]);
    expect(totais[3]).toBe(soma(daOutra));
    // Quem não tem "Alertas" no menu não recebe número, nem zero.
    expect(await contarAlertas(semAlertas)).toBeNull();

    // Um de cada vez, num equipamento que não tinha nada (o E-1 ficou só com a
    // recarga, longe): quanto a lista e o sino sobem.
    const medir = async () => {
      const lida = await listarAlertas(ator);
      expect(await contarAlertas(ator)).toBe(soma(lida));
      return [soma(lida), lida.total, lida.abas.sem_data] as const;
    };
    const prazoDoE1 = (tipo: string, venceEm: string) =>
      comoDono(`insert into prazo (organizacao_id, equipamento_id, tipo,
          vence_em)
        select organizacao_id, id, '${tipo}', ${venceEm} from equipamento
         where ${org} and codigo = 'E-1'`);
    const subiu = async (mudar: () => Promise<unknown>) => {
      const antes = await medir();
      await mudar();
      const depois = await medir();
      return depois.map((n, i) => n - antes[i]);
    };
    // Sem data: entra na lista e na aba "Sem data", e não no sino.
    expect(await subiu(() => prazoDoE1("teste_hidrostatico", "null"))).toEqual([
      0, 1, 1,
    ]);
    // O mesmo prazo vencendo em breve: o sino passa a contá-lo.
    const doTeste = `update prazo set vence_em = @ where tipo =
        'teste_hidrostatico' and equipamento_id in ${de("'E-1'")}`;
    expect(
      await subiu(() => comoDono(doTeste.replace("@", "current_date + 10"))),
    ).toEqual([1, 0, -1]);
    // Outro prazo vencido no mesmo: conta de novo, como o resumo, numa linha.
    expect(
      await subiu(() =>
        comoDono(`update prazo set vence_em = current_date - 1 where tipo =
            'recarga' and equipamento_id in ${de("'E-1'")}`),
      ),
    ).toEqual([1, 0, 0]);
    // Um caso de cada tipo sem data, em equipamentos novos: o sino sobe 1, e
    // sobe o número certo do resumo.
    await comoDono(`insert into equipamento (organizacao_id, edificacao_id,
          local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select organizacao_id, edificacao_id, local_id, 'extintor', c, c, c,
          '{}', gen_random_uuid()::text
          from equipamento, (values ('N-1'), ('N-2')) x(c)
         where ${org} and codigo = 'E-4'`);
    const oQueSubiu = async (mudar: () => Promise<unknown>) => {
      const antes = (await listarAlertas(ator)).numeros;
      const sino = (await contarAlertas(ator)) ?? Number.NaN;
      await mudar();
      const depois = (await listarAlertas(ator)).numeros;
      return {
        sino: ((await contarAlertas(ator)) ?? Number.NaN) - sino,
        resumo: Object.fromEntries(
          Object.entries(depois)
            .map(([k, n]) => [k, n - antes[k as keyof Numeros]])
            .filter(([, n]) => n !== 0),
        ),
      };
    };
    const daRonda = `(select id from ronda where ${org} limit 1)`;
    expect(
      await oQueSubiu(() =>
        comoDono(`insert into justificativa (id, organizacao_id, ronda_id,
            equipamento_id, edificacao_id, motivo, por_usuario_id, resumo)
          select gen_random_uuid(), organizacao_id, ${daRonda}, id,
            edificacao_id, 'outro', '${ator.usuarioId}', 'x'
            from equipamento where ${org} and codigo = 'N-1'`),
      ),
    ).toEqual({ sino: 1, resumo: { justificativasEsperando: 1 } });
    expect(
      await oQueSubiu(() =>
        comoDono(`insert into inspecao (id, organizacao_id, ronda_id,
            equipamento_id, edificacao_id, pavimento_id, checklist_versao,
            respostas, nao_conformes, ator_usuario_id, comecou_em, aberta,
            resumo)
          select gen_random_uuid(), organizacao_id, ${daRonda}, id,
            edificacao_id, local_id, 1,
            '[{"itemId":"ext-placa","resposta":"nao_conforme"}]', 1,
            '${ator.usuarioId}', now(), 'lista', 'x'
            from equipamento where ${org} and codigo = 'N-2'`),
      ),
    ).toEqual({ sino: 1, resumo: { problemasSemDecisao: 1 } });
    const nc = (numero: number, gravidade: string, em: string) => () =>
      comoDono(`insert into nao_conformidade (organizacao_id, numero,
          equipamento_id, edificacao_id, titulo, gravidade, prazo, aberta_por)
        select organizacao_id, ${numero}, id, edificacao_id, 'x',
          '${gravidade}', ${em}, '${ator.usuarioId}'
          from equipamento where ${org} and codigo = 'E-4'`);
    expect(await oQueSubiu(nc(105, "alta", "current_date + 20"))).toEqual({
      sino: 1,
      resumo: { gravesNoPrazo: 1 },
    });
    expect(await oQueSubiu(nc(106, "alta", "null"))).toEqual({
      sino: 1,
      resumo: { gravesNoPrazo: 1 },
    });
    // Grave e vencida: uma vez só, nas atrasadas.
    expect(await oQueSubiu(nc(107, "alta", "current_date - 1"))).toEqual({
      sino: 1,
      resumo: { atrasados: 1 },
    });
    // Média no prazo não pede ação.
    expect(await oQueSubiu(nc(108, "media", "current_date + 20"))).toEqual({
      sino: 0,
      resumo: {},
    });

    // Cada condição da falha sem decisão, que o sino confere no banco e a
    // lista no código. N-2 tem a falha aberta, contada acima.
    const doN2 = `${org} and codigo = 'N-2'`;
    const daN2 = `${org} and equipamento_id =
      (select id from equipamento where ${doN2})`;
    const ncDoItem = (numero: number, concluida: string | null) =>
      comoDono(`insert into nao_conformidade (organizacao_id, numero,
          equipamento_id, edificacao_id, item_id, titulo, gravidade, situacao,
          conclusao, concluida_em, aberta_por)
        select organizacao_id, ${numero}, id, edificacao_id, 'ext-placa', 'x',
          'baixa', '${concluida ? "concluida" : "aberta"}',
          ${concluida ? "'resolvido'" : "null"}, ${concluida ?? "null"},
          '${ator.usuarioId}' from equipamento where ${doN2}`);
    const apagarNc = () =>
      comoDono(`delete from nao_conformidade where ${org} and numero >= 200`);
    const some = { sino: -1, resumo: { problemasSemDecisao: -1 } };
    const nada = { sino: 0, resumo: {} };
    expect(await oQueSubiu(() => ncDoItem(201, null))).toEqual(some);
    await apagarNc();
    // Concluída antes desta inspeção não trata a falha; depois, trata.
    expect(
      await oQueSubiu(() => ncDoItem(202, "now() - interval '1 day'")),
    ).toEqual(nada);
    expect(
      await oQueSubiu(() => ncDoItem(203, "now() + interval '1 day'")),
    ).toEqual(some);
    await apagarNc();
    expect(
      await oQueSubiu(() =>
        comoDono(`insert into falha_dispensada (organizacao_id, inspecao_id,
            item_id, por_usuario_id)
          select organizacao_id, id, 'ext-placa', '${ator.usuarioId}'
            from inspecao where ${daN2}`),
      ),
    ).toEqual(some);
    await comoDono(`delete from falha_dispensada where inspecao_id in
        (select id from inspecao where ${daN2})`);
    const [{ itens }] = await comContexto(contextoDe(ator), (tx) =>
      tx.select().from(checklist).where(eq(checklist.tipo, "extintor")),
    );
    const critico = itens.find((i) => i.critico)?.id;
    const resposta = (itemId: string | undefined, como: string) => () =>
      comoDono(`update inspecao set respostas =
          '[{"itemId":"${itemId}","resposta":"${como}"}]' where ${daN2}`);
    expect(await oQueSubiu(resposta(critico, "nao_conforme"))).toEqual(some);
    await resposta("ext-placa", "nao_conforme")();
    expect(await oQueSubiu(resposta("ext-placa", "conforme"))).toEqual(some);
    await resposta("ext-placa", "nao_conforme")();
    // Inspeção substituída não vale.
    expect(
      await oQueSubiu(() =>
        comoDono(`update inspecao set substituida_por = gen_random_uuid(),
            motivo_da_substituicao = 'x' where ${daN2}`),
      ),
    ).toEqual(some);

    await comoDono(`update inspecao set substituida_por = null,
        motivo_da_substituicao = null where ${daN2}`);

    // A versão do checklist: a da inspeção, e só ela. Na 2, tudo é crítico.
    expect(
      await oQueSubiu(() =>
        comoDono(`insert into checklist (organizacao_id, tipo, versao, itens)
          select organizacao_id, tipo, 2, (select jsonb_agg(
              i || '{"critico": true}'::jsonb) from jsonb_array_elements(itens) i)
            from checklist where ${org} and tipo = 'extintor' and versao = 1`),
      ),
    ).toEqual(nada);
    const versaoDaN2 = (versao: number) => () =>
      comoDono(
        `update inspecao set checklist_versao = ${versao} where ${daN2}`,
      );
    expect(await oQueSubiu(versaoDaN2(2))).toEqual(some);
    await versaoDaN2(1)();
    // Dois itens reprovados e um dispensado: sai só o dispensado.
    const outro = itens.find((i) => !i.critico && i.id !== "ext-placa")?.id;
    expect(
      await oQueSubiu(() =>
        comoDono(`update inspecao set nao_conformes = 2, respostas =
            '[{"itemId":"ext-placa","resposta":"nao_conforme"},
              {"itemId":"${outro}","resposta":"nao_conforme"}]' where ${daN2}`),
      ),
    ).toEqual({ sino: 1, resumo: { problemasSemDecisao: 1 } });
    expect(
      await oQueSubiu(() =>
        comoDono(`insert into falha_dispensada (organizacao_id, inspecao_id,
            item_id, por_usuario_id)
          select organizacao_id, id, 'ext-placa', '${ator.usuarioId}'
            from inspecao where ${daN2}`),
      ),
    ).toEqual(some);
    // Média que vence hoje ainda está no prazo. A data é a de Brasília, a
    // mesma que o sino usa: a do banco vira antes.
    expect(await oQueSubiu(nc(109, "media", `'${hojeEmBrasilia()}'`))).toEqual(
      nada,
    );

    // O custo, com a data parada: dia 10 (fora da última semana) e dia 28.
    await comContexto(contextoDe(ator), async (tx) => {
      await tx.execute(sql`update ronda set fazer_ate =
        (date_trunc('month', current_date) + interval '1 month - 1 day')::date`);
      await tx.execute(sql`insert into equipamento (organizacao_id,
          edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem,
          atributos, qr)
        select organizacao_id, edificacao_id, local_id, 'hidrante', 'H-1',
          'H-1', 'H1', '{}', gen_random_uuid()::text
          from equipamento where codigo = 'E-4'`);
    });
    const mes = hojeDasRondas().slice(0, 7);
    const comandos = async (dia: string) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(`${mes}-${dia}T12:00:00-03:00`));
      const consultas = vi.spyOn(Client.prototype, "query");
      try {
        expect(await contarAlertas(ator)).not.toBeNull();
        return consultas.mock.calls.length;
      } finally {
        consultas.mockRestore();
        vi.useRealTimers();
      }
    };
    const umaRonda = [await comandos("10"), await comandos("28")];
    await criarProgramacoes(
      ator,
      {
        tipos: ["hidrante"],
        unidadeId: matriz.id,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const duasRondas = [await comandos("10"), await comandos("28")];
    console.log(`[sino] comandos (dia 10, dia 28): uma ronda ${umaRonda};`);
    console.log(`[sino] duas rondas ${duasRondas}`);
    // Fora da última semana, ronda em dia não custa leitura; dentro, o custo é
    // o mesmo com uma ou com muitas.
    expect(duasRondas).toEqual(umaRonda);
    expect(duasRondas[1]).toBeLessThan(35);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${mes}-28T12:00:00-03:00`));
    try {
      const noFim = await listarAlertas(ator);
      expect(
        noFim.itens.filter((i) => i.linha === "ronda").map((i) => i.grupo),
      ).toEqual(["proximos", "proximos"]);
      expect(await contarAlertas(ator)).toBe(soma(noFim));
    } finally {
      vi.useRealTimers();
    }

    // Mês que ninguém abriu: contar não cria a ronda; abrir a lista, sim.
    await comoDono(`delete from falha_dispensada where organizacao_id = '${ator.organizacaoId}';
      delete from inspecao where organizacao_id = '${ator.organizacaoId}';
      delete from justificativa where organizacao_id = '${ator.organizacaoId}';
      delete from ronda where organizacao_id = '${ator.organizacaoId}'`);
    const rondas = () =>
      comContexto(contextoDe(ator), async (tx) => {
        const { rows } = await tx.execute(
          sql`select count(*)::int n from ronda`,
        );
        return rows[0].n;
      });
    expect(await contarAlertas(ator)).toBeGreaterThan(0);
    expect(await rondas()).toBe(0);
    const aberta = await listarAlertas(ator);
    expect(await rondas()).toBe(2);
    expect(await contarAlertas(ator)).toBe(soma(aberta));

    // Falhou: sem número, e a página segue.
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await contarAlertas({ ...ator, organizacaoId: "torta" })).toBeNull();
    expect(erros).toHaveBeenCalledTimes(1);
    erros.mockRestore();
  });

  it("o sino não conta o prédio que a pessoa não vê", async () => {
    const ator = await empresa(10);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    const { id: anexo } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome: "Anexo", pavimentos: ["Térreo"] },
      ip,
    );
    // No Anexo, o que entra em cada corte: um extintor vencido, com NC grave, e
    // o único hidrante, que deixa a ronda de hidrantes com falta só lá.
    await comContexto(contextoDe(ator), async (tx) => {
      await tx.execute(sql`insert into equipamento (organizacao_id,
          edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem,
          atributos, qr)
        select ${ator.organizacaoId}, ${anexo}::uuid, l.id, t,
          c, c, c, '{}', gen_random_uuid()::text
          from local l, (values ('extintor', 'A-1'), ('hidrante', 'H-1'))
            x(t, c)
         where l.edificacao_id = ${anexo}`);
      await tx.execute(sql`insert into prazo (organizacao_id, equipamento_id,
          tipo, vence_em)
        select organizacao_id, id, 'recarga', current_date - 3
          from equipamento where codigo = 'A-1'`);
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade, prazo,
          aberta_por)
        select organizacao_id, 201, id, edificacao_id, 'x', 'alta',
          current_date - 1, ${ator.usuarioId}
          from equipamento where codigo = 'A-1'`);
      // E uma vencida na Sede, para cada prédio ter a sua a contar.
      await tx.execute(sql`insert into nao_conformidade (organizacao_id,
          numero, equipamento_id, edificacao_id, titulo, gravidade, prazo,
          aberta_por)
        select organizacao_id, 202, id, edificacao_id, 'x', 'media',
          current_date - 1, ${ator.usuarioId}
          from equipamento where codigo = 'E-4'`);
    });
    await criarProgramacoes(
      ator,
      {
        tipos: ["hidrante"],
        unidadeId: matriz.id,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update ronda set fazer_ate = current_date - 2`),
    );
    const ve = (permissao: string, predio: string) =>
      comCargo(ator, predio, [permissao]);
    // Uma permissão por vez: cada corte falha sozinho no teste dele.
    for (const [permissao, assunto] of [
      ["equipamentos.ver", "prazos"],
      ["nao_conformidades.ver", "nao_conformidades"],
      ["rondas.ver", "rondas"],
    ]) {
      const daDona = (await listarAlertas(ator, { assunto })).total;
      const contados: number[] = [];
      for (const predio of [sede, anexo]) {
        const quem = await ve(permissao, predio);
        const lida = await listarAlertas(quem);
        expect(await contarAlertas(quem), `${permissao} ${predio}`).toBe(
          soma(lida),
        );
        contados.push(soma(lida));
      }
      // Na sede não há prazo nenhum, e a ronda de hidrantes é só do Anexo.
      if (permissao === "equipamentos.ver") expect(contados).toEqual([0, 1]);
      if (permissao === "nao_conformidades.ver") {
        // Na sede, três graves sem prazo e a média vencida; no anexo, uma.
        expect(contados).toEqual([daDona - 1, 1]);
        expect(daDona).toBe(5);
      }
      if (permissao === "rondas.ver") expect(contados).toEqual([1, 2]);
    }

    // Quem decide justificativa e problema só conta os do próprio prédio; quem
    // só vê não os conta. Na sede há 2 e 5 (ver `empresa`); no anexo, 1 e 1.
    const org = `organizacao_id = '${ator.organizacaoId}'`;
    const ronda = `(select id from ronda where ${org} and tipo = 'extintor')`;
    await comoDono(`insert into equipamento (organizacao_id, edificacao_id,
          local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select organizacao_id, edificacao_id, local_id, 'extintor', 'A-2',
          'A-2', 'A2', '{}', gen_random_uuid()::text
          from equipamento where ${org} and codigo = 'A-1';
      insert into justificativa (id, organizacao_id, ronda_id, equipamento_id,
          edificacao_id, motivo, por_usuario_id, resumo)
        select gen_random_uuid(), organizacao_id, ${ronda}, id, edificacao_id,
          'outro', '${ator.usuarioId}', 'x'
          from equipamento where ${org} and codigo = 'A-1';
      insert into inspecao (id, organizacao_id, ronda_id, equipamento_id,
          edificacao_id, pavimento_id, checklist_versao, respostas,
          nao_conformes, ator_usuario_id, comecou_em, aberta, resumo)
        select gen_random_uuid(), organizacao_id, ${ronda}, id, edificacao_id,
          local_id, 1, '[{"itemId":"ext-placa","resposta":"nao_conforme"}]',
          1, '${ator.usuarioId}', now(), 'lista', 'x'
          from equipamento where ${org} and codigo = 'A-2'`);
    const decide = async (predio: string, permissoes: string[]) => {
      const quem = await comCargo(ator, predio, permissoes);
      const lida = await listarAlertas(quem);
      expect(await contarAlertas(quem)).toBe(soma(lida));
      return [
        lida.numeros.justificativasEsperando,
        lida.numeros.problemasSemDecisao,
        await contarAlertas(quem),
      ];
    };
    const ACEITA = ["rondas.aceitar_justificativa"];
    const ABRE = ["equipamentos.ver", "nao_conformidades.abrir"];
    expect(await decide(sede, ACEITA)).toEqual([2, 0, 2]);
    expect(await decide(anexo, ACEITA)).toEqual([1, 0, 1]);
    // Com `equipamentos.ver` vêm os prazos: na sede nenhum, no anexo um.
    expect(await decide(sede, ABRE)).toEqual([0, 5, 5]);
    expect(await decide(anexo, ABRE)).toEqual([0, 1, 2]);
    expect(await decide(anexo, ["rondas.ver"])).toEqual([0, 0, 2]);
  });

  it("as rondas com falta, contadas de uma vez, são as da tela", async () => {
    const ator = await empresa(10);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    const { id: anexo } = await criarEdificacao(
      ator,
      { unidadeId: matriz.id, nome: "Anexo", pavimentos: ["Térreo"] },
      ip,
    );
    // Uma ronda com um equipamento só: cada estado dele muda a contagem.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`insert into equipamento (organizacao_id, edificacao_id,
          local_id, tipo, codigo, codigo_chave, codigo_ordem, atributos, qr)
        select ${ator.organizacaoId}, ${anexo}::uuid, id, 'hidrante', 'H-1',
          'H-1', 'H1', '{}', gen_random_uuid()::text
          from local where edificacao_id = ${anexo}`),
    );
    await criarProgramacoes(
      ator,
      {
        tipos: ["hidrante"],
        unidadeId: matriz.id,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    const daSede = await comCargo(ator, sede, ["rondas.ver"]);
    const org = `organizacao_id = '${ator.organizacaoId}'`;
    const h1 = `(select id from equipamento where ${org} and codigo = 'H-1')`;
    const hidrantes = `(select id from ronda where ${org} and tipo = 'hidrante')`;
    /** A contagem, conferida com a lista de Rondas da mesma pessoa. */
    const conta = async (quem: Ator) => {
      const n = await comContexto(contextoDe(quem), async (tx) =>
        contarRondasComFalta(
          tx,
          quem,
          await rondasAbertas(tx, hojeDasRondas()),
        ),
      );
      const { rondas } = await listarRondas(quem);
      expect(n).toBe(
        rondas.filter((r) => r.aberta && r.total > r.resolvidos).length,
      );
      return n;
    };
    const justificar = (situacao: string, ha: string) =>
      comoDono(`insert into justificativa (id, organizacao_id, ronda_id,
          equipamento_id, edificacao_id, motivo, por_usuario_id, resumo,
          situacao, criado_em)
        select gen_random_uuid(), organizacao_id, ${hidrantes}, id,
          edificacao_id, 'outro', '${ator.usuarioId}', 'x', '${situacao}',
          now() - interval '${ha}'
          from equipamento where id = ${h1}`);

    // Extintores (na sede) e hidrante (no Anexo), os dois por fazer.
    expect([await conta(ator), await conta(daSede)]).toEqual([2, 1]);
    await justificar("pendente", "3 hours");
    expect(await conta(ator)).toBe(2);
    await comoDono(
      `update justificativa set situacao = 'aceita' where equipamento_id = ${h1}`,
    );
    expect(await conta(ator)).toBe(1);
    // Uma recusa mais nova vale mais que a aceita de antes.
    await justificar("recusada", "1 hour");
    expect(await conta(ator)).toBe(2);
    await comoDono(`insert into inspecao (id, organizacao_id, ronda_id,
        equipamento_id, edificacao_id, pavimento_id, checklist_versao,
        respostas, nao_conformes, ator_usuario_id, comecou_em, aberta, resumo)
      select gen_random_uuid(), organizacao_id, ${hidrantes}, id,
        edificacao_id, local_id, 1, '[]', 0, '${ator.usuarioId}', now(),
        'lista', 'x' from equipamento where id = ${h1}`);
    expect(await conta(ator)).toBe(1);
    await comoDono(`delete from inspecao where equipamento_id = ${h1};
      delete from justificativa where equipamento_id = ${h1}`);
    for (const situacao of ["manutencao", "em_uso"]) {
      await comoDono(
        `update equipamento set situacao = '${situacao}' where id = ${h1}`,
      );
      expect(await conta(ator), situacao).toBe(situacao === "em_uso" ? 2 : 1);
    }
    // A programação que cobre só a sede deixa o hidrante de fora.
    await comoDono(`update ronda set edificacao_ids = '["${sede}"]'
      where ${org}`);
    expect(await conta(ator)).toBe(1);
    await comoDono(`update ronda set edificacao_ids = '["${anexo}"]'
      where ${org}`);
    expect(await conta(ator)).toBe(1);
    await comoDono(`update ronda set edificacao_ids = '["${anexo}", "${sede}"]'
      where ${org}`);
    expect(await conta(ator)).toBe(2);
  });

  it("cada aba conta o que o filtro dela traz, e não muda com a barra", async () => {
    const ator = await empresa(20);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`insert into prazo (organizacao_id, equipamento_id, tipo,
          vence_em)
        select organizacao_id, id, 'recarga', case
            when codigo_ordem < '00000006' then current_date - 3
            when codigo_ordem < '00000011' then current_date + 10
          end
          from equipamento where codigo_ordem < '00000014'`),
    );
    // Duas fora do prazo: os vencidos passam de 5, e o bloco tem o que cortar.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update nao_conformidade set prazo = current_date - 10
        where numero in (select numero from nao_conformidade
          order by numero limit 2)`),
    );
    // Sem cobrar AVCB: aqui se conta o que vence e o que atrasa.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update edificacao set avcb_dispensado_em = now()`),
    );
    for (const [nome, quem] of [
      ["dona", ator],
      ["de um prédio", await soDe(ator, sede)],
    ] as const) {
      const tudo = await listarAlertas(quem);
      expect(tudo.abas.todos, nome).toBe(tudo.total);
      expect(tudo.total, nome).toBeGreaterThan(0);
      for (const quando of ["passou", "proximos", "sem_data"] as const) {
        const aba = await listarAlertas(quem, { quando });
        expect(tudo.abas[quando], `${nome} ${quando}`).toBe(aba.total);
        expect(aba.grupos[quando]).toBe(aba.total);
      }
      const soma = Object.values(tudo.grupos).reduce((a, b) => a + b, 0);
      expect(soma, nome).toBe(tudo.total);
      // Filtro da barra: a lista muda, as abas não.
      for (const filtro of [
        { tipo: "hidrante" },
        { unidadeId: matriz.id },
        { edificacaoId: sede, quando: "passou" },
      ]) {
        const r = await listarAlertas(quem, filtro);
        expect(r.abas, nome).toEqual(tudo.abas);
        expect(Object.values(r.grupos).reduce((a, b) => a + b, 0)).toBe(
          r.total,
        );
      }
      expect((await listarAlertas(quem, { tipo: "hidrante" })).total).toBe(0);
      // Id torto não filtra nada.
      const torto = await listarAlertas(quem, { edificacaoId: "xyz" });
      expect([torto.total, torto.abas]).toEqual([tudo.total, tudo.abas]);
      const bloco = (await painel(quem)).vencidos;
      const passou = await listarAlertas(quem, { quando: "passou" });
      expect(bloco?.total, nome).toBe(passou.total);
      expect([bloco?.total, bloco?.itens.length], nome).toEqual([7, 5]);
      expect(bloco?.itens, nome).toEqual(passou.itens.slice(0, 5));
    }
  });

  it("o filtro cortado aqui traz o mesmo que o banco filtraria", async () => {
    const ator = await empresa(10);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    const { id: filial } = await criarUnidade(ator, "Filial", ip);
    const { id: anexo } = await criarEdificacao(
      ator,
      { unidadeId: filial, nome: "Anexo", pavimentos: ["Térreo"] },
      ip,
    );
    const { organizacaoId: org } = ator;
    await comContexto(contextoDe(ator), async (tx) => {
      // Um hidrante vencido no outro prédio.
      await tx.execute(sql`insert into equipamento (organizacao_id,
          edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem,
          atributos, qr)
        select ${org}, ${anexo}::uuid, id, 'hidrante', 'H-1', 'H-1', 'H1', '{}',
          gen_random_uuid()::text from local where edificacao_id = ${anexo}`);
      await tx.execute(sql`insert into prazo (organizacao_id, equipamento_id,
          tipo, vence_em)
        select organizacao_id, id, 'ensaio_mangueira', current_date - 1
          from equipamento where tipo = 'hidrante'`);
      // Um equipamento com resposta esperando muda de prédio: a justificativa
      // continua sendo do prédio onde a falta de acesso aconteceu.
      await tx.execute(sql`update equipamento set edificacao_id = ${anexo}::uuid,
          local_id = (select id from local where edificacao_id = ${anexo}::uuid)
        where id = (select equipamento_id from justificativa
          where situacao = 'pendente' order by equipamento_id limit 1)`);
      // Atrasada: a ronda vira alerta em qualquer dia do mês.
      await tx.execute(sql`update ronda set fazer_ate = current_date - 2`);
    });
    expect((await levantar(ator, {})).some((a) => a.linha === "ronda")).toBe(
      true,
    );
    const filtros = [
      { unidadeId: matriz.id },
      { unidadeId: filial },
      { edificacaoId: sede },
      { edificacaoId: anexo.toUpperCase() },
      { tipo: "extintor" as const },
      { tipo: "hidrante" as const },
      { unidadeId: matriz.id, edificacaoId: sede, tipo: "extintor" as const },
    ];
    for (const quem of [ator, await soDe(ator, sede)]) {
      for (const filtro of filtros) {
        const tela = await listarAlertas(quem, filtro);
        const banco = await levantar(quem, {
          ...filtro,
          edificacaoId: filtro.edificacaoId?.toLowerCase(),
        });
        expect(
          tela.itens.map((a) => a.chave).sort(),
          JSON.stringify(filtro),
        ).toEqual(banco.map((a) => a.chave).sort());
      }
    }
  });

  it("na ronda, a aba Tudo traz o que falta, o feito e a manutenção", async () => {
    const ator = await empresa(10);
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update equipamento set situacao = 'manutencao',
          manutencao_desde = current_date
        where id = (select equipamento_id from justificativa
          where situacao = 'recusada' order by equipamento_id limit 1)`),
    );
    const [ronda] = (await listarRondas(ator)).rondas;
    const tela = async (filtro?: string) => {
      const r = await telaDaRonda(ator, ronda.id, { filtro });
      if (!r || !("itens" in r)) throw new Error("sem ronda");
      return r;
    };
    const tudo = await tela("tudo");
    expect(tudo.itens).toHaveLength(tudo.total + tudo.manutencao);
    expect(tudo.manutencao).toBe(1);
    expect((await tela()).itens.length).toBeLessThan(tudo.itens.length);
  });

  it("cortadas por um prédio só, não param para compilar", async () => {
    const ator = await empresa(16);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    await comoDono(`analyze ${TABELAS.join(", ")}`);
    const pessoa = await soDe(ator, sede);
    const lugar = { edificacaoId: sede };
    const ler = <T>(f: (tx: Transacao, ids: string[]) => Promise<T>) =>
      comContexto(contextoDe(ator), async (tx) => {
        const ids = (await rondasAbertas(tx, hojeDasRondas())).map((r) => r.id);
        return f(tx, ids);
      });
    const leituras = {
      ncs: () => ler((tx) => ncsAbertas(tx, ator, lugar)),
      justificativas: () =>
        ler((tx, ids) => justificativasEsperando(tx, ator, lugar, ids)),
      problemas: () =>
        ler((tx, ids) => problemasSemDecisao(tx, ator, lugar, ids)),
      painel: () => painel(pessoa),
      alertas: () => listarAlertas(ator, lugar),
      alertasFiltrados: () =>
        listarAlertas(pessoa, { ...lugar, tipo: "extintor" }),
      lista: () => listarNaoConformidades(pessoa, { porSituacao: true }),
      equipamentos: () => listarEquipamentos(pessoa, "extintor", lugar),
      cartoes: () => resumoPorTipo(pessoa, lugar),
      todos: () => listarEquipamentos(pessoa, null, lugar),
      marcar: () => equipamentosParaMarcar(ator, null, lugar),
    };
    for (const [nome, f] of Object.entries(leituras)) {
      // A melhor de três: a máquina carregada atrasa uma, e não as três.
      const tempos: number[] = [];
      for (let i = 0; i < 3; i++) {
        const antes = performance.now();
        await f();
        tempos.push(performance.now() - antes);
      }
      const ms = Math.round(Math.min(...tempos));
      console.log(`[um prédio] ${nome}: ${ms} ms`);
      // Compilando, cada junção passa de 250 ms; sem, fica na casa dos 20.
      expect
        .soft(ms, nome)
        .toBeLessThan(/painel|alertas/.test(nome) ? 500 : 180);
    }

    // O banco é posto como se quer na junção e volta ao que era.
    const como = sql`select current_setting('jit') as jit,
      current_setting('enable_nestloop') as laco`;
    await comContexto(contextoDe(ator), async (tx) => {
      const antes = (await tx.execute(como)).rows[0];
      const dentro = await semLacoAninhado(tx, () => tx.execute(como));
      expect(dentro.rows[0]).toEqual({ jit: "off", laco: "off" });
      expect((await tx.execute(como)).rows[0]).toEqual(antes);
    });
  }, 120_000);

  it("dão os pavimentos sem dono sempre na mesma ordem de ronda", async () => {
    const ator = await empresa(3);
    const [matriz] = await estruturaDaEmpresa(ator);
    const sede = matriz.edificacoes[0].id;
    await comContexto(contextoDe(ator), async (tx) => {
      const [terreo] = await tx
        .select()
        .from(local)
        .where(eq(local.edificacaoId, sede));
      await tx.execute(sql`insert into equipamento (organizacao_id,
          edificacao_id, local_id, tipo, codigo, codigo_chave, codigo_ordem,
          atributos, qr)
        values (${ator.organizacaoId}, ${sede}, ${terreo.id}, 'hidrante',
          'H-1', 'H-1', 'H-1', '{}', ${randomUUID()})`);
    });
    await criarProgramacoes(
      ator,
      {
        tipos: ["hidrante"],
        unidadeId: matriz.id,
        edificacaoIds: null,
        repeticao: 1,
        dia: null,
      },
      ip,
    );
    await listarRondas(ator);
    // Regravar a primeira a leva para o fim da tabela. Com o índice o banco
    // as devolve por tipo; lendo a tabela direto, na ordem em que estão.
    await comContexto(contextoDe(ator), (tx) =>
      tx.execute(sql`update ronda set mes = mes where tipo = 'extintor'`),
    );
    const abertas = await comContexto(contextoDe(ator), async (tx) => {
      await tx.execute(
        sql`set local enable_indexscan = off; set local enable_bitmapscan = off`,
      );
      return rondasAbertas(tx, hojeDasRondas());
    });
    expect(abertas.map((r) => r.tipo)).toEqual(["extintor", "hidrante"]);
  }, 60_000);
});
