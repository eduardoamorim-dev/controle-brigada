"use client";

// Imprimir etiquetas (qr-code.md, seção 4). O navegador não conta ao sistema se
// imprimiu, por isso a pergunta depois da janela.

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { marcarImpressas } from "@/modulos/etiquetas/acoes";
import type { Etiqueta } from "@/modulos/etiquetas/impressao";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Bloco, TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Caixa } from "@/ui/caixa";
import {
  classesDoBotao,
  NO_CABECALHO,
  PRINCIPAL_NO_CABECALHO,
} from "@/ui/classes-botao";
import { Selecao } from "@/ui/selecao";
import { useUmPorVez } from "@/ui/um-por-vez";
import { useEstreito } from "@/ui/use-estreito";
import { semCair } from "../../../(acesso)/sem-rede";
import {
  Folhas,
  folhasPara,
  type NomeDoPapel,
  PAPEIS,
  porFolha,
  Rotulo,
} from "./folha";
import { COOKIE_DO_PAPEL } from "./papel-guardado";

const PAPEL_GUARDADO = "brigada:papel";
// O mesmo papel vai também num cookie (`COOKIE_DO_PAPEL`): o servidor não lê
// o que está guardado no aparelho, e sem isto a tela nascia com o papel comum
// e trocava depois de carregar (o seletor, as medidas, "Começar na etiqueta"
// e a prévia).
const ePapel = (v: string | null | undefined): v is NomeDoPapel =>
  !!v && Object.hasOwn(PAPEIS, v);
function guardarPapel(papel: NomeDoPapel) {
  try {
    localStorage.setItem(PAPEL_GUARDADO, papel);
  } catch {}
  // biome-ignore lint/suspicious/noDocumentCookie: a Cookie Store API não existe em todo navegador que atendemos.
  document.cookie = `${COOKIE_DO_PAPEL}=${papel}; path=/; max-age=31536000; SameSite=Lax`;
}

export function CabecalhoDasEtiquetas({
  primario,
  secundario,
}: {
  primario?: ReactNode;
  secundario?: ReactNode;
}) {
  return (
    <CabecalhoDaPagina
      titulo="Imprimir etiquetas"
      caminho={[{ href: "/equipamentos", rotulo: "Equipamentos" }]}
      primario={primario}
      secundario={secundario}
    />
  );
}

/** A linha de título e, abaixo dela, a tela. */
function Moldura({
  primario,
  secundario,
  children,
}: {
  primario?: ReactNode;
  secundario?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <CabecalhoDasEtiquetas primario={primario} secundario={secundario} />
      <div className="@container/etiquetas mt-4 flex flex-col gap-4 md:gap-6">
        {children}
      </div>
    </>
  );
}
const PX_POR_MM = 96 / 25.4;
/** A borda da prévia, dos dois lados, com folga para o arredondamento. */
const BORDA = 4;

/** O miolo de um bloco: o recuo do cartão e 16 entre os campos. */
const MIOLO = "grid grid-cols-1 gap-4 p-4";
const AVISO = "rounded-controle bg-atencao-suave px-3 py-3 text-atencao";

const etiquetas = (n: number) => `${n} ${n === 1 ? "etiqueta" : "etiquetas"}`;

