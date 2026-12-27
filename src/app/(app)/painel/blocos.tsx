// Os blocos do Início de quem cuida, no molde novo: a faixa de números e os
// quatro blocos (Pede atenção, Rondas do mês, Por prédio, Próximos meses).
// Cada número e cada linha abre o endereço de hoje do item. Uma parte que
// falhou diz que falhou; uma parte que a pessoa não vê não aparece.

import {
  CalendarClock,
  CalendarX,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  FileX,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { PredioNoInicio } from "@/modulos/painel/inicio";
import { Bloco, TABELA, TD, TH, TR } from "@/ui/bloco";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Etiqueta } from "@/ui/etiqueta";
import { FAIXA_DE_NUMEROS, Numero } from "@/ui/numero";
import {
  naAbaVencimentos as montarAbaVencimentos,
  type PedidoDeAlertas,
} from "../alertas/endereco";
import { partesDaLinha } from "../alertas/linha";
import { mesPorExtenso, nomeDoMes } from "../rondas/textos";
import type { DoPainel } from "./partes";
import { ParteComFalha } from "./tentar-de-novo";
import { comUnidade, conta, nomeDoTipo } from "./textos";
import { TodosOsPredios } from "./todos-os-predios";

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** O endereço da aba Vencimentos, com os filtros que a lista entende. */
export const naAbaVencimentos = (
  filtros: PedidoDeAlertas = {},
  unidadeId?: string,
) => montarAbaVencimentos({ ...filtros, unidadeId });

const ACAO = classesDoBotao({ variante: "discreto", tamanho: "pequeno" });

// A falha dentro de um bloco: o mesmo aviso das outras partes, sem moldura
// dobrada.
function Falhou() {
  return (
    <div className="p-4 [&>div]:border-0 [&>div]:p-0">
      <ParteComFalha />
    </div>
  );
}

const VAZIO = "px-4 py-3 text-leitura text-apoio";

export function Numeros({
  d,
  vePrazos,
  veRondas,
  mes,
  unidadeId,
}: {
  d: DoPainel;
  /**
   * Quem não vê equipamentos recebe os prazos zerados do servidor: o zero
   * não é dela, e o cartão não aparece. O cartão abre a aba Vencimentos, e
   * por isso pede também que a pessoa tenha a aba.
   */
  vePrazos: boolean;
  veRondas: boolean;
  mes: string;
  unidadeId?: string;
}) {
  // Sem a leitura não se inventa zero.
  if (!d.atencao) return <ParteComFalha />;
  const { prazos, ncs } = d.atencao;
  const rondas = d.rondas;
  const feitos = (rondas ?? []).reduce((s, r) => s + r.resolvidos, 0);
  const previstos = (rondas ?? []).reduce((s, r) => s + r.total, 0);
  const concluidas = (rondas ?? []).filter(
    (r) => r.situacao === "concluida",
  ).length;
  // Nenhum cartão para mostrar: a faixa não deixa um espaço vazio.
  if (!vePrazos && !ncs && !veRondas) return null;
  return (
    <div className={FAIXA_DE_NUMEROS}>
      {vePrazos && (
        <>
          <Numero
            rotulo="Vencidos"
            valor={String(prazos.vencidos)}
            contexto={
              prazos.semData > 0
                ? `${prazos.semData} sem data informada`
                : "equipamentos com prazo vencido"
            }
            href={naAbaVencimentos(
              { assunto: "prazos", quando: "passou" },
              unidadeId,
            )}
          />
          <Numero
            rotulo="A vencer em 30 dias"
            valor={String(prazos.vencendo)}
            contexto="equipamentos com prazo perto"
            href={naAbaVencimentos(
              { assunto: "prazos", quando: "proximos" },
              unidadeId,
            )}
          />
        </>
      )}
      {ncs && (
        <Numero
          rotulo="Não-conformidades abertas"
          valor={ncs === "falhou" ? "?" : String(ncs.abertas)}
          contexto={
            ncs === "falhou"
              ? "Não foi possível carregar"
              : `${ncs.semResponsavel} sem responsável`
          }
          href={comUnidade("/nao-conformidades", unidadeId)}
        />
      )}
      {veRondas && (
        <Numero
          rotulo={`Rondas de ${nomeDoMes(mes)}`}
          valor={rondas ? `${feitos} de ${previstos}` : "?"}
          contexto={
            rondas
              ? `${concluidas} de ${conta(rondas.length, "ronda concluída", "rondas concluídas")}`
              : "Não foi possível carregar"
          }
          href={comUnidade("/rondas", unidadeId)}
        />
      )}
    </div>
  );
}

