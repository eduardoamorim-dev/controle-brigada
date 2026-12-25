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
import { useRouter } from "next/navigation";
import { useState } from "react";
import { voltarAoUso } from "@/modulos/equipamentos/acoes";
import type {
  Ficha as DadosDaFicha,
  Evento,
} from "@/modulos/equipamentos/consulta";
import { DO_PRAZO, DO_TIPO, type Prazo } from "@/modulos/equipamentos/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { AcoesNoPe, CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Etiqueta } from "@/ui/etiqueta";
import { LinkIsolado } from "@/ui/link-isolado";
import { useRecado } from "@/ui/recado";
import { useFocoSalvo } from "../../../empresa/estrutura/foco";
import { useEnvio, useRecusa } from "../../../use-envio";
import { type DasJanelas, useAcoesDoItem } from "../../acoes-do-item";
import { dadosDe } from "../../dialogo";
import { DialogoDeData } from "../../dialogos";
import { EtiquetaDePrazo } from "../../etiqueta-de-prazo";
import {
  ENDERECO_DOS_ESCOLHIDOS,
  guardarEscolhidos,
} from "../../etiquetas/escolhidos";
import { DialogoDeVolta } from "../../mover";
import {
  dataPorExtenso,
  MOTIVOS,
  SITUACOES_NA_TELA,
  textoDoPrazo,
} from "../../textos";
import { DA_TELA, descrever, enderecoDe, valorDoCampo } from "../../tipos";
import { Historico } from "./historico-na-tela";
import {
  DialogoDeAbrirNc,
  Inspecoes,
  NaoConformidadesAbertas,
  type Rondas,
} from "./inspecoes";

const CARTAO = "rounded-cartao border border-linha bg-painel shadow-cartao";

