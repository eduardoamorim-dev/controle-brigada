"use client";

import {
  Archive,
  ClipboardCheck,
  Pencil,
  Printer,
  ScanSearch,
  TriangleAlert,
  Undo2,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { voltarAoUso } from "@/modulos/equipamentos/acoes";
import { DO_PRAZO, type Prazo } from "@/modulos/equipamentos/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { AvisoDeDemoraAqui, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { janelasAbertas } from "@/ui/janelas-abertas";
import { LinkIsolado } from "@/ui/link-isolado";
import { type Acao, MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { useEnvio, useRecusa } from "../use-envio";
import { Historico } from "./[tipo]/[id]/historico-na-tela";
import {
  DialogoDeAbrirNc,
  Inspecoes,
  NaoConformidadesAbertas,
} from "./[tipo]/[id]/inspecoes";
import { useAcoesDoItem } from "./acoes-do-item";
import { dadosDe } from "./dialogo";
import { DialogoDeData } from "./dialogos";
import { EtiquetaDePrazo } from "./etiqueta-de-prazo";
import {
  ENDERECO_DOS_ESCOLHIDOS,
  guardarEscolhidos,
} from "./etiquetas/escolhidos";
import type { FichaAberta } from "./ficha-aberta";
import { DialogoDeVolta } from "./mover";
import {
  dataPorExtenso,
  MOTIVOS,
  SITUACOES_NA_TELA,
  textoDoPrazo,
} from "./textos";
import { DA_TELA, descrever, enderecoDe, valorDoCampo } from "./tipos";

// O equipamento em janela, por cima da lista (T-135b). É a ficha que era
// página, inteira: prazos, dados, não-conformidades, inspeções, histórico e
// todas as ações. O que muda é o lugar dos botões: o principal e o segundo
// ficam no pé da janela, e o resto no "⋯" ao lado do código.
//
// Quem lê o equipamento é a página da lista, a partir do `item` do endereço
// (ver ficha-aberta.ts). Por isso a janela tem três estados: esperando (o
// clique abre na hora, com o código que a linha já tinha), aberta e "não
// encontrado" (o id não existe ou a pessoa não alcança o prédio dele).

const CARTAO = "rounded-cartao border border-borda";
const NAO_ENCONTRADO =
  "Este equipamento não existe mais ou você não tem acesso a ele.";

function Esperando() {
  return (
    <div aria-busy="true" className="grid animate-pulse grid-cols-1 gap-3">
      <span className="sr-only">Carregando o equipamento</span>
      <div className="h-5 w-40 rounded bg-borda" />
      <div className="h-24 rounded-cartao bg-recuado" />
      <div className="h-5 w-32 rounded bg-borda" />
      <div className="h-32 rounded-cartao bg-recuado" />
    </div>
  );
}

export function JanelaDoEquipamento({
  aberta,
  sumiu,
  codigo,
  aoFechar,
  devolverFocoA,
  hoje,
  empresaAnterior,
}: {
  /** O que o servidor leu; `null` enquanto a página não chega. */
  aberta: FichaAberta | null;
  /** O servidor respondeu e o equipamento não existe para esta pessoa. */
  sumiu: boolean;
  /** O código que a linha da lista já mostra, para o título enquanto espera. */
  codigo?: string;
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  hoje: string;
  empresaAnterior: string;
}) {
  if (!aberta) {
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura={sumiu ? "confirmacao" : "detalhe"}
        titulo={
          sumiu ? "Equipamento não encontrado" : (codigo ?? "Equipamento")
        }
        texto={sumiu ? NAO_ENCONTRADO : undefined}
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
      {...aberta}
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      hoje={hoje}
      empresaAnterior={empresaAnterior}
    />
  );
}

function Aberta({
  ficha,
  historico,
  rondas,
  inspecionarNa,
  veInspecoes,
  etiquetaLida,
  jaNoMes,
  podeEtiquetar,
  edificacoes,
  aoFechar,
  devolverFocoA,
  hoje,
  empresaAnterior,
}: FichaAberta & {
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  hoje: string;
  empresaAnterior: string;
}) {
  const router = useRouter();
  const recado = useRecado();
  const acoes = useAcoesDoItem({ hoje, empresaAnterior, edificacoes }, [ficha]);
  const [data, setData] = useState<{ prazo: Prazo; foco: HTMLElement }>();
  const [escolher, setEscolher] = useState<HTMLElement>();
  const voltar = useEnvio(voltarAoUso, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  const antesDeVoltar = useRecusa(voltar);
  // Uma ação pode tirar o botão que tinha o foco (retirar, voltar ao uso).
  useFocoSalvo(ficha);

  // O FOCO DEPOIS DE UMA JANELA DE DENTRO (corrigir data, serviço). O diálogo
  // base não devolve o foco quando ainda há outra janela aberta, e aqui sempre
  // há: esta. O foco cai então na moldura desta janela, e daqui ele volta
  // para o botão que tinha aberto a de dentro. Quem avisa é a saída da janela
  // de dentro da página (ela mora num portal, filho direto do <body>).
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
        // Alguém já devolveu o foco a um botão desta janela.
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

  const retirado = ficha.situacao === "retirado";
  const edita = ficha.podeEditar && !retirado;
  const temServico = edita && ficha.prazos.length > 0;
  const [abrindoNc, setAbrindoNc] = useState<{ foco: HTMLElement | null }>();

  // Vindo da etiqueta, inspecionar é o botão principal, e o serviço o segundo.
  const primeiroInspecionar = Boolean(etiquetaLida && inspecionarNa);
  const inspecionar = inspecionarNa
    ? {
        o: "inspecionar" as const,
        rotulo: "Inspecionar agora",
        icone: ScanSearch,
        href: `/rondas/${inspecionarNa}/inspecionar/${ficha.id}${
          etiquetaLida ? `?qr=${etiquetaLida}` : ""
        }`,
      }
    : null;
  const registrar =
    edita && temServico
      ? {
          o: "registrar" as const,
          rotulo: "Registrar serviço",
          icone: ClipboardCheck,
          fazer: (foco: HTMLElement | null) => {
            quemAbriu.current = foco;
            acoes.abrir("servico", ficha, foco);
          },
        }
      : null;
  const editar = edita
    ? {
        o: "editar" as const,
        rotulo: "Editar",
        icone: Pencil,
        href: `${enderecoDe(ficha.tipo)}/${ficha.id}/editar`,
      }
    : null;
  const [primario, secundario] = primeiroInspecionar
    ? [inspecionar, registrar]
    : registrar
      ? [registrar, inspecionar ?? editar]
      : [null, inspecionar ?? editar];

  // O "⋯": o que não virou botão. Nenhuma ação da ficha antiga ficou de fora.
  const resto: Acao[] = [
    ...(editar && secundario !== editar
      ? [
          {
            rotulo: editar.rotulo,
            icone: editar.icone,
            fazer: () => router.push(editar.href),
          },
        ]
      : []),
    ...acoes.acoesDe(ficha, { semServico: true, semEditar: true }),
    ...(podeEtiquetar && !retirado
      ? [
          {
            rotulo: "Imprimir etiqueta",
            icone: Printer,
            fazer: () => {
              guardarEscolhidos([ficha.id]);
              router.push(ENDERECO_DOS_ESCOLHIDOS);
            },
          },
        ]
      : []),
    ...(rondas?.podeAbrirNc && !retirado
      ? [
          {
            rotulo: "Abrir não-conformidade",
            icone: TriangleAlert,
            fazer: (foco: HTMLElement | null) => setAbrindoNc({ foco }),
          },
        ]
      : []),
  ];

  const dados: [string, string][] = [
    [
      "Local",
      [ficha.unidade.nome, ficha.edificacao.nome, ...ficha.caminho].join(" › "),
    ],
    ["Ponto de referência", ficha.referencia ?? ""],
    ...DA_TELA[ficha.tipo].campos.map((c): [string, string] => [
      typeof c.rotulo === "string" ? c.rotulo : "Carga",
      c.nome === "carga"
        ? descrever("extintor", ficha.atributos).split(", ").slice(1).join(", ")
        : valorDoCampo(c, ficha.atributos[c.nome]),
    ]),
    ["Número do selo do INMETRO", String(ficha.atributos.selo ?? "")],
    ["Observação", ficha.observacao ?? ""],
  ];

  const botao = (
    acao: NonNullable<typeof primario | typeof secundario>,
    variante: "primario" | "secundario",
  ): ReactNode => {
    const Icone = acao.icone;
    const miolo = (
      <>
        <Icone className="size-5 shrink-0" aria-hidden="true" />
        {acao.rotulo}
      </>
    );
    return "href" in acao ? (
      <Link
        key={acao.o}
        href={acao.href}
        className={classesDoBotao({ variante })}
      >
        {miolo}
      </Link>
    ) : (
      <Botao
        key={acao.o}
        variante={variante}
        onClick={(e) => acao.fazer(e.currentTarget)}
      >
        {miolo}
      </Botao>
    );
  };

  return (
    <>
      <Dialogo
        // "Voltar ao uso" grava daqui: com ele a caminho, a ficha não fecha.
        travaNoEnvio
        // Retirado não tem "⋯", e o primeiro controle da ficha seria o
        // "Voltar ao uso", que grava sem perguntar: o foco fica na janela.
        focoNaMoldura={retirado}
        aberto
        aoFechar={aoFechar}
        largura="detalhe"
        titulo={ficha.codigo}
        texto={`${descrever(ficha.tipo, ficha.atributos)} · ${SITUACOES_NA_TELA[ficha.situacao]}`}
        menu={
          resto.length > 0 ? (
            <MaisAcoes de={ficha.codigo} acoes={resto} />
          ) : undefined
        }
        devolverFocoA={devolverFocoA}
        rodape={
          primario || secundario ? (
            <>
              {secundario && botao(secundario, "secundario")}
              {primario && botao(primario, "primario")}
            </>
          ) : undefined
        }
      >
        {/* As peças da ficha vieram da página, com título de seção de
            página; dentro da janela o título maior é o código. */}
        <div
          ref={corpo}
          className="flex flex-col gap-5 [&_h2]:text-leitura [&_h2]:font-semibold"
          // Qualquer botão daqui pode abrir uma janela de dentro.
          onClickCapture={(e) => {
            const botao = (e.target as HTMLElement).closest("button");
            if (botao) quemAbriu.current = botao;
          }}
        >
          {jaNoMes && (
            <LinkIsolado href={jaNoMes.href} className="self-start">
              {`Inspecionado nesta ronda em ${jaNoMes.em}.`}
            </LinkIsolado>
          )}
          {ficha.etiqueta && ficha.etiqueta.codigo !== ficha.codigo && (
            <p className="rounded-controle bg-atencao-suave px-3 py-3 text-atencao">
              A etiqueta foi impressa com o código {ficha.etiqueta.codigo}.
            </p>
          )}
          {(ficha.manutencao || retirado || acoes.recusa) && (
            <div className="grid justify-items-start gap-3">
              <AvisoDeErro mensagem={acoes.recusa} resposta={acoes.resposta} />
              {ficha.manutencao && (
                <>
                  <Etiqueta tom="neutra" icone={Wrench}>
                    {`Em manutenção desde ${dataPorExtenso(ficha.manutencao.desde)}`}
                  </Etiqueta>
                  {/* A empresa fica fora da etiqueta, como o motivo da
                      retirada logo abaixo: com ela dentro, a etiqueta
                      quebrava em duas linhas no celular. */}
                  {ficha.manutencao.empresa && (
                    <p className="wrap-anywhere">
                      Com {ficha.manutencao.empresa}
                    </p>
                  )}
                </>
              )}
              {ficha.retirada && (
                <>
                  <Etiqueta tom="neutra" icone={Archive}>
                    {`Retirado em ${dataPorExtenso(ficha.retirada.em)}`}
                  </Etiqueta>
                  <p className="wrap-anywhere">
                    {MOTIVOS[ficha.retirada.motivo as keyof typeof MOTIVOS]}
                    {ficha.retirada.observacao
                      ? `: ${ficha.retirada.observacao}`
                      : ""}
                  </p>
                </>
              )}
              {retirado && ficha.podeRetirar && (
                <>
                  <AvisoDeErro
                    mensagem={voltar.recusa}
                    resposta={voltar.estado}
                  />
                  <AvisoDeDemoraAqui />
                  <Botao
                    variante="secundario"
                    carregando={voltar.enviando}
                    onClick={(e) => {
                      if (ficha.localArquivado) {
                        // A recusa antiga não fica na frente desta janela.
                        acoes.avisarQueNaoGravou();
                        return setEscolher(e.currentTarget);
                      }
                      antesDeVoltar(e.currentTarget);
                      voltar.enviar(
                        dadosDe({
                          id: ficha.id,
                          versao: String(ficha.versao),
                        }),
                      );
                    }}
                  >
                    <Undo2 className="size-5 shrink-0" aria-hidden="true" />
                    Voltar ao uso
                  </Botao>
                </>
              )}
            </div>
          )}

          {rondas && <NaoConformidadesAbertas abertas={rondas.abertas} />}

          {ficha.prazos.length > 0 && (
            <section aria-label="Prazos" className="min-w-0">
              <h2 className="text-secao">Prazos</h2>
              <ul className={`mt-3 ${CARTAO}`}>
                {ficha.prazos.map((p) => (
                  <li
                    key={p.tipo}
                    className="flex flex-wrap items-center gap-3 border-b border-borda p-3 last:border-b-0"
                  >
                    <div className="min-w-[min(12rem,100%)] flex-1">
                      <p className="font-semibold">{DO_PRAZO[p.tipo].nome}</p>
                      {p.venceEm ? (
                        <p>
                          {p.dias !== null && p.dias < 0
                            ? "Venceu em "
                            : "Vence em "}
                          {dataPorExtenso(p.venceEm)}
                        </p>
                      ) : (
                        <p>
                          {p.feitoEm
                            ? "Sem data de vencimento"
                            : "Nenhuma data informada"}
                        </p>
                      )}
                      {p.feitoEm && (
                        <p className="text-apoio">
                          Última em {dataPorExtenso(p.feitoEm)}
                        </p>
                      )}
                    </div>
                    {p.situacao && (
                      <EtiquetaDePrazo situacao={p.situacao}>
                        {textoDoPrazo(p.situacao, p.dias)}
                      </EtiquetaDePrazo>
                    )}
                    {edita && (
                      <Botao
                        variante={p.venceEm ? "discreto" : "secundario"}
                        aria-label={`${p.venceEm || p.feitoEm ? "Corrigir data" : "Informar data"}: ${DO_PRAZO[p.tipo].nome}`}
                        onClick={(e) => {
                          // A recusa antiga não fica na frente desta janela.
                          acoes.avisarQueNaoGravou();
                          setData({ prazo: p.tipo, foco: e.currentTarget });
                        }}
                      >
                        {p.venceEm || p.feitoEm
                          ? "Corrigir data"
                          : "Informar data"}
                      </Botao>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Dados" className="min-w-0">
            <h2 className="text-secao">Dados</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {dados
                .filter(([, valor]) => valor !== "")
                .map(([rotulo, valor]) => (
                  <div
                    key={rotulo}
                    // O local e a observação são compridos: linha inteira.
                    className={
                      rotulo === "Local" || rotulo === "Observação"
                        ? "min-w-0 sm:col-span-2"
                        : "min-w-0"
                    }
                  >
                    <dt className="text-leitura text-apoio">{rotulo}</dt>
                    <dd className="whitespace-pre-line wrap-anywhere">
                      {valor}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>

          {rondas && veInspecoes && <Inspecoes inspecoes={rondas.inspecoes} />}

          <Historico
            id={ficha.id}
            primeiros={historico.eventos}
            temMais={historico.temMais}
          />
        </div>
      </Dialogo>

      {acoes.janelas}
      {abrindoNc && (
        <DialogoDeAbrirNc
          equipamento={ficha}
          devolverFocoA={abrindoNc.foco}
          aoFechar={() => setAbrindoNc(undefined)}
        />
      )}
      {data && (
        <DialogoDeData
          item={ficha}
          prazo={data.prazo}
          hoje={hoje}
          foco={data.foco}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={() => setData(undefined)}
        />
      )}
      {escolher && (
        <DialogoDeVolta
          item={ficha}
          edificacoes={edificacoes}
          foco={escolher}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={() => setEscolher(undefined)}
        />
      )}
    </>
  );
}
