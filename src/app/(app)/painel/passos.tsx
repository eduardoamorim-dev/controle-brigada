// O passo a passo de começo (painel-e-alertas.md, 3.6): no alto enquanto a
// empresa não está em uso, depois só uma linha com o que falta, e some.

import { Check } from "lucide-react";
import Link from "next/link";
import { enderecoDePessoas } from "@/modulos/organizacoes/endereco-de-pessoas";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import type { passosDeComeco } from "@/modulos/painel/passos";
import { enderecoDePredios } from "@/modulos/predios/endereco";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";

type Feitos = Awaited<ReturnType<typeof passosDeComeco>>;
type Chave = "estrutura" | "equipamentos" | "brigada" | "ronda";

type Passo = {
  chave?: Chave;
  /** A linha do fim da página, quando a empresa já está em uso. */
  falta?: string;
  titulo: string;
  texto: string;
  feito: boolean;
  /** Quem tem uma destas cuida do passo. */
  permissoes: Permissao[];
  /**
   * A tela do passo: `href` e `botao` enquanto falta fazer, `ver` depois de
   * pronto. Sem `tela`, o cartão diz "Em breve". Quando uma tela nova ficar
   * pronta, ligue-a aqui e calcule o `feito` do passo em `Conteudo`.
   */
  tela?: {
    href: string;
    botao: string;
    ver: { href: string; botao: string };
  };
};

const todos: Passo[] = [
  {
    titulo: "Criar a empresa",
    texto: "Conta, primeira unidade e cargos prontos.",
    feito: true,
    permissoes: [],
  },
  {
    titulo: "Montar a estrutura",
    chave: "estrutura",
    falta: "Falta montar a estrutura.",
    texto:
      "Unidades, edificações, pavimentos e locais onde ficam os equipamentos.",
    feito: false,
    permissoes: ["empresa.estrutura"],
    tela: {
      href: enderecoDePredios(),
      botao: "Montar estrutura",
      ver: { href: enderecoDePredios(), botao: "Ver estrutura" },
    },
  },
  {
    titulo: "Cadastrar os equipamentos",
    chave: "equipamentos",
    falta: "Falta cadastrar os equipamentos.",
    texto:
      "Extintores, hidrantes, alarmes e os demais, cada um com a sua etiqueta.",
    feito: false,
    permissoes: ["equipamentos.editar"],
    tela: {
      href: "/equipamentos",
      botao: "Cadastrar equipamento",
      ver: { href: "/equipamentos", botao: "Ver equipamentos" },
    },
  },
  {
    titulo: "Trazer a brigada",
    chave: "brigada",
    falta: "Falta trazer a brigada.",
    texto: "Convide por e-mail ou crie o acesso com CPF.",
    feito: false,
    permissoes: ["brigada.cadastrar", "empresa.convidar"],
    tela: {
      href: enderecoDePessoas({ adicionar: "uma" }),
      botao: "Adicionar pessoas",
      ver: { href: "/pessoas", botao: "Ver pessoas" },
    },
  },
  {
    titulo: "Fazer a primeira ronda",
    chave: "ronda",
    falta: "Falta fazer a primeira ronda.",
    texto: "Distribuir os pavimentos e inspecionar pelo celular.",
    feito: false,
    permissoes: ["rondas.planejar", "rondas.distribuir"],
    tela: {
      href: "/rondas",
      botao: "Abrir rondas",
      ver: { href: "/rondas", botao: "Abrir rondas" },
    },
  },
];

// Sem recurso, `pode` responde "em algum lugar da empresa?". Isto só decide o
// que mostrar; cada tela confere a permissão de novo.
const cuida = (ator: Ator, passo: Passo) =>
  passo.permissoes.some((p) => pode(ator, p, {}));

export const cuidaDosPassos = (ator: Ator) => todos.some((p) => cuida(ator, p));

const comFeitos = (feitos: Feitos) =>
  todos.map((p) => (p.chave ? { ...p, feito: feitos[p.chave] } : p));

export function Passos({ ator, feitos }: { ator: Ator; feitos: Feitos }) {
  const passos = comFeitos(feitos);
  const prontos = passos.filter((p) => p.feito).length;
  // Um só botão vermelho: o primeiro passo que a pessoa consegue fazer agora.
  const proximo = passos.find((p) => !p.feito && p.tela && cuida(ator, p));

  return (
    <section aria-labelledby="passos">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="passos" className="text-secao">
          Para colocar a brigada no ar
        </h2>
        <p className="whitespace-nowrap text-corpo tabular-nums text-texto-suave">
          {prontos} de {passos.length} prontos
        </p>
      </div>

      <ol className={grade}>
        {passos.map((passo, i) => (
          <li
            key={passo.titulo}
            className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
          >
            <div className="flex items-start gap-3 max-[20rem]:flex-col max-[20rem]:gap-2">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full text-corpo font-semibold tabular-nums",
                  passo.feito
                    ? "bg-ok-suave text-ok"
                    : "border border-linha-forte text-texto-suave",
                )}
              >
                {i + 1}
              </span>
              <h3 className="min-w-0 pt-0.5 text-subtitulo">{passo.titulo}</h3>
            </div>
            <p className="text-corpo text-texto-suave">{passo.texto}</p>
            <div className="mt-auto pt-2">
              <Rodape
                passo={passo}
                cuida={cuida(ator, passo)}
                principal={passo === proximo}
              />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Com a empresa em uso, o que ainda falta e a pessoa pode fazer. */
export function OQueFalta({ ator, feitos }: { ator: Ator; feitos: Feitos }) {
  const faltam = comFeitos(feitos).filter(
    (p) => !p.feito && p.tela && cuida(ator, p),
  );
  if (faltam.length === 0) return null;
  return (
    <ul className="grid grid-cols-1 gap-3 border-t border-linha pt-4">
      {faltam.map((p) => (
        <li
          key={p.titulo}
          className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
        >
          <p className="text-corpo">{p.falta}</p>
          <Link
            href={p.tela?.href ?? "/painel"}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            {p.tela?.botao}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Rodape({
  passo,
  cuida,
  principal,
}: {
  passo: Passo;
  cuida: boolean;
  principal: boolean;
}) {
  // A mesma altura do botão, para os rodapés de uma linha ficarem alinhados.
  const linha = "flex min-h-12 items-center gap-2 text-corpo";

  if (passo.feito) {
    return (
      <div className="grid grid-cols-1 gap-2">
        <p className={cn(linha, "font-medium text-ok")}>
          <Check className="size-5 shrink-0" aria-hidden="true" />
          Pronto
        </p>
        {passo.tela && cuida && (
          <Link
            href={passo.tela.ver.href}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
              className: "w-full",
            })}
          >
            {passo.tela.ver.botao}
          </Link>
        )}
      </div>
    );
  }
  if (!passo.tela) {
    return <p className={cn(linha, "text-texto-suave")}>Em breve</p>;
  }
  if (!cuida) {
    return (
      <p className={cn(linha, "text-texto-suave")}>
        Quem administra a empresa cuida desta parte.
      </p>
    );
  }
  return (
    <Link
      href={passo.tela.href}
      className={classesDoBotao({
        variante: principal ? "primario" : "secundario",
        tamanho: "grande",
        className: "w-full",
      })}
    >
      {passo.tela.botao}
    </Link>
  );
}

const grade =
  "mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-grade";