export function Ficha({
  ficha,
  historico,
  rondas,
  inspecionarNa,
  veInspecoes,
  etiquetaLida,
  jaNoMes,
  podeEtiquetar,
  ...janelas
}: DasJanelas & {
  rondas: Rondas | null;
  inspecionarNa: string | null;
  veInspecoes: boolean;
  /** O código do QR, quando a pessoa chegou pela etiqueta. */
  etiquetaLida?: string;
  jaNoMes?: { href: string; em: string };
  podeEtiquetar: boolean;
  ficha: DadosDaFicha;
  historico: { eventos: Evento[]; temMais: boolean };
}) {
  const router = useRouter();
  const recado = useRecado();
  const acoes = useAcoesDoItem(janelas, [ficha]);
  const [data, setData] = useState<{ prazo: Prazo; foco: HTMLElement }>();
  const [escolher, setEscolher] = useState<HTMLElement>();
  const voltar = useEnvio(voltarAoUso, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  const antesDeVoltar = useRecusa(voltar);
  useFocoSalvo(ficha);

  const retirado = ficha.situacao === "retirado";
  const edita = ficha.podeEditar && !retirado;
  const temServico = edita && ficha.prazos.length > 0;
  const [abrindoNc, setAbrindoNc] = useState<{ foco: HTMLElement | null }>();
  const resto = [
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
  // Vindo da etiqueta, é o botão principal, e o serviço passa a secundário.
  const primeiroInspecionar = Boolean(etiquetaLida && inspecionarNa);
  const inspecionar = inspecionarNa && {
    rotulo: "Inspecionar agora",
    icone: <ScanSearch aria-hidden="true" />,
    noPe: true,
    href: `/rondas/${inspecionarNa}/inspecionar/${ficha.id}${
      etiquetaLida ? `?qr=${etiquetaLida}` : ""
    }`,
  };
  const registrar = edita &&
    temServico && {
      rotulo: "Registrar serviço",
      icone: <ClipboardCheck aria-hidden="true" />,
      noPe: true,
      fazer: (foco: HTMLElement | null) => acoes.abrir("servico", ficha, foco),
    };
  const lista = enderecoDe(ficha.tipo);
  const editar = edita && {
    rotulo: "Editar",
    icone: <Pencil aria-hidden="true" />,
    href: `${lista}/${ficha.id}/editar`,
  };
  // Vindo da etiqueta, inspecionar é o principal; sem ela, registrar.
  const [primario, secundario] = primeiroInspecionar
    ? [inspecionar, registrar]
    : registrar
      ? [registrar, inspecionar || editar]
      : [false as const, inspecionar || editar];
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

  return (
    <>
      <CabecalhoDaPagina
        titulo={ficha.codigo}
        caminho={[
          { href: "/equipamentos", rotulo: "Equipamentos" },
          { href: lista, rotulo: DO_TIPO[ficha.tipo].nome },
        ]}
        nomeDoMenu={`Mais ações de ${ficha.codigo}`}
        mais={[
          ...(editar && secundario !== editar ? [editar] : []),
          ...resto.map(({ icone: Icone, ...a }) => ({
            ...a,
            icone: <Icone aria-hidden="true" />,
          })),
        ]}
        primario={primario}
        secundario={secundario}
      />
      <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
        {descrever(ficha.tipo, ficha.atributos)} ·{" "}
        {SITUACOES_NA_TELA[ficha.situacao]}
      </p>

      <div className="mt-secao grid grid-cols-1 gap-secao">
        {jaNoMes && (
          <LinkIsolado href={jaNoMes.href}>
            {`Inspecionado nesta ronda em ${jaNoMes.em}.`}
          </LinkIsolado>
        )}
        {ficha.etiqueta && ficha.etiqueta.codigo !== ficha.codigo && (
          <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
            A etiqueta foi impressa com o código {ficha.etiqueta.codigo}.
          </p>
        )}
        {(ficha.manutencao || retirado || acoes.recusa) && (
          <div className="grid justify-items-start gap-3">
            <AvisoDeErro mensagem={acoes.recusa} resposta={acoes.resposta} />
            {ficha.manutencao && (
              <Etiqueta tom="neutra" icone={Wrench}>
                {`Em manutenção desde ${dataPorExtenso(ficha.manutencao.desde)}${
                  ficha.manutencao.empresa
                    ? `, com ${ficha.manutencao.empresa}`
                    : ""
                }`}
              </Etiqueta>
            )}
            {ficha.retirada && (
              <>
                <Etiqueta tom="neutra" icone={Archive}>
                  {`Retirado em ${dataPorExtenso(ficha.retirada.em)}`}
                </Etiqueta>
                <p className="text-corpo wrap-anywhere">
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
                <Botao
                  variante="secundario"
                  tamanho="grande"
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

        <div className="grid grid-cols-1 items-start gap-secao xl:grid-cols-2">
          {ficha.prazos.length > 0 && (
            <section aria-label="Prazos" className="min-w-0">
              <h2 className="text-secao">Prazos</h2>
              <ul className={`mt-4 ${CARTAO}`}>
                {ficha.prazos.map((p) => (
                  <li
                    key={p.tipo}
                    className="flex flex-wrap items-center gap-3 border-b border-linha p-cartao last:border-b-0"
                  >
                    <div className="min-w-[min(12rem,100%)] flex-1 text-corpo">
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
                        <p className="text-texto-suave">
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
                        className={
                          p.venceEm
                            ? "max-md:-ml-4 max-md:self-start"
                            : undefined
                        }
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
            <dl className={`mt-4 ${CARTAO}`}>
              {dados
                .filter(([, valor]) => valor !== "")
                .map(([rotulo, valor]) => (
                  <div
                    key={rotulo}
                    className="border-b border-linha p-cartao text-corpo last:border-b-0"
                  >
                    <dt className="text-texto-suave">{rotulo}</dt>
                    <dd className="whitespace-pre-line wrap-anywhere">
                      {valor}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        </div>

        {rondas && veInspecoes && <Inspecoes inspecoes={rondas.inspecoes} />}

        <Historico
          id={ficha.id}
          primeiros={historico.eventos}
          temMais={historico.temMais}
        />
      </div>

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
          hoje={janelas.hoje}
          foco={data.foco}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={() => setData(undefined)}
        />
      )}
      {escolher && (
        <DialogoDeVolta
          item={ficha}
          edificacoes={janelas.edificacoes}
          foco={escolher}
          aoNaoGravar={acoes.avisarQueNaoGravou}
          aoFechar={() => setEscolher(undefined)}
        />
      )}
      <AcoesNoPe
        semPrimario={!primario}
        acoes={[secundario !== editar && secundario, primario]}
      />
    </>
  );
}
