"use client";

import { ArrowLeft, ChevronRight, Ellipsis } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  isValidElement,
  type ReactNode,
  Suspense,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { BarraDeAcoes } from "./barra-de-acoes";
import { BotaoIcone } from "./botao-icone";
import {
  classesDoBotao,
  NO_CABECALHO,
  SO_ICONE_NO_CELULAR,
} from "./classes-botao";
import { cn } from "./cn";
import { ItemDoMenu, Menu } from "./menu";
import { BotaoDoMenu, hrefAceso, useMenuDoApp } from "./menu-do-app";
import { useEstreito } from "./use-estreito";

// As telas com item no menu. Serve só à espera: quem sabe o que a pessoa vê
// é o servidor.
const PRINCIPAIS = [
  "/painel",
  "/alertas",
  "/equipamentos",
  "/rondas",
  "/nao-conformidades",
  "/rondas/programacao",
  "/rondas/checklists",
  "/treinamentos",
  "/regularizacao",
  "/atas",
  "/mural",
  "/pessoas",
  "/brigada",
  "/perfil",
  "/empresa/dados",
  "/empresa/estrutura",
  "/empresa/cargos",
  "/empresa/auditoria",
];

/** Um nível acima desta página, no caminho. */
export type Nivel = {
  href: string;
  rotulo: string;
  /** Chame `preventDefault` para segurar a saída. Só em componente cliente. */
  aoNavegar?: (e: { preventDefault: () => void }) => void;
};

/**
 * Uma ação descrita em dados, para o cabeçalho escolher a forma dela: botão,
 * ícone no celular ou item do "⋯". O ícone vem pronto (um elemento), porque a
 * página do servidor não passa componente nem função ao cliente: ali use
 * `href`.
 */
export type AcaoDoCabecalho = {
  rotulo: string;
  icone: ReactNode;
  perigo?: boolean;
  desabilitada?: boolean;
  /** Primário que cria: no celular é o "+" azul. Os outros vão ao pé. */
  cria?: boolean;
  /** Secundário que no celular vira ícone: o desenho dispensa o texto. */
  soIcone?: boolean;
  /** Secundário que no celular vai à barra do pé, e não ao "⋯". */
  noPe?: boolean;
} & (
  | { href: string; fazer?: never }
  | { href?: never; fazer: (foco: HTMLElement | null) => void }
);

const descrita = (a: unknown): a is AcaoDoCabecalho =>
  typeof a === "object" && a !== null && !isValidElement(a) && "rotulo" in a;

/** Botão com texto no computador; no celular, ícone, pé ou "⋯". */
function BotaoDoCabecalho({
  acao,
  variante,
}: {
  acao: AcaoDoCabecalho;
  variante: "primario" | "secundario";
}) {
  const noCelular =
    variante === "primario"
      ? acao.cria
        ? "max-md:bg-transparent max-md:text-elo max-md:hover:bg-recuado"
        : "max-md:hidden"
      : acao.soIcone
        ? SO_ICONE_NO_CELULAR
        : "max-md:hidden";
  return (
    <Acionador
      acao={acao}
      className={classesDoBotao({
        variante,
        tamanho: "medio",
        className: cn(NO_CABECALHO, noCelular),
      })}
      rotulo="max-md:sr-only"
    />
  );
}

function Acionador({
  acao,
  className,
  rotulo,
}: {
  acao: AcaoDoCabecalho;
  className: string;
  /** Classes do texto: no cabeçalho do celular ele só é lido. */
  rotulo?: string;
}) {
  const miolo = (
    <>
      <span className="contents [&>svg]:size-5 [&>svg]:shrink-0">
        {acao.icone}
      </span>
      <span className={rotulo}>{acao.rotulo}</span>
    </>
  );
  return acao.href !== undefined ? (
    <Link href={acao.href} className={className} aria-label={acao.rotulo}>
      {miolo}
    </Link>
  ) : (
    // <button> puro: o Botao traria a variante e o tamanho dele junto.
    <button
      type="button"
      className={className}
      aria-label={acao.rotulo}
      disabled={acao.desabilitada}
      onClick={(e) => acao.fazer(e.currentTarget)}
    >
      {miolo}
    </button>
  );
}

/**
 * No celular, o primário que não cria (registrar, concluir, inspecionar, ler)
 * mora na barra do pé, com texto. Escreva o principal por último, e ponha
 * isto no fim da página.
 */
