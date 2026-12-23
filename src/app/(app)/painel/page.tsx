import { Check } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { cn } from "@/ui/cn";
import { EntradaSuave } from "@/ui/entrada-suave";
import Carregando from "../loading";

export const metadata: Metadata = { title: "Painel" };

const passos = [
  {
    titulo: "Criar a empresa",
    texto: "Conta, primeira unidade e cargos prontos.",
    feito: true,
  },
  {
    titulo: "Montar a estrutura",
    texto:
      "Unidades, edificações, pavimentos e locais onde ficam os equipamentos.",
    feito: false,
  },
  {
    titulo: "Cadastrar os equipamentos",
    texto:
      "Extintores, hidrantes, alarmes e os demais, cada um com a sua etiqueta.",
    feito: false,
  },
  {
    titulo: "Trazer a brigada",
    texto: "Cada brigadista entra com o CPF e uma senha provisória.",
    feito: false,
  },
  {
    titulo: "Fazer a primeira ronda",
    texto: "Distribuir os pavimentos e inspecionar pelo celular.",
    feito: false,
  },
];

async function Conteudo() {
  const { usuario, organizacao } = await exigirContexto();
  const primeiroNome = usuario.nome.split(/\s+/)[0];

  return (
    <EntradaSuave>
      <header>
        <p className="text-apoio text-texto-suave wrap-anywhere">
          {organizacao.nome}
        </p>
        <h1 className="mt-1 text-titulo wrap-anywhere">Olá, {primeiroNome}</h1>
      </header>

      <section aria-labelledby="passos" className="mt-secao">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="passos" className="text-secao">
            Para colocar a brigada no ar
          </h2>
          <p className="whitespace-nowrap text-apoio tabular-nums text-texto-suave">
            1 de {passos.length}
          </p>
        </div>

        <ol className="mt-4 overflow-hidden rounded-cartao border border-linha bg-painel shadow-cartao">
          {passos.map((passo, i) => (
            <li
              key={passo.titulo}
              className="flex items-start gap-4 border-b border-linha p-cartao last:border-b-0 max-[20rem]:flex-col max-[20rem]:gap-2"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                  passo.feito
                    ? "bg-ok-suave text-ok"
                    : "border border-linha-forte text-texto-suave",
                )}
              >
                {passo.feito ? (
                  <Check className="size-3.5" aria-label="Feito" />
                ) : (
                  i + 1
                )}
              </span>
              <div className="min-w-0 wrap-anywhere">
                <p
                  className={cn(
                    "font-medium",
                    passo.feito && "text-texto-suave line-through",
                  )}
                >
                  {passo.titulo}
                </p>
                <p className="mt-0.5 text-sm text-texto-suave">{passo.texto}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-texto-suave">
          Os próximos passos abrem aqui conforme cada parte do sistema fica
          pronta.
        </p>
      </section>
    </EntradaSuave>
  );
}

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina() {
  return (
    <div className="mx-auto w-full max-w-lista">
      <Suspense fallback={<Carregando />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}
