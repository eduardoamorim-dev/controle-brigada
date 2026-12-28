import { CircleCheck, ShieldQuestionMark, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { temAlertas } from "@/modulos/alertas/consulta";
import { atasParaAssinar } from "@/modulos/atas/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { tipoDePainel } from "@/modulos/painel/comece";
import { painel } from "@/modulos/painel/consulta";
import { porPredio, proximosMeses } from "@/modulos/painel/inicio";
import { passosDeComeco } from "@/modulos/painel/passos";
import { hojeDasRondas, mesDe } from "@/modulos/rondas/regras";
import { oQueVence } from "@/modulos/treinamentos/consulta";
import {
  CabecalhoDaPagina,
  CabecalhoEsperando,
} from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { EntradaSuave } from "@/ui/entrada-suave";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import { avisosPorLer } from "../mural/por-ler";
import { ondePlanejo } from "../rondas/_planejar/lugares";
import { FiltrosNoEndereco } from "../rondas/filtros";
import { Vencimentos } from "./_vencimentos/vencimentos";
import { AbasDoInicio } from "./abas-do-inicio";
import {
  BlocoPedeAtencao,
  BlocoPorPredio,
  BlocoProximosMeses,
  BlocoRondas,
  GRADE_DE_BLOCOS,
  Numeros,
  naAbaVencimentos,
} from "./blocos";
import {
  AtasParaAssinar,
  AvisosPorLer,
  ComecePorAqui,
  ESeu,
  Livres,
  NadaVencido,
  type ParaAssinar,
  type PorLer,
  TreinamentosVencendo,
  type Vencendo,
} from "./partes";
import { cuidaDosPassos, OQueFalta, Passos } from "./passos";
import { ParteComFalha } from "./tentar-de-novo";
import { cartaoDoComeco, comUnidade } from "./textos";

export const metadata: Metadata = { title: "Início" };

type Busca = PageProps<"/painel">["searchParams"];

// Quantas linhas o bloco "Pede atenção" mostra (as do protótipo).
const LINHAS_DE_ATENCAO = 7;

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  const cabecalho = <CabecalhoDaPagina titulo="Início" />;
  // Sem `await`: a parte das atas chega depois, sem segurar o resto. Não segue
  // o filtro de unidade: a pendência é da pessoa, onde quer que a reunião
  // tenha sido. Vale também para quem está sem cargo e participa de uma ata.
  const paraAssinar: Promise<ParaAssinar> = atasParaAssinar(ator).catch((e) => {
    unstable_rethrow(e);
    // Como nas outras partes do Painel: o nome e o tipo, sem a mensagem.
    const tipo = e instanceof Error ? e.name : "desconhecido";
    console.error(`[painel] atas não carregou (${tipo})`);
    return "falhou" as const;
  });
  const tipo = tipoDePainel(ator);
  if (tipo === "sem_cargo") {
    return (
      <EntradaSuave>
        {cabecalho}
        <div className="mt-secao flex flex-col gap-secao">
          <EstadoVazio
            icone={ShieldQuestionMark}
            titulo="Seu acesso ainda não tem um cargo"
            texto="Fale com quem administra a empresa."
          />
          <Suspense>
            <Atas paraAssinar={paraAssinar} />
          </Suspense>
        </div>
      </EntradaSuave>
    );
  }

  const pedidoNoEndereco = await busca;
  const pedido = pedidoNoEndereco.unidade;
  const unidadeId = typeof pedido === "string" && pedido ? pedido : undefined;
  // A aba "Vencimentos" é a lista de alertas. Abre para quem a página antiga
  // abria (`temAlertas`), e nada mais: quem não tem fica só com o Início de
  // hoje, mesmo pedindo a aba no endereço. As abas só são desenhadas no
  // Início de quem tem Alertas no menu (mais abaixo).
  const veVencimentos = temAlertas(ator);
  const abas = (noHoje?: number) => [
    {
      valor: "hoje",
      rotulo: "Hoje",
      href: comUnidade("/painel", unidadeId),
    },
    {
      valor: "vencimentos",
      rotulo: "Vencimentos",
      href: naAbaVencimentos({}, unidadeId),
      conta: noHoje,
    },
  ];
  if (veVencimentos && pedidoNoEndereco.aba === "vencimentos") {
    return (
      <EntradaSuave>
        {cabecalho}
        <div className="mt-secao">
          <AbasDoInicio valor="vencimentos" abas={abas()}>
            {/* A busca da lista recomeça quando a pessoa sai e volta. */}
            <LimparAoSair>
              <Vencimentos pedidoNoEndereco={pedidoNoEndereco} />
            </LimparAoSair>
          </AbasDoInicio>
        </div>
      </EntradaSuave>
    );
  }
  // Sem `await`: o cartão dos treinamentos chega depois, sem segurar o resto.
  const vencendo: Promise<Vencendo> = oQueVence(ator, { unidadeId }).catch(
    (e) => {
      unstable_rethrow(e);
      // Como nas outras partes do Painel: o nome e o tipo, sem a mensagem.
      const tipo = e instanceof Error ? e.name : "desconhecido";
      console.error(`[painel] treinamentos não carregou (${tipo})`);
      return "falhou" as const;
    },
  );
  // A mesma leitura do menu, dividida no pedido. Não é cortada pela unidade:
  // o mural é da pessoa, não do filtro.
  const porLer: Promise<PorLer> = avisosPorLer().catch((e) => {
    unstable_rethrow(e);
    const tipo = e instanceof Error ? e.name : "desconhecido";
    console.error(`[painel] avisos não carregou (${tipo})`);
    return "falhou" as const;
  });
  const cuida = tipo === "cuida";
  // Uma parte que falha não derruba a página: diz que falhou no bloco dela.
  const ouFalhou = <T,>(nome: string, leitura: Promise<T>) =>
    leitura.catch((e) => {
      unstable_rethrow(e);
      const tipo = e instanceof Error ? e.name : "desconhecido";
      console.error(`[painel] ${nome} não carregou (${tipo})`);
      return "falhou" as const;
    });
  // Os blocos novos são só de quem cuida. Cada leitura corta pelo que a
  // pessoa vê; null ou lista vazia: o bloco não aparece.
  const [feitos, d, predios, meses] = await Promise.all([
    passosDeComeco(ator),
    painel(ator, {
      unidadeId,
      ...(cuida && veVencimentos && { atencao: LINHAS_DE_ATENCAO }),
    }),
    cuida ? ouFalhou("por prédio", porPredio(ator, { unidadeId })) : [],
    cuida
      ? ouFalhou("próximos meses", proximosMeses(ator, { unidadeId }))
      : null,
  ]);
  const hoje = hojeEmBrasilia();
  // A mesma condição da janela Planejar rondas, para o botão não levar a uma
  // recusa.
  const estrutura =
    pode(ator, "rondas.planejar") || unidadeId
      ? await estruturaDaEmpresa(ator)
      : [];
  const planeja =
    pode(ator, "rondas.planejar") && ondePlanejo(ator, estrutura).length > 0;
  // O passo a passo tem o seu próprio botão vermelho: nunca os dois juntos.
  const comecando = !feitos.emUso && cuidaDosPassos(ator);

  const fichas = new Map(
    (d.destaques ?? []).map((x) => [
      x.equipamentoId,
      enderecoDaLista({ item: x.equipamentoId }),
    ]),
  );
  const cartao =
    !comecando && d.comece.cartao
      ? cartaoDoComeco(d.comece.cartao, { unidadeId, fichas })
      : null;
  const seuVazio =
    d.seu !== null &&
    d.seu.rondas.length === 0 &&
    !d.seu.ncs &&
    d.seu.recusadas.length === 0 &&
    d.seu.esperando.length === 0;
  const faz = tipo === "faz";
  // Unidade inventada no endereço não segue no link dos treinamentos. Pela
  // estrutura, e não pelo filtro: unidade sem prédio também vale.
  const unidadeValida = estrutura.find((u) => u.id === unidadeId)?.id;
  // Sem ronda ainda pode haver não-conformidade no nome da pessoa: só se diz
  // que está tudo pronto quando se leu tudo e não há mesmo nada.
  const semRonda =
    faz && !d.temRonda && !d.comece.cartao && !d.comece.falhou && seuVazio;

  const veRondas = pode(ator, "rondas.ver");
  const mes = mesDe(hojeDasRondas());
  // Só entra o bloco que a pessoa vê: quem não vê uma parte fica com menos
  // blocos, e a grade fecha sem buraco.
  const blocos = cuida
    ? [
        veVencimentos && (
          <BlocoPedeAtencao
            key="atencao"
            pede={d.pedeAtencao}
            hoje={hoje}
            unidadeId={unidadeId}
          />
        ),
        veRondas && (
          <BlocoRondas
            key="rondas"
            rondas={d.rondas}
            mes={mes}
            mesAnterior={d.mesAnterior}
            planeja={planeja}
            unidadeId={unidadeId}
          />
        ),
        (predios === "falhou" || predios.length > 0) && (
          <BlocoPorPredio
            key="predios"
            predios={predios}
            comUnidades={d.unidades.length > 1 && !unidadeId}
          />
        ),
        meses !== null && <BlocoProximosMeses key="meses" meses={meses} />,
      ].filter((b) => !!b)
    : [];

  const conteudo = (
    <div className="@container/main flex flex-col gap-secao">
      {d.unidades.length > 1 && (
        <FiltrosNoEndereco
          // Sem largura máxima: a linha do filtro vai até a borda do conteúdo.
          largura=""
          filtros={[
            {
              nome: "unidade",
              rotulo: "Unidade",
              valor: unidadeId ?? "",
              opcoes: [
                { valor: "", rotulo: "Todas as unidades" },
                ...d.unidades.map((u) => ({ valor: u.id, rotulo: u.nome })),
              ],
            },
          ]}
        />
      )}
      {comecando && <Passos ator={ator} feitos={feitos} />}
      <Suspense>
        <Avisos porLer={porLer} />
      </Suspense>
      {semRonda ? (
        <EstadoVazio
          icone={UserCheck}
          titulo="Seu acesso está pronto"
          texto="Quando o chefe de brigada planejar uma ronda, ela aparece aqui."
        />
      ) : (
        <>
          {cartao && <ComecePorAqui cartao={cartao} />}
          {!comecando && d.comece.falhou && <ParteComFalha />}
          {/* O verde fala de vencido: com documento vencido ou em falta, não. */}
          {!comecando &&
            !faz &&
            d.comece.nada &&
            !d.atencao?.documentos?.vencidos &&
            !d.atencao?.documentos?.sem && (
              <Suspense>
                <SeNadaDeTreinamentoVenceu vencendo={vencendo}>
                  <NadaVencido />
                </SeNadaDeTreinamentoVenceu>
              </Suspense>
            )}
          {d.seu && <ESeu seu={d.seu} unidadeId={unidadeId} />}
          {faz ? (
            <>
              <Livres livres={d.livres} haMais={d.haMaisLivres} />
              {!cartao &&
                !d.comece.falhou &&
                seuVazio &&
                d.livres.length === 0 && (
                  <Suspense>
                    <SeNadaVence
                      vencendo={vencendo}
                      paraAssinar={paraAssinar}
                      porLer={porLer}
                    >
                      <EstadoVazio
                        icone={CircleCheck}
                        titulo="Nada pendente para você"
                        texto="Quando houver algo no seu nome, aparece aqui."
                      >
                        {pode(ator, "rondas.ver") && (
                          <Link
                            href="/rondas"
                            className={classesDoBotao({
                              variante: "secundario",
                              tamanho: "grande",
                            })}
                          >
                            Ver rondas
                          </Link>
                        )}
                      </EstadoVazio>
                    </SeNadaVence>
                  </Suspense>
                )}
            </>
          ) : (
            <>
              <Numeros
                d={d}
                vePrazos={veVencimentos && pode(ator, "equipamentos.ver")}
                veRondas={veRondas}
                mes={mes}
                unidadeId={unidadeId}
              />
              {blocos.length > 0 && (
                <div
                  className={cn(
                    GRADE_DE_BLOCOS,
                    // Bloco que sobra sozinho na última linha ocupa as duas
                    // colunas: não fica um vazio ao lado dele.
                    blocos.length % 2 === 1 &&
                      "@5xl/main:[&>*:last-child]:col-span-2",
                  )}
                >
                  {blocos}
                </div>
              )}
            </>
          )}
        </>
      )}
      <Suspense>
        <Atas paraAssinar={paraAssinar} />
      </Suspense>
      <Suspense>
        <Treinamentos vencendo={vencendo} unidadeId={unidadeValida} />
      </Suspense>
      {feitos.emUso && <OQueFalta ator={ator} feitos={feitos} />}
    </div>
  );

  return (
    <EntradaSuave>
      {faz && !semRonda && pode(ator, "rondas.inspecionar") ? (
        <CabecalhoDaPagina
          titulo="Início"
          secundario={<BotaoLerQr noCabecalho />}
        />
      ) : (
        cabecalho
      )}
      <div className="mt-secao">
        {/* As abas aparecem para quem tem Alertas no menu hoje: quem cuida e
            tem alertas (itens-do-menu.ts). */}
        {veVencimentos && cuida ? (
          <AbasDoInicio valor="hoje" abas={abas(d.pedeAtencao?.total)}>
            {conteudo}
          </AbasDoInicio>
        ) : (
          conteudo
        )}
      </div>
    </EntradaSuave>
  );
}

