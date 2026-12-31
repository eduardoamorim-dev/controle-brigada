"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isValidElement, type ReactNode, Suspense, useRef } from "react";
import { BotaoIcone } from "./botao-icone";
import {
  classesDoBotao,
  NO_CABECALHO,
  PRINCIPAL_NO_CABECALHO,
} from "./classes-botao";
import { cn } from "./cn";
import { ItemDoMenu, Menu } from "./menu";
import {
  hrefAceso,
  type Nivel,
  useMenuDoApp,
  useRegistrarTrilha,
} from "./menu-do-app";
import { useDuasFormas } from "./use-estreito";

export type { Nivel };

/**
 * Uma ação descrita em dados, para o cabeçalho escolher a forma dela: botão
 * ou item do "⋯". O ícone vem pronto (um elemento), porque a página do
 * servidor não passa componente nem função ao cliente: ali use `href`.
 */
export type AcaoDoCabecalho = {
  rotulo: string;
  icone: ReactNode;
  perigo?: boolean;
  desabilitada?: boolean;
  /** Primário que cria algo novo. */
  cria?: boolean;
} & (
  | { href: string; fazer?: never }
  | { href?: never; fazer: (foco: HTMLElement | null) => void }
);

const descrita = (a: unknown): a is AcaoDoCabecalho =>
  typeof a === "object" && a !== null && !isValidElement(a) && "rotulo" in a;

/**
 * O principal tem sempre texto; no celular ocupa a linha de baixo inteira. O
 * secundário, no celular, está no "⋯".
 */
function BotaoDoCabecalho({
  acao,
  variante,
}: {
  acao: AcaoDoCabecalho;
  variante: "primario" | "secundario";
}) {
  return (
    <Acionador
      acao={acao}
      iconeNoTexto={variante === "primario"}
      className={classesDoBotao({
        variante,
        tamanho: "medio",
        className:
          variante === "primario"
            ? PRINCIPAL_NO_CABECALHO
            : cn(NO_CABECALHO, "max-md:hidden"),
      })}
    />
  );
}

function Acionador({
  acao,
  className,
  iconeNoTexto = false,
}: {
  acao: AcaoDoCabecalho;
  className: string;
  /**
   * O ícone corre dentro do texto, na primeira linha: quando o rótulo quebra,
   * os dois ficam centrados juntos. Separados, a caixa do texto ocupava toda a
   * sobra e o ícone ia parar na borda do botão, longe do texto.
   */
  iconeNoTexto?: boolean;
}) {
  const miolo = iconeNoTexto ? (
    <span className="[&>svg]:mr-2 [&>svg]:inline-block [&>svg]:size-5 [&>svg]:align-[-0.175em]">
      {acao.icone}
      {acao.rotulo}
    </span>
  ) : (
    <>
      <span className="contents [&>svg]:size-5 [&>svg]:shrink-0">
        {acao.icone}
      </span>
      <span>{acao.rotulo}</span>
    </>
  );
  return acao.href !== undefined ? (
    <Link href={acao.href} className={className}>
      {miolo}
    </Link>
  ) : (
    // <button> puro: o Botao traria a variante e o tamanho dele junto.
    <button
      type="button"
      className={className}
      disabled={acao.desabilitada}
      onClick={(e) => acao.fazer(e.currentTarget)}
    >
      {miolo}
    </button>
  );
}

