import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { temEquipamento } from "@/modulos/equipamentos/consulta";
import { estruturaPronta } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import type { Permissao } from "@/modulos/organizacoes/permissoes";
import { listarEquipe } from "@/modulos/organizacoes/pessoas";
import { pode } from "@/modulos/organizacoes/pode";
import { temInspecao } from "@/modulos/rondas/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { EntradaSuave } from "@/ui/entrada-suave";
import { EstadoVazio } from "@/ui/estado-vazio";

export const metadata: Metadata = { title: "Painel" };

type Passo = {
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

const BRIGADA = "Trazer a brigada";
const ESTRUTURA = "Montar a estrutura";
const EQUIPAMENTOS = "Cadastrar os equipamentos";
const RONDA = "Fazer a primeira ronda";

const todos: Passo[] = [
  {
    titulo: "Criar a empresa",
    texto: "Conta, primeira unidade e cargos prontos.",
    feito: true,
    permissoes: [],
  },
  {
    titulo: ESTRUTURA,
    texto:
      "Unidades, edificações, pavimentos e locais onde ficam os equipamentos.",
    feito: false,
    permissoes: ["empresa.estrutura"],
    tela: {
      href: "/empresa/estrutura",
      botao: "Montar estrutura",
      ver: { href: "/empresa/estrutura", botao: "Ver estrutura" },
    },
  },
  {
    titulo: EQUIPAMENTOS,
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
    titulo: BRIGADA,
    texto: "Convide por e-mail ou crie o acesso com CPF e senha provisória.",
    feito: false,
    permissoes: ["brigada.cadastrar", "empresa.convidar"],
    tela: {
      href: "/pessoas/adicionar",
      botao: "Adicionar pessoas",
      ver: { href: "/pessoas", botao: "Ver pessoas" },
    },
  },
  {
    titulo: RONDA,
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

async function Conteudo() {
  const { ator, usuario, organizacao } = await exigirContexto();
  const primeiroNome = usuario.nome.split(/\s+/)[0];

  // Sem recurso, `pode` responde "em algum lugar da empresa?". Isto só decide
  // o que mostrar; cada tela confere a permissão de novo.
  const cuida = (passo: Passo) =>
    passo.permissoes.some((p) => pode(ator, p, {}));
  const temPassos = todos.some(cuida);
  // A brigada chegou quando há mais alguém na empresa; convite em aberto não
  // conta. Quem não vê a lista toda de pessoas não tem como saber.
  const veTodos = (
    ["brigada.cadastrar", "empresa.convidar", "empresa.atribuir"] as const
  ).some((p) => pode(ator, p, {}));
  const membros = veTodos
    ? (await listarEquipe(ator)).filter((p) => p.tipo === "membro").length
    : 0;
  const montada = temPassos && (await estruturaPronta(ator));
  const equipada = temPassos && (await temEquipamento(ator));
  const feitos: Record<string, boolean> = {
    [ESTRUTURA]: montada,
    [EQUIPAMENTOS]: equipada,
    [BRIGADA]: membros > 1,
    [RONDA]: temPassos && (await temInspecao(ator)),
  };
  const passos = todos.map((p) =>
    p.titulo in feitos ? { ...p, feito: feitos[p.titulo] } : p,
  );
  const prontos = passos.filter((p) => p.feito).length;
  // Um só botão vermelho: o primeiro passo que a pessoa consegue fazer agora.
  const proximo = passos.find((p) => !p.feito && p.tela && cuida(p));

  return (
    <EntradaSuave>
      <CabecalhoDaPagina
        titulo={`Olá, ${primeiroNome}`}
        texto={organizacao.nome}
      />

      {temPassos ? (
        <section aria-labelledby="passos" className="mt-secao">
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
                  <h3 className="min-w-0 pt-0.5 text-subtitulo">
                    {passo.titulo}
                  </h3>
                </div>
                <p className="text-corpo text-texto-suave">{passo.texto}</p>
                <div className="mt-auto pt-2">
                  <Rodape
                    passo={passo}
                    cuida={cuida(passo)}
                    principal={passo === proximo}
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="mt-secao">
          <EstadoVazio
            icone={Check}
            titulo="Seu acesso está pronto"
            texto="As rondas da sua unidade vão aparecer aqui."
          >
            {pode(ator, "rondas.ver") && (
              <Link
                href="/rondas"
                className={classesDoBotao({ tamanho: "grande" })}
              >
                Ver rondas
              </Link>
            )}
          </EstadoVazio>
        </div>
      )}
    </EntradaSuave>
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

/** A espera tem a forma do painel, para a grade não pular ao carregar. */
function Esperando() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <div className="text-titulo">
        <span className="inline-block w-64 rounded bg-linha">&nbsp;</span>
      </div>
      <div className="mt-2 text-corpo">
        <span className="inline-block w-48 rounded bg-linha">&nbsp;</span>
      </div>
      <div className="mt-secao text-secao">
        <span className="inline-block w-80 max-w-full rounded bg-linha">
          &nbsp;
        </span>
        {/* No celular a contagem desce para a linha de baixo. */}
        <span className="block w-32 rounded bg-linha text-corpo md:hidden">
          &nbsp;
        </span>
      </div>
      <div className={grade}>
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="h-52 rounded-cartao border border-linha bg-fundo-recuo"
          />
        ))}
      </div>
    </div>
  );
}

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina() {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo />
    </Suspense>
  );
}
