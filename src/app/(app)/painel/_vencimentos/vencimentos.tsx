// A lista de alertas: a aba "Vencimentos" do Início (/painel).

import { FireExtinguisher } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ALERTAS_POR_PAGINA,
  listarAlertas,
  temAlertas,
} from "@/modulos/alertas/consulta";
import type { Assunto } from "@/modulos/alertas/regras";
import { DO_TIPO, hojeEmBrasilia, TIPOS } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { passosDeComeco } from "@/modulos/painel/passos";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LinkIsolado } from "@/ui/link-isolado";
import { conta } from "../textos";
import { type BuscaNoEndereco, lerPedido, naAbaVencimentos } from "./endereco";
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

/**
 * A própria lista obtém a sessão e confere `temAlertas` antes de ir ao banco:
 * não recebe o ator de ninguém. Quem não tem Alertas não recebe nada.
 */
export async function Vencimentos({
  pedidoNoEndereco,
}: {
  pedidoNoEndereco: BuscaNoEndereco;
}) {
  const { ator } = await exigirContexto();
  if (!temAlertas(ator)) return null;
  const { pedido, pagina } = lerPedido(pedidoNoEndereco);
  const dados = await listarAlertas(ator, { ...pedido, pagina });
  const hoje = hojeEmBrasilia();
  const naPagina = (n: number) => naAbaVencimentos(pedido, n);
  // Resolvido o que estava na última página, ela deixa de existir.
  if (dados.total > 0 && dados.itens.length === 0) {
    redirect(naPagina(Math.ceil(dados.total / ALERTAS_POR_PAGINA) - 1));
  }

  // O resumo tem duas linhas: os prazos e o que espera decisão de alguém.
  // Em cada uma só entra o número maior que zero; linha sem número some.
  const n = dados.numeros;
  const pedacos = (lista: (string | false)[]) =>
    lista.filter((pedaco): pedaco is string => Boolean(pedaco));
  const resumo = [
    pedacos([
      n.vencidos > 0 && conta(n.vencidos, "vencido", "vencidos"),
      n.atrasados > 0 && conta(n.atrasados, "atrasado", "atrasados"),
      n.proximos > 0 && `${n.proximos} nos próximos 30 dias`,
    ]),
    pedacos([
      n.justificativasEsperando > 0 &&
        conta(
          n.justificativasEsperando,
          "justificativa a aceitar",
          "justificativas a aceitar",
        ),
      n.problemasSemDecisao > 0 &&
        conta(
          n.problemasSemDecisao,
          "problema sem decisão",
          "problemas sem decisão",
        ),
      n.gravesNoPrazo > 0 &&
        conta(
          n.gravesNoPrazo,
          "não-conformidade grave",
          "não-conformidades graves",
        ),
    ]),
  ].filter((linha) => linha.length > 0);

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
  const comFiltros = filtrando
    ? `${conta(dados.total, "alerta", "alertas")} com estes filtros.`
    : undefined;
  // Sem nada e sem filtro: pode ser que nem haja equipamento ainda.
  const semEquipamento =
    dados.total === 0 &&
    ativos === 0 &&
    !(await passosDeComeco(ator)).equipamentos;

  return (
    <div className="flex flex-col gap-4">
      {comFiltros ? (
        <p className="text-corpo text-apoio wrap-anywhere">{comFiltros}</p>
      ) : (
        resumo.length > 0 && (
          <div
            data-resumo
            className="flex flex-col gap-1 text-corpo text-apoio"
          >
            {resumo.map((linha) => (
              // Cada número é um pedaço que não quebra por dentro; a linha
              // só quebra entre pedaços. O ponto do meio anda com o pedaço
              // da frente, para nunca começar uma linha, e leva a mesma
              // folga dos dois lados: a linha não tem vão próprio, o espaço
              // entre dois números é só o do ponto.
              <p key={linha[0]} className="flex flex-wrap">
                {linha.map((pedaco, i) => (
                  <span key={pedaco} className="whitespace-nowrap">
                    {pedaco}
                    {i < linha.length - 1 && (
                      <>
                        <span aria-hidden="true" className="px-2">
                          ·
                        </span>
                        <span className="sr-only">, </span>
                      </>
                    )}
                  </span>
                ))}
              </p>
            ))}
          </div>
        )
      )}
      {pedido.resposta && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="text-corpo">
            {pedido.resposta === "problema"
              ? "Só os problemas sem decisão."
              : "Só as justificativas."}
          </p>
          <LinkIsolado href={naAbaVencimentos({ assunto: "respostas" })}>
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
        limpar={naAbaVencimentos()}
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
