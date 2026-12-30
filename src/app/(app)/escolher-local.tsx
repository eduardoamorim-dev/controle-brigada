"use client";

import { ChevronRight } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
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
 * Pouca altura para a letra que a pessoa usa: "apertado" é o celular em pé,
 * "deitado" é a tela muito baixa e larga. Não é consulta de CSS porque o `rem`
 * de lá não acompanha a letra posta na página, só a do navegador.
 */
export function useTelaBaixa() {
  const [tela, setTela] = useState<"apertado" | "deitado">();
  useEffect(() => {
    const ver = () => {
      const letra = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const { innerWidth: largura, innerHeight: altura } = window;
      if (altura < 30 * letra && largura > altura) setTela("deitado");
      else if (altura < 38 * letra && largura < 40 * letra) setTela("apertado");
      else setTela(undefined);
    };
    ver();
    window.addEventListener("resize", ver);
    return () => window.removeEventListener("resize", ver);
  }, []);
  return tela;
}

/**
 * A busca presa no alto do miolo da janela enquanto a lista rola por baixo,
 * com o fundo da própria janela. Quem a usa marca com `data-com-busca` o bloco
 * que segura busca e lista: a faixa só fica presa enquanto o bloco está à
 * vista.
 *
 * Em tela baixa o rótulo some (continua para o leitor de tela) e o nome vai
 * para dentro do campo, na cor de apoio porque é o único à vista: sem isto, em
 * 360 com a letra grande, da lista não se via nada.
 */
export function BuscaPresa(props: ComponentProps<typeof Campo>) {
  const baixa = useTelaBaixa();
  return (
    <div
      data-presa
      className={cn(
        "bg-janela py-1 -my-1 [@media(height>=18rem)]:sticky [@media(height>=18rem)]:-top-1 [@media(height>=18rem)]:z-10",
        baixa
          ? "[&_label]:sr-only [&_input]:placeholder:text-apoio"
          : "[&_input]:placeholder:text-transparent",
      )}
    >
      <Campo placeholder={props.rotulo} {...props} />
    </div>
  );
}

/** Rola até o elemento ficar inteiro à vista, abaixo da busca presa. */
export function mostrarAbaixoDaBusca(
  elemento: HTMLElement,
  block: ScrollLogicalPosition = "nearest",
) {
  const faixa = elemento
    .closest("[data-com-busca]")
    ?.querySelector<HTMLElement>("[data-presa]");
  // Os 8 a mais: onde a folha rola inteira, a faixa prende um pouco abaixo da
  // borda (o recuo da folha), e a linha parava com o alto atrás dela.
  elemento.style.scrollMarginTop = `${faixa ? faixa.offsetHeight + 8 : 0}px`;
  elemento.scrollIntoView({ block });
}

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
  const baixa = useTelaBaixa();
  // Reaberta com um local já escolhido, o foco do teclado vai para ele quando
  // a árvore chega. Quem já tocou ou teclou enquanto carregava fica onde está.
  const levarOFoco = useRef(!!valor);
  useEffect(() => {
    const desistir = () => {
      levarOFoco.current = false;
    };
    const eventos = ["keydown", "pointerdown"];
    for (const e of eventos) document.addEventListener(e, desistir, true);
    return () => {
      for (const e of eventos) document.removeEventListener(e, desistir, true);
    };
  }, []);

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
    const linha = arvore.current?.querySelector<HTMLElement>(
      "[aria-selected=true]",
    );
    if (!linha) return;
    if (levarOFoco.current) {
      levarOFoco.current = false;
      linha.focus({ preventScroll: true });
    }
    mostrarAbaixoDaBusca(linha);
  }, [locais]);

  // Quem filtra com a busca presa, lá embaixo, vê os achados desde o primeiro.
  useEffect(() => {
    const lista = arvore.current;
    const faixa = lista
      ?.closest("[data-com-busca]")
      ?.querySelector("[data-presa]");
    if (!busca || !lista || !faixa) return;
    if (
      lista.getBoundingClientRect().top < faixa.getBoundingClientRect().bottom
    )
      mostrarAbaixoDaBusca(lista, "start");
  }, [busca]);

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
    const linha = arvore.current?.querySelector<HTMLElement>(
      `[data-id="${id}"]`,
    );
    linha?.focus();
    if (linha) mostrarAbaixoDaBusca(linha);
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
  // Só com a busca na tela: sem ela, a edificação ficaria em meia largura.
  const ladoALado =
    baixa === "deitado" && edificacoes.length > 1 && !!locais?.length;

  return (
    <div
      data-com-busca
      data-pede-altura={baixa}
      // Em tela baixa somem os rótulos (o leitor de tela continua a lê-los).
      // Deitada, edificação e busca vão lado a lado: uma em cima da outra, a
      // árvore ficava fora da vista.
      className={cn(
        "grid min-w-0",
        baixa ? "gap-2 [&_label]:sr-only" : "gap-4",
        ladoALado
          ? "grid-cols-2 gap-x-0 [&>:nth-child(n+3)]:col-span-2"
          : "grid-cols-1",
      )}
    >
      {edificacoes.length > 1 && (
        // Lado a lado, prende junto com a busca: presa sozinha, a busca cobria
        // meia largura e as linhas passavam ao lado dela.
        <div
          data-presa-lado={ladoALado || undefined}
          className={cn(
            ladoALado &&
              "-my-1 bg-janela py-1 pr-2 [@media(height>=18rem)]:sticky [@media(height>=18rem)]:-top-1 [@media(height>=18rem)]:z-10",
          )}
        >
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
        </div>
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
          <BuscaPresa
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
              className="min-h-24 rounded-controle border border-linha"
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
                  // Pelo Tab a linha pode estar atrás da busca presa.
                  onFocus={(e) => {
                    if (e.currentTarget.matches(":focus-visible"))
                      mostrarAbaixoDaBusca(e.currentTarget);
                  }}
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
      // Os botões ficam no rodapé da janela: o miolo é que rola.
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
      {/* Folga embaixo do aviso: a rolagem que o mostra vai até o fim. */}
      <div className="empty:hidden [&_[role=alert]]:scroll-mb-3">
        <AvisoDeErro mensagem={falta} resposta={tentativa} />
      </div>
    </Dialogo>
  );
}
