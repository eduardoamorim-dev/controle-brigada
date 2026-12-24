"use client";

import {
  ArrowDown,
  ArrowUp,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Tipo } from "@/modulos/equipamentos/regras";
import {
  descartarRascunhoDoChecklist,
  publicarChecklist,
  salvarRascunhoDoChecklist,
  voltarAoPadraoDoChecklist,
} from "@/modulos/rondas/acoes";
import { ITENS_POR_CHECKLIST, type Item } from "@/modulos/rondas/checklists";
import type { checklistDaEmpresa } from "@/modulos/rondas/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../../../(acesso)/sem-rede";
import { MaisAcoes } from "../../../empresa/estrutura/mais-acoes";
import { apelidoDe, mudancas, valeParaNaTela } from "../nomes";
import { DialogoDoItem } from "./item";

type Lista = NonNullable<Awaited<ReturnType<typeof checklistDaEmpresa>>>;
type Antiga = { versao: number; em: Date | null; itens: Item[] } | null;

type Janela =
  | { qual: "item"; item: Item; novo: boolean }
  | { qual: "retirar"; item: Item }
  | { qual: "publicar" }
  | { qual: "descartar" }
  | { qual: "padrao" }
  | { qual: "versoes" };

const dia = (data: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(data);

const atencao =
  "rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere";

type Falha = { texto: string; vez: number } | undefined;

const AINDA_GRAVANDO =
  "A mudança anterior ainda está sendo gravada. Tente de novo.";
const NAO_ENTROU =
  "A mudança anterior foi gravada. A última não entrou: repita.";

export function Checklist({
  tipo,
  nome,
  lista,
  antiga,
}: {
  tipo: Tipo;
  nome: string;
  lista: Lista;
  antiga: Antiga;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [janela, setJanela] = useState<Janela>();
  const [origem, setOrigem] = useState<HTMLElement | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<Falha>();
  const [falhaNaLista, setFalhaNaLista] = useState<Falha>();

  const endereco = `/rondas/checklists/${apelidoDe(tipo)}`;
  const itens = antiga?.itens ?? lista.rascunho ?? lista.itens;
  const edita = lista.podeEditar && !antiga;
  const { lista: mudou, criticosQueSaem } = mudancas(
    lista.itens,
    lista.rascunho ?? lista.itens,
  );
  const temRascunho = edita && lista.rascunho !== null;

  // Duas recusas, cada uma com o seu dono: a da janela aberta some com ela; a
  // da lista (Subir e Descer, ou a de uma janela já fechada) sobrevive.
  const abrir = (nova: Janela, botao: HTMLElement | null = null) => {
    setOrigem(botao);
    setFalha(undefined);
    setJanela(nova);
  };
  const fechar = () => {
    setJanela(undefined);
    setFalha(undefined);
  };

  /** O envio no ar: um por vez, porque todos partem da mesma revisão. */
  const noAr = useRef<{
    janela?: Janela;
    resposta: Promise<string | undefined>;
  }>(undefined);
  // Só o botão da janela que enviou gira.
  const [janelaNoAr, setJanelaNoAr] = useState<Janela>();
  /** A janela que está na tela agora, para saber de quem é a resposta. */
  const aVista = useRef<Janela>(undefined);
  aVista.current = janela;
  /** Alguém foi recusado por chegar durante o envio. */
  const recusouNoMeio = useRef(false);

  const recusar = (dona: Janela | undefined, texto: string) => {
    const poe = dona && aVista.current === dona ? setFalha : setFalhaNaLista;
    poe((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
  };

  /** Grava no rascunho da empresa e devolve a recusa, se houver. */
  const mandar = (
    acao: () => Promise<{ erro?: string; campos?: Record<string, string> }>,
    deuCerto?: string,
  ): Promise<string | undefined> => {
    // A janela que enviou. Outra, aberta durante o envio, fica aberta.
    const enviada = janela;
    if (noAr.current) {
      // Dois cliques no mesmo instante na mesma janela são um envio só: os
      // dois recebem a resposta dele.
      if (enviada && noAr.current.janela === enviada) {
        return noAr.current.resposta;
      }
      // Recusa, nunca silêncio: a janela lê "sem recusa" como gravado.
      recusouNoMeio.current = true;
      recusar(enviada, AINDA_GRAVANDO);
      return Promise.resolve(AINDA_GRAVANDO);
    }
    recusouNoMeio.current = false;
    setJanelaNoAr(enviada);
    setEnviando(true);
    // `finally`: o `semCair` relança o redirecionamento, e a trava não pode
    // ficar presa.
    const pedida = semCair(acao).finally(() => {
      noAr.current = undefined;
      setEnviando(false);
    });
    const resposta = pedida.then((r) => {
      const texto = r.erro ?? Object.values(r.campos ?? {})[0];
      if (texto) {
        recusar(enviada, texto);
        return texto;
      }
      if (recusouNoMeio.current) {
        // A de quem chegou no meio continua, mas já não há envio no ar.
        const depois = (f: Falha) =>
          f?.texto === AINDA_GRAVANDO
            ? { texto: NAO_ENTROU, vez: f.vez + 1 }
            : f;
        setFalha(depois);
        setFalhaNaLista(depois);
      } else {
        setFalha(undefined);
        setFalhaNaLista(undefined);
      }
      setJanela((atual) => (atual === enviada ? undefined : atual));
      if (deuCerto) recado(deuCerto);
      router.refresh();
      return undefined;
    });
    noAr.current = { janela: enviada, resposta };
    return resposta;
  };
  const guardar = (novos: Item[]) =>
    mandar(() =>
      salvarRascunhoDoChecklist({
        tipo,
        revisao: lista.revisao,
        itens: novos.map(({ prazo: _, ...i }) => i),
      }),
    );
  const trocar = (de: number, para: number) => {
    const novos = [...itens];
    [novos[de], novos[para]] = [novos[para], novos[de]];
    guardar(novos);
  };
  const pedido = { tipo, revisao: lista.revisao };

  const doCabecalho = [
    ...(lista.versoes.length > 0
      ? [
          {
            rotulo: "Versões anteriores",
            icone: History,
            fazer: (b: HTMLElement | null) => abrir({ qual: "versoes" }, b),
          },
        ]
      : []),
    ...(edita
      ? [
          {
            rotulo: "Voltar ao padrão",
            icone: RotateCcw,
            fazer: (b: HTMLElement | null) => abrir({ qual: "padrao" }, b),
          },
        ]
      : []),
  ];

  const cheio = itens.length >= ITENS_POR_CHECKLIST;
  // O item novo entra no fim, longe do botão: quando a lista volta do
  // servidor, a tela rola até ele, a linha acende e recebe o foco.
  const [esperaNovo, setEsperaNovo] = useState<number>();
  const [aceso, setAceso] = useState<string>();
  const ultimo = useRef<HTMLLIElement>(null);
  const ultimoId = itens.at(-1)?.id;
  useEffect(() => {
    if (esperaNovo === undefined || itens.length <= esperaNovo) return;
    // Depois de a janela fechar e devolver o foco ao botão.
    const espera = setTimeout(() => {
      setEsperaNovo(undefined);
      setAceso(ultimoId);
      ultimo.current?.scrollIntoView({ block: "center" });
      ultimo.current?.focus({ preventScroll: true });
    }, 300);
    return () => clearTimeout(espera);
  }, [esperaNovo, itens.length, ultimoId]);
  const adicionar = (botao: HTMLElement | null) =>
    abrir(
      {
        qual: "item",
        novo: true,
        item: {
          // O servidor troca por um id dele.
          id: `novo-${Date.now()}`,
          pergunta: "",
          comoVerificar: "",
          problema: "",
          critico: false,
          vale: [],
        },
      },
      botao,
    );

  return (
    <>
      <CabecalhoDaPagina
        titulo={`Checklist de ${nome.toLocaleLowerCase("pt-BR")}`}
        caminho={[
          { href: "/rondas", rotulo: "Rondas" },
          antiga
            ? { href: endereco, rotulo: "Versão em vigor" }
            : { href: "/rondas/checklists", rotulo: "Checklists" },
        ]}
        nomeDoMenu="Mais ações do checklist"
        mais={doCabecalho.map(({ icone: Icone, ...a }) => ({
          ...a,
          icone: <Icone aria-hidden="true" />,
        }))}
        secundario={
          edita && {
            rotulo: "Adicionar item",
            icone: <Plus aria-hidden="true" />,
            soIcone: true,
            desabilitada: cheio || enviando,
            fazer: adicionar,
          }
        }
      />
      <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
        Versão {antiga?.versao ?? lista.versao} · {itens.length}{" "}
        {itens.length === 1 ? "item" : "itens"}
      </p>
      {edita && cheio && (
        <p className="mt-2 text-corpo">
          O checklist vai até {ITENS_POR_CHECKLIST} itens.
        </p>
      )}
      <div className="mt-secao grid grid-cols-1 gap-4 corpo-de-formulario">
        <p className={atencao}>
          {antiga
            ? `Versão antiga${antiga.em ? `, de ${dia(antiga.em)}` : ""}. Só para consulta.`
            : "Este modelo é um ponto de partida. Confira com o responsável técnico da empresa."}
        </p>
        {/* Sem o nome (quem não vê a brigada), a linha fica sem o "por". */}
        {temRascunho && (
          <p className="text-corpo">
            Há mudanças sem publicar
            {lista.rascunhoDe ? `, mexidas por ${lista.rascunhoDe}` : ""}.
          </p>
        )}
        {edita && itens.length > 15 && (
          <p className={atencao}>
            Com muitas perguntas, a ronda fica demorada.
          </p>
        )}
        <AvisoDeErro
          mensagem={falhaNaLista?.texto}
          resposta={falhaNaLista?.vez}
        />
        <ol className="border-t border-linha">
          {itens.map((item, i) => (
            <li
              key={item.id}
              ref={i === itens.length - 1 ? ultimo : undefined}
              tabIndex={-1}
              className={cn(
                "flex items-start gap-3 border-b border-linha py-3",
                aceso === item.id && "animate-acender",
              )}
            >
              <span className="text-corpo text-texto-suave">{i + 1}.</span>
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 wrap-anywhere">
                <p className="text-corpo font-semibold">{item.pergunta}</p>
                {item.comoVerificar && (
                  <p className="text-corpo">{item.comoVerificar}</p>
                )}
                <p className="text-corpo text-texto-suave">
                  {item.critico ? "Crítico" : "Comum"} · Vale para:{" "}
                  {valeParaNaTela(item, tipo)}
                </p>
              </div>
              {edita && (
                <MaisAcoes
                  rotulo={`Mais ações do item ${i + 1}`}
                  acoes={[
                    {
                      rotulo: "Editar",
                      icone: Pencil,
                      fazer: (b) =>
                        abrir({ qual: "item", item, novo: false }, b),
                    },
                    ...(i > 0
                      ? [
                          {
                            rotulo: "Subir",
                            icone: ArrowUp,
                            fazer: () => trocar(i, i - 1),
                          },
                        ]
                      : []),
                    ...(i < itens.length - 1
                      ? [
                          {
                            rotulo: "Descer",
                            icone: ArrowDown,
                            fazer: () => trocar(i, i + 1),
                          },
                        ]
                      : []),
                    ...(itens.length > 1
                      ? [
                          {
                            rotulo: "Retirar",
                            icone: Trash2,
                            perigo: true,
                            fazer: (b: HTMLElement | null) =>
                              abrir({ qual: "retirar", item }, b),
                          },
                        ]
                      : []),
                  ]}
                />
              )}
            </li>
          ))}
        </ol>
        {temRascunho && (
          <BarraDeAcoes
            aviso={
              <output className="block text-corpo">
                {mudou.length === 0
                  ? "Rascunho igual à versão em vigor"
                  : `${mudou.length} ${mudou.length === 1 ? "mudança" : "mudanças"} sem publicar`}
              </output>
            }
          >
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={(e) => abrir({ qual: "descartar" }, e.currentTarget)}
            >
              Descartar
            </Botao>
            {mudou.length > 0 && (
              <Botao
                tamanho="grande"
                onClick={(e) => abrir({ qual: "publicar" }, e.currentTarget)}
              >
                Publicar mudanças
              </Botao>
            )}
          </BarraDeAcoes>
        )}
      </div>

      {janela?.qual === "item" && (
        <DialogoDoItem
          tipo={tipo}
          item={janela.item}
          novo={janela.novo}
          devolverFocoA={origem}
          aoFechar={fechar}
          aoSalvar={async (item) => {
            const antes = itens.length;
            const recusa = await guardar(
              janela.novo
                ? [...itens, item]
                : itens.map((i) => (i.id === item.id ? item : i)),
            );
            if (!recusa && janela.novo) setEsperaNovo(antes);
            return recusa;
          }}
        />
      )}
      {janela && janela.qual !== "item" && (
        <Dialogo
          alerta={janela.qual !== "versoes"}
          aberto
          aoFechar={fechar}
          devolverFocoA={origem}
          titulo={
            janela.qual === "publicar"
              ? `Publicar o checklist de ${nome.toLocaleLowerCase("pt-BR")}?`
              : janela.qual === "retirar"
                ? "Retirar este item?"
                : janela.qual === "descartar"
                  ? "Descartar as mudanças?"
                  : janela.qual === "padrao"
                    ? "Voltar ao checklist padrão?"
                    : "Versões anteriores"
          }
          texto={
            janela.qual === "publicar"
              ? "Vale para as próximas inspeções. As que já foram feitas não mudam."
              : janela.qual === "retirar"
                ? janela.item.pergunta
                : janela.qual === "descartar"
                  ? "O checklist fica como na versão em vigor."
                  : janela.qual === "padrao"
                    ? "As perguntas da empresa saem, e entram as do modelo. Você ainda precisa publicar."
                    : undefined
          }
        >
          {janela.qual === "publicar" && (
            <>
              <ul className="grid list-disc grid-cols-1 gap-1 pl-5 text-corpo wrap-anywhere">
                {mudou.map((m) => (
                  <li key={m.id}>{m.texto}</li>
                ))}
              </ul>
              {criticosQueSaem.length > 0 && (
                <p className={atencao}>
                  Você está retirando {criticosQueSaem.length}{" "}
                  {criticosQueSaem.length === 1
                    ? "item crítico"
                    : "itens críticos"}
                  : {criticosQueSaem.join(" ")}
                </p>
              )}
            </>
          )}
          {janela.qual === "retirar" && janela.item.critico && (
            <p className={atencao}>Este é um item crítico.</p>
          )}
          {janela.qual === "versoes" && (
            <ul className="border-t border-linha">
              {lista.versoes.map((v) => (
                <li key={v.versao} className="border-b border-linha">
                  <Link
                    href={
                      v.versao === lista.versao
                        ? endereco
                        : `${endereco}?versao=${v.versao}`
                    }
                    onClick={fechar}
                    className="flex min-h-controle flex-col justify-center py-2 text-corpo underline-offset-4 wrap-anywhere hover:underline"
                  >
                    Versão {v.versao}
                    <span className="text-texto-suave">
                      {/* Sem data é a de fábrica. */}
                      {(v.em ? [dia(v.em), v.por] : ["Modelo"])
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
          <BotoesDoDialogo>
            {janela.qual === "publicar" && (
              <Botao
                tamanho="grande"
                carregando={enviando && janelaNoAr === janela}
                onClick={() =>
                  mandar(
                    () => publicarChecklist(pedido),
                    `Versão ${lista.versao + 1} publicada.`,
                  )
                }
              >
                Publicar
              </Botao>
            )}
            {janela.qual === "retirar" && (
              <Botao
                variante="perigo"
                tamanho="grande"
                carregando={enviando && janelaNoAr === janela}
                onClick={() =>
                  guardar(itens.filter((i) => i.id !== janela.item.id))
                }
              >
                Retirar
              </Botao>
            )}
            {janela.qual === "descartar" && (
              <Botao
                variante="perigo"
                tamanho="grande"
                carregando={enviando && janelaNoAr === janela}
                onClick={() =>
                  mandar(
                    () => descartarRascunhoDoChecklist(pedido),
                    "Mudanças descartadas.",
                  )
                }
              >
                Descartar
              </Botao>
            )}
            {janela.qual === "padrao" && (
              <Botao
                tamanho="grande"
                carregando={enviando && janelaNoAr === janela}
                onClick={() => mandar(() => voltarAoPadraoDoChecklist(pedido))}
              >
                Voltar ao padrão
              </Botao>
            )}
            <Botao variante="secundario" tamanho="grande" onClick={fechar}>
              {janela.qual === "versoes" ? "Fechar" : "Cancelar"}
            </Botao>
          </BotoesDoDialogo>
        </Dialogo>
      )}
    </>
  );
}
