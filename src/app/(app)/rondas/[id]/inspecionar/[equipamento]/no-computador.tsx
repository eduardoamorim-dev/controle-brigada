"use client";

import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useSyncExternalStore } from "react";
import { FOTOS_POR_ITEM, type Resposta } from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Caixa } from "@/ui/caixa";
import { cn } from "@/ui/cn";
import { EscolherFoto, ListaDeFotos } from "@/ui/foto";
import { dataPorExtenso } from "../../../../equipamentos/textos";
import { completa, type ItemDaTela, type Rascunho } from "../../../rascunho";
import type { useFotos } from "../../../use-fotos";
import { NA_TELA } from "./na-tela";

// O mesmo corte da tela inteira: abaixo disto vale a tela do celular.
const LARGO = "(width >= 64rem)";

function ouvir(avisar: () => void) {
  const consulta = window.matchMedia(LARGO);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

/** `undefined` enquanto a página ainda não sabe a largura (no servidor). */
export function useNoComputador(): boolean | undefined {
  return useSyncExternalStore<boolean | undefined>(
    ouvir,
    () => window.matchMedia(LARGO).matches,
    () => undefined,
  );
}

export const idDoItem = (itemId: string) => `item-${itemId}`;

/** O que a página diz quando se tenta salvar com algo faltando. */
export function oQueFalta(r: Rascunho) {
  const semResposta = r.itens.filter((i) => !r.respostas[i.id]).length;
  const i = r.itens.findIndex((item) => !completa(r, item));
  if (i < 0) return undefined;
  const item = r.itens[i];
  const dada = r.respostas[item.id];
  const mensagem = !dada
    ? semResposta === 1
      ? "Falta responder 1 item."
      : `Faltam responder ${semResposta} itens.`
    : dada.resposta === "nao_conforme"
      ? `Falta a foto do item ${i + 1}.`
      : `Falta explicar o item ${i + 1}.`;
  return { item, mensagem };
}

/**
 * O checklist inteiro, uma linha por item. O estado é o mesmo da tela do
 * celular: aqui só se desenha.
 */
export function Checklist({
  itens,
  atual,
  respondendo,
  prazoDe,
  codigo,
  hoje,
  podeAbrirNc,
  abertas,
  fotos,
  tentou,
  aoResponder,
  aoMudar,
}: {
  itens: ItemDaTela[];
  /** A inspeção começada; sem ela, a lista é só para ler. */
  atual: Rascunho | null;
  respondendo: boolean;
  prazoDe: (item: ItemDaTela) => string | undefined;
  codigo: string;
  hoje: string;
  podeAbrirNc: boolean;
  abertas: { itemId: string | null; numero: number }[];
  fotos: ReturnType<typeof useFotos>;
  /** Já se tentou salvar: o que falta aparece na linha. */
  tentou: boolean;
  /** `false` quando a resposta ficou à espera de confirmação. */
  aoResponder: (item: ItemDaTela, resposta: Resposta) => boolean;
  aoMudar: (
    itemId: string,
    mais: { porque?: string; observacao?: string; abrirNc?: boolean },
  ) => void;
}) {
  /** 1, 2 e 3 respondem o item em foco, e o foco vai ao próximo sem resposta. */
  const tecla = (e: React.KeyboardEvent, i: number) => {
    if (!respondendo || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    const resposta = (Object.keys(NA_TELA) as Resposta[])[Number(e.key) - 1];
    if (!resposta) return;
    e.preventDefault();
    if (!aoResponder(itens[i], resposta)) return;
    // Não conforme (ou crítico que não se aplica) abre campos aqui mesmo.
    if (resposta === "nao_conforme") return;
    if (resposta === "nao_se_aplica" && itens[i].critico) return;
    const proximo = itens.findIndex(
      (item, k) => k > i && !atual?.respostas[item.id],
    );
    if (proximo >= 0) {
      document
        .getElementById(idDoItem(itens[proximo].id))
        ?.querySelector<HTMLElement>("button")
        ?.focus();
    }
  };

  return (
    <ol>
      {itens.map((item, i) => {
        const dada = atual?.respostas[item.id];
        const prazo = prazoDe(item);
        const falta = tentou && atual ? !completa(atual, item) : false;
        const suas = fotos.fotos.filter((f) => f.grupo === item.id);
        const aberta = abertas.find((n) => n.itemId === item.id);
        const falhou = dada?.resposta === "nao_conforme";
        const porque =
          dada?.resposta === "nao_se_aplica" && item.critico === true;
        const ocupado = fotos.preparando === item.id;
        const adicionar = (a: File, g: boolean) =>
          fotos.adicionar(item.id, a, g);
        return (
          <li
            key={item.id}
            id={idDoItem(item.id)}
            className="border-b border-borda px-4 py-3 last:border-b-0"
          >
            {/* biome-ignore lint/a11y/noStaticElementInteractions: os atalhos valem para os botões de dentro */}
            <div
              className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 gap-y-3 @min-[60rem]/lista:grid-cols-[1.5rem_minmax(0,1fr)_auto]"
              onKeyDown={(e) => tecla(e, i)}
            >
              <span
                aria-hidden="true"
                className="text-leitura text-discreto tabular-nums"
              >
                {i + 1}
              </span>
              <div className="min-w-0 wrap-anywhere">
                <p
                  id={`${idDoItem(item.id)}-pergunta`}
                  className="text-leitura font-semibold"
                >
                  {item.pergunta}
                </p>
                <p className="text-leitura text-apoio">
                  {item.critico && (
                    <span className="font-semibold text-critico">
                      Item crítico{item.comoVerificar ? " · " : ""}
                    </span>
                  )}
                  {item.comoVerificar}
                </p>
                {prazo && <p className="text-leitura font-medium">{prazo}</p>}
                {falta && (
                  <p className="text-leitura font-medium text-critico">
                    {!dada
                      ? "Falta responder."
                      : falhou
                        ? "Falta a foto."
                        : "Falta explicar."}
                  </p>
                )}
              </div>
              {respondendo ? (
                <fieldset
                  aria-labelledby={`${idDoItem(item.id)}-pergunta`}
                  className="col-start-2 grid min-w-0 grid-cols-3 gap-2 self-start @min-[60rem]/lista:col-start-3 @min-[60rem]/lista:grid-cols-[repeat(3,10.5rem)]"
                >
                  <legend className="sr-only">
                    Item {i + 1} de {itens.length}
                  </legend>
                  {(Object.keys(NA_TELA) as Resposta[]).map((r) => {
                    const { rotulo, icone: Icone, cor } = NA_TELA[r];
                    const minha = dada?.resposta === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={minha}
                        onClick={() => aoResponder(item, r)}
                        className={cn(
                          "flex min-h-comando min-w-0 items-center justify-center gap-2 rounded-controle border px-2 py-1 text-leitura font-medium pointer-coarse:min-h-12",
                          minha
                            ? `border-2 font-semibold ${
                                // Sem cor própria: só a borda grossa não se vê.
                                r === "nao_se_aplica"
                                  ? "border-texto bg-recuado text-texto"
                                  : cor
                              }`
                            : "border-borda-controle hover:bg-recuado",
                        )}
                      >
                        <Icone className="size-4 shrink-0" aria-hidden="true" />
                        {rotulo}
                      </button>
                    );
                  })}
                </fieldset>
              ) : (
                dada && (
                  <p className="col-start-2 text-leitura font-medium @min-[60rem]/lista:col-start-3">
                    {NA_TELA[dada.resposta].rotulo}
                  </p>
                )
              )}
            </div>
            {respondendo && (
              // Sem animar o que já estava aberto ao chegar: a altura crescendo
              // empurraria para fora da vista o item que recebeu o foco.
              <AnimatePresence initial={false}>
                {(falhou || porque) && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 ml-8 grid grid-cols-1 gap-3 rounded-controle bg-recuado p-4">
                      {porque && (
                        <AreaDeTexto
                          rotulo="Este item é crítico: explique em poucas palavras"
                          rows={2}
                          maxLength={200}
                          value={dada?.porque ?? ""}
                          onChange={(e) =>
                            aoMudar(item.id, { porque: e.target.value })
                          }
                        />
                      )}
                      {falhou && (
                        <>
                          <p className="text-leitura font-semibold">
                            Mostre o problema
                          </p>
                          {aberta && (
                            <p className="text-leitura">
                              Já existe a não-conformidade nº {aberta.numero}{" "}
                              para isto. Sua foto entra nela.
                            </p>
                          )}
                          {suas.length === 0 && (
                            <p className="text-leitura">
                              Tire uma foto de perto, que mostre o problema.
                            </p>
                          )}
                          <div className="grid grid-cols-1 items-start gap-4 @min-[60rem]/lista:grid-cols-2">
                            <div className="grid min-w-0 grid-cols-1 gap-3 @min-[34rem]/lista:[&>ul]:grid-cols-2">
                              <ListaDeFotos
                                fotos={suas}
                                descricao={`Foto de ${codigo}: ${item.problema.toLowerCase()}, ${dataPorExtenso(hoje)}`}
                                aoRemover={fotos.remover}
                                aoTentar={fotos.tentar}
                              />
                              {suas.length < FOTOS_POR_ITEM && (
                                <div className="flex flex-wrap gap-2">
                                  <EscolherFoto
                                    rotulo="Escolher uma foto"
                                    daGaleria
                                    ocupado={ocupado}
                                    aoEscolher={adicionar}
                                  />
                                  {/* Com mouse não há câmera para tirar. */}
                                  <div className="hidden pointer-coarse:contents">
                                    <EscolherFoto
                                      rotulo={
                                        suas.length
                                          ? "Tirar outra"
                                          : "Tirar foto"
                                      }
                                      variante="secundario"
                                      aoEscolher={adicionar}
                                    />
                                  </div>
                                </div>
                              )}
                              {fotos.recusa?.grupo === item.id && (
                                <AvisoDeErro mensagem={fotos.recusa.mensagem} />
                              )}
                              <p className="text-leitura text-apoio">
                                Evite mostrar rostos e documentos.
                              </p>
                            </div>
                            <AreaDeTexto
                              rotulo="Observação (opcional)"
                              ajuda="Conte o que viu."
                              rows={3}
                              maxLength={500}
                              value={dada?.observacao ?? ""}
                              onChange={(e) =>
                                aoMudar(item.id, { observacao: e.target.value })
                              }
                            />
                          </div>
                          {item.critico || dada?.abrirNc ? (
                            <p className="text-leitura text-apoio">
                              Vai abrir não-conformidade.
                            </p>
                          ) : (
                            <p className="text-leitura text-apoio">
                              Fica registrado para o chefe.
                            </p>
                          )}
                          {!item.critico && podeAbrirNc && (
                            <Caixa
                              rotulo="Abrir não-conformidade para este também"
                              marcada={Boolean(dada?.abrirNc)}
                              aoMudar={(abrirNc) =>
                                aoMudar(item.id, { abrirNc })
                              }
                            />
                          )}
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** As duas colunas: o equipamento à esquerda, o resto à direita. */
export function DuasColunas({
  esquerda,
  direita,
}: {
  esquerda: ReactNode;
  direita: ReactNode;
}) {
  return (
    <div className="@container/insp">
      <div className="grid grid-cols-1 items-start gap-8 @min-[54rem]/insp:grid-cols-[20rem_minmax(0,1fr)]">
        {/* Presa no alto: o código e o lugar ficam à vista enquanto se
            responde. Em janela baixa, solta. */}
        <div className="grid min-w-0 grid-cols-1 content-start gap-4 [@media(height>=34rem)]:@min-[54rem]/insp:sticky [@media(height>=34rem)]:@min-[54rem]/insp:top-[calc(var(--altura-barra)+1.5rem)] [@media(height>=34rem)]:@min-[54rem]/insp:max-h-[calc(100dvh-var(--altura-barra)-3rem)] [@media(height>=34rem)]:@min-[54rem]/insp:overflow-y-auto">
          {esquerda}
        </div>
        <div className="@container/lista grid min-w-0 grid-cols-1 gap-4">
          {direita}
        </div>
      </div>
    </div>
  );
}
