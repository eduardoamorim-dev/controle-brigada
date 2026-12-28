// As partes do Painel (painel-e-alertas.md, seções 3 e 4). Cada número abre uma
// lista com a mesma quantidade, e uma parte que falhou diz que falhou.

import { ChevronRight, CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { atasParaAssinar } from "@/modulos/atas/consulta";
import type { avisosNaoLidos } from "@/modulos/mural/consulta";
import { enderecoDoMural } from "@/modulos/mural/endereco";
import type { painel } from "@/modulos/painel/consulta";
import type { oQueVence } from "@/modulos/treinamentos/consulta";
import { enderecoDeTreinamentos } from "@/modulos/treinamentos/endereco";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { LinkIsolado } from "@/ui/link-isolado";
import { nomeDaAta } from "../atas/textos";
import { dataPorExtenso } from "../equipamentos/textos";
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
            <LinhaLink
              key={a.id}
              href={enderecoDoMural({ aviso: a.id })}
              critica
            >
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
  const href = enderecoDeTreinamentos({
    aba: "vencimentos",
    lugar: unidadeId ? `u:${unidadeId}` : null,
  });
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