export function AcoesNoPe({
  acoes,
  semPrimario,
}: {
  acoes: (AcaoDoCabecalho | ReactNode)[];
  /** Nenhum deles é o principal da tela: sem vermelho. */
  semPrimario?: boolean;
}) {
  const estreito = useEstreito();
  const presentes = acoes.filter(Boolean);
  if (!estreito || presentes.length === 0) return null;
  return (
    <BarraDeAcoes empilhada largura="">
      {presentes.map((a, i) =>
        descrita(a) ? (
          <Acionador
            key={a.rotulo}
            acao={a}
            className={classesDoBotao({
              variante:
                !semPrimario && i === presentes.length - 1
                  ? "primario"
                  : "secundario",
              tamanho: "ronda",
            })}
          />
        ) : (
          a
        ),
      )}
    </BarraDeAcoes>
  );
}

function MenuDoCabecalho({
  nome,
  acoes,
}: {
  nome: string;
  acoes: AcaoDoCabecalho[];
}) {
  const botao = useRef<HTMLButtonElement>(null);
  if (acoes.length === 0) return null;
  return (
    <Menu
      gatilho={
        <BotaoIcone ref={botao} forte aria-label={nome}>
          <Ellipsis className="size-5" aria-hidden="true" />
        </BotaoIcone>
      }
    >
      {acoes.map((a) => {
        const miolo = (
          <>
            <span className="contents [&>svg]:size-5 [&>svg]:shrink-0">
              {a.icone}
            </span>
            {a.rotulo}
          </>
        );
        const classes = a.perigo ? "text-critico" : undefined;
        return a.href !== undefined ? (
          <ItemDoMenu key={a.rotulo} asChild className={classes}>
            <Link href={a.href}>{miolo}</Link>
          </ItemDoMenu>
        ) : (
          <ItemDoMenu
            key={a.rotulo}
            className={classes}
            disabled={a.desabilitada}
            onSelect={() => a.fazer(botao.current)}
          >
            {miolo}
          </ItemDoMenu>
        );
      })}
    </Menu>
  );
}

/**
 * A linha do alto da página, presa: caminho e título à esquerda; "⋯",
 * secundário e primário à direita, sempre nesta ordem (docs/design/sistema.md,
 * seção 4.2). Faltando largura, o secundário entra no "⋯" e depois o título
 * ganha reticências.
 */
export function CabecalhoDaPagina({
  titulo,
  caminho = [],
  mais = [],
  secundario,
  primario,
  nomeDoMenu = "Mais ações",
  semSaida = false,
}: {
  titulo: string;
  /** Os níveis de cima, do mais alto ao mais perto. */
  caminho?: Nivel[];
  mais?: AcaoDoCabecalho[];
  /** Descrito em dados, sabe ir para o "⋯"; um elemento pronto fica onde está. */
  secundario?: AcaoDoCabecalho | ReactNode;
  primario?: AcaoDoCabecalho | ReactNode;
  nomeDoMenu?: string;
  /**
   * Sem ☰: só as telas da senha, onde sair perde o que está nelas. A saída é
   * o botão da própria tela.
   */
  semSaida?: boolean;
}) {
  const linha = useRef<HTMLElement>(null);
  const h1 = useRef<HTMLHeadingElement>(null);
  /** A largura a partir da qual o secundário volta a caber. */
  const cabeEm = useRef(0);
  const [apertado, setApertado] = useState(false);
  const podeRecolher = descrita(secundario);
  const estreito = useEstreito();

  // biome-ignore lint/correctness/useExhaustiveDependencies: título novo muda a conta
  useLayoutEffect(() => {
    const caixa = linha.current;
    if (!caixa || !podeRecolher) return;
    cabeEm.current = 0;
    setApertado(false);
    const observador = new ResizeObserver(() => {
      const texto = h1.current;
      if (!texto) return;
      const falta = texto.scrollWidth - texto.clientWidth;
      if (cabeEm.current === 0 && falta > 0) {
        cabeEm.current = caixa.clientWidth + falta;
        setApertado(true);
      } else if (cabeEm.current > 0 && caixa.clientWidth >= cabeEm.current) {
        cabeEm.current = 0;
        setApertado(false);
      }
    });
    observador.observe(caixa);
    // A letra pode chegar depois do primeiro desenho e alargar só o título.
    if (h1.current) observador.observe(h1.current);
    return () => observador.disconnect();
  }, [titulo, podeRecolher]);

  const acima = caminho.at(-1);
  // No computador, o secundário entra no "⋯" por falta de largura; no
  // celular, porque o desenho dele não basta sem o texto.
  const noMenu =
    descrita(secundario) &&
    (estreito ? !secundario.soIcone && !secundario.noPe : apertado);
  const semLargura = !estreito && noMenu;

  return (
    <header ref={linha} data-cabecalho className={LINHA}>
      {!acima && !semSaida && <BotaoDoMenu />}
      {acima && (
        <>
          {/* Entre 768 e 1023 o caminho toma o lugar do ←: o ☰ vem antes. */}
          <BotaoDoMenu className="max-md:hidden" />
          <Link
            href={acima.href}
            onNavigate={acima.aoNavegar}
            aria-label={`Voltar para ${acima.rotulo}`}
            className="-ml-3 flex size-toque shrink-0 items-center justify-center rounded-controle hover:bg-fundo-recuo md:hidden"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          {/* Um nível só. Faltando largura, ele corta antes do título. */}
          <nav
            aria-label="Caminho"
            className="flex min-w-20 shrink-[999] items-center gap-2 max-md:hidden"
          >
            <Link
              href={acima.href}
              onNavigate={acima.aoNavegar}
              className="min-w-0 truncate rounded-controle py-2 text-corpo text-texto-suave hover:text-texto"
            >
              {acima.rotulo}
            </Link>
            <ChevronRight
              className="size-4 shrink-0 text-texto-suave"
              aria-hidden="true"
            />
          </nav>
        </>
      )}
      <h1
        ref={h1}
        title={titulo}
        // Com a letra muito grande o título desce inteiro para a 2ª linha.
        className="min-w-0 text-subtitulo wrap-anywhere max-md:line-clamp-2 max-md:leading-tight md:truncate max-[20rem]:order-last max-[20rem]:line-clamp-none max-[20rem]:basis-full max-[20rem]:whitespace-normal"
      >
        {titulo}
      </h1>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <MenuDoCabecalho
          nome={nomeDoMenu}
          acoes={noMenu && descrita(secundario) ? [secundario, ...mais] : mais}
        />
        {!semLargura &&
          (descrita(secundario) ? (
            <BotaoDoCabecalho acao={secundario} variante="secundario" />
          ) : (
            secundario
          ))}
        {descrita(primario) ? (
          <BotaoDoCabecalho acao={primario} variante="primario" />
        ) : (
          primario
        )}
      </div>
    </header>
  );
}

