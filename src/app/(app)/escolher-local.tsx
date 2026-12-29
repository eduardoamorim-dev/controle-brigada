"use client";

import { ChevronRight } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Selecao } from "@/ui/selecao";
import { filtrarArvore, linhasVisiveis, trilha } from "./arvore-de-locais";

export type EdificacaoParaEscolher = {
  id: string;
  nome: string;
  unidade: string;
};

export type LocalEscolhido = {
  edificacaoId: string;
  localId: string;
  /** "Prédio administrativo › 1º andar". */
  caminho: string;
};

export type CarregarLocais = (edificacaoId: string) => Promise<NoLocal[]>;

/**
 * Edificação, busca e a árvore de um prédio por vez. O que está fechado não é
 * desenhado: são até 2.000 locais.
 */
export function ArvoreDeLocais({
  edificacoes,
  carregar,
  valor,
  aoMudar,
}: {
  edificacoes: EdificacaoParaEscolher[];
  carregar: CarregarLocais;
  valor: LocalEscolhido | null;
  aoMudar: (valor: LocalEscolhido | null) => void;
}) {
  const [edificacaoId, setEdificacaoId] = useState(
    () =>
      valor?.edificacaoId ??
      (edificacoes.length === 1 ? edificacoes[0].id : ""),
  );
  const [locais, setLocais] = useState<NoLocal[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [vez, setVez] = useState(0);
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState(() => new Set<string>());
  /** Quem tem o foco do teclado dentro da árvore. */
  const [atual, setAtual] = useState("");
  const arvore = useRef<HTMLDivElement>(null);
  const escolhido = valor?.localId;

  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega ao trocar de prédio ou tentar de novo
  useEffect(() => {
    if (!edificacaoId) return;
    let vale = true;
    setLocais(null);
    setFalhou(false);
    carregar(edificacaoId).then(
      (lista) => {
        if (!vale) return;
        setLocais(lista);
        // Aberto só o caminho até o que já está escolhido.
        setAbertos(
          new Set(
            trilha(lista, escolhido)
              .slice(0, -1)
              .map((n) => n.id),
          ),
        );
        setAtual(trilha(lista, escolhido).at(-1)?.id ?? lista[0]?.id ?? "");
      },
      () => vale && setFalhou(true),
    );
    return () => {
      vale = false;
    };
  }, [edificacaoId, vez]);

  // O escolhido à vista quando a árvore chega.
  useEffect(() => {
    if (!locais) return;
    arvore.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [locais]);

  const buscando = busca.trim() !== "";
  const mostrados = locais && buscando ? filtrarArvore(locais, busca) : locais;
  const linhas = linhasVisiveis(mostrados ?? [], buscando ? null : abertos);
  // O foco precisa cair em uma linha que existe.
  const noFoco = linhas.some((l) => l.no.id === atual)
    ? atual
    : linhas[0]?.no.id;

  function escolher(id: string) {
    const predio = edificacoes.find((e) => e.id === edificacaoId);
    setAtual(id);
    aoMudar({
      edificacaoId,
      localId: id,
      caminho: [
        predio?.nome,
        ...trilha(locais ?? [], id).map((n) => n.nome),
      ].join(" › "),
    });
  }

  function alternar(id: string, abrir: boolean) {
    setAbertos((antes) => {
      const depois = new Set(antes);
      if (abrir) depois.add(id);
      else depois.delete(id);
      return depois;
    });
  }

  function focar(id: string) {
    setAtual(id);
    arvore.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();
  }

  function teclar(e: KeyboardEvent, indice: number) {
    const linha = linhas[indice];
    const { id } = linha.no;
    const ir = (i: number) => linhas[i] && focar(linhas[i].no.id);
    if (e.key === "ArrowDown") ir(indice + 1);
    else if (e.key === "ArrowUp") ir(indice - 1);
    else if (e.key === "Home") ir(0);
    else if (e.key === "End") ir(linhas.length - 1);
    else if (e.key === "ArrowRight") {
      if (linha.temFilhos && !linha.aberto) alternar(id, true);
      else if (linha.temFilhos) ir(indice + 1);
    } else if (e.key === "ArrowLeft") {
      if (linha.aberto && !buscando) alternar(id, false);
      else if (linha.paiId) focar(linha.paiId);
    } else if (e.key === " " || e.key === "Enter") escolher(id);
    else return;
    e.preventDefault();
  }

  const unidades = [...new Set(edificacoes.map((e) => e.unidade))];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      {edificacoes.length > 1 && (
        <Selecao
          rotulo="Edificação"
          value={edificacaoId}
          onChange={(e) => {
            setEdificacaoId(e.target.value);
            setBusca("");
            aoMudar(null);
          }}
        >
          <option value="" disabled>
            Escolha a edificação
          </option>
          {unidades.map((u) => (
            <optgroup key={u} label={u}>
              {edificacoes
                .filter((e) => e.unidade === u)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
            </optgroup>
          ))}
        </Selecao>
      )}

      {edificacaoId && falhou && (
        <div className="grid justify-items-start gap-3">
          <AvisoDeErro mensagem="Não deu para falar com o sistema. Confira a internet e tente de novo." />
          <Botao variante="secundario" onClick={() => setVez((v) => v + 1)}>
            Tentar de novo
          </Botao>
        </div>
      )}
      {edificacaoId && !falhou && !locais && (
        <output className="text-corpo text-texto-suave">
          Carregando os locais…
        </output>
      )}
      {locais && locais.length === 0 && (
        <p className="text-corpo">Esta edificação não tem locais ativos.</p>
      )}
      {locais && locais.length > 0 && (
        <>
          <Campo
            rotulo="Buscar local"
            name="busca-de-local"
            type="search"
            autoComplete="off"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            // Enter na busca não envia o formulário em volta.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          />
          {linhas.length === 0 ? (
            <output className="text-corpo">
              Nenhum local com este nome nesta edificação.
            </output>
          ) : (
            <div
              ref={arvore}
              role="tree"
              aria-label="Locais"
              className="max-h-[35dvh] min-h-24 overflow-y-auto rounded-controle border border-linha"
            >
              {linhas.map((l, i) => (
                <div
                  key={l.no.id}
                  data-id={l.no.id}
                  role="treeitem"
                  aria-level={l.nivel}
                  aria-setsize={l.irmaos}
                  aria-posinset={l.posicao}
                  aria-expanded={l.temFilhos ? l.aberto : undefined}
                  aria-selected={l.no.id === escolhido}
                  tabIndex={l.no.id === noFoco ? 0 : -1}
                  onKeyDown={(e) => teclar(e, i)}
                  onClick={() => escolher(l.no.id)}
                  style={{ paddingLeft: `${(l.nivel - 1) * 16}px` }}
                  className={cn(
                    "flex min-h-toque cursor-pointer items-center gap-1 pr-3 text-corpo -outline-offset-2",
                    l.no.id === escolhido
                      ? "bg-fundo-recuo font-semibold"
                      : "hover:bg-fundo-recuo",
                  )}
                >
                  {/* Fora do teclado: nele, as setas abrem e fecham. */}
                  <span
                    aria-hidden="true"
                    onClick={(e) => {
                      if (!l.temFilhos || buscando) return;
                      e.stopPropagation();
                      alternar(l.no.id, !l.aberto);
                    }}
                    className="flex size-toque shrink-0 items-center justify-center"
                  >
                    {l.temFilhos && (
                      <ChevronRight
                        className={cn(
                          "size-5 motion-safe:transition-transform",
                          l.aberto && "rotate-90",
                        )}
                      />
                    )}
                  </span>
                  <span className="min-w-0 wrap-anywhere">{l.no.nome}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A janela do cadastro: escolher e voltar ao formulário. */
export function EscolherLocal({
  edificacoes,
  carregar,
  inicial,
  aoUsar,
  aoFechar,
  foco,
}: {
  edificacoes: EdificacaoParaEscolher[];
  carregar: CarregarLocais;
  inicial: LocalEscolhido | null;
  aoUsar: (local: LocalEscolhido) => void;
  aoFechar: () => void;
  foco: HTMLElement | null;
}) {
  const [valor, setValor] = useState(inicial);
  const [falta, setFalta] = useState<string>();
  const [tentativa, setTentativa] = useState(0);
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo="Escolher o local"
      // Os botões ficam no rodapé da janela: a árvore é que rola.
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao
            onClick={() => {
              if (!valor) {
                setTentativa((n) => n + 1);
                return setFalta("Escolha o local.");
              }
              aoUsar(valor);
              aoFechar();
            }}
          >
            Usar este local
          </Botao>
        </>
      }
    >
      <ArvoreDeLocais
        edificacoes={edificacoes}
        carregar={carregar}
        valor={valor}
        aoMudar={(v) => {
          setValor(v);
          setFalta(undefined);
        }}
      />
      <AvisoDeErro mensagem={falta} resposta={tentativa} />
    </Dialogo>
  );
}
