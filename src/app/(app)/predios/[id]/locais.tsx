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
import { useEffect, useState } from "react";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import {
  arquivarLocal,
  reativarLocal,
  reordenarLocais,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao, NoLocal } from "@/modulos/estrutura/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useItemNovo } from "@/ui/item-novo";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useDuasFormas } from "@/ui/use-estreito";
import {
  contarDentro,
  destinos,
  type Lugar,
  lugares,
  NIVEIS,
  plural,
  rotuloDoTipo,
  vivos,
} from "../arvore";
import { DialogoArquivar, DialogoDeOrdem } from "../dialogos";
import { type Arquivado, LinhaArquivada } from "../lista-de-predios";
import { Adicionar, Editar, Mover } from "./dialogos-de-local";

// A ABA "ANDARES E LOCAIS": a árvore da tela antiga, em tabela com recuo por
// nível (até 5). A linha de quem tem algo dentro abre e fecha o nível. Local
// não tem mais dados que estes, então não há janela de detalhe.

/** "Adicionar locais" pedido de fora (o botão do cabeçalho). */
export type PedidoDeLocais = { onde: string; foco: HTMLElement | null };

type Aberto = { foco: HTMLElement | null } & (
  | { o: "adicionar"; onde: string }
  | { o: "editar" | "mover" | "ordem" | "arquivar"; alvo: Lugar }
);

const dentroDe = (no: NoLocal) => {
  const dentro = contarDentro(no.filhos);
  return dentro ? plural(dentro, "local", "locais") : "Nenhum local dentro";
};

// O recuo de cada nível, em rem. Classe pronta, e não conta, para o Tailwind
// enxergar.
const RECUO = ["pl-0", "pl-5", "pl-10", "pl-15", "pl-20"];

