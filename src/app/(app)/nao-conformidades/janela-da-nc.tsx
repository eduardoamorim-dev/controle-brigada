"use client";

// A não-conformidade numa janela de detalhe, por cima da lista. O conteúdo é
// o da ficha antiga, sem tirar nada: o problema à esquerda, o andamento à
// direita, e no pé o botão principal de hoje (um só), "Reabrir" e, no "⋯", o
// resto. As seis ações abrem cada uma no seu diálogo, por cima desta janela.

import {
  CalendarDays,
  CircleCheck,
  FireExtinguisher,
  Gauge,
  type LucideIcon,
  NotebookPen,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { diasEntre } from "@/modulos/equipamentos/regras";
import type { Gravidade, SituacaoDaNc } from "@/modulos/rondas/regras";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { ImagemDaFoto } from "@/ui/foto";
import { janelasAbertas } from "@/ui/janelas-abertas";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { MarcaDesenhada } from "@/ui/marca-desenhada";
import { useRecado } from "@/ui/recado";
import { dataPorExtenso } from "../equipamentos/textos";
import { urlDaFoto } from "../rondas/use-fotos";
import {
  Concluir,
  Contar,
  type DadosDaNc,
  Gravidades,
  Prazo,
  type QualAcao,
  Reabrir,
  Responsavel,
} from "./acoes-da-nc";
import { EtiquetaDaGravidade, SITUACAO_NA_TELA } from "./textos";

const NAO_ENCONTRADA =
  "Esta não-conformidade não existe mais ou você não tem acesso a ela.";

const quando = (data: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(data));

const FRASES: Record<string, string> = {
  aberta: "Aberta",
  visto_de_novo: "Vista de novo",
  responsavel: "Responsável definido",
  andamento: "Contou o que foi feito",
  gravidade: "Gravidade mudada",
  prazo: "Prazo mudado",
  concluida: "Concluída",
  reaberta: "Reaberta",
};

function Esperando() {
  return (
    <div aria-busy="true" className="grid animate-pulse grid-cols-1 gap-3">
      <span className="sr-only">Carregando a não-conformidade</span>
      <div className="h-5 w-40 rounded bg-borda" />
      <div className="h-24 rounded-cartao bg-recuado" />
      <div className="h-5 w-32 rounded bg-borda" />
      <div className="h-32 rounded-cartao bg-recuado" />
    </div>
  );
}

export function JanelaDaNc({
  ficha,
  sumiu,
  numero,
  aoFechar,
  devolverFocoA,
  hoje,
}: {
  /** O que o servidor leu; `null` enquanto a página não chega. */
  ficha: DadosDaNc | null;
  /** O servidor respondeu e ela não existe para esta pessoa. */
  sumiu: boolean;
  /** O número que a linha já mostra, para o título enquanto espera. */
  numero?: number;
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  hoje: string;
}) {
  if (!ficha) {
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura={sumiu ? "confirmacao" : "detalhe"}
        titulo={
          sumiu
            ? "Não-conformidade não encontrada"
            : numero
              ? `Nº ${numero}`
              : "Não-conformidade"
        }
        texto={sumiu ? NAO_ENCONTRADA : undefined}
        devolverFocoA={devolverFocoA}
        rodape={
          sumiu ? (
            <Botao variante="secundario" onClick={aoFechar}>
              Fechar
            </Botao>
          ) : undefined
        }
      >
        {!sumiu && <Esperando />}
      </Dialogo>
    );
  }
  return (
    <Aberta
      ficha={ficha}
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      hoje={hoje}
    />
  );
}