function MenuDoCabecalho({
  nome,
  acoes,
  className,
}: {
  nome: string;
  acoes: AcaoDoCabecalho[];
  className?: string;
}) {
  const botao = useRef<HTMLButtonElement>(null);
  if (acoes.length === 0) return null;
  return (
    <Menu
      gatilho={
        <BotaoIcone ref={botao} forte aria-label={nome} className={className}>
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

// A linha de título, no conteúdo: rola junto. Quem fica presa é a barra de
// cima do sistema.
// Tem sempre a altura do botão, mesmo sem botão: o conteúdo não pula entre as
// telas. 16 até o conteúdo no celular, 24 no computador.
const LINHA =
  "mb-4 flex min-h-comando min-w-0 flex-wrap items-center gap-x-3 gap-y-4 md:mb-6 md:gap-y-3";

// No celular as ações descem para a linha própria de cada uma (`contents`);
// no computador ficam juntas, à direita do título.
const ACOES =
  "flex flex-wrap items-center justify-end gap-2 md:ml-auto max-md:contents";

/**
 * O título que divide a linha do celular com o "⋯" (ou outro botão pequeno).
 * A base menor deixa o botão ao lado dele: com a de 10rem, na letra 26 o "⋯"
 * caía sozinho na linha de baixo.
 */
const TITULO_COM_VIZINHO = "max-md:basis-24";

/**
 * Numa tela estreita para a letra (menos de 17rem: em 360 de largura, da letra
 * 22 para cima), o título com palavra comprida ("Administrativo") encolhe para
 * ela não partir ao meio, sem nunca ficar menor que o texto. Vale com ou sem
 * botão ao lado, para o título não mudar de tamanho de uma aba para a outra.
 * Título de palavras curtas ("Prédios") cabe inteiro e fica como está.
 */
const TITULO_COMPRIDO = "max-[17rem]:text-[length:max(8vw,1rem)]";
const temPalavraComprida = (t: string) =>
  t.split(/[\s-]+/).some((p) => p.length >= 8);

/**
 * Título à esquerda; "⋯", secundário e primário à direita, sempre nesta
 * ordem (docs/design/sistema.md, seção 4.2). No celular o principal desce
 * para baixo do título, na largura toda. O caminho (`caminho`) aparece na
 * barra de cima.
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
   * Sem saída na barra: só as telas da senha, onde sair perde o que está
   * nelas. A saída é o botão da própria tela.
   */
  semSaida?: boolean;
}) {
  useRegistrarTrilha(caminho.at(-1), semSaida);
  const { celular, soNoCelular } = useDuasFormas();
  // Com o secundário no "⋯", o botão já vem no HTML do servidor: nascendo só
  // depois, ele aumentava a linha do título e empurrava a página.
  const noMenu = descrita(secundario) && celular;
  // O principal não conta: no celular ele tem a linha dele, na largura toda.
  const comVizinho = mais.length > 0 || Boolean(secundario);

  return (
    <header data-cabecalho className={LINHA}>
      <h1
        title={titulo}
        className={cn(
          "min-w-0 flex-1 basis-40 text-pagina wrap-anywhere",
          comVizinho && TITULO_COM_VIZINHO,
          temPalavraComprida(titulo) && TITULO_COMPRIDO,
        )}
      >
        {titulo}
      </h1>
      <div className={ACOES}>
        <MenuDoCabecalho
          nome={nomeDoMenu}
          // Só o secundário dentro: no computador não há "⋯" nenhum.
          className={noMenu && mais.length === 0 ? soNoCelular : undefined}
          acoes={noMenu && descrita(secundario) ? [secundario, ...mais] : mais}
        />
        {descrita(secundario) ? (
          <BotaoDoCabecalho acao={secundario} variante="secundario" />
        ) : (
          secundario
        )}
        {descrita(primario) ? (
          <BotaoDoCabecalho acao={primario} variante="primario" />
        ) : (
          primario
        )}
      </div>
    </header>
  );
}

/** O lugar do título enquanto a página carrega. */
export function CabecalhoEsperando({ comBotao }: { comBotao?: boolean }) {
  return (
    <div data-cabecalho className={LINHA}>
      <span className="h-6 w-48 max-w-[50%] animate-pulse rounded bg-linha" />
      {comBotao && (
        <span className="h-12 w-full animate-pulse rounded-controle bg-linha md:ml-auto md:h-controle md:w-44" />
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
  // Tela de estado não tem nível acima: a barra mostra o ☰.
  useRegistrarTrilha();
  return (
    <div data-cabecalho className={LINHA}>
      <p className="min-w-0 text-pagina wrap-anywhere line-clamp-2">
        <Suspense>
          <NomeNoEstado />
        </Suspense>
      </p>
    </div>
  );
}
