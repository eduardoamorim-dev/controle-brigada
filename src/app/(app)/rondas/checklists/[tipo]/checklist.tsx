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
import { DO_TIPO, TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import {
  descartarRascunhoDoChecklist,
  publicarChecklist,
  salvarRascunhoDoChecklist,
  voltarAoPadraoDoChecklist,
} from "@/modulos/rondas/acoes";
import { ITENS_POR_CHECKLIST, type Item } from "@/modulos/rondas/checklists";
import type { checklistDaEmpresa } from "@/modulos/rondas/consulta";
import { enderecoDeRondas } from "@/modulos/rondas/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { TABELA, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEstreito } from "@/ui/use-estreito";
import { semCair } from "../../../../(acesso)/sem-rede";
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
  "rounded-controle bg-atencao-suave px-3 py-3 text-atencao wrap-anywhere";

// A célula da tabela de itens quebra a linha: a pergunta é uma frase. Não
// parte do `TD` do molde, que fixa a altura e proíbe a quebra (duas classes
// que se contradizem não se resolvem pela ordem em que são escritas).
const CELULA =
  "border-b border-borda px-4 py-2 align-top wrap-anywhere group-last:border-b-0";

/**
 * As seis famílias no alto da página, para trocar de checklist sem voltar à
 * lista (o rascunho de cada uma fica guardado no servidor). Onde seis abas
 * não cabem (celular e tablet), viram um seletor.
 */
function Familias({ atual }: { atual: Tipo }) {
  const router = useRouter();
  const recado = useRecado();
  const ir = (apelido: string) => {
    // Sem conexão, trocar de endereço derruba a página (o navegador mostra a
    // tela de erro dele). O checklist fica onde está, como a faixa de abas de
    // Rondas.
    if (!navigator.onLine) {
      recado("Sem conexão: o checklist muda quando o sinal voltar.");
      return;
    }
    router.push(`/rondas/checklists/${apelido}`);
  };
  // Quem decide é a largura do conteúdo, e não a da tela. Na letra de 16 as
  // seis abas pedem 1098 de largura, e por isso só aparecem a partir de 1104
  // (69 rem); na densidade compacta a letra é de 14, elas pedem 985 e aparecem
  // a partir de 992 (62 rem). Abaixo disso fica a lista de escolha: uma
  // fileira de abas que rola de lado esconderia o último tipo.
  return (
    <div className="@container/familias">
      <div className="not-compacta:@[69rem]/familias:hidden compacta:@[62rem]/familias:hidden">
        <Selecao
          rotulo="Tipo de equipamento"
          value={apelidoDe(atual)}
          onChange={(e) => ir(e.target.value)}
        >
          {TIPOS.map((t) => (
            <option key={t} value={apelidoDe(t)}>
              {DO_TIPO[t].nome}
            </option>
          ))}
        </Selecao>
      </div>
      <div className="not-compacta:@max-[69rem]/familias:hidden compacta:@max-[62rem]/familias:hidden">
        <Abas valor={apelidoDe(atual)} aoMudar={ir}>
          <ListaDeAbas rotulo="Tipo de equipamento">
            {TIPOS.map((t) => (
              <Aba key={t} valor={apelidoDe(t)}>
                {DO_TIPO[t].nome}
              </Aba>
            ))}
          </ListaDeAbas>
        </Abas>
      </div>
    </div>
  );
}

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
  const estreito = useEstreito();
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
  const ultimo = useRef<HTMLElement | null>(null);
  /** A linha do último item, seja da tabela ou da lista do celular. */
  const marcarUltimo = (i: number) =>
    i === itens.length - 1
      ? (linha: HTMLElement | null) => {
          ultimo.current = linha;
        }
      : undefined;
  const acoesDoItem = (item: Item, i: number) => [
    {
      rotulo: "Editar",
      icone: Pencil,
      fazer: (b: HTMLElement | null) =>
        abrir({ qual: "item", item, novo: false }, b),
    },
    ...(i > 0
      ? [{ rotulo: "Subir", icone: ArrowUp, fazer: () => trocar(i, i - 1) }]
      : []),
    ...(i < itens.length - 1
      ? [{ rotulo: "Descer", icone: ArrowDown, fazer: () => trocar(i, i + 1) }]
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
  ];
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
            : {
                href: enderecoDeRondas({ aba: "checklists" }),
                rotulo: "Checklists",
              },
        ]}
        nomeDoMenu="Mais ações do checklist"
        mais={doCabecalho.map(({ icone: Icone, ...a }) => ({
          ...a,
          icone: <Icone aria-hidden="true" />,
        }))}
        // A ação principal da página; no celular é o "+" do cabeçalho, como
        // já era (a barra do pé é das mudanças sem publicar).
        primario={
          edita && {
            rotulo: "Adicionar item",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            desabilitada: cheio || enviando,
            fazer: adicionar,
          }
        }
      />
      <div className="mt-4 flex grow flex-col gap-4">
        <Familias atual={tipo} />
        <p className="text-apoio wrap-anywhere">
          Versão {antiga?.versao ?? lista.versao} · {itens.length}{" "}
          {itens.length === 1 ? "item" : "itens"}
        </p>
        {edita && cheio && (
          <p>O checklist vai até {ITENS_POR_CHECKLIST} itens.</p>
        )}
        <p className={atencao}>
          {antiga
            ? `Versão antiga${antiga.em ? `, de ${dia(antiga.em)}` : ""}. Só para consulta.`
            : "Este modelo é um ponto de partida. Confira com o responsável técnico da empresa."}
        </p>
        {/* Sem o nome (quem não vê a brigada), a linha fica sem o "por". */}
        {temRascunho && (
          <p>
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
        <div className="overflow-hidden rounded-cartao border border-borda bg-tela">
          {estreito ? (
            // No celular, uma pergunta por linha, com o que vem embaixo dela.
            <ol>
              {itens.map((item, i) => (
                <li
                  key={item.id}
                  ref={marcarUltimo(i)}
                  tabIndex={-1}
                  className={cn(
                    "flex items-start gap-3 border-b border-borda py-3 pr-1 pl-4 last:border-b-0",
                    aceso === item.id && "animate-acender",
                  )}
                >
                  {/* O número não quebra nem encolhe: "10." fica inteiro. */}
                  <span className="shrink-0 whitespace-nowrap text-apoio tabular-nums">
                    {i + 1}.
                  </span>
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 wrap-anywhere">
                    <p className="font-semibold">{item.pergunta}</p>
                    {item.comoVerificar && <p>{item.comoVerificar}</p>}
                    <p className="text-leitura text-apoio">
                      {item.critico ? "Crítico" : "Comum"} · Vale para:{" "}
                      {valeParaNaTela(item, tipo)}
                    </p>
                  </div>
                  {edita && (
                    <MaisAcoes
                      rotulo={`Mais ações do item ${i + 1}`}
                      acoes={acoesDoItem(item, i)}
                    />
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <table className={TABELA}>
              <caption className="sr-only">Itens do checklist</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${TH} w-16 text-right`}>
                    Nº
                  </th>
                  <th scope="col" className={TH}>
                    Pergunta
                  </th>
                  <th scope="col" className={`${TH} w-28`}>
                    Gravidade
                  </th>
                  <th scope="col" className={`${TH} w-1/4`}>
                    Vale para
                  </th>
                  {edita && (
                    <th className={`${TH} w-12 px-1`}>
                      <span className="sr-only">Ações</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {itens.map((item, i) => (
                  <tr
                    key={item.id}
                    ref={marcarUltimo(i)}
                    tabIndex={-1}
                    className={cn(TR, aceso === item.id && "animate-acender")}
                  >
                    <td
                      // A célula quebra em qualquer letra (`wrap-anywhere`); o número,
                      // não: "10" partia em duas linhas.
                      className={`${CELULA} text-right whitespace-nowrap text-apoio tabular-nums [overflow-wrap:normal]`}
                    >
                      {i + 1}
                    </td>
                    <td className={CELULA}>
                      <p className="font-medium">{item.pergunta}</p>
                      {item.comoVerificar && (
                        <p className="text-leitura text-apoio">
                          {item.comoVerificar}
                        </p>
                      )}
                    </td>
                    <td className={CELULA}>
                      {item.critico ? "Crítico" : "Comum"}
                    </td>
                    <td className={CELULA}>{valeParaNaTela(item, tipo)}</td>
                    {edita && (
                      <td className="border-b border-borda px-1 align-middle group-last:border-b-0">
                        <span className="flex justify-center">
                          <MaisAcoes
                            rotulo={`Mais ações do item ${i + 1}`}
                            acoes={acoesDoItem(item, i)}
                          />
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {temRascunho && (
          <BarraDeAcoes
            largura="w-full"
            aviso={
              <output className="block">
                {mudou.length === 0
                  ? "Rascunho igual à versão em vigor"
                  : `${mudou.length} ${mudou.length === 1 ? "mudança" : "mudanças"} sem publicar`}
              </output>
            }
          >
            <Botao
              variante="secundario"
              onClick={(e) => abrir({ qual: "descartar" }, e.currentTarget)}
            >
              Descartar
            </Botao>
            {mudou.length > 0 && (
              <Botao
                className="max-md:order-first"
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
          travaNoEnvio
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
              <ul className="grid list-disc grid-cols-1 gap-1 pl-5 wrap-anywhere">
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
            <ul className="border-t border-borda">
              {lista.versoes.map((v) => (
                <li key={v.versao} className="border-b border-borda">
                  <Link
                    href={
                      v.versao === lista.versao
                        ? endereco
                        : `${endereco}?versao=${v.versao}`
                    }
                    onClick={fechar}
                    className="flex min-h-controle flex-col justify-center py-2 underline-offset-4 wrap-anywhere hover:underline"
                  >
                    Versão {v.versao}
                    <span className="text-apoio">
                      {[v.em && dia(v.em), v.padrao ? "Modelo" : v.por]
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
            <BotaoQueFecha
              variante="secundario"
              tamanho="grande"
              disabled={enviando && janelaNoAr === janela}
              onClick={fechar}
            >
              {janela.qual === "versoes" ? "Fechar" : "Cancelar"}
            </BotaoQueFecha>
          </BotoesDoDialogo>
        </Dialogo>
      )}
    </>
  );
}
