import { CircleCheck, FireExtinguisher, SearchX } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { edificacoesParaEquipamentos } from "@/modulos/equipamentos/consulta";
import { DO_TIPO, TIPOS } from "@/modulos/equipamentos/regras";
import { listarEtiquetas } from "@/modulos/etiquetas/impressao";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { passosDeComeco } from "@/modulos/painel/passos";
import { Bloco } from "@/ui/bloco";
import { classesDoBotao } from "@/ui/classes-botao";
import { EntradaSuave } from "@/ui/entrada-suave";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { FiltrosNoEndereco } from "../../rondas/filtros";
import { SemAcesso } from "../../sem-acesso";
import { EscolhidosNaTela } from "./escolhidos-na-tela";
import { COOKIE_DO_PAPEL, ePapel } from "./papel-guardado";
import { CabecalhoDasEtiquetas, TelaDeImpressao } from "./tela";

export const metadata: Metadata = { title: "Imprimir etiquetas" };

type Busca = PageProps<"/equipamentos/etiquetas">["searchParams"];

const MOSTRAR = [
  ["faltam", "Só as que faltam"],
  ["codigo_antigo", "Com código antigo"],
  ["todas", "Todas"],
] as const;

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator, organizacao } = await exigirContexto();
  if (!pode(ator, "equipamentos.etiquetas")) return <SemAcesso />;
  const pedido = await busca;
  const um = (nome: string) => {
    const v = pedido[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const cabecalho = <CabecalhoDasEtiquetas />;
  // O papel que o aparelho lembra (preferência de tela, não é dado de
  // empresa): com ele a tela já nasce com o papel certo. O cookie é texto que
  // o navegador manda: só segue adiante se for um papel da lista; qualquer
  // outra coisa é como não ter cookie, e a tela nasce com o papel comum.
  const doCookie = (await cookies()).get(COOKIE_DO_PAPEL)?.value;
  const papelGuardado = ePapel(doCookie) ? doCookie : undefined;
  if (um("escolhidos")) {
    return (
      <EntradaSuave>
        <EscolhidosNaTela
          empresa={organizacao.nome}
          papelGuardado={papelGuardado}
        />
      </EntradaSuave>
    );
  }

  const tipo = TIPOS.find((t) => t === um("tipo"));
  const mostrar = MOSTRAR.find(([v]) => v === um("mostrar"))?.[0] ?? "faltam";
  const unidadeId = um("unidade");
  const edificacaoId = um("edificacao");
  const [dados, edificacoes] = await Promise.all([
    listarEtiquetas(ator, { tipo, unidadeId, edificacaoId, mostrar }),
    edificacoesParaEquipamentos(ator, "ver"),
  ]);
  const unidades = [
    ...new Map(edificacoes.map((e) => [e.unidadeId, e.unidade])),
  ];
  const filtrando = Boolean(tipo || unidadeId || edificacaoId);
  const semNenhum =
    dados.itens.length === 0 &&
    !filtrando &&
    !(await passosDeComeco(ator)).equipamentos;

  const filtros = [
    {
      nome: "tipo",
      rotulo: "Tipo",
      valor: tipo ?? "",
      opcoes: [
        { valor: "", rotulo: "Todos" },
        ...TIPOS.map((t) => ({ valor: t, rotulo: DO_TIPO[t].nome })),
      ],
    },
    ...(unidades.length > 1
      ? [
          {
            nome: "unidade",
            rotulo: "Unidade",
            valor: unidadeId ?? "",
            opcoes: [
              { valor: "", rotulo: "Todas" },
              ...unidades.map(([valor, rotulo]) => ({ valor, rotulo })),
            ],
          },
        ]
      : []),
    ...(edificacoes.length > 1
      ? [
          {
            nome: "edificacao",
            rotulo: "Edificação",
            valor: edificacaoId ?? "",
            opcoes: [
              { valor: "", rotulo: "Todas" },
              ...edificacoes.map((e) => ({ valor: e.id, rotulo: e.nome })),
            ],
          },
        ]
      : []),
    {
      nome: "mostrar",
      rotulo: "Mostrar",
      valor: mostrar,
      opcoes: MOSTRAR.map(([valor, rotulo]) => ({ valor, rotulo })),
    },
  ];

  // Os filtros moram dentro do bloco "O que imprimir", na largura dele.
  const osFiltros = <FiltrosNoEndereco filtros={filtros} largura="w-full" />;

  return (
    <EntradaSuave>
      {/* Com o que imprimir, o título é da tela de impressão. */}
      {dados.itens.length === 0 && cabecalho}
      {/* Largura total (T-135d): o recipiente com nome é quem decide quando
          os dois blocos ficam lado a lado. */}
      <div
        className={
          dados.itens.length === 0
            ? "@container/etiquetas mt-4 flex flex-col gap-4 md:gap-6"
            : undefined
        }
      >
        {semNenhum ? (
          <EstadoVazio
            icone={FireExtinguisher}
            titulo="Primeiro, cadastre os equipamentos"
            texto="Cada um ganha a sua etiqueta."
          >
            {pode(ator, "equipamentos.editar") && (
              <Link href="/equipamentos" className={classesDoBotao()}>
                Cadastrar equipamento
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <>
            {dados.itens.length === 0 && (
              <Bloco titulo="O que imprimir">
                <div className="p-4">{osFiltros}</div>
              </Bloco>
            )}
            {dados.itens.length > 0 ? (
              // Outro filtro é outra folha: as marcações recomeçam.
              <TelaDeImpressao
                key={`${tipo}:${unidadeId}:${edificacaoId}:${mostrar}`}
                {...dados}
                empresa={organizacao.nome}
                filtros={osFiltros}
                papelGuardado={papelGuardado}
              />
            ) : mostrar === "faltam" && !filtrando ? (
              <EstadoVazio
                icone={CircleCheck}
                titulo="Todas as etiquetas foram impressas"
                texto="Para imprimir de novo, mostre todas."
              >
                <Link
                  href="/equipamentos/etiquetas?mostrar=todas"
                  className={classesDoBotao({ variante: "secundario" })}
                >
                  Mostrar todas
                </Link>
              </EstadoVazio>
            ) : (
              <EstadoVazio
                icone={SearchX}
                titulo="Nenhuma etiqueta com estes filtros"
                texto="Mude o tipo, o lugar ou o que mostrar."
              />
            )}
          </>
        )}
      </div>
    </EntradaSuave>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/equipamentos/etiquetas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <LimparAoSair>
        <Conteudo busca={searchParams} />
      </LimparAoSair>
    </Suspense>
  );
}
