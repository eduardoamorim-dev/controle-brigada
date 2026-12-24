import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { LinkIsolado } from "./link-isolado";

/**
 * Título da página e os botões dela. No celular os botões ficam embaixo, na
 * largura toda; a partir de `md`, à direita.
 */
export function CabecalhoDaPagina({
  titulo,
  texto,
  voltar,
  acoes,
}: {
  titulo: string;
  texto: string;
  /** Só nas telas de criar e editar. */
  voltar?: {
    href: string;
    rotulo: string;
    /** Chame `preventDefault` para segurar a saída. Só em componente cliente. */
    aoNavegar?: (e: { preventDefault: () => void }) => void;
  };
  /**
   * O botão primário vem primeiro: é a ordem do teclado e do celular. No
   * computador a linha é invertida e ele fica na ponta direita.
   */
  acoes?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {voltar && (
        <LinkIsolado
          semSublinhado
          href={voltar.href}
          onNavigate={voltar.aoNavegar}
          className="-ml-2 min-w-0 max-w-full gap-2 justify-self-start wrap-anywhere"
        >
          <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
          {voltar.rotulo}
        </LinkIsolado>
      )}
      {/* Quando os botões não deixam sobrar largura para o título, eles descem:
          espremido, um nome longo quebrava letra por letra. */}
      <header className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-x-6">
        <div className="min-w-0 wrap-anywhere md:flex-1 md:basis-60">
          <h1 className="text-titulo">{titulo}</h1>
          <p className="mt-2 max-w-leitura text-pretty text-corpo text-texto-suave">
            {texto}
          </p>
        </div>
        {acoes && (
          <div className="flex shrink-0 flex-col gap-3 md:ml-auto md:max-w-full md:flex-row-reverse md:flex-wrap">
            {acoes}
          </div>
        )}
      </header>
    </div>
  );
}

/**
 * O lugar do cabeçalho enquanto a página carrega. As barras usam as mesmas
 * classes de texto do de verdade, para nada pular quando os dados chegam.
 */
export function CabecalhoEsperando({ comBotao }: { comBotao?: boolean }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6">
      <div className="min-w-0">
        <div className="text-titulo">
          <span className="inline-block w-64 rounded bg-linha">&nbsp;</span>
        </div>
        <div className="mt-2 text-corpo">
          <span className="inline-block w-80 max-w-full rounded bg-linha">
            &nbsp;
          </span>
          {/* No celular o texto costuma ocupar duas linhas. */}
          <span className="block w-32 rounded bg-linha md:hidden">&nbsp;</span>
        </div>
      </div>
      {comBotao && (
        <div className="h-controle rounded-controle bg-linha md:w-44" />
      )}
    </div>
  );
}
