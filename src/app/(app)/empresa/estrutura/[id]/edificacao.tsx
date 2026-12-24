"use client";

import {
  Archive,
  ArrowRightLeft,
  ArrowUpDown,
  ChevronRight,
  Layers,
  Pencil,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  arquivarLocal,
  reativarEdificacao,
  reativarLocal,
  reordenarLocais,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao, NoLocal } from "@/modulos/estrutura/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { useItemNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { useEnvio, useRecusa } from "../../../use-envio";
import { Arquivados } from "../arquivados";
import {
  contarDentro,
  destinos,
  type Lugar,
  lugares,
  NIVEIS,
  plural,
  resumo,
  rotuloDoTipo,
  vivos,
} from "../arvore";
import { DialogoArquivar, DialogoDeOrdem, dadosDe } from "../dialogos";
import { useFocoSalvo } from "../foco";
import { type Acao, MaisAcoes } from "../mais-acoes";
import { Adicionar, Editar, Mover } from "./dialogos-de-local";

type Aberto = { foco: HTMLElement | null } & (
  | { o: "adicionar"; onde: string }
  | { o: "editar" | "mover" | "ordem" | "arquivar"; alvo: Lugar }
);

type DeCadaLocal = (lugar: Lugar) => Acao[];

/** Uma linha de dentro de um bloco, com o que estiver dentro dela. */
function Linha({
  no,
  paiId,
  nivel,
  acoes,
}: {
  no: NoLocal;
  paiId: string;
  nivel: number;
  acoes: DeCadaLocal;
}) {
  const novo = useItemNovo(no.id);
  const filhos = vivos(no.filhos);
  return (
    <li className="min-w-0">
      <div
        className={cn(
          "flex min-h-14 items-center gap-2 border-t border-linha py-1",
          novo && "animate-acender",
        )}
      >
        <p className="min-w-0 flex-1 text-corpo wrap-anywhere">
          {no.nome}{" "}
          <span className="text-texto-suave">· {rotuloDoTipo(no.tipo)}</span>
        </p>
        <MaisAcoes
          de={no.nome}
          acoes={acoes({ no, paiId, nivel, caminho: no.nome })}
        />
      </div>
      {filhos.length > 0 && (
        <ul className="border-l border-linha pl-4">
          {filhos.map((f) => (
            <Linha
              key={f.id}
              no={f}
              paiId={no.id}
              nivel={nivel + 1}
              acoes={acoes}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Cada local do primeiro nível abre e fecha. */
function Bloco({
  no,
  aberto,
  aoAlternar,
  acoes,
  aoAdicionar,
}: {
  no: NoLocal;
  aberto: boolean;
  aoAlternar: () => void;
  acoes: DeCadaLocal;
  aoAdicionar?: (foco: HTMLElement) => void;
}) {
  const novo = useItemNovo(no.id);
  const filhos = vivos(no.filhos);
  const dentro = contarDentro(no.filhos);
  const quantos = dentro
    ? plural(dentro, "local", "locais")
    : "Nenhum local dentro";

  return (
    <li
      className={cn(
        "min-w-0 rounded-cartao border border-linha bg-painel shadow-cartao",
        novo && "animate-acender",
      )}
    >
      <div className="flex items-center gap-2 pr-cartao">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={aberto}
            onClick={aoAlternar}
            className="flex min-h-14 w-full items-center gap-3 rounded-cartao py-2 pl-cartao text-left"
          >
            <ChevronRight
              className={cn(
                "size-5 shrink-0 motion-safe:transition-transform motion-safe:duration-200",
                aberto && "rotate-90",
              )}
              aria-hidden="true"
            />
            <span className="min-w-0 wrap-anywhere">
              <span className="block text-subtitulo">{no.nome}</span>
              <span className="block text-corpo text-texto-suave">
                {no.tipo === "pavimento"
                  ? quantos
                  : `${rotuloDoTipo(no.tipo)} · ${quantos}`}
              </span>
            </span>
          </button>
        </h2>
        <MaisAcoes
          de={no.nome}
          acoes={acoes({ no, paiId: null, nivel: 1, caminho: no.nome })}
        />
      </div>
      {/* Só o CSS fecha: servidor e navegador desenham igual. */}
      <div
        className={cn(
          "grid grid-cols-1 motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-200",
          aberto ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-hidden">
          {filhos.length > 0 && (
            <ul className="px-cartao">
              {filhos.map((f) => (
                <Linha
                  key={f.id}
                  no={f}
                  paiId={no.id}
                  nivel={2}
                  acoes={acoes}
                />
              ))}
            </ul>
          )}
          {aoAdicionar && (
            <div className="border-t border-linha p-cartao">
              <Botao
                variante="secundario"
                className="w-full"
                aria-label={`Adicionar aqui, em ${no.nome}`}
                onClick={(e) => aoAdicionar(e.currentTarget)}
              >
                <Plus className="size-5 shrink-0" aria-hidden="true" />
                Adicionar aqui
              </Botao>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function textoDeArquivar(dentro: number) {
  if (dentro === 0) return "Sai das listas. Você pode reativar quando quiser.";
  const quem =
    dentro === 1
      ? "O local dentro dele também sai"
      : `Os ${dentro} locais dentro dele também saem`;
  return `${quem} das listas. Você pode reativar tudo depois.`;
}

export function Edificacao({
  unidade,
  edificacao,
  daEmpresa,
  veEquipamentos,
}: {
  /** Cuida da estrutura da empresa inteira. */
  daEmpresa: boolean;
  veEquipamentos: boolean;
  unidade: { nome: string; arquivada: boolean };
  edificacao: NoEdificacao;
}) {
  const recado = useRecado();
  const raiz = vivos(edificacao.locais);
  const todos = lugares(edificacao.locais);
  const foraDoAr = unidade.arquivada || edificacao.arquivado;
  const edita = edificacao.podeEditar && !foraDoAr;
  const [abertos, setAbertos] = useState(
    () => new Set(todos.length <= 12 ? raiz.map((l) => l.id) : []),
  );
  const [aberto, setAberto] = useState<Aberto>();
  const fechar = () => setAberto(undefined);
  useFocoSalvo(edificacao);
  const reativar = useEnvio(reativarEdificacao, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  const antesDeReativar = useRecusa(reativar);

  /** Abre o bloco em que o local está. */
  function mostrar(id: string) {
    let atual = todos.find((l) => l.no.id === id);
    while (atual?.paiId) {
      const paiId: string = atual.paiId;
      atual = todos.find((l) => l.no.id === paiId);
    }
    if (atual) setAbertos((antes) => new Set(antes).add(atual.no.id));
  }

  const irmaos = (paiId: string | null) =>
    todos.filter((l) => l.paiId === paiId).map((l) => l.no);

  const acoes: DeCadaLocal = (alvo) => {
    if (!edita) return [];
    const { no, paiId, nivel } = alvo;
    // As linhas não trazem o caminho: vale o da árvore inteira.
    const lugar = todos.find((l) => l.no.id === no.id) ?? alvo;
    const lista: (Acao | false)[] = [
      nivel < NIVEIS && {
        rotulo: "Adicionar aqui",
        icone: Plus,
        fazer: (foco) => setAberto({ o: "adicionar", onde: no.id, foco }),
      },
      {
        rotulo: "Editar",
        icone: Pencil,
        fazer: (foco) => setAberto({ o: "editar", alvo: lugar, foco }),
      },
      destinos(edificacao.locais, lugar).length > 0 && {
        rotulo: "Mover",
        icone: ArrowRightLeft,
        fazer: (foco) => setAberto({ o: "mover", alvo: lugar, foco }),
      },
      irmaos(paiId).length > 1 && {
        rotulo: "Mudar a ordem",
        icone: ArrowUpDown,
        fazer: (foco) => setAberto({ o: "ordem", alvo: lugar, foco }),
      },
      {
        rotulo: "Arquivar",
        icone: Archive,
        perigo: true,
        fazer: (foco) => setAberto({ o: "arquivar", alvo: lugar, foco }),
      },
    ];
    return lista.filter((a) => a !== false);
  };

  // Só o de cima de cada galho arquivado: o resto volta junto com ele.
  const arquivadosEm = (lista: NoLocal[], onde: string): NoLocal[][] =>
    lista.flatMap((l) =>
      l.arquivado
        ? [[l, { ...l, nome: onde }]]
        : arquivadosEm(l.filhos, onde ? `${onde} › ${l.nome}` : l.nome),
    );
  const arquivados = edita
    ? arquivadosEm(edificacao.locais, "").map(([no, pai]) => ({
        id: no.id,
        nome: no.nome,
        onde: pai.nome || "Direto na edificação",
        dentro: contarDentro(no.filhos)
          ? `com ${plural(contarDentro(no.filhos), "local", "locais")} dentro`
          : "",
        acao: reativarLocal,
      }))
    : [];

  const adicionar = (foco: HTMLElement, onde = "") =>
    setAberto({ o: "adicionar", onde, foco });
  const andares = `/empresa/estrutura/${edificacao.id}/andares`;

  return (
    <>
      <CabecalhoDaPagina
        titulo={edificacao.nome}
        texto={`${unidade.nome} · ${resumo(edificacao.totais)}`}
        voltar={{ href: "/empresa/estrutura", rotulo: "Estrutura" }}
        acoes={
          edita && raiz.length > 0 ? (
            <>
              <Botao
                tamanho="grande"
                onClick={(e) => adicionar(e.currentTarget)}
              >
                <Plus className="size-5 shrink-0" aria-hidden="true" />
                Adicionar locais
              </Botao>
              <Link
                href={andares}
                className={classesDoBotao({
                  variante: "secundario",
                  tamanho: "grande",
                })}
              >
                Criar vários andares
              </Link>
            </>
          ) : undefined
        }
      />

      {foraDoAr && (
        <div className="mt-secao grid grid-cols-1 justify-items-start gap-3">
          <Etiqueta tom="neutra" icone={Archive}>
            {unidade.arquivada ? "Unidade arquivada" : "Arquivada"}
          </Etiqueta>
          <AvisoDeErro mensagem={reativar.recusa} resposta={reativar.estado} />
          {/* Só quem cuida da empresa inteira reativa a unidade. */}
          {(unidade.arquivada ? daEmpresa : edificacao.podeEditar) &&
            (unidade.arquivada ? (
              <Link
                href="/empresa/estrutura?arquivados=1"
                className={classesDoBotao({ tamanho: "grande" })}
              >
                Ver a unidade
              </Link>
            ) : (
              <Botao
                tamanho="grande"
                carregando={reativar.enviando}
                onClick={(e) => {
                  antesDeReativar(e.currentTarget);
                  reativar.enviar(dadosDe({ id: edificacao.id }));
                }}
              >
                Reativar edificação
              </Botao>
            ))}
        </div>
      )}

      <div className="mt-secao">
        {raiz.length === 0 ? (
          <EstadoVazio
            icone={Layers}
            titulo="Nenhum local nesta edificação"
            texto={
              edita
                ? "Crie os andares ou adicione setores e áreas."
                : "Quem administra a empresa cuida desta parte."
            }
          >
            {edita ? (
              <>
                <Link
                  href={andares}
                  className={classesDoBotao({ tamanho: "grande" })}
                >
                  Criar vários andares
                </Link>
                <Botao
                  variante="secundario"
                  tamanho="grande"
                  onClick={(e) => adicionar(e.currentTarget)}
                >
                  Adicionar locais
                </Botao>
              </>
            ) : undefined}
          </EstadoVazio>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-3">
              <Botao
                variante="discreto"
                onClick={() => setAbertos(new Set(raiz.map((l) => l.id)))}
              >
                Abrir todos
              </Botao>
              <Botao variante="discreto" onClick={() => setAbertos(new Set())}>
                Fechar todos
              </Botao>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-grade">
              {raiz.map((no) => (
                <Bloco
                  key={no.id}
                  no={no}
                  aberto={abertos.has(no.id)}
                  aoAlternar={() =>
                    setAbertos((antes) => {
                      const depois = new Set(antes);
                      if (!depois.delete(no.id)) depois.add(no.id);
                      return depois;
                    })
                  }
                  acoes={acoes}
                  aoAdicionar={
                    edita ? (foco) => adicionar(foco, no.id) : undefined
                  }
                />
              ))}
            </ul>
          </>
        )}
      </div>

      <Arquivados itens={arquivados} />

      {aberto?.o === "adicionar" && (
        <Adicionar
          edificacaoId={edificacao.id}
          locais={edificacao.locais}
          onde={aberto.onde}
          aoCriar={mostrar}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "editar" && (
        <Editar no={aberto.alvo.no} foco={aberto.foco} aoFechar={fechar} />
      )}
      {aberto?.o === "mover" && (
        <Mover
          alvo={aberto.alvo}
          locais={edificacao.locais}
          aoMover={mostrar}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "ordem" && (
        <DialogoDeOrdem
          itens={irmaos(aberto.alvo.paiId)}
          escolhido={aberto.alvo.no.id}
          acao={reordenarLocais}
          campos={{
            edificacaoId: edificacao.id,
            paiId: aberto.alvo.paiId ?? "",
          }}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "arquivar" && (
        <DialogoArquivar
          titulo={`Arquivar ${aberto.alvo.no.nome}?`}
          texto={textoDeArquivar(contarDentro(aberto.alvo.no.filhos))}
          acao={arquivarLocal}
          id={aberto.alvo.no.id}
          nome={aberto.alvo.no.nome}
          ver={
            veEquipamentos
              ? `/equipamentos?edificacao=${edificacao.id}`
              : undefined
          }
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
    </>
  );
}