function LinhaDoLocal({
  lugar,
  aberto,
  aoAlternar,
  acoes,
  estreito,
}: {
  lugar: Lugar;
  /** Null: não tem nada dentro, não abre nem fecha. */
  aberto: boolean | null;
  aoAlternar: () => void;
  acoes: Acao[];
  estreito: boolean;
}) {
  const { no, nivel } = lugar;
  const novo = useItemNovo(no.id);
  const recuo = RECUO[Math.min(nivel, NIVEIS) - 1];
  const abreEFecha = aberto !== null;

  // A seta (ou o lugar dela) e o nome. Com algo dentro, é um botão.
  const nome = (
    <span className={cn("flex min-w-0 items-center gap-1", recuo)}>
      {abreEFecha ? (
        <button
          type="button"
          data-abre
          aria-expanded={aberto}
          onClick={aoAlternar}
          className="-ml-1 flex min-h-comando min-w-0 items-center gap-1 rounded-md pr-1 text-left font-medium"
        >
          <ChevronRight
            className={cn(
              "size-4 shrink-0 text-apoio motion-safe:transition-transform motion-safe:duration-150",
              aberto && "rotate-90",
            )}
            aria-hidden="true"
          />
          <span className="truncate">{no.nome}</span>
        </button>
      ) : (
        <>
          <span className="size-4 shrink-0" aria-hidden="true" />
          <span className={cn("truncate", nivel === 1 && "font-medium")}>
            {no.nome}
          </span>
        </>
      )}
    </span>
  );

  if (estreito) {
    return (
      <li
        data-local={no.id}
        data-nivel={nivel}
        className={cn(
          "flex items-center border-b border-borda py-1 pr-1 pl-4 last:border-b-0",
          novo && "animate-acender",
        )}
      >
        <div className="grid min-h-14 min-w-0 flex-1 content-center">
          {nome}
          <span className={cn("truncate pl-5 text-leitura text-apoio", recuo)}>
            <span className="pl-5">
              {rotuloDoTipo(no.tipo)} · {dentroDe(no)}
            </span>
          </span>
        </div>
        {acoes.length > 0 && (
          <span className="shrink-0">
            <MaisAcoes de={no.nome} acoes={acoes} />
          </span>
        )}
      </li>
    );
  }

  return (
    <tr
      data-local={no.id}
      data-nivel={nivel}
      className={cn(
        TR,
        abreEFecha && "cursor-pointer",
        novo && "animate-acender",
      )}
      // A linha inteira abre e fecha o nível.
      onClick={(e) => {
        if (!abreEFecha) return;
        if ((e.target as HTMLElement).closest("button, a, [role=menu]")) return;
        aoAlternar();
      }}
    >
      <td className={cn(TD, "truncate")}>{nome}</td>
      <td className={cn(TD, "text-apoio")}>{rotuloDoTipo(no.tipo)}</td>
      <td className={cn(TD, "hidden text-apoio @2xl/locais:table-cell")}>
        {dentroDe(no)}
      </td>
      <td className={cn(TD, "px-1 text-right")}>
        <MaisAcoes de={no.nome} acoes={acoes} />
      </td>
    </tr>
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

export function Locais({
  edificacao,
  edita,
  veEquipamentos,
  pedido,
  aoAtender,
  aoCriarAndares,
}: {
  edificacao: NoEdificacao;
  /** Pode mexer nos locais, e o prédio está em uso. */
  edita: boolean;
  veEquipamentos: boolean;
  pedido?: PedidoDeLocais;
  aoAtender: () => void;
  aoCriarAndares: (foco: HTMLElement | null) => void;
}) {
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  const raiz = vivos(edificacao.locais);
  const todos = lugares(edificacao.locais);
  const comFilhos = todos.filter((l) => vivos(l.no.filhos).length > 0);
  // Com até 12 locais já abre tudo, como antes. Com mais, só o primeiro
  // nível começa fechado: abrir um andar mostra tudo o que há nele.
  const fechados = () =>
    new Set(comFilhos.filter((l) => l.nivel > 1).map((l) => l.no.id));
  const tudoAberto = () => new Set(comFilhos.map((l) => l.no.id));
  const [abertos, setAbertos] = useState(() =>
    todos.length <= 12 ? tudoAberto() : fechados(),
  );
  const [aberto, setAberto] = useState<Aberto>();
  const fechar = () => setAberto(undefined);
  const [verArquivados, setVerArquivados] = useState(false);
  const [recusa, setRecusa] = useState<string>();

  // O botão do cabeçalho pede "Adicionar locais": a janela mora aqui.
  useEffect(() => {
    if (!pedido) return;
    setAberto({ o: "adicionar", onde: pedido.onde, foco: pedido.foco });
    aoAtender();
  }, [pedido, aoAtender]);

  /** Abre o caminho até o local em que algo foi criado ou para onde foi. */
  function mostrar(id: string) {
    const caminho: string[] = [];
    let atual = todos.find((l) => l.no.id === id);
    while (atual) {
      caminho.push(atual.no.id);
      const paiId = atual.paiId;
      atual = paiId ? todos.find((l) => l.no.id === paiId) : undefined;
    }
    if (caminho.length > 0) {
      setAbertos((antes) => new Set([...antes, ...caminho]));
    }
  }

  const irmaos = (paiId: string | null) =>
    todos.filter((l) => l.paiId === paiId).map((l) => l.no);

  const acoesDe = (lugar: Lugar): Acao[] => {
    if (!edita) return [];
    const { no, paiId, nivel } = lugar;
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

  // Só aparece quem tem todos os de cima abertos.
  const aVista = todos.filter((l) => {
    let paiId = l.paiId;
    while (paiId) {
      if (!abertos.has(paiId)) return false;
      const acima: string = paiId;
      paiId = todos.find((x) => x.no.id === acima)?.paiId ?? null;
    }
    return true;
  });

  // Só o de cima de cada galho arquivado: o resto volta junto com ele.
  const arquivadosEm = (lista: NoLocal[], onde: string): NoLocal[][] =>
    lista.flatMap((l) =>
      l.arquivado
        ? [[l, { ...l, nome: onde }]]
        : arquivadosEm(l.filhos, onde ? `${onde} › ${l.nome}` : l.nome),
    );
  const arquivados: Arquivado[] = edita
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

  const linha = (estreito: boolean) => (l: Lugar) => (
    <LinhaDoLocal
      key={l.no.id}
      lugar={l}
      aberto={vivos(l.no.filhos).length > 0 ? abertos.has(l.no.id) : null}
      aoAlternar={() =>
        setAbertos((antes) => {
          const depois = new Set(antes);
          if (!depois.delete(l.no.id)) depois.add(l.no.id);
          return depois;
        })
      }
      acoes={acoesDe(l)}
      estreito={estreito}
    />
  );

  return (
    <div className="@container/locais flex flex-col gap-4">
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
              <Botao onClick={(e) => aoCriarAndares(e.currentTarget)}>
                Criar vários andares
              </Botao>
              <Botao
                variante="secundario"
                onClick={(e) =>
                  setAberto({ o: "adicionar", onde: "", foco: e.currentTarget })
                }
              >
                Adicionar locais
              </Botao>
            </>
          ) : undefined}
        </EstadoVazio>
      ) : (
        <>
          {comFilhos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Botao
                variante="discreto"
                onClick={() => setAbertos(tudoAberto())}
              >
                Abrir todos
              </Botao>
              <Botao variante="discreto" onClick={() => setAbertos(fechados())}>
                Fechar todos
              </Botao>
            </div>
          )}
          <div
            data-moldura-da-lista
            className="overflow-hidden rounded-cartao border border-borda bg-tela"
          >
            {celular && (
              <ul aria-label="Andares e locais" className={soNoCelular}>
                {aVista.map(linha(true))}
              </ul>
            )}
            {mesa && (
              <table className={cn(TABELA, soNaMesa)}>
                <caption className="sr-only">Andares e locais</caption>
                <thead>
                  <tr>
                    <th className={TH}>Local</th>
                    <th className={cn(TH, "w-32")}>Tipo</th>
                    <th
                      className={cn(TH, "hidden w-48 @2xl/locais:table-cell")}
                    >
                      Dentro
                    </th>
                    <th className={cn(TH, "w-14 px-1")}>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>{aVista.map(linha(false))}</tbody>
              </table>
            )}
          </div>
        </>
      )}

      {arquivados.length > 0 && (
        <div className="flex flex-col gap-3">
          <Botao
            variante="secundario"
            aria-expanded={verArquivados}
            className="self-start"
            onClick={() => setVerArquivados(!verArquivados)}
          >
            {verArquivados
              ? "Esconder arquivados"
              : `Ver arquivados (${arquivados.length})`}
          </Botao>
          {verArquivados && (
            <>
              <AvisoDeErro mensagem={recusa} />
              <ul
                aria-label="Locais arquivados"
                className="overflow-hidden rounded-cartao border border-borda bg-tela"
              >
                {arquivados.map((item) => (
                  <LinhaArquivada
                    key={item.id}
                    item={item}
                    aoRecusar={setRecusa}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      )}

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
              ? enderecoDaLista({ edificacaoId: edificacao.id })
              : undefined
          }
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
    </div>
  );
}
