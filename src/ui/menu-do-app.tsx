"use client";

import { Menu as IconeDeMenu, PanelLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BotaoIcone } from "./botao-icone";
import { cn } from "./cn";
import { botaoAVista, Gaveta } from "./gaveta";
import { alternarMenuLateral } from "./preferencias";

/** Os nomes dos itens que a pessoa vê e o da empresa. */
export type ResumoDoMenu = {
  itens: { href: string; rotulo: string }[];
  empresa: string;
};

type MenuDoApp = {
  abrir: (quem: HTMLElement) => void;
  fechar: () => void;
  /** Fecha porque a pessoa escolheu uma página. */
  escolher: () => void;
  resumo?: ResumoDoMenu;
  registrar: (resumo: ResumoDoMenu) => void;
};

const Contexto = createContext<MenuDoApp | null>(null);

export const useMenuDoApp = () => useContext(Contexto);

/** Um nível acima da página, no caminho. */
export type Nivel = {
  href: string;
  rotulo: string;
  /** Chame `preventDefault` para segurar a saída. Só em componente cliente. */
  aoNavegar?: (e: { preventDefault: () => void }) => void;
};

/** O que a página conta à barra de cima. */
type Trilha = { acima?: Nivel; semSaida: boolean };

// Dois contextos: a página só usa o que registra, e não redesenha quando o
// caminho muda.
const RegistrarTrilha = createContext<
  Dispatch<SetStateAction<Trilha | undefined>> | undefined
>(undefined);
const TrilhaAtual = createContext<Trilha | undefined>(undefined);

export const useTrilha = () => useContext(TrilhaAtual);

export function useRegistrarTrilha(acima?: Nivel, semSaida = false) {
  const registrar = useContext(RegistrarTrilha);
  const { href, rotulo, aoNavegar } = acima ?? {};
  // De layout: o Next guarda a página anterior escondida e desfaz os efeitos
  // dela, e o caminho velho não pode aparecer nem por um quadro.
  useLayoutEffect(() => {
    if (!registrar) return;
    const minha: Trilha = {
      acima: href ? { href, rotulo: rotulo ?? "", aoNavegar } : undefined,
      semSaida,
    };
    registrar(minha);
    // Só limpa o que ainda é desta página.
    return () => registrar((atual) => (atual === minha ? undefined : atual));
  }, [registrar, href, rotulo, aoNavegar, semSaida]);
}

/** Aceso é o endereço mais longo que combina: nunca há dois. */
export function hrefAceso(caminho: string, itens: { href: string }[]) {
  return itens
    .map((i) => i.href)
    .filter((href) => caminho === href || caminho.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

// A página chega em partes: o ☰ da espera dá lugar ao dela. Enquanto o foco
// ficar solto, ele volta ao ☰, até a pessoa mexer em algo.
function devolverAoBotao() {
  const devolver = () => {
    const com = document.activeElement;
    if (com && com !== document.body && com.getClientRects().length) return;
    botaoAVista()?.focus();
  };
  const olho = new MutationObserver(devolver);
  const parar = () => {
    olho.disconnect();
    clearTimeout(prazo);
    removeEventListener("pointerdown", parar, true);
    removeEventListener("keydown", parar, true);
  };
  const prazo = setTimeout(parar, 8000);
  addEventListener("pointerdown", parar, true);
  addEventListener("keydown", parar, true);
  olho.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
  });
  devolver();
}

// `usePathname` suspende em rota com parâmetro: fica sozinho, dentro de um
// Suspense, para o resto da moldura continuar pronto no HTML. Voltar e
// avançar do navegador trocam a página sem clique nenhum: a gaveta fecha.
function FecharAoNavegar({ fechar }: { fechar: () => void }) {
  const caminho = usePathname();
  const anterior = useRef(caminho);
  useEffect(() => {
    if (anterior.current === caminho) return;
    anterior.current = caminho;
    fechar();
  }, [caminho, fechar]);
  return null;
}

/**
 * Abaixo de 1024 o ☰ da barra de cima abre a gaveta, que mora aqui, uma vez
 * só.
 */
