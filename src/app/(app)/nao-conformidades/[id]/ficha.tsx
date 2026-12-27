"use client";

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
import {
  concluirNaoConformidade,
  definirResponsavel,
  mudarGravidade,
  mudarPrazo,
  reabrirNaoConformidade,
  registrarAndamento,
} from "@/modulos/rondas/acoes";
import type { fichaDaNaoConformidade } from "@/modulos/rondas/consulta";
import {
  type Conclusao,
  GRAVIDADES,
  type Gravidade,
  prazoSugerido,
  type SituacaoDaNc,
} from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import {
  type AcaoDoCabecalho,
  AcoesNoPe,
  CabecalhoDaPagina,
} from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { ImagemDaFoto } from "@/ui/foto";
import { MarcaDesenhada } from "@/ui/marca-desenhada";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../../equipamentos/textos";
import { urlDaFoto } from "../../rondas/use-fotos";
import {
  EtiquetaDaGravidade,
  GRAVIDADE_NA_TELA,
  SITUACAO_NA_TELA,
} from "../textos";
import { Janela } from "./janelas";

type Dados = NonNullable<Awaited<ReturnType<typeof fichaDaNaoConformidade>>>;

type Qual =
  | "responsavel"
  | "contar"
  | "gravidade"
  | "prazo"
  | "concluir"
  | "reabrir";