export function TelaDeImpressao({
  itens,
  total,
  passouDoTeto,
  retirados,
  impressao,
  empresa,
  filtros,
  papelGuardado,
}: {
  /** O papel que o aparelho lembra, lido do cookie pelo servidor. */
  papelGuardado?: string;
  /**
   * O que escolhe as etiquetas: os filtros do endereço ou, vindo da lista,
   * "N escolhidos". Mora no bloco "O que imprimir", junto da contagem.
   */
  filtros?: ReactNode;
  itens: Etiqueta[];
  total: number;
  passouDoTeto: boolean;
  retirados: string[];
  impressao: "liberada" | "teste" | "bloqueada";
  empresa: string;
}) {
  const [papel, setPapel] = useState<NomeDoPapel>(
    ePapel(papelGuardado) ? papelGuardado : "comum",
  );
  const [inicio, setInicio] = useState(1);
  const [comEmpresa, setComEmpresa] = useState(false);
  const [fora, setFora] = useState(() => new Set<string>());
  const [verLista, setVerLista] = useState(false);
  // Cada vez que sobe, a folha é montada e a janela de impressão abre.
  const [vez, setVez] = useState(0);
  const [fase, setFase] = useState<"escolher" | "perguntar" | "colar">(
    "escolher",
  );
  const [colar, setColar] = useState({
    retirados: [] as string[],
    codigoMudou: [] as string[],
  });
  const [erro, setErro] = useState<{ texto: string; vez: number }>();
  const [gravando, setGravando] = useState(false);
  const umPorVez = useUmPorVez();
  const estreito = useEstreito();
  const [largura, setLargura] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  /** Voltou de "Não imprimi": o foco vai para o botão de imprimir. */
  const voltou = useRef(false);

  const escolhido = PAPEIS[papel];
  const vao = porFolha(escolhido);
  const vao1 = Math.min(inicio, vao);
  const saem = itens.filter((i) => !fora.has(i.id));
  const folhas = folhasPara(saem.length, escolhido, vao1);
  const escala = largura
    ? Math.min(1, largura / (escolhido.largura * PX_POR_MM + BORDA))
    : 1;
  const nome = comEmpresa ? empresa : undefined;
  const teste = impressao === "teste";

  // O aparelho lembra o papel. Quem o escolheu antes de existir o cookie só o
  // tem guardado no aparelho: vale ele, e o cookie passa a existir para a
  // tela nascer certa da próxima vez.
  useEffect(() => {
    try {
      const guardado = localStorage.getItem(PAPEL_GUARDADO);
      if (ePapel(guardado)) {
        setPapel(guardado);
        guardarPapel(guardado);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const e = caixa.current;
    if (!e) return;
    const medir = new ResizeObserver(([m]) => setLargura(m.contentRect.width));
    medir.observe(e);
    return () => medir.disconnect();
  }, []);

  useEffect(() => {
    if (vez === 0) return;
    let vale = true;
    (async () => {
      // Antes das imagens carregarem, a folha sairia sem o QR.
      await Promise.all(
        [
          ...document.querySelectorAll<HTMLImageElement>(
            ".folha-de-etiquetas img",
          ),
        ].map((i) => i.decode().catch(() => {})),
      );
      if (!vale) return;
      window.print();
      setFase("perguntar");
    })();
    return () => {
      vale = false;
    };
  }, [vez]);

  useEffect(() => {
    if (fase !== "escolher") titulo.current?.focus();
    else if (voltou.current) {
      // O botão em que a pessoa estava saiu da tela; sem isto o foco cairia
      // no começo da página.
      voltou.current = false;
      document.querySelector<HTMLElement>("[data-imprimir]")?.focus();
    }
  }, [fase]);

  const sim = umPorVez(async () => {
    setGravando(true);
    setErro(undefined);
    const r = await semCair(() =>
      marcarImpressas(saem.map((i) => ({ id: i.id, codigo: i.codigo }))),
    );
    setGravando(false);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setErro((e) => ({ texto, vez: (e?.vez ?? 0) + 1 }));
      return;
    }
    setColar({
      retirados: r.retirados ?? [],
      codigoMudou: r.codigoMudou ?? [],
    });
    setVez(0);
    setFase("colar");
  });

  const avisoDeRetirados = (codigos: string[]) =>
    codigos.length > 0 && (
      <p className={AVISO}>
        {codigos.length === 1
          ? `${codigos[0]} foi retirado de uso e saiu da impressão.`
          : `${codigos.join(", ")} foram retirados de uso e saíram da impressão.`}
      </p>
    );
  const marcar = (id: string, marcada: boolean) =>
    setFora((f) => {
      const novo = new Set(f);
      if (marcada) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  if (fase === "colar") {
    return (
      <Moldura>
        <section className="flex flex-col gap-4 rounded-cartao border border-borda bg-tela p-4">
          <CircleCheck className="size-8 text-ok" aria-hidden="true" />
          <h2 ref={titulo} tabIndex={-1} className="text-secao">
            Agora, cole cada uma no equipamento certo
          </h2>
          {avisoDeRetirados(colar.retirados)}
          {colar.codigoMudou.length > 0 && (
            <div className={`grid justify-items-start gap-3 ${AVISO}`}>
              <p>
                O código mudou durante a impressão. Imprima de novo, e não cole
                a etiqueta antiga: {colar.codigoMudou.join(", ")}.
              </p>
              <Botao
                variante="secundario"
                onClick={() => window.location.reload()}
              >
                Imprimir de novo
              </Botao>
            </div>
          )}
          <ul className="grid grid-cols-1 gap-1">
            <li>Confira o código e o que está escrito embaixo dele.</li>
            <li>Cole em lugar limpo, seco e fácil de ver.</li>
            <li>
              Não cubra o ponteiro, o lacre, o selo nem as instruções do
              extintor.
            </li>
            <li>Depois de colar, leia com o celular para conferir.</li>
          </ul>
          <Link
            href="/equipamentos"
            className={classesDoBotao({
              className: "w-full md:w-auto md:self-start",
            })}
          >
            Voltar a Equipamentos
          </Link>
        </section>
      </Moldura>
    );
  }

  const imprimir = fase === "escolher" && impressao !== "bloqueada";
  return (
    <Moldura
      primario={
        imprimir && (
          <Botao
            data-imprimir
            className={PRINCIPAL_NO_CABECALHO}
            disabled={saem.length === 0}
            onClick={() => setVez((v) => v + 1)}
          >
            Imprimir {etiquetas(saem.length)}
          </Botao>
        )
      }
      secundario={
        // No celular o ← da barra de cima faz o mesmo.
        imprimir && (
          <Link
            href="/equipamentos"
            className={classesDoBotao({
              variante: "secundario",
              className: `${NO_CABECALHO} max-md:hidden`,
            })}
          >
            Cancelar
          </Link>
        )
      }
    >
      {fase === "perguntar" && impressao !== "bloqueada" && (
        <div className="grid grid-cols-1 gap-3">
          <h2 ref={titulo} tabIndex={-1} className="text-secao">
            As etiquetas saíram certas?
          </h2>
          <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
          {/* Junto da pergunta: é um passo da tela, responde-se aqui. */}
          <BarraDeAcoes largura="w-full">
            <Botao
              variante="secundario"
              disabled={gravando}
              onClick={() => {
                setVez(0);
                setErro(undefined);
                voltou.current = true;
                setFase("escolher");
              }}
            >
              Não imprimi
            </Botao>
            <Botao
              variante="secundario"
              disabled={gravando}
              onClick={() => setVez((v) => v + 1)}
            >
              Imprimir de novo
            </Botao>
            <Botao carregando={gravando} onClick={sim}>
              Sim, saíram
            </Botao>
          </BarraDeAcoes>
        </div>
      )}

      {/* Dois blocos iguais lado a lado; um sobre o outro quando a área de
          conteúdo é estreita (o recipiente é o da página, não a tela). */}
      <div className="grid grid-cols-1 items-start gap-4 @2xl/etiquetas:grid-cols-2 @2xl/etiquetas:gap-6">
        <Bloco titulo="O que imprimir">
          <div className={MIOLO}>
            {filtros}
            {avisoDeRetirados(retirados)}
            <output className="block text-subtitulo">
              {etiquetas(saem.length)}, em {folhas}{" "}
              {folhas === 1 ? "folha" : "folhas"}.
            </output>
            {passouDoTeto && (
              <p>
                São {total} etiquetas. Imprima em partes: escolha uma
                edificação.
              </p>
            )}
            <Botao
              variante="secundario"
              aria-expanded={verLista}
              onClick={() => setVerLista((v) => !v)}
              className="justify-self-stretch md:justify-self-start"
            >
              {verLista ? "Esconder a lista" : "Ver a lista"}
            </Botao>
            {verLista &&
              (estreito ? (
                <ul className="grid grid-cols-1">
                  {itens.map((i) => (
                    <li key={i.id}>
                      <Caixa
                        rotulo={`${i.codigo} · ${i.descricao}`}
                        marcada={!fora.has(i.id)}
                        aoMudar={(marcada) => marcar(i.id, marcada)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overflow-hidden rounded-cartao border border-borda">
                  <table className={TABELA}>
                    <thead>
                      <tr>
                        <th scope="col" className={`${TH} w-12`}>
                          <span className="sr-only">Imprimir</span>
                        </th>
                        <th scope="col" className={`${TH} w-40`}>
                          Código
                        </th>
                        <th scope="col" className={TH}>
                          Descrição
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {itens.map((i) => (
                        <tr key={i.id} className={TR}>
                          <td className={TD}>
                            {/* A margem negativa devolve à caixa a largura
                                toda da coluna, que o recuo da célula toma. */}
                            <label className="-mx-4 flex h-full cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                className="size-4 accent-tinta"
                                aria-label={`Imprimir ${i.codigo}`}
                                checked={!fora.has(i.id)}
                                onChange={(e) => marcar(i.id, e.target.checked)}
                              />
                            </label>
                          </td>
                          <td className={`${TD} truncate font-medium`}>
                            {i.codigo}
                          </td>
                          <td className={`${TD} truncate`}>{i.descricao}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </div>
        </Bloco>

        <Bloco titulo="Como imprimir">
          <div className={MIOLO}>
            <div>
              <Selecao
                rotulo="Papel"
                value={papel}
                onChange={(e) => {
                  const novo = e.target.value as NomeDoPapel;
                  setPapel(novo);
                  setInicio(1);
                  guardarPapel(novo);
                }}
              >
                {Object.entries(PAPEIS).map(([valor, p]) => (
                  <option key={valor} value={valor}>
                    {p.nome}
                  </option>
                ))}
              </Selecao>
              <p className="mt-2 text-apoio">{escolhido.medidas}</p>
            </div>
            {escolhido.adesiva && (
              <div>
                <Selecao
                  rotulo="Começar na etiqueta"
                  value={vao1}
                  onChange={(e) => setInicio(Number(e.target.value))}
                >
                  {Array.from({ length: vao }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Selecao>
                <p className="mt-2 text-apoio">
                  Para aproveitar uma folha já começada.
                </p>
              </div>
            )}
            <Caixa
              rotulo="Escrever o nome da empresa"
              ajuda="Útil em prédio com mais de uma empresa."
              marcada={comEmpresa}
              aoMudar={setComEmpresa}
            />

            <section
              aria-labelledby="previa"
              className="grid grid-cols-1 gap-2"
            >
              <h3 id="previa" className="font-semibold">
                Prévia
              </h3>
              {/* `@container`: enquanto a largura não foi medida, quem
                  encolhe a prévia é o CSS, pela largura desta caixa. */}
              <div
                ref={caixa}
                className="@container w-full min-w-0 overflow-hidden"
              >
                {saem[0] ? (
                  // Sempre no claro: é papel.
                  <div
                    className="papel w-fit border border-borda"
                    // Medida, vale a conta de sempre. Antes disso (no HTML do
                    // servidor e até a página responder) a mesma conta em
                    // CSS: largura da caixa sobre a do papel, no máximo 1. A
                    // divisão de comprimentos sai por tan(atan2()). Sem isto
                    // a prévia nascia inteira e encolhia depois no celular,
                    // empurrando o que vem abaixo.
                    style={{
                      zoom: largura
                        ? escala
                        : `min(1, tan(atan2(100cqw, ${escolhido.largura}mm + ${BORDA}px)))`,
                    }}
                  >
                    <Rotulo
                      etiqueta={saem[0]}
                      papel={escolhido}
                      empresa={nome}
                      teste={teste}
                    />
                  </div>
                ) : (
                  <p className="text-apoio">Nenhuma etiqueta marcada.</p>
                )}
              </div>
            </section>

            <p>
              Na janela de impressão, escolha tamanho real (100%) e tire
              cabeçalho e rodapé. Imprima primeiro uma folha em papel comum e
              compare com a adesiva.
            </p>
            <p className="text-apoio md:hidden">
              A folha sai melhor pelo computador.
            </p>
          </div>
        </Bloco>
      </div>

      {impressao === "bloqueada" && (
        <p className={AVISO}>
          A impressão começa quando o endereço definitivo do sistema estiver no
          ar.
        </p>
      )}

      {vez > 0 &&
        createPortal(
          <div className="folha-de-etiquetas hidden">
            <Folhas
              // Remontada a cada impressão, para as imagens valerem.
              key={vez}
              etiquetas={saem}
              papel={escolhido}
              inicio={vao1}
              empresa={nome}
              teste={teste}
            />
          </div>,
          document.body,
        )}
    </Moldura>
  );
}