export function ProvedorDoMenu({
  titulo,
  gaveta,
  children,
}: {
  titulo: ReactNode;
  gaveta: ReactNode;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(false);
  const [resumo, setResumo] = useState<ResumoDoMenu>();
  const [trilha, setTrilha] = useState<Trilha>();
  // Quem abriu recebe o foco de volta.
  const origem = useRef<HTMLElement>(null);
  const valor = useMemo<MenuDoApp>(
    () => ({
      abrir: (quem) => {
        origem.current = quem;
        setAberta(true);
      },
      fechar: () => setAberta(false),
      escolher: () => {
        // O menu lateral usa o mesmo item: só vale com a gaveta aberta.
        escolheu.current = aberta;
        setAberta(false);
      },
      resumo,
      registrar: setResumo,
    }),
    [resumo, aberta],
  );
  // Escolher uma página na gaveta: o foco vai ao ☰ da página que chega.
  const escolheu = useRef(false);
  const aoNavegar = useCallback(() => {
    setAberta(false);
    if (!escolheu.current) return;
    escolheu.current = false;
    devolverAoBotao();
  }, []);

  // Ctrl+B (⌘B no Mac) recolhe e abre o menu lateral, como o botão do
  // cabeçalho. Só no computador: abaixo de 1024 o menu é a gaveta.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "b") return;
      // Só a tecla pura: Ctrl+Shift+B é a barra de favoritos do navegador e
      // Ctrl+Alt+B é o AltGr+B de alguns teclados. No Mac vale só o ⌘: ali
      // Ctrl+B dentro de um campo é "voltar um caractere".
      if (e.altKey || e.shiftKey) return;
      const mac = /Mac|iPhone|iPad/.test(navigator.platform);
      if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
      // Quem está escrevendo não perde o menu por engano.
      const alvo = e.target;
      if (
        alvo instanceof HTMLElement &&
        (alvo.isContentEditable ||
          alvo instanceof HTMLTextAreaElement ||
          alvo instanceof HTMLSelectElement ||
          (alvo instanceof HTMLInputElement &&
            !["checkbox", "radio", "button", "submit", "reset"].includes(
              alvo.type,
            )))
      ) {
        return;
      }
      if (!window.matchMedia("(width >= 64rem)").matches) return;
      e.preventDefault();
      alternarMenuLateral();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  return (
    <Contexto.Provider value={valor}>
      <RegistrarTrilha.Provider value={setTrilha}>
        <TrilhaAtual.Provider value={trilha}>{children}</TrilhaAtual.Provider>
      </RegistrarTrilha.Provider>
      <Gaveta
        aberta={aberta}
        aoMudar={setAberta}
        focoAoFechar={origem}
        titulo={titulo}
      >
        {gaveta}
      </Gaveta>
      <Suspense>
        <FecharAoNavegar fechar={aoNavegar} />
      </Suspense>
    </Contexto.Provider>
  );
}

/**
 * O botão do menu no cabeçalho. Abaixo de 1024 é o ☰, que abre a gaveta; no
 * computador é o que recolhe e abre o menu lateral. São dois botões, cada um
 * à vista na sua largura, porque fazem coisas diferentes e têm nomes
 * diferentes para quem não vê.
 */
export function BotaoDoMenu({ className }: { className?: string }) {
  const menu = useMenuDoApp();
  return (
    <>
      <BotaoIcone
        forte
        aria-label="Abrir menu"
        aria-haspopup="dialog"
        data-botao-menu
        // Sempre 48, e não a altura do comando: de 768 a 1023 (tablet) e
        // com a letra compacta ele continua sendo tocado com o dedo. A
        // variante vem depois da medida do BotaoIcone na folha, e vence.
        className={cn("-ml-3 max-lg:size-toque lg:hidden", className)}
        onClick={(e) => menu?.abrir(e.currentTarget)}
      >
        <IconeDeMenu className="size-5" aria-hidden="true" />
      </BotaoIcone>
      {/* Fora do app (sem provedor, nas telas de acesso) não há menu lateral.
          O recuo de 8 põe o desenho do ícone, e não a caixa do botão, na
          linha do título. Fixo: não muda com a densidade. */}
      {menu && (
        <BotaoIcone
          aria-label="Recolher ou abrir o menu lateral"
          title="Recolher ou abrir o menu (Ctrl+B)"
          className="-ml-2 lg:size-9 max-lg:hidden"
          onClick={alternarMenuLateral}
        >
          <PanelLeft className="size-5" aria-hidden="true" />
        </BotaoIcone>
      )}
    </>
  );
}