// A barra de cima da página: 48 de altura. Presa em tela alta; deitado, ou com a letra muito grande, rola junto. O
// recuo do alto é a área segura do aparelho.
const LINHA =
  "-mx-pagina -mt-(--margem-topo) flex min-h-[calc(3rem+env(safe-area-inset-top))] items-center gap-3 border-b border-borda bg-tela px-pagina pt-[env(safe-area-inset-top)] max-[20rem]:flex-wrap max-[20rem]:pb-2 [@media(height>=34rem)_and_(width>=20rem)]:sticky [@media(height>=34rem)_and_(width>=20rem)]:top-0 [@media(height>=34rem)_and_(width>=20rem)]:z-10";

// O lugar do ☰ ou do ← enquanto a página vem: o mesmo da tela que chega. As
// telas do menu têm ☰; as outras voltam um nível no endereço.
function PrimeiroLugarEsperando() {
  const caminho = usePathname();
  if (PRINCIPAIS.includes(caminho)) return <BotaoDoMenu />;
  const acima =
    caminho.replace(/\/(inspecoes|inspecionar)\/[^/]+$|\/[^/]+$/, "") ||
    "/painel";
  return (
    <>
      <BotaoDoMenu className="max-md:hidden" />
      <Link
        href={acima}
        aria-label="Voltar"
        className="-ml-3 flex size-toque shrink-0 items-center justify-center rounded-controle hover:bg-fundo-recuo md:hidden"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </Link>
    </>
  );
}

/** O lugar do cabeçalho enquanto a página carrega: a mesma linha. */
export function CabecalhoEsperando({ comBotao }: { comBotao?: boolean }) {
  return (
    <div data-cabecalho className={LINHA}>
      {/* `usePathname` suspende em rota com parâmetro. */}
      <Suspense fallback={<span className="-ml-3 size-toque lg:hidden" />}>
        <PrimeiroLugarEsperando />
      </Suspense>
      <span className="h-5 w-48 max-w-[50%] animate-pulse rounded bg-linha" />
      {comBotao && (
        <span className="ml-auto h-controle w-12 animate-pulse rounded-controle bg-linha md:w-44" />
      )}
    </div>
  );
}

// A linha das telas de estado (sem acesso, erro, não encontrado): o nome do
// item aceso ou, sem nenhum, o da empresa. O h1 é a frase do corpo.
function NomeNoEstado() {
  const caminho = usePathname();
  const resumo = useMenuDoApp()?.resumo;
  if (!resumo) return null;
  const aceso = hrefAceso(caminho, resumo.itens);
  return resumo.itens.find((i) => i.href === aceso)?.rotulo ?? resumo.empresa;
}

export function CabecalhoDeEstado() {
  return (
    <div data-cabecalho className={LINHA}>
      <BotaoDoMenu />
      <p className="min-w-0 text-subtitulo wrap-anywhere line-clamp-2">
        <Suspense>
          <NomeNoEstado />
        </Suspense>
      </p>
    </div>
  );
}
