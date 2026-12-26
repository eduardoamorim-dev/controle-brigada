// As partes do Painel (painel-e-alertas.md, seções 3 e 4). Cada número abre uma
// lista com a mesma quantidade, e uma parte que falhou diz que falhou.

import { ChevronRight, CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LinhaDeAlerta } from "@/modulos/alertas/consulta";
import type { atasParaAssinar } from "@/modulos/atas/consulta";
import type { avisosNaoLidos } from "@/modulos/mural/consulta";
import type { painel } from "@/modulos/painel/consulta";
import type { oQueVence } from "@/modulos/treinamentos/consulta";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { LinkIsolado } from "@/ui/link-isolado";
import { Linha } from "../alertas/linha";
import { nomeDaAta } from "../atas/textos";
import { dataPorExtenso } from "../equipamentos/textos";
import {
  diaEMes,
  EtiquetaDaRonda,
  mesPorExtenso,
  nomeDoMes,
} from "../rondas/textos";
import { ParteComFalha } from "./tentar-de-novo";
import { type Cartao, comUnidade, conta, lista, nomeDoTipo } from "./textos";

export type DoPainel = Awaited<ReturnType<typeof painel>>;

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function Parte({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-4">
      <h2 id={id} className="text-secao">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** O único botão vermelho da página. O cartão tem fundo neutro. */
export function ComecePorAqui({ cartao }: { cartao: Cartao }) {
  return (
    <section
      aria-labelledby="comece"
      className="flex flex-col gap-4 rounded-cartao border border-linha-forte bg-painel p-cartao shadow-cartao wrap-anywhere md:flex-row md:items-center md:justify-between md:gap-6"
    >
      <div className="min-w-0">
        <h2 id="comece" className="text-corpo font-medium text-texto-suave">
          Comece por aqui
        </h2>
        <p className="mt-1 text-subtitulo">{cartao.titulo}</p>
        {cartao.texto && <p className="mt-1 text-corpo">{cartao.texto}</p>}
      </div>
      <Link
        href={cartao.href}
        className={classesDoBotao({
          tamanho: "grande",
          className: "w-full shrink-0 whitespace-normal! md:w-auto",
        })}
      >
        {cartao.botao}
      </Link>
    </section>
  );
}

export function NadaVencido() {
  return (
    <div className="flex items-start gap-3 rounded-cartao bg-ok-suave p-cartao text-ok">
      <CircleCheck className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
      <div>
        <p className="text-subtitulo">Nada vencido nem atrasado</p>
        <p className="text-corpo">Nos lugares que você vê, até agora.</p>
      </div>
    </div>
  );
}

/** Uma linha inteira clicável, com a seta. */
function LinhaLink({
  href,
  critica,
  children,
}: {
  href: string;
  critica?: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-12 items-center gap-3 rounded-controle px-2 py-2 text-corpo hover:bg-fundo-recuo"
      >
        {critica && (
          <CircleAlert
            className="size-5 shrink-0 text-critico"
            aria-hidden="true"
          />
        )}
        <span
          className={cn(
            "min-w-0 flex-1 wrap-anywhere",
            critica && "font-medium",
          )}
        >
          {children}
        </span>
        <ChevronRight
          className="size-5 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

const caixa = "rounded-cartao border border-linha bg-painel p-2 shadow-cartao";

export function ESeu({
  seu,
  unidadeId,
}: {
  seu: NonNullable<DoPainel["seu"]>;
  unidadeId?: string;
}) {
  const { rondas, ncs, recusadas, esperando } = seu;
  if (
    rondas.length === 0 &&
    !ncs &&
    recusadas.length === 0 &&
    esperando.length === 0
  ) {
    return null;
  }
  return (
    <Parte id="seu" titulo="É seu">
      <ul className={caixa}>
        {rondas.map((r) => (
          <LinhaLink key={r.rondaId} href={`/rondas/${r.rondaId}`}>
            <strong>{capital(nomeDoTipo(r.tipo))}</strong> {r.unidade},{" "}
            {lista(r.pavimentos)}, {r.faltam === 1 ? "falta" : "faltam"}{" "}
            {r.faltam}
          </LinhaLink>
        ))}
        {ncs && (
          <LinhaLink
            href={comUnidade("/nao-conformidades?minhas=1", unidadeId)}
            critica={ncs.foraDoPrazo > 0}
          >
            <strong>
              {conta(ncs.total, "não-conformidade", "não-conformidades")}
            </strong>{" "}
            para você resolver
            {ncs.total === 1 && ncs.ate
              ? ` até ${dataPorExtenso(ncs.ate)}`
              : ""}
            {ncs.foraDoPrazo > 0 ? `, ${ncs.foraDoPrazo} fora do prazo` : ""}
          </LinhaLink>
        )}
        {recusadas.map((r) => (
          <LinhaLink key={r.equipamentoId} href={`/rondas/${r.rondaId}`}>
            <strong>{r.codigo}</strong> o chefe pediu outra tentativa
          </LinhaLink>
        ))}
        {/* Já justificado: não é falta sua, mas ainda não acabou. */}
        {esperando.map((r) => (
          <LinhaLink key={r.rondaId} href={`/rondas/${r.rondaId}`}>
            <strong>{capital(nomeDoTipo(r.tipo))}</strong> {r.unidade},{" "}
            {r.quantos} esperando o chefe
          </LinhaLink>
        ))}
      </ul>
    </Parte>
  );
}

type Numero = { n: number; texto: string; href: string; critica?: boolean };

function CartaoDeNumeros({
  titulo,
  linhas,
}: {
  titulo: string;
  linhas: Numero[];
}) {
  const comAlgo = linhas.filter((l) => l.n > 0);
  if (comAlgo.length === 0) return null;
  return (
    <div className={caixa}>
      <h3 className="px-2 pt-2 pb-1 text-subtitulo">{titulo}</h3>
      <ul>
        {comAlgo.map((l) => (
          <LinhaLink key={l.texto} href={l.href} critica={l.critica}>
            <span className={cn("tabular-nums", l.critica && "text-critico")}>
              {l.n}
            </span>{" "}
            {l.texto}
          </LinhaLink>
        ))}
      </ul>
    </div>
  );
}

export function PedeAtencao({
  atencao,
  veNcs,
  unidadeId,
}: {
  atencao: DoPainel["atencao"];
  veNcs: boolean;
  unidadeId?: string;
}) {
  const ncs = atencao?.ncs;
  const falhou = !atencao || ncs === "falhou";
  const u = (href: string) => comUnidade(href, unidadeId);
  const cartoes: { titulo: string; linhas: Numero[] }[] = [];
  if (atencao) {
    const { prazos, espera, documentos } = atencao;
    cartoes.push({
      titulo: "Prazos dos equipamentos",
      linhas: [
        {
          n: prazos.vencidos,
          texto: "com prazo vencido",
          href: u("/alertas?assunto=prazos&quando=passou"),
          critica: true,
        },
        {
          n: prazos.vencendo,
          texto:
            prazos.vencendo === 1
              ? "vence em até 30 dias"
              : "vencem em até 30 dias",
          href: u("/alertas?assunto=prazos&quando=proximos"),
        },
        {
          n: prazos.semData,
          texto: "sem data informada",
          href: u("/alertas?assunto=prazos&quando=sem_data"),
        },
      ],
    });
    // Null: a pessoa não vê a regularização dos prédios. Os números somam
    // documentos, exigências e vistorias.
    if (documentos) {
      cartoes.push({
        titulo: "Regularização dos prédios",
        linhas: [
          {
            n: documentos.vencidos,
            texto: documentos.vencidos === 1 ? "vencido" : "vencidos",
            href: u("/alertas?assunto=regularizacao&quando=passou"),
            critica: true,
          },
          {
            n: documentos.vencendo,
            // O prazo de aviso é por tipo de documento: sem número aqui.
            texto:
              documentos.vencendo === 1 ? "vence em breve" : "vencem em breve",
            href: u("/alertas?assunto=regularizacao&quando=proximos"),
          },
          {
            n: documentos.sem,
            texto:
              documentos.sem === 1
                ? "prédio sem AVCB ou CLCB"
                : "prédios sem AVCB ou CLCB",
            href: u("/alertas?assunto=regularizacao&quando=passou"),
            critica: true,
          },
        ],
      });
    }
    if (veNcs && ncs && ncs !== "falhou") {
      cartoes.push({
        titulo: "Não-conformidades",
        linhas: [
          {
            n: ncs.foraDoPrazo,
            texto: "fora do prazo",
            href: u("/nao-conformidades?vencidas=1"),
            critica: true,
          },
          {
            n: ncs.semResponsavel,
            texto: "sem responsável",
            href: u("/nao-conformidades?sem_responsavel=1"),
          },
          {
            n: ncs.abertas,
            texto: ncs.abertas === 1 ? "aberta ao todo" : "abertas ao todo",
            href: u("/nao-conformidades"),
          },
        ],
      });
    }
    cartoes.push({
      titulo: "Esperam a sua resposta",
      linhas: [
        {
          n: espera.justificativas,
          texto:
            espera.justificativas === 1
              ? "justificativa de quem não teve acesso"
              : "justificativas de quem não teve acesso",
          href: u("/alertas?assunto=respostas&resposta=justificativa"),
        },
        {
          n: espera.problemas,
          texto:
            espera.problemas === 1
              ? "problema sem decisão"
              : "problemas sem decisão",
          href: u("/alertas?assunto=respostas&resposta=problema"),
        },
      ],
    });
  }
  const comAlgo = cartoes.filter((c) => c.linhas.some((l) => l.n > 0));
  if (!falhou && comAlgo.length === 0) return null;
  return (
    <Parte id="atencao" titulo="Pede atenção">
      {comAlgo.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-start gap-grade">
          {comAlgo.map((c) => (
            <CartaoDeNumeros key={c.titulo} {...c} />
          ))}
        </div>
      )}
      {falhou && <ParteComFalha />}
    </Parte>
  );
}

export type PorLer = Awaited<ReturnType<typeof avisosNaoLidos>> | "falhou";

/** Aviso importante que a pessoa ainda não leu: some quando ela abre. */
export function AvisosPorLer({ porLer }: { porLer: PorLer }) {
  if (porLer !== "falhou" && porLer.importantes === 0) return null;
  const mais =
    porLer === "falhou" ? 0 : porLer.importantes - porLer.pendentes.length;
  return (
    <Parte id="avisos" titulo="Avisos importantes por ler">
      {porLer === "falhou" ? (
        <ParteComFalha />
      ) : (
        <ul className={caixa}>
          {porLer.pendentes.map((a) => (
            <LinhaLink key={a.id} href={`/mural/${a.id}`} critica>
              {a.titulo}
            </LinhaLink>
          ))}
          {mais > 0 && (
            <LinhaLink href="/mural">
              {mais === 1 ? "Mais 1 no mural" : `Mais ${mais} no mural`}
            </LinhaLink>
          )}
        </ul>
      )}
    </Parte>
  );
}

export type Vencendo = Awaited<ReturnType<typeof oQueVence>> | "falhou";

/** Certificados vencidos e a vencer: o próprio, e o de quem se acompanha. */
export function TreinamentosVencendo({
  vencendo,
  unidadeId,
}: {
  vencendo: Vencendo;
  unidadeId?: string;
}) {
  if (vencendo !== "falhou" && vencendo.length === 0) return null;
  const href = unidadeId
    ? `/treinamentos/vencimentos?lugar=u:${unidadeId}`
    : "/treinamentos/vencimentos";
  const quantos = (s: "vencido" | "breve") =>
    vencendo === "falhou" ? 0 : vencendo.filter((c) => c.situacao === s).length;
  const vencidos = quantos("vencido");
  const breves = quantos("breve");
  return (
    <Parte id="treinamentos" titulo="Treinamentos">
      {vencendo === "falhou" ? (
        <ParteComFalha />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-start gap-grade">
          <CartaoDeNumeros
            titulo="Certificados"
            linhas={[
              {
                n: vencidos,
                texto: vencidos === 1 ? "vencido" : "vencidos",
                href,
                critica: true,
              },
              {
                n: breves,
                texto:
                  breves === 1
                    ? "vence em até 30 dias"
                    : "vencem em até 30 dias",
                href,
              },
            ]}
          />
        </div>
      )}
    </Parte>
  );
}

export type ParaAssinar =
  | Awaited<ReturnType<typeof atasParaAssinar>>
  | "falhou";

/** As atas publicadas que esperam a assinatura da própria pessoa. */
export function AtasParaAssinar({ atas }: { atas: ParaAssinar }) {
  if (atas !== "falhou" && atas.total === 0) return null;
  return (
    <Parte id="atas" titulo="Atas para assinar">
      {atas === "falhou" ? (
        <ParteComFalha />
      ) : (
        <>
          <ul className="-mx-pagina border-t border-linha">
            {atas.pendentes.map((a) => (
              <li
                key={a.id}
                className="border-b border-linha px-pagina py-3 text-corpo wrap-anywhere"
              >
                <Link
                  href={`/atas/${a.id}`}
                  className="link-sublinhado font-medium"
                >
                  {nomeDaAta(a.numero, a.titulo)}
                </Link>
                <p className="text-texto-suave">
                  Reunião de {dataPorExtenso(a.data)}
                </p>
              </li>
            ))}
          </ul>
          {/* A lista mostra só as primeiras. O link abre "as minhas", que
              traz também as já assinadas: por isso não promete um número de
              linhas, só diz quantas mais esperam. */}
          {atas.total > atas.pendentes.length && (
            <div>
              <Link
                href="/atas?meus=1"
                className={classesDoBotao({ variante: "secundario" })}
              >
                Ver as minhas atas (mais {atas.total - atas.pendentes.length}{" "}
                para assinar)
              </Link>
            </div>
          )}
        </>
      )}
    </Parte>
  );
}

const ORDEM = [
  "atrasada",
  "perto_do_fim",
  "nao_comecou",
  "em_andamento",
  "concluida",
  "incompleta",
];
const RONDAS_NO_PAINEL = 8;

export function RondasDoMes({
  rondas,
  mes,
  mesAnterior,
  planeja,
  unidadeId,
}: {
  rondas: DoPainel["rondas"];
  mes: string;
  mesAnterior: DoPainel["mesAnterior"];
  planeja: boolean;
  unidadeId?: string;
}) {
  const ordenadas = [...(rondas ?? [])].sort(
    (a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao),
  );
  if (rondas && ordenadas.length === 0 && !mesAnterior && !planeja) return null;
  return (
    <Parte id="rondas" titulo={`Rondas de ${nomeDoMes(mes)}`}>
      {mesAnterior && (
        <div className="flex flex-wrap items-center gap-x-3">
          <CircleAlert
            className="size-5 shrink-0 text-critico"
            aria-hidden="true"
          />
          <p className="text-corpo">
            {capital(nomeDoMes(mesAnterior.mes))} fechou com{" "}
            {mesAnterior.faltaram} sem inspeção.
          </p>
          <LinkIsolado
            href={comUnidade(`/rondas?mes=${mesAnterior.mes}`, unidadeId)}
          >
            Ver
            <span className="sr-only">
              {" "}
              as rondas de {mesPorExtenso(mesAnterior.mes)}
            </span>
          </LinkIsolado>
        </div>
      )}
      {!rondas ? (
        <ParteComFalha />
      ) : ordenadas.length === 0 ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-corpo">Nenhuma ronda em {nomeDoMes(mes)}.</p>
          {planeja && (
            <Link
              href="/rondas/planejar"
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Planejar rondas
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-grade">
          {ordenadas.slice(0, RONDAS_NO_PAINEL).map((r) => {
            const tipo = nomeDoTipo(r.tipo as Parameters<typeof nomeDoTipo>[0]);
            return (
              <li
                key={r.id}
                className="grid grid-cols-1 gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center md:gap-6"
              >
                <div>
                  <h3 className="text-subtitulo">{capital(tipo)}</h3>
                  <p className="text-corpo text-texto-suave">
                    {r.unidade} · Fazer até {diaEMes(r.fazerAte)}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <BarraDeProgresso
                    feito={r.resolvidos}
                    total={r.total}
                    rotulo={`Ronda de ${tipo}: ${r.resolvidos} de ${r.total} resolvidos`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-corpo">
                      {r.resolvidos} de {r.total} resolvidos
                    </p>
                    <EtiquetaDaRonda
                      situacao={r.situacao}
                      dias={r.dias}
                      faltam={r.total - r.resolvidos}
                    />
                  </div>
                </div>
                <Link
                  href={`/rondas/${r.id}`}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                  })}
                >
                  Ver ronda
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {ordenadas.length > RONDAS_NO_PAINEL && (
        <LinkIsolado
          href={comUnidade("/rondas", unidadeId)}
          className="justify-self-start"
        >
          Ver as {ordenadas.length} rondas
        </LinkIsolado>
      )}
    </Parte>
  );
}

export function Destaques({
  destaques,
  hoje,
  unidadeId,
}: {
  destaques: DoPainel["destaques"];
  hoje: string;
  unidadeId?: string;
}) {
  if (destaques?.length === 0) return null;
  return (
    <Parte id="prazos" titulo="Vencidos e próximos a vencer">
      {destaques ? (
        <>
          <ul className="divide-y divide-linha rounded-cartao border border-linha bg-painel px-cartao shadow-cartao">
            {destaques.map((d) => (
              <Linha
                key={d.chave}
                alerta={{ ...d, pessoa: null } as LinhaDeAlerta}
                hoje={hoje}
              />
            ))}
          </ul>
          <LinkIsolado
            href={comUnidade("/alertas?assunto=prazos", unidadeId)}
            className="justify-self-start"
          >
            Ver todos os prazos
          </LinkIsolado>
        </>
      ) : (
        <ParteComFalha />
      )}
    </Parte>
  );
}

/** Para o brigadista: os pavimentos sem dono. */
export function Livres({
  livres,
  haMais,
}: {
  livres: DoPainel["livres"];
  haMais: boolean;
}) {
  if (livres.length === 0) return null;
  return (
    <Parte id="livres" titulo="Livres para quem quiser">
      <ul className={caixa}>
        {livres.map((p) => (
          <LinhaLink
            key={`${p.rondaId}:${p.pavimentoId}`}
            href={`/rondas/${p.rondaId}?pavimento=todos`}
          >
            <strong>{capital(nomeDoTipo(p.tipo))}</strong> {p.pavimento},{" "}
            {p.faltam === 1 ? "falta" : "faltam"} {p.faltam}
          </LinhaLink>
        ))}
      </ul>
      {haMais && (
        <LinkIsolado href="/rondas" className="justify-self-start">
          Ver as rondas
        </LinkIsolado>
      )}
    </Parte>
  );
}