const quando = (data: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(data);

const fotosDe = (dados: unknown): string[] => {
  const ids = (dados as { fotoIds?: unknown } | null)?.fotoIds;
  return Array.isArray(ids) ? (ids as string[]) : [];
};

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

export function Ficha({ ficha, hoje }: { ficha: Dados; hoje: string }) {
  const router = useRouter();
  const recado = useRecado();
  const [janela, setJanela] = useState<Qual>();
  const [origem, setOrigem] = useState<HTMLElement | null>(null);

  const { equipamento } = ficha;
  const situacao = ficha.situacao as SituacaoDaNc;
  const gravidade = ficha.gravidade as Gravidade;
  const concluida = situacao === "concluida";
  const vencidaHa =
    !concluida && ficha.prazo ? -diasEntre(hoje, ficha.prazo) : 0;

  const abertura = ficha.andamentos.find((a) => a.acao === "aberta");
  const antes = fotosDe(abertura?.dados);
  const fim = ficha.andamentos.findLast((a) => a.acao === "concluida");
  const depois = concluida ? fotosDe(fim?.dados) : [];
  const doProblema = antes.length > 0 ? antes : ficha.fotos.map((f) => f.id);

  const abrir = (qual: Qual, botao: HTMLElement | null = null) => {
    setOrigem(botao);
    setJanela(qual);
  };
  const [acabouDeConcluir, setAcabouDeConcluir] = useState(false);
  const fechar = () => setJanela(undefined);
  // O botão "Concluir" some: o foco vai para a conclusão.
  const conclusao = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // O bloco só existe quando a ficha volta já concluída.
    if (!acabouDeConcluir || !concluida) return;
    const espera = setTimeout(() => conclusao.current?.focus(), 100);
    return () => clearTimeout(espera);
  }, [acabouDeConcluir, concluida]);
  const deuCerto = (texto: string) => () => {
    fechar();
    recado(texto);
  };

  // Um botão vermelho por vez.
  const principal = concluida
    ? null
    : ficha.podeTratar
      ? ficha.responsavelId
        ? { qual: "concluir" as const, rotulo: "Concluir" }
        : { qual: "responsavel" as const, rotulo: "Definir responsável" }
      : ficha.podeContar
        ? { qual: "contar" as const, rotulo: "Contar o que foi feito" }
        : null;

  const item = (rotulo: string, icone: LucideIcon, qual: Qual) => ({
    rotulo,
    icone,
    fazer: (botao: HTMLElement | null) => abrir(qual, botao),
  });
  const acoes = [
    ...(!concluida && ficha.podeTratar
      ? [
          ...(ficha.responsavelId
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
      fazer: () =>
        // O equipamento abre em janela, por cima da lista (T-135).
        router.push(enderecoDaLista({ item: equipamento.id })),
    },
  ];

  const galeria = (ids: string[], descricao: string) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3">
      {ids.map((id) => (
        <ImagemDaFoto key={id} url={urlDaFoto(id)} descricao={descricao} />
      ))}
    </div>
  );
  const janelaDe = {
    equipamentoId: equipamento.id,
    aoFechar: fechar,
    devolverFocoA: origem,
    descricaoDaFoto: `Foto de ${equipamento.codigo}: ${ficha.titulo.toLowerCase()}`,
  };

  const pe: AcaoDoCabecalho | false = !!principal && {
    rotulo: principal.rotulo,
    icone:
      principal.qual === "concluir" ? (
        <CircleCheck aria-hidden="true" />
      ) : principal.qual === "responsavel" ? (
        <UserRound aria-hidden="true" />
      ) : (
        <NotebookPen aria-hidden="true" />
      ),
    fazer: (foco) => abrir(principal.qual, foco),
  };

  return (
    <>
      <CabecalhoDaPagina
        titulo={`Nº ${ficha.numero}`}
        caminho={[{ href: "/nao-conformidades", rotulo: "Não-conformidades" }]}
        nomeDoMenu={`Mais ações da não-conformidade ${ficha.numero}`}
        mais={acoes.map(({ icone: Icone, ...a }) => ({
          ...a,
          icone: <Icone aria-hidden="true" />,
        }))}
        primario={pe}
        secundario={
          concluida &&
          ficha.podeReabrir && {
            rotulo: "Reabrir",
            icone: <RotateCcw aria-hidden="true" />,
            fazer: (foco) => abrir("reabrir", foco),
          }
        }
      />
      <h2 className="mt-6 text-subtitulo wrap-anywhere">{ficha.titulo}</h2>
      <p className="text-corpo text-texto-suave wrap-anywhere">
        {equipamento.codigo}
        {abertura ? ` · Aberta em ${quando(abertura.em).slice(0, 10)}` : ""}
      </p>

      <div className="mt-secao grid grid-cols-1 gap-secao md:max-w-[48rem]">
        {equipamento.retirado && (
          <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
            Este equipamento foi retirado de uso.
          </p>
        )}
        {acabouDeConcluir && concluida && (
          <div
            ref={conclusao}
            tabIndex={-1}
            className="grid justify-items-center gap-3 rounded-cartao border border-linha bg-painel p-cartao text-center shadow-cartao"
          >
            <MarcaDesenhada />
            <p className="text-subtitulo">Não-conformidade concluída</p>
          </div>
        )}
        <section aria-labelledby="problema" className="grid grid-cols-1 gap-3">
          <h2 id="problema" className="text-subtitulo">
            O problema
          </h2>
          <div>
            <EtiquetaDaGravidade gravidade={gravidade} />
          </div>
          <dl className="grid grid-cols-1 gap-3 wrap-anywhere md:grid-cols-2">
            {[
              ["Situação", SITUACAO_NA_TELA[situacao]],
              [
                "Responsável",
                ficha.responsavel ??
                  (ficha.responsavelId ? "Definido" : "Sem responsável"),
              ],
              [
                "Resolver até",
                ficha.prazo ? dataPorExtenso(ficha.prazo) : "Sem prazo",
              ],
              [
                "Onde fica",
                equipamento.endereco
                  ? [
                      equipamento.endereco.edificacao,
                      ...equipamento.endereco.caminho,
                    ].join(" › ")
                  : "",
              ],
              [
                "De onde veio",
                ficha.rondaId ? "De uma ronda" : "Aberta fora de ronda",
              ],
              ["Observação", ficha.observacao ?? ""],
            ]
              .filter(([, v]) => v)
              .map(([nome, valor]) => (
                <div key={nome}>
                  <dt className="text-corpo text-texto-suave">{nome}</dt>
                  <dd className="text-corpo font-medium">{valor}</dd>
                </div>
              ))}
          </dl>
          {vencidaHa > 0 && (
            <p className="text-corpo font-semibold text-critico">
              Venceu há {vencidaHa} {vencidaHa === 1 ? "dia" : "dias"}
            </p>
          )}
          {depois.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid grid-cols-1 content-start gap-2">
                <p className="text-corpo font-semibold">Antes</p>
                {galeria(doProblema, `Antes: ${ficha.titulo}`)}
              </div>
              <div className="grid grid-cols-1 content-start gap-2">
                <p className="text-corpo font-semibold">Depois</p>
                {galeria(depois, `Depois: ${ficha.titulo}`)}
              </div>
            </div>
          ) : (
            galeria(doProblema, janelaDe.descricaoDaFoto)
          )}
        </section>

        <section aria-labelledby="andamento" className="grid grid-cols-1 gap-3">
          <h2 id="andamento" className="text-subtitulo">
            Andamento
          </h2>
          <ol className="border-t border-linha">
            {[...ficha.andamentos].reverse().map((a) => (
              <li
                key={a.id}
                className="grid grid-cols-1 gap-2 border-b border-linha py-3 wrap-anywhere"
              >
                <p className="text-corpo font-semibold">
                  {FRASES[a.acao] ?? a.acao}
                </p>
                <p className="text-corpo text-texto-suave">
                  {quando(a.em)}
                  {a.autor ? ` · ${a.autor}` : ""}
                </p>
                {a.texto && <p className="text-corpo">{a.texto}</p>}
                {a.acao !== "aberta" &&
                  fotosDe(a.dados).length > 0 &&
                  galeria(fotosDe(a.dados), `Foto: ${ficha.titulo}`)}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {janela === "responsavel" && (
        <Responsavel ficha={ficha} hoje={hoje} base={janelaDe} fim={deuCerto} />
      )}
      {janela === "contar" && (
        <Contar ficha={ficha} base={janelaDe} fim={deuCerto} />
      )}
      {janela === "gravidade" && (
        <Gravidades ficha={ficha} base={janelaDe} fim={deuCerto} />
      )}
      {janela === "prazo" && (
        <Prazo ficha={ficha} hoje={hoje} base={janelaDe} fim={deuCerto} />
      )}
      {janela === "concluir" && (
        <Concluir
          ficha={ficha}
          base={janelaDe}
          fim={(texto) => () => {
            setAcabouDeConcluir(true);
            deuCerto(texto)();
          }}
        />
      )}
      {janela === "reabrir" && (
        <Reabrir ficha={ficha} hoje={hoje} base={janelaDe} fim={deuCerto} />
      )}
      <AcoesNoPe acoes={[pe]} />
    </>
  );
}

type DaJanela = {
  ficha: Dados;
  /** O que toda janela leva para a `Janela`. */
  base: {
    equipamentoId: string;
    aoFechar: () => void;
    devolverFocoA: HTMLElement | null;
    descricaoDaFoto: string;
  };
  /** Fecha e dá o recado. */
  fim: (recado: string) => () => void;
};

function Responsavel({ ficha, hoje, base, fim }: DaJanela & { hoje: string }) {
  const [quem, setQuem] = useState(ficha.responsavelId ?? "");
  const [prazo, setPrazo] = useState(
    ficha.prazo && ficha.prazo >= hoje
      ? ficha.prazo
      : prazoSugerido(ficha.gravidade as Gravidade, hoje),
  );
  const [texto, setTexto] = useState("");
  const nome = ficha.responsaveis.find((r) => r.id === quem)?.nome;
  return (
    <Janela
      {...base}
      titulo="Definir responsável"
      botao="Definir responsável"
      enviar={async () =>
        quem
          ? definirResponsavel({
              id: ficha.id,
              versao: ficha.versao,
              responsavelId: quem,
              prazo,
              recado: texto,
            })
          : { erro: "Escolha quem resolve." }
      }
      aoDarCerto={fim(
        `${nome ?? "A pessoa"} ficou responsável até ${dataPorExtenso(prazo)}.`,
      )}
    >
      {(campos) => (
        <>
          <Selecao
            rotulo="Pessoa"
            value={quem}
            onChange={(e) => setQuem(e.target.value)}
          >
            <option value="">Escolha</option>
            {[...ficha.responsaveis]
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
          </Selecao>
          <Campo
            rotulo="Resolver até"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
          <AreaDeTexto
            rotulo="Recado para a pessoa (opcional)"
            rows={3}
            maxLength={500}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </>
      )}
    </Janela>
  );
}

function Contar({ ficha, base, fim }: DaJanela) {
  const [texto, setTexto] = useState("");
  return (
    <Janela
      {...base}
      fotos
      titulo="Contar o que foi feito"
      texto="Isto não conclui a não-conformidade."
      botao="Registrar andamento"
      enviar={(fotoIds) =>
        registrarAndamento({
          id: ficha.id,
          versao: ficha.versao,
          texto,
          fotoIds,
        })
      }
      aoDarCerto={fim("Andamento registrado.")}
    >
      {() => (
        <AreaDeTexto
          rotulo="Conte o que você fez"
          rows={3}
          maxLength={500}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      )}
    </Janela>
  );
}

function Porque({
  valor,
  aoMudar,
  rotulo = "Por quê?",
}: {
  valor: string;
  aoMudar: (v: string) => void;
  rotulo?: string;
}) {
  return (
    <AreaDeTexto
      rotulo={rotulo}
      rows={3}
      maxLength={500}
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
    />
  );
}

function Gravidades({ ficha, base, fim }: DaJanela) {
  const [gravidade, setGravidade] = useState(ficha.gravidade as Gravidade);
  const [porque, setPorque] = useState("");
  return (
    <Janela
      {...base}
      titulo="Mudar gravidade"
      texto="O prazo não muda sozinho."
      botao="Mudar gravidade"
      enviar={() =>
        mudarGravidade({
          id: ficha.id,
          versao: ficha.versao,
          gravidade,
          porque,
        })
      }
      aoDarCerto={fim("Gravidade mudada.")}
    >
      {() => (
        <>
          <Selecao
            rotulo="Gravidade"
            value={gravidade}
            onChange={(e) => setGravidade(e.target.value as Gravidade)}
          >
            {GRAVIDADES.map((g) => (
              <option key={g} value={g}>
                {GRAVIDADE_NA_TELA[g]}
              </option>
            ))}
          </Selecao>
          <Porque valor={porque} aoMudar={setPorque} />
        </>
      )}
    </Janela>
  );
}

function Prazo({ ficha, hoje, base, fim }: DaJanela & { hoje: string }) {
  const [prazo, setPrazo] = useState(ficha.prazo ?? hoje);
  const [porque, setPorque] = useState("");
  return (
    <Janela
      {...base}
      titulo="Mudar prazo"
      botao="Mudar prazo"
      enviar={() =>
        mudarPrazo({ id: ficha.id, versao: ficha.versao, prazo, porque })
      }
      aoDarCerto={fim("Prazo mudado.")}
    >
      {(campos) => (
        <>
          <Campo
            rotulo="Resolver até"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
          <Porque valor={porque} aoMudar={setPorque} />
        </>
      )}
    </Janela>
  );
}

function Concluir({ ficha, base, fim }: DaJanela) {
  const [conclusao, setConclusao] = useState<Conclusao>("resolvido");
  const [texto, setTexto] = useState("");
  const resolvido = conclusao === "resolvido";
  return (
    <Janela
      {...base}
      fotos={resolvido}
      descricaoDaFoto={`Depois: ${ficha.titulo}`}
      titulo="Concluir a não-conformidade"
      botao="Concluir"
      enviar={(fotoIds) =>
        concluirNaoConformidade({
          id: ficha.id,
          versao: ficha.versao,
          conclusao,
          texto,
          fotoIds: resolvido ? fotoIds : undefined,
        })
      }
      aoDarCerto={fim(`Não-conformidade nº ${ficha.numero} concluída.`)}
    >
      {() => (
        <>
          <Selecao
            rotulo="Como terminou?"
            value={conclusao}
            onChange={(e) => setConclusao(e.target.value as Conclusao)}
          >
            <option value="resolvido">Resolvido</option>
            <option value="engano">Aberta por engano</option>
          </Selecao>
          <Porque
            valor={texto}
            aoMudar={setTexto}
            rotulo={resolvido ? "O que foi feito?" : "Por que foi engano?"}
          />
          {resolvido && (
            <p className="text-corpo">Tire uma foto de como ficou.</p>
          )}
        </>
      )}
    </Janela>
  );
}

function Reabrir({ ficha, hoje, base, fim }: DaJanela & { hoje: string }) {
  const [porque, setPorque] = useState("");
  const [prazo, setPrazo] = useState(
    prazoSugerido(ficha.gravidade as Gravidade, hoje),
  );
  return (
    <Janela
      {...base}
      titulo="Reabrir a não-conformidade"
      botao="Reabrir"
      enviar={() =>
        reabrirNaoConformidade({
          id: ficha.id,
          versao: ficha.versao,
          porque,
          prazo,
        })
      }
      aoDarCerto={fim("Não-conformidade reaberta.")}
    >
      {(campos) => (
        <>
          <Porque
            valor={porque}
            aoMudar={setPorque}
            rotulo="Por que reabrir?"
          />
          <Campo
            rotulo="Novo prazo"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
        </>
      )}
    </Janela>
  );
}