async function Atas({ paraAssinar }: { paraAssinar: Promise<ParaAssinar> }) {
  return <AtasParaAssinar atas={await paraAssinar} />;
}

async function Treinamentos({
  vencendo,
  unidadeId,
}: {
  vencendo: Promise<Vencendo>;
  unidadeId?: string;
}) {
  return (
    <TreinamentosVencendo vencendo={await vencendo} unidadeId={unidadeId} />
  );
}

/**
 * O verde fala de vencido: certificado só "a vencer" não o esconde. Sem a
 * leitura, também não se afirma.
 */
async function SeNadaDeTreinamentoVenceu({
  vencendo,
  children,
}: {
  vencendo: Promise<Vencendo>;
  children: ReactNode;
}) {
  const v = await vencendo;
  return v !== "falhou" && !v.some((c) => c.situacao === "vencido")
    ? children
    : null;
}

async function Avisos({ porLer }: { porLer: Promise<PorLer> }) {
  return <AvisosPorLer porLer={await porLer} />;
}

/**
 * Com certificado vencendo, ata para assinar ou aviso importante por ler, não
 * se diz que não há nada pendente. Sem uma das leituras, também não.
 */
async function SeNadaVence({
  vencendo,
  paraAssinar,
  porLer,
  children,
}: {
  vencendo: Promise<Vencendo>;
  paraAssinar: Promise<ParaAssinar>;
  porLer: Promise<PorLer>;
  children: ReactNode;
}) {
  const [v, atas, a] = await Promise.all([vencendo, paraAssinar, porLer]);
  return v.length === 0 &&
    atas !== "falhou" &&
    atas.total === 0 &&
    a !== "falhou" &&
    a.importantes === 0
    ? children
    : null;
}

/** A espera guarda o lugar do cartão do alto, para a página não pular. */
function Esperando() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando />
      <div className="mt-secao flex flex-col gap-secao">
        <div className="h-48 rounded-cartao border border-linha bg-fundo-recuo md:h-32" />
        <div className="h-64 rounded-cartao border border-linha bg-fundo-recuo" />
      </div>
    </div>
  );
}

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina({ searchParams }: PageProps<"/painel">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
