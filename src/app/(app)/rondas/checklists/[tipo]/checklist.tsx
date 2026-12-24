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
import { useState } from "react";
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
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../../../(acesso)/sem-rede";
import { BARRA } from "../../../empresa/estrutura/barra";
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
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();

  const endereco = `/rondas/checklists/${apelidoDe(tipo)}`;
  const itens = antiga?.itens ?? lista.rascunho ?? lista.itens;
  const edita = lista.podeEditar && !antiga;
  const { lista: mudou, criticosQueSaem } = mudancas(
    lista.itens,
    lista.rascunho ?? lista.itens,
  );
  const temRascunho = edita && lista.rascunho !== null;

  const abrir = (nova: Janela, botao: HTMLElement | null = null) => {
    setOrigem(botao);
    setFalha(undefined);
    setJanela(nova);
  };
  const fechar = () => {
    setJanela(undefined);
    setFalha(undefined);
  };

  /** Grava no rascunho da empresa e devolve a recusa, se houver. */
  const mandar = async (
    acao: () => Promise<{ erro?: string; campos?: Record<string, string> }>,
    deuCerto?: string,
  ) => {
    setEnviando(true);
    const r = await semCair(acao);
    setEnviando(false);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
      return texto;
    }
    setFalha(undefined);
    fechar();
    if (deuCerto) recado(deuCerto);
    router.refresh();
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

  return (
    <>
      <CabecalhoDaPagina
        titulo={`Checklist de ${nome.toLocaleLowerCase("pt-BR")}`}
        texto={`Versão ${antiga?.versao ?? lista.versao} · ${itens.length} ${itens.length === 1 ? "item" : "itens"}`}
        voltar={
          antiga
            ? { href: endereco, rotulo: "Versão em vigor" }
            : { href: "/rondas/checklists", rotulo: "Checklists" }
        }
        acoes={
          doCabecalho.length > 0 && (
            <div className="self-end md:self-auto">
              <MaisAcoes rotulo="Mais ações do checklist" acoes={doCabecalho} />
            </div>
          )
        }
      />
      <div className="mt-secao grid grid-cols-1 gap-4 md:max-w-[48rem]">
        <p className={atencao}>
          {antiga
            ? `Versão antiga${antiga.em ? `, de ${dia(antiga.em)}` : ""}. Só para consulta.`
            : "Este modelo é um ponto de partida. Confira com o responsável técnico da empresa."}
        </p>
        {temRascunho && lista.rascunhoDe && (
          <p className="text-corpo">
            Há mudanças sem publicar, mexidas por {lista.rascunhoDe}.
          </p>
        )}
        {edita && itens.length > 15 && (
          <p className={atencao}>
            Com muitas perguntas, a ronda fica demorada.
          </p>
        )}
        {!janela && (
          <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
        )}
        <ol className="border-t border-linha">
          {itens.map((item, i) => (
            <li
              key={item.id}
              className="flex items-start gap-3 border-b border-linha py-3"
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
        {edita && itens.length < ITENS_POR_CHECKLIST && (
          <Botao
            variante="secundario"
            tamanho="grande"
            disabled={enviando}
            onClick={(e) => {
              const botao = e.currentTarget;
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
            }}
          >
            <Plus className="size-5 shrink-0" aria-hidden="true" />
            Adicionar item
          </Botao>
        )}
        {temRascunho && (
          <div className={BARRA}>
            <output className="block w-full text-corpo">
              {mudou.length === 0
                ? "Rascunho igual à versão em vigor"
                : `${mudou.length} ${mudou.length === 1 ? "mudança" : "mudanças"} sem publicar`}
            </output>
            {mudou.length > 0 && (
              <Botao
                tamanho="grande"
                className="flex-1 md:flex-none"
                onClick={(e) => abrir({ qual: "publicar" }, e.currentTarget)}
              >
                Publicar mudanças
              </Botao>
            )}
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={(e) => abrir({ qual: "descartar" }, e.currentTarget)}
            >
              Descartar
            </Botao>
          </div>
        )}
      </div>

      {janela?.qual === "item" && (
        <DialogoDoItem
          tipo={tipo}
          item={janela.item}
          novo={janela.novo}
          devolverFocoA={origem}
          aoFechar={fechar}
          aoSalvar={(item) =>
            guardar(
              janela.novo
                ? [...itens, item]
                : itens.map((i) => (i.id === item.id ? item : i)),
            )
          }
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
                      {[v.em && dia(v.em), v.por ?? "Modelo"]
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
                carregando={enviando}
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
                carregando={enviando}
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
                carregando={enviando}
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
                carregando={enviando}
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
