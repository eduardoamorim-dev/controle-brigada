// A lista de alertas, que hoje é a aba "Vencimentos" do Início (/painel). O
// endereço antigo (/alertas) leva para cá com os mesmos filtros.

import { FireExtinguisher } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ALERTAS_POR_PAGINA, listarAlertas } from "@/modulos/alertas/consulta";
import { ASSUNTOS, type Assunto, QUANDOS } from "@/modulos/alertas/regras";
import { DO_TIPO, hojeEmBrasilia, TIPOS } from "@/modulos/equipamentos/regras";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { passosDeComeco } from "@/modulos/painel/passos";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LinkIsolado } from "@/ui/link-isolado";
import { conta } from "../painel/textos";
import { ListaDeAlertas } from "./lista";

const ASSUNTO: Record<Assunto, string> = {
  prazos: "Prazos",
  nao_conformidades: "Não-conformidades",
  rondas: "Rondas",
  respostas: "Respostas",
  treinamentos: "Treinamentos",
  regularizacao: "Regularização",
};
const QUANDO = {
  passou: "Já passou",
  proximos: "Próximos 30 dias",
  sem_data: "Sem data",
};

/** Onde a aba mora. Os filtros vão depois, no mesmo endereço. */
export const ABA_VENCIMENTOS = "/painel?aba=vencimentos";

/**
 * Quem chama já conferiu a sessão e `temAlertas(ator)`: aqui só se lê o que
 * `listarAlertas` corta pelo que a pessoa vê.
 */
export async function Vencimentos({
  ator,
  pedidoNoEndereco,
}: {
  ator: Ator;
  pedidoNoEndereco: Record<string, string | string[] | undefined>;
}) {
  const um = (nome: string) => {
    const v = pedidoNoEndereco[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const assunto = ASSUNTOS.find((a) => a === um("assunto"));
  const pagina = Math.max(0, Math.trunc(Number(um("pagina")) || 0));
  const pedido = {
    assunto,
    quando: QUANDOS.find((q) => q === um("quando")),
    // Vale só dentro de Respostas: com outro assunto, esvaziaria a lista.
    resposta: assunto === "respostas" ? um("resposta") : undefined,
    tipo: TIPOS.find((t) => t === um("tipo")),
    unidadeId: um("unidade"),
    edificacaoId: um("edificacao"),
  };
  const dados = await listarAlertas(ator, { ...pedido, pagina });
  const hoje = hojeEmBrasilia();
  const naPagina = (n: number) => {
    const endereco = new URLSearchParams(
      Object.entries(pedidoNoEndereco).flatMap(([k, v]) =>
        typeof v === "string" && k !== "pagina" && k !== "aba" ? [[k, v]] : [],
      ),
    );
    if (n > 0) endereco.set("pagina", String(n));
    const filtros = endereco.toString();
    return filtros ? `${ABA_VENCIMENTOS}&${filtros}` : ABA_VENCIMENTOS;
  };
  // Resolvido o que estava na última página, ela deixa de existir.
  if (dados.total > 0 && dados.itens.length === 0) {
    redirect(naPagina(Math.ceil(dados.total / ALERTAS_POR_PAGINA) - 1));
  }

  const { vencidos, atrasados, proximos } = dados.numeros;
  const resumo = [
    vencidos > 0 && conta(vencidos, "vencido", "vencidos"),
    atrasados > 0 && conta(atrasados, "atrasado", "atrasados"),
    proximos > 0 && `${proximos} nos próximos 30 dias`,
  ].filter(Boolean);

  const comTodos = (
    nome: string,
    rotulo: string,
    todos: string,
    valor: string | undefined,
    opcoes: [string, string][],
  ) => ({
    nome,
    rotulo,
    valor: valor ?? "",
    opcoes: [["", todos], ...opcoes].map(([v, r]) => ({
      valor: v,
      rotulo: r,
    })),
  });
  const { unidades, edificacoes } = dados.opcoes;
  const filtros = [
    comTodos("assunto", "Assunto", "Tudo", pedido.assunto, [
      ...Object.entries(ASSUNTO),
    ]),
    comTodos("quando", "Quando", "Tudo", pedido.quando, [
      ...Object.entries(QUANDO),
    ]),
    comTodos(
      "tipo",
      "Tipo",
      "Todos",
      pedido.tipo,
      TIPOS.map((t) => [t, DO_TIPO[t].nome]),
    ),
    ...(unidades.length > 1
      ? [
          comTodos(
            "unidade",
            "Unidade",
            "Todas",
            pedido.unidadeId,
            unidades.map((u) => [u.id, u.nome]),
          ),
        ]
      : []),
    ...(edificacoes.length > 1
      ? [
          comTodos(
            "edificacao",
            "Edificação",
            "Todas",
            pedido.edificacaoId,
            edificacoes.map((e) => [e.id, e.nome]),
          ),
        ]
      : []),
  ];
  const ativos = Object.entries(pedido).filter(
    ([nome, valor]) => nome !== "resposta" && valor,
  ).length;
  // O resumo conta tudo; com filtro, o alto conta o que ele deixou.
  const filtrando = ativos > 0 || Boolean(pedido.resposta);
  const texto = filtrando
    ? `${conta(dados.total, "alerta", "alertas")} com estes filtros.`
    : resumo.length > 0
      ? `${resumo.join(", ")}.`
      : undefined;
  // Sem nada e sem filtro: pode ser que nem haja equipamento ainda.
  const semEquipamento =
    dados.total === 0 &&
    ativos === 0 &&
    !(await passosDeComeco(ator)).equipamentos;

  return (
    <div className="flex flex-col gap-4">
      {texto && <p className="text-corpo text-apoio wrap-anywhere">{texto}</p>}
      {pedido.resposta && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="text-corpo">
            {pedido.resposta === "problema"
              ? "Só os problemas sem decisão."
              : "Só as justificativas."}
          </p>
          <LinkIsolado href={`${ABA_VENCIMENTOS}&assunto=respostas`}>
            Ver todas as respostas
          </LinkIsolado>
        </div>
      )}
      {/* A busca some quando os filtros mudam: ela era dos de antes. */}
      <ListaDeAlertas
        key={`${JSON.stringify(pedido)}:${pagina}`}
        inicial={dados}
        porPagina={ALERTAS_POR_PAGINA}
        pedido={pedido}
        filtros={filtros}
        ativos={ativos}
        filtrando={filtrando}
        hoje={hoje}
        limpar={ABA_VENCIMENTOS}
        anterior={pagina > 0 ? naPagina(pagina - 1) : null}
        proxima={dados.temMais ? naPagina(pagina + 1) : null}
        vazio={
          semEquipamento ? (
            <EstadoVazio
              icone={FireExtinguisher}
              titulo="Os alertas começam com os equipamentos"
              texto="Cadastre o primeiro, com as datas."
            >
              {pode(ator, "equipamentos.editar") && (
                <Link
                  href="/equipamentos"
                  className={classesDoBotao({ tamanho: "grande" })}
                >
                  Cadastrar equipamento
                </Link>
              )}
            </EstadoVazio>
          ) : undefined
        }
      />
    </div>
  );
}