function Aberta({
  ficha,
  aoFechar,
  devolverFocoA,
  hoje,
}: {
  ficha: DadosDaNc;
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  hoje: string;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [acao, setAcao] = useState<QualAcao>();
  const [origem, setOrigem] = useState<HTMLElement | null>(null);

  const { equipamento } = ficha;
  const situacao = ficha.situacao as SituacaoDaNc;
  const gravidade = ficha.gravidade as Gravidade;
  const concluida = situacao === "concluida";
  const vencidaHa =
    !concluida && ficha.prazo ? -diasEntre(hoje, ficha.prazo) : 0;

  const abertura = ficha.andamentos.find((a) => a.acao === "aberta");
  const antes = abertura?.fotoIds ?? [];
  const fim = ficha.andamentos.findLast((a) => a.acao === "concluida");
  const depois = concluida ? (fim?.fotoIds ?? []) : [];
  const doProblema = antes.length > 0 ? antes : ficha.fotoIds;

  // O FOCO DEPOIS DE UM DIÁLOGO DE AÇÃO. O diálogo base não devolve o foco
  // quando ainda há outra janela aberta, e aqui sempre há: esta. O foco cai
  // na moldura desta janela, e daqui volta para o botão que abriu a ação (o
  // mesmo arranjo da janela do equipamento).
  const corpo = useRef<HTMLDivElement>(null);
  const quemAbriu = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout>;
    const tentar = (vezes: number) => {
      const volta = quemAbriu.current;
      const moldura = corpo.current?.closest("[data-janela]");
      if (!volta?.isConnected || !moldura) return;
      // A de dentro ainda está aberta: a saída dela chama de novo.
      if (janelasAbertas().length > 1) return;
      const ativo = document.activeElement;
      if (ativo === moldura || ativo === document.body) {
        quemAbriu.current = null;
        volta.focus();
      } else if (moldura.contains(ativo)) {
        quemAbriu.current = null;
      } else if (vezes > 0) {
        // A de dentro ainda prende o foco enquanto some (160 ms).
        espera = setTimeout(tentar, 80, vezes - 1);
      }
    };
    const olho = new MutationObserver(() => {
      clearTimeout(espera);
      espera = setTimeout(tentar, 0, 6);
    });
    olho.observe(document.body, { childList: true });
    return () => {
      clearTimeout(espera);
      olho.disconnect();
    };
  }, []);

  const abrir = (qual: QualAcao, botao: HTMLElement | null = null) => {
    quemAbriu.current = botao;
    setOrigem(botao);
    setAcao(qual);
  };
  const [acabouDeConcluir, setAcabouDeConcluir] = useState(false);
  const fechar = () => setAcao(undefined);
  // O botão "Concluir" some: o foco vai para a conclusão.
  const conclusao = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // O bloco só existe quando a ficha volta já concluída.
    if (!acabouDeConcluir || !concluida) return;
    const espera = setTimeout(() => conclusao.current?.focus(), 250);
    return () => clearTimeout(espera);
  }, [acabouDeConcluir, concluida]);
  const deuCerto = (texto: string) => () => {
    fechar();
    recado(texto);
  };

  // Um botão principal por vez, pela regra de sempre.
  const principal = concluida
    ? null
    : ficha.podeTratar
      ? ficha.temResponsavel
        ? {
            qual: "concluir" as const,
            rotulo: "Concluir",
            icone: CircleCheck,
          }
        : {
            qual: "responsavel" as const,
            rotulo: "Definir responsável",
            icone: UserRound,
          }
      : ficha.podeContar
        ? {
            qual: "contar" as const,
            rotulo: "Contar o que foi feito",
            icone: NotebookPen,
          }
        : null;

  const item = (rotulo: string, icone: LucideIcon, qual: QualAcao): Acao => ({
    rotulo,
    icone,
    fazer: (botao) => abrir(qual, botao),
  });
  const acoes: Acao[] = [
    ...(!concluida && ficha.podeTratar
      ? [
          ...(ficha.temResponsavel
            ? [item("Mudar responsável", UserRound, "responsavel")]
            : [item("Concluir", CircleCheck, "concluir")]),
          item("Contar o que foi feito", NotebookPen, "contar"),
          item("Mudar gravidade", Gauge, "gravidade"),
          item("Mudar prazo", CalendarDays, "prazo"),
        ]
      : []),
    {
      rotulo: "Abrir ficha do equipamento",
      icone: FireExtinguisher,
      // O equipamento abre em janela, por cima da lista de Equipamentos.
      fazer: () => router.push(enderecoDaLista({ item: equipamento.id })),
    },
  ];

  const galeria = (ids: string[], descricao: string) =>
    ids.length > 0 && (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-3">
        {ids.map((id) => (
          <ImagemDaFoto key={id} url={urlDaFoto(id)} descricao={descricao} />
        ))}
      </div>
    );
  const base = {
    equipamentoId: equipamento.id,
    aoFechar: fechar,
    devolverFocoA: origem,
    descricaoDaFoto: `Foto de ${equipamento.codigo}: ${ficha.titulo.toLowerCase()}`,
  };

  const pares: [string, string][] = [
    ["Situação", SITUACAO_NA_TELA[situacao]],
    [
      "Responsável",
      ficha.responsavel ??
        (ficha.temResponsavel ? "Definido" : "Sem responsável"),
    ],
    ["Resolver até", ficha.prazo ? dataPorExtenso(ficha.prazo) : "Sem prazo"],
    [
      "Onde fica",
      equipamento.endereco
        ? [
            equipamento.endereco.edificacao,
            ...equipamento.endereco.caminho,
          ].join(" › ")
        : "",
    ],
    ["De onde veio", ficha.deRonda ? "De uma ronda" : "Aberta fora de ronda"],
    ["Observação", ficha.observacao ?? ""],
  ];
  const Principal = principal?.icone;

  return (
    <>
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura="detalhe"
        titulo={`Nº ${ficha.numero}`}
        texto={ficha.titulo}
        menu={
          acoes.length > 0 ? (
            <MaisAcoes
              rotulo={`Mais ações da não-conformidade ${ficha.numero}`}
              acoes={acoes}
            />
          ) : undefined
        }
        devolverFocoA={devolverFocoA}
        rodape={
          principal || (concluida && ficha.podeReabrir) ? (
            <>
              {concluida && ficha.podeReabrir && (
                <Botao
                  variante="secundario"
                  onClick={(e) => abrir("reabrir", e.currentTarget)}
                >
                  <RotateCcw className="size-5 shrink-0" aria-hidden="true" />
                  Reabrir
                </Botao>
              )}
              {principal && Principal && (
                <Botao onClick={(e) => abrir(principal.qual, e.currentTarget)}>
                  <Principal className="size-5 shrink-0" aria-hidden="true" />
                  {principal.rotulo}
                </Botao>
              )}
            </>
          ) : undefined
        }
      >
        <div ref={corpo} data-nc={ficha.id} className="flex flex-col gap-4">
          {/* Fica a 8 do que vem embaixo, e não a 16 (`-mb-2`): é a legenda
              do título, logo acima. Em 1366x768 os 16 faziam o miolo rolar
              3 px com uma foto e um endereço de uma linha. */}
          <p className="-mb-2 text-apoio wrap-anywhere">
            {equipamento.codigo}
            {abertura ? ` · Aberta em ${quando(abertura.em).slice(0, 10)}` : ""}
          </p>
          {equipamento.retirado && (
            <p className="rounded-controle bg-atencao-suave px-3 py-3 text-atencao">
              Este equipamento foi retirado de uso.
            </p>
          )}
          {acabouDeConcluir && concluida && (
            <div
              ref={conclusao}
              tabIndex={-1}
              className="grid justify-items-center gap-3 rounded-cartao border border-borda p-4 text-center"
            >
              <MarcaDesenhada />
              <p className="font-semibold">Não-conformidade concluída</p>
            </div>
          )}
          {/* Duas colunas iguais na janela; uma só na folha do celular. */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <section
              aria-labelledby="nc-problema"
              className="flex min-w-0 flex-col gap-3"
            >
              <h3 id="nc-problema" className="font-semibold">
                O problema
              </h3>
              <div>
                <EtiquetaDaGravidade gravidade={gravidade} />
              </div>
              <dl className="grid grid-cols-1 gap-3 wrap-anywhere">
                {pares
                  .filter(([, v]) => v)
                  .map(([nome, valor]) => (
                    <div key={nome}>
                      <dt className="text-leitura text-apoio">{nome}</dt>
                      <dd className="font-medium">{valor}</dd>
                    </div>
                  ))}
              </dl>
              {vencidaHa > 0 && (
                <p className="font-semibold text-vencido">
                  Venceu há {vencidaHa} {vencidaHa === 1 ? "dia" : "dias"}
                </p>
              )}
              {depois.length > 0 ? (
                <>
                  <div className="flex flex-col gap-2">
                    <p className="font-semibold">Antes</p>
                    {galeria(doProblema, `Antes: ${ficha.titulo}`)}
                  </div>
                  <div className="flex flex-col gap-2">
                    <p className="font-semibold">Depois</p>
                    {galeria(depois, `Depois: ${ficha.titulo}`)}
                  </div>
                </>
              ) : (
                galeria(doProblema, base.descricaoDaFoto)
              )}
            </section>

            <section
              aria-labelledby="nc-andamento"
              className="flex min-w-0 flex-col gap-3"
            >
              <h3 id="nc-andamento" className="font-semibold">
                Andamento
              </h3>
              <ol className="border-t border-borda">
                {[...ficha.andamentos].reverse().map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-col gap-1 border-b border-borda py-3 wrap-anywhere"
                  >
                    <p className="font-medium">{FRASES[a.acao] ?? a.acao}</p>
                    <p className="text-leitura text-apoio">
                      {quando(a.em)}
                      {a.autor ? ` · ${a.autor}` : ""}
                    </p>
                    {a.texto && <p>{a.texto}</p>}
                    {a.acao !== "aberta" &&
                      galeria(a.fotoIds, `Foto: ${ficha.titulo}`)}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </Dialogo>

      {acao === "responsavel" && (
        <Responsavel ficha={ficha} hoje={hoje} base={base} fim={deuCerto} />
      )}
      {acao === "contar" && <Contar ficha={ficha} base={base} fim={deuCerto} />}
      {acao === "gravidade" && (
        <Gravidades ficha={ficha} base={base} fim={deuCerto} />
      )}
      {acao === "prazo" && (
        <Prazo ficha={ficha} hoje={hoje} base={base} fim={deuCerto} />
      )}
      {acao === "concluir" && (
        <Concluir
          ficha={ficha}
          base={base}
          fim={(texto) => () => {
            setAcabouDeConcluir(true);
            deuCerto(texto)();
          }}
        />
      )}
      {acao === "reabrir" && (
        <Reabrir ficha={ficha} hoje={hoje} base={base} fim={deuCerto} />
      )}
    </>
  );
}
