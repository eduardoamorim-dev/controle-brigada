import { useEffect, useRef, useState } from "react";
import { semCair } from "../../../(acesso)/sem-rede";

type Pagina<T> = { erro?: string; itens?: T[]; temMais?: boolean };

/**
 * As páginas além da primeira. A primeira vem com a página e muda a cada
 * releitura; as outras são relidas junto, para a lista não encolher para a
 * primeira depois de mudar ou arquivar uma linha.
 */
export function usePaginas<T extends { id: string }>(
  primeiros: T[],
  temMais: boolean,
  filtros: object,
  buscar: (pagina: number) => Promise<Pagina<T>>,
) {
  const chave = JSON.stringify(filtros);
  const doComeco = {
    de: primeiros,
    chave,
    paginas: [] as T[][],
    temMais,
  };
  const [estado, setEstado] = useState(doComeco);
  if (estado.de !== primeiros || estado.chave !== chave) {
    // Outro filtro é outra lista: recomeça. A mesma lista relida: as páginas
    // ficam à vista até chegarem de novo.
    setEstado(
      estado.chave === chave && estado.paginas.length > 0
        ? { ...estado, de: primeiros }
        : doComeco,
    );
  }
  const [buscando, setBuscando] = useState(false);
  // O botão desabilitado só vale depois do redesenho: a trava é na hora.
  const ocupado = useRef(false);
  const [falha, setFalha] = useState<string>();
  /** Cada releitura anula a resposta das anteriores que ainda não chegaram. */
  const vez = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda quando a primeira página chega de novo.
  useEffect(() => {
    const minha = ++vez.current;
    const quantas = estado.paginas.length;
    ocupado.current = false;
    setBuscando(false);
    setFalha(undefined);
    if (quantas === 0) return;
    (async () => {
      const respostas = await Promise.all(
        Array.from({ length: quantas }, (_, i) =>
          semCair<Pagina<T>>(() => buscar(i + 1)),
        ),
      );
      if (minha !== vez.current) return;
      const lidas = respostas.flatMap((r) => (r.itens ? [r.itens] : []));
      if (lidas.length < quantas) {
        setFalha("Não foi possível reler o resto da lista.");
        setEstado((e) => ({ ...e, paginas: [], temMais }));
      } else {
        setEstado((e) => ({
          ...e,
          paginas: lidas,
          temMais: Boolean(respostas[quantas - 1].temMais),
        }));
      }
      // A linha que tinha o foco pode ter saído só agora.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          document.querySelector<HTMLElement>("[data-conteudo]")?.focus();
        }
      });
    })();
  }, [primeiros, chave]);

  async function mostrarMais() {
    if (ocupado.current) return;
    ocupado.current = true;
    setBuscando(true);
    setFalha(undefined);
    const minha = vez.current;
    const r = await semCair<Pagina<T>>(() => buscar(estado.paginas.length + 1));
    if (minha !== vez.current) return;
    ocupado.current = false;
    setBuscando(false);
    const vieram = r.itens;
    if (!vieram) return setFalha(r.erro ?? "Não foi possível mostrar mais.");
    setEstado((e) => ({
      ...e,
      paginas: [...e.paginas, vieram],
      temMais: Boolean(r.temMais),
    }));
  }

  // Uma linha que mudou de página entre uma leitura e outra não entra duas vezes.
  const vistos = new Set<string>();
  const todos = [primeiros, ...estado.paginas]
    .flat()
    .filter((i) => !vistos.has(i.id) && vistos.add(i.id));

  return {
    todos,
    temMais: estado.paginas.length > 0 ? estado.temMais : temMais,
    buscando,
    falha,
    mostrarMais,
  };
}