/** As primeiras linhas da aba Vencimentos, na mesma ordem. */
export function BlocoPedeAtencao({
  pede,
  hoje,
  unidadeId,
}: {
  /** Null: a parte falhou. */
  pede: DoPainel["pedeAtencao"];
  hoje: string;
  unidadeId?: string;
}) {
  return (
    <Bloco
      titulo="Pede atenção"
      acao={
        pede && pede.total > 0 ? (
          <Link href={naAbaVencimentos({}, unidadeId)} className={ACAO}>
            Ver todos ({pede.total})
          </Link>
        ) : undefined
      }
    >
      {!pede ? (
        <Falhou />
      ) : pede.itens.length === 0 ? (
        <p className={VAZIO}>Nada vencido nem atrasado, até agora.</p>
      ) : (
        <ul>
          {pede.itens.map((a) => {
            const p = partesDaLinha(a, hoje);
            const etiqueta = p.etiquetas.find(Boolean);
            return (
              <li
                key={a.chave}
                className="grid grid-cols-1 items-center gap-x-3 gap-y-1 border-b border-borda px-4 py-2 text-leitura last:border-b-0 @md/bloco:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="min-w-0">
                  {p.href ? (
                    <Link
                      href={p.href}
                      className="block truncate font-medium underline underline-offset-4 max-md:py-2"
                    >
                      {p.titulo}
                    </Link>
                  ) : (
                    <p className="truncate font-medium">{p.titulo}</p>
                  )}
                  {p.lugar && (
                    <p className="truncate text-sm text-apoio">{p.lugar}</p>
                  )}
                </div>
                {etiqueta && (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {etiqueta}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Bloco>
  );
}

// As duas colunas finais de toda linha com barra: trilho de 96 e valor de
// 72. Só no bloco de celular (menos de 384) o trilho some e fica o valor.
const COLUNAS_DA_BARRA =
  "grid-cols-[minmax(0,1fr)_72px] @sm/bloco:grid-cols-[minmax(0,1fr)_96px_72px]";

const ORDEM = [
  "atrasada",
  "perto_do_fim",
  "nao_comecou",
  "em_andamento",
  "concluida",
  "incompleta",
];
const RONDAS_NO_INICIO = 8;

export function BlocoRondas({
  rondas,
  mes,
  mesAnterior,
  planeja,
  unidadeId,
}: {
  /** Null: a parte falhou. */
  rondas: DoPainel["rondas"];
  mes: string;
  mesAnterior: DoPainel["mesAnterior"];
  planeja: boolean;
  unidadeId?: string;
}) {
  const ordenadas = [...(rondas ?? [])].sort(
    (a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao),
  );
  return (
    <Bloco
      titulo={`Rondas de ${nomeDoMes(mes)}`}
      acao={
        <Link href={comUnidade("/rondas", unidadeId)} className={ACAO}>
          {ordenadas.length > RONDAS_NO_INICIO
            ? `Ver as ${ordenadas.length}`
            : "Abrir rondas"}
        </Link>
      }
    >
      {mesAnterior && (
        <p className="flex flex-wrap items-center gap-x-2 border-b border-borda px-4 py-2 text-leitura">
          <CircleAlert
            className="size-4 shrink-0 text-vencido"
            aria-hidden="true"
          />
          {capital(nomeDoMes(mesAnterior.mes))} fechou com{" "}
          {mesAnterior.faltaram} sem inspeção.
          <Link
            href={comUnidade(`/rondas?mes=${mesAnterior.mes}`, unidadeId)}
            className="underline underline-offset-4"
          >
            Ver
            <span className="sr-only">
              {" "}
              as rondas de {mesPorExtenso(mesAnterior.mes)}
            </span>
          </Link>
        </p>
      )}
      {!rondas ? (
        <Falhou />
      ) : ordenadas.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="text-leitura text-apoio">
            Nenhuma ronda em {nomeDoMes(mes)}.
          </p>
          {planeja && (
            <Link
              href="/rondas/planejar"
              className={classesDoBotao({ variante: "secundario" })}
            >
              Planejar rondas
            </Link>
          )}
        </div>
      ) : (
        <ul>
          {ordenadas.slice(0, RONDAS_NO_INICIO).map((r) => {
            const tipo = nomeDoTipo(r.tipo as Parameters<typeof nomeDoTipo>[0]);
            const atrasada = r.situacao === "atrasada";
            const feita = r.total > 0 && r.resolvidos === r.total;
            return (
              <li key={r.id}>
                <Link
                  href={`/rondas/${r.id}`}
                  className={cn(
                    "grid min-h-fileira items-center gap-3 px-4 text-leitura transition-colors hover:bg-recuado max-md:min-h-12",
                    COLUNAS_DA_BARRA,
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {atrasada && (
                      <CircleAlert
                        className="size-4 shrink-0 text-vencido"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">
                      {capital(tipo)} · {r.unidade}
                      {atrasada && <span className="sr-only">, atrasada</span>}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="hidden h-2 w-full overflow-hidden rounded-full bg-borda @sm/bloco:block"
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        feita
                          ? "bg-emdia"
                          : atrasada
                            ? "bg-vencido"
                            : "bg-apoio",
                      )}
                      style={{
                        width: `${r.total > 0 ? (100 * r.resolvidos) / r.total : 0}%`,
                      }}
                    />
                  </span>
                  <span className="text-right text-apoio tabular-nums">
                    {r.resolvidos} de {r.total}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Bloco>
  );
}

const DA_REGULARIZACAO: Record<
  NonNullable<PredioNoInicio["regularizacao"]>["situacao"],
  {
    tom: "critica" | "atencao" | "ok" | "neutra";
    icone: LucideIcon;
    texto: string;
  }
> = {
  sem_documento: { tom: "critica", icone: FileX, texto: "Sem AVCB" },
  vencido: { tom: "critica", icone: CalendarX, texto: "Vencido" },
  breve: { tom: "atencao", icone: CalendarClock, texto: "Vence em breve" },
  em_dia: { tom: "ok", icone: CircleCheck, texto: "Em dia" },
  sem_vencimento: { tom: "ok", icone: CircleCheck, texto: "Sem vencimento" },
  dispensado: { tom: "neutra", icone: CircleMinus, texto: "Dispensado" },
};

const PREDIOS_NO_INICIO = 8;

// Coluna que só aparece quando o BLOCO tem 448 ou mais.
const SO_LARGO = "hidden @md/bloco:table-cell";

export function BlocoPorPredio({
  predios,
  comUnidades,
}: {
  predios: PredioNoInicio[] | "falhou";
  /** Com mais de uma unidade à vista, o nome da unidade acompanha o prédio. */
  comUnidades: boolean;
}) {
  if (predios === "falhou") {
    return (
      <Bloco titulo="Por prédio">
        <Falhou />
      </Bloco>
    );
  }
  // Empresa com muitos prédios: o bloco mostra os que mais pedem cuidado
  // (documento em falta ou vencido, depois mais equipamento vencido) e diz
  // quantos ficaram de fora. A ordem da empresa desempata.
  const peso = (p: PredioNoInicio) =>
    (p.regularizacao
      ? ({ sem_documento: 3, vencido: 3, breve: 2 }[
          p.regularizacao.situacao as string
        ] ?? 0)
      : 0) *
      1_000_000 +
    (p.equipamentos?.vencido ?? 0) * 1_000 +
    (p.equipamentos?.breve ?? 0);
  const todos = predios;
  const ordenados = todos
    .map((p, i) => ({ p, i }))
    .sort((a, b) => peso(b.p) - peso(a.p) || a.i - b.i)
    .map(({ p }) => p);
  const naTela = ordenados.slice(0, PREDIOS_NO_INICIO);
  const deFora = todos.length - naTela.length;
  // Uma coluna só existe se a pessoa vê aquela parte em algum prédio: quem
  // não vê a regularização fica com o bloco mais estreito, sem coluna vazia.
  const temRegularizacao = todos.some((p) => p.regularizacao);
  const temEquipamentos = todos.some((p) => p.equipamentos);
  // Com a regularização ao lado, a barra e o total só cabem no bloco largo.
  const dosEquipamentos = temRegularizacao ? SO_LARGO : "";
  // A mesma tabela serve ao bloco (os primeiros) e à janela (todos).
  const tabela = (linhas: PredioNoInicio[]) => (
    <table className={TABELA}>
      <thead>
        <tr>
          <th className={TH}>Prédio</th>
          {temRegularizacao && (
            <th className={cn(TH, "w-40")}>Regularização</th>
          )}
          {temEquipamentos && (
            <>
              <th className={cn(TH, dosEquipamentos, "w-[112px] pr-0")}>
                Equipamentos
              </th>
              <th
                className={cn(TH, dosEquipamentos, "w-[72px] pl-3 text-right")}
              >
                Total
              </th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {linhas.map((p) => {
          const e = p.equipamentos;
          const r =
            p.regularizacao && DA_REGULARIZACAO[p.regularizacao.situacao];
          // "Em dia" junta o que não tem prazo: a barra soma o total.
          const emDia = e ? e.em_dia + e.sem_prazo : 0;
          const frase = e
            ? `${e.vencido} vencidos, ${e.breve} a vencer, ${e.sem_data} sem data, ${emDia} em dia`
            : "";
          const nome = comUnidades ? `${p.nome} · ${p.unidade.nome}` : p.nome;
          return (
            <tr key={p.id} className={TR}>
              <td className={cn(TD, "truncate font-medium")}>
                {p.regularizacao ? (
                  <Link
                    href={`/regularizacao?edificacaoId=${p.id}`}
                    className="block truncate underline underline-offset-4"
                  >
                    {nome}
                  </Link>
                ) : (
                  nome
                )}
              </td>
              {temRegularizacao && (
                <td className={TD}>
                  {r ? (
                    <Etiqueta tom={r.tom} icone={r.icone}>
                      {r.texto}
                    </Etiqueta>
                  ) : null}
                </td>
              )}
              {temEquipamentos && (
                <>
                  <td className={cn(TD, dosEquipamentos, "pr-0")}>
                    {e && e.total > 0 && (
                      <div
                        role="img"
                        aria-label={frase}
                        className="flex h-2 w-full overflow-hidden rounded-full bg-borda"
                      >
                        <span
                          className="bg-vencido"
                          style={{ flexGrow: e.vencido }}
                        />
                        <span
                          className="bg-avencer"
                          style={{ flexGrow: e.breve }}
                        />
                        <span
                          className="bg-semdado"
                          style={{ flexGrow: e.sem_data }}
                        />
                        <span
                          className="bg-emdia"
                          style={{ flexGrow: emDia }}
                        />
                      </div>
                    )}
                  </td>
                  <td
                    className={cn(
                      TD,
                      dosEquipamentos,
                      "pl-3 text-right tabular-nums",
                    )}
                  >
                    {e ? e.total : null}
                  </td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  return (
    <Bloco titulo="Por prédio">
      {tabela(naTela)}
      {deFora > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-borda px-4 py-2 text-leitura text-apoio">
          <p>
            {deFora === 1 ? "Mais 1 prédio" : `Mais ${deFora} prédios`} fora
            desta lista.
          </p>
          <TodosOsPredios quantos={todos.length}>
            {/* A janela é o contêiner das colunas, como o bloco é aqui; as
                margens negativas encostam a tabela nas bordas dela. */}
            <div className="@container/bloco -mx-4 sm:-mx-6">
              {tabela(ordenados)}
            </div>
          </TodosOsPredios>
        </div>
      )}
    </Bloco>
  );
}

export function BlocoProximosMeses({
  meses,
}: {
  meses: { mes: string; prazos: number }[] | "falhou";
}) {
  const maior =
    meses === "falhou" ? 1 : Math.max(1, ...meses.map((m) => m.prazos));
  return (
    <Bloco
      titulo="Próximos meses"
      acao={<span className="text-sm text-apoio">prazos que vencem</span>}
    >
      {meses === "falhou" ? (
        <Falhou />
      ) : (
        <ul>
          {meses.map((m) => (
            <li
              key={m.mes}
              className="flex h-fileira items-center gap-3 px-4 py-1 text-leitura"
            >
              <div className="relative h-full min-w-0 flex-1">
                <div
                  aria-hidden="true"
                  // A barra é o dado: a borda dá 3:1 contra o bloco, nos dois
                  // temas; o fundo claro mantém o nome legível.
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-md border border-borda-controle bg-borda",
                    m.prazos === 0 && "hidden",
                  )}
                  style={{ width: `${(100 * m.prazos) / maior}%` }}
                />
                <span className="relative z-10 flex h-full items-center truncate px-2">
                  {capital(mesPorExtenso(m.mes))}
                </span>
              </div>
              <span className="w-12 text-right tabular-nums">{m.prazos}</span>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

/**
 * Duas colunas a partir de 1024 de área de conteúdo: a da esquerda elástica
 * e a da direita com 416 no mínimo, na proporção 3 para 2 em tela larga.
 * Abaixo disso, um bloco por linha. Bloco que sobra sozinho na última linha
 * ocupa as duas colunas (ver `page.tsx`).
 */
export const GRADE_DE_BLOCOS =
  "grid gap-4 @5xl/main:grid-cols-[minmax(0,3fr)_minmax(416px,2fr)]";
