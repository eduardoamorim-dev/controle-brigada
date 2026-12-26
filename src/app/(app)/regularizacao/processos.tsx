"use client";

// O processo junto aos bombeiros, por prédio: ver, abrir, atualizar e arquivar.

import {
  Archive,
  CalendarClock,
  CircleCheck,
  CircleSlash,
  Clock,
  Pencil,
  TriangleAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  abrirProcesso,
  arquivarProcesso,
  atualizarProcesso,
  type EstadoDaRegularizacao,
  listarMaisProcessos,
} from "@/modulos/regularizacao/acoes";
import type {
  listarProcessos,
  ProcessoNaLista,
} from "@/modulos/regularizacao/consulta";
import {
  CHAVES_DOS_PROCESSOS,
  MAXIMOS_DO_PROCESSO,
  SITUACOES_ABERTAS,
  SITUACOES_DO_PROCESSO,
  type SituacaoDoProcesso,
  TIPOS_DE_PROCESSO,
  type TipoDeProcesso,
} from "@/modulos/regularizacao/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../equipamentos/textos";
import { useEnvio } from "../use-envio";
import { Exigencias } from "./exigencias";
import { usePaginas } from "./paginas";
import { DesligarDocumento, LigarDocumento } from "./vinculo";
import { Vistorias } from "./vistorias";

type Lista = Awaited<ReturnType<typeof listarProcessos>>;

type Janela = { foco: HTMLElement } & (
  | { o: "abrir" }
  // Como estava quando a pessoa pediu: a janela não some com a linha.
  | { o: "atualizar" | "arquivar"; processo: ProcessoNaLista }
);

const SITUACOES = Object.keys(SITUACOES_DO_PROCESSO) as SituacaoDoProcesso[];

/** Os campos que a janela de atualizar grava, com o nome que a pessoa lê. */
const CAMPOS = {
  situacao: "Situação",
  protocolo: "Protocolo",
  orgao: "Órgão",
  protocoladoEm: "Protocolado em",
} as const;

const valorNaTela = (p: ProcessoNaLista, c: keyof typeof CAMPOS) => {
  if (c === "situacao") return SITUACOES_DO_PROCESSO[p.situacao];
  const v = p[c];
  if (!v) return "vazio";
  return c === "protocoladoEm" ? dataPorExtenso(v as Data) : v;
};

/** Volta o foco ao campo recusado ou ao botão: o envio o desabilitou. */
function useFocoNaRecusa(estado: EstadoDaRegularizacao) {
  const formulario = useRef<HTMLFormElement>(null);
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);
  return formulario;
}

function JanelaDoProcesso({
  processo,
  ondeGerir,
  edificacaoInicial,
  hoje,
  foco,
  aoFechar,
}: {
  /** Ao atualizar: como o processo está na lista agora. Sem ele, abre um novo. */
  processo?: ProcessoNaLista;
  ondeGerir: { id: string; nome: string }[];
  edificacaoInicial: string;
  hoje: Data;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [inicial] = useState(processo);
  // Uma chave por janela aberta: reenviar o mesmo pedido não abre dois.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [edificacaoId, setEdificacaoId] = useState(
    edificacaoInicial || (ondeGerir.length === 1 ? ondeGerir[0].id : ""),
  );
  const [tipo, setTipo] = useState<TipoDeProcesso | "">("");
  const [situacao, setSituacao] = useState<SituacaoDoProcesso>(
    inicial?.situacao ?? "em_elaboracao",
  );
  const [protocolo, setProtocolo] = useState(inicial?.protocolo ?? "");
  const [orgao, setOrgao] = useState(inicial?.orgao ?? "");
  const [protocoladoEm, setProtocoladoEm] = useState(
    inicial?.protocoladoEm ?? "",
  );
  const [tentou, setTentou] = useState(false);

  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    inicial ? atualizarProcesso : abrirProcesso,
    (r) => {
      if (r.aviso) recado(r.aviso);
      router.refresh();
      aoFechar();
    },
    (r) => {
      // O primeiro envio desta chave valeu, e este era outro.
      if (r.recusa === "ja_registrado") setChave(crypto.randomUUID());
      if (r.recusa) router.refresh();
    },
  );
  const formulario = useFocoNaRecusa(estado);

  const erros = estado.campos ?? {};
  const faltaPredio = !edificacaoId ? "Escolha o prédio." : undefined;
  const faltaTipo = !tipo ? "Escolha o tipo." : undefined;
  // Recusa em campo que esta janela não mostra vai para o aviso do alto.
  const mostrados = inicial
    ? Object.keys(CAMPOS)
    : ["edificacaoId", "tipo", "protocolo", "orgao", "protocoladoEm"];
  const semLugar = Object.entries(erros).find(
    ([campo]) => !mostrados.includes(campo),
  )?.[1];
  // Arquivado ou fora do alcance enquanto a janela estava aberta.
  const sumiu = Boolean(inicial) && (!processo || processo.arquivado);
  // Outra pessoa salvou: o que ficou gravado aparece, porque salvar de novo
  // grava os campos daqui por cima.
  const mudouPorFora =
    inicial && processo && processo.versao !== inicial.versao
      ? (Object.keys(CAMPOS) as (keyof typeof CAMPOS)[])
          .filter((c) => processo[c] !== inicial[c])
          .map((c) => `${CAMPOS[c]}: ${valorNaTela(processo, c)}`)
      : [];

  return (
    <Dialogo
      aberto
      // Com o envio no ar a janela não fecha: a resposta precisa de onde sair.
      aoFechar={() => {
        if (!enviando) aoFechar();
      }}
      titulo={
        inicial
          ? `Atualizar processo de ${TIPOS_DE_PROCESSO[inicial.tipo]}`
          : "Abrir processo"
      }
      texto={inicial?.edificacao}
      devolverFocoA={foco}
    >
      <form
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTentou(true);
          if (sumiu) return;
          if (!inicial && (faltaPredio || faltaTipo)) {
            // Depois do desenho: o erro já está no campo, e o foco vai a ele.
            requestAnimationFrame(() =>
              formulario.current
                ?.querySelector<HTMLElement>("[aria-invalid=true]")
                ?.focus(),
            );
            return;
          }
          const dados = new FormData();
          if (processo) {
            dados.set("id", processo.id);
            dados.set("versao", String(processo.versao));
            dados.set("situacao", situacao);
          } else {
            dados.set("chave", chave);
            dados.set("edificacaoId", edificacaoId);
            dados.set("tipo", tipo);
          }
          dados.set("protocolo", protocolo);
          dados.set("orgao", orgao);
          dados.set("protocoladoEm", protocoladoEm);
          enviar(dados);
        }}
      >
        <AvisoDeErro
          mensagem={
            sumiu
              ? "Este processo não está mais na lista. Feche e confira."
              : estado.recusa === "versao"
                ? "Isto mudou enquanto você preenchia. Já lemos de novo: confira e envie outra vez."
                : (estado.erro ?? semLugar)
          }
          resposta={estado}
        />
        {mudouPorFora.length > 0 && (
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere">
            {`Outra pessoa salvou antes de você. Ficou gravado: ${mudouPorFora.join("; ")}. Salvar grava o que está nos campos abaixo por cima.`}
          </output>
        )}
        {inicial ? (
          <Selecao
            rotulo="Situação"
            value={situacao}
            disabled={enviando}
            onChange={(e) =>
              setSituacao(
                SITUACOES.find((s) => s === e.target.value) ?? situacao,
              )
            }
            erro={erros.situacao}
          >
            {SITUACOES.map((s) => (
              <option key={s} value={s}>
                {SITUACOES_DO_PROCESSO[s]}
              </option>
            ))}
          </Selecao>
        ) : (
          <>
            <Selecao
              rotulo="Prédio"
              value={edificacaoId}
              disabled={enviando}
              onChange={(e) => setEdificacaoId(e.target.value)}
              erro={erros.edificacaoId ?? (tentou ? faltaPredio : undefined)}
            >
              <option value="" disabled>
                Escolha o prédio
              </option>
              {ondeGerir.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </Selecao>
            <Selecao
              rotulo="Tipo de processo"
              value={tipo}
              disabled={enviando}
              onChange={(e) =>
                setTipo(
                  CHAVES_DOS_PROCESSOS.find((t) => t === e.target.value) ?? "",
                )
              }
              erro={erros.tipo ?? (tentou ? faltaTipo : undefined)}
            >
              <option value="" disabled>
                Escolha o tipo
              </option>
              {CHAVES_DOS_PROCESSOS.map((t) => (
                <option key={t} value={t}>
                  {TIPOS_DE_PROCESSO[t]}
                </option>
              ))}
            </Selecao>
          </>
        )}
        <Campo
          rotulo="Protocolo (opcional)"
          name="protocolo"
          autoComplete="off"
          maxLength={MAXIMOS_DO_PROCESSO.protocolo}
          value={protocolo}
          disabled={enviando}
          onChange={(e) => setProtocolo(e.target.value)}
          erro={erros.protocolo}
        />
        <Campo
          rotulo="Órgão (opcional)"
          name="orgao"
          autoComplete="off"
          maxLength={MAXIMOS_DO_PROCESSO.orgao}
          value={orgao}
          disabled={enviando}
          onChange={(e) => setOrgao(e.target.value)}
          erro={erros.orgao}
        />
        <Campo
          rotulo="Protocolado em (opcional)"
          name="protocoladoEm"
          type="date"
          max={hoje}
          value={protocoladoEm}
          disabled={enviando}
          onChange={(e) => setProtocoladoEm(e.target.value)}
          erro={erros.protocoladoEm}
        />
        <BotoesDoDialogo>
          <Botao
            type="submit"
            tamanho="grande"
            carregando={enviando}
            disabled={sumiu}
          >
            {inicial ? "Salvar" : "Abrir processo"}
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            disabled={enviando}
            onClick={aoFechar}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </form>
    </Dialogo>
  );
}

function ConfirmarArquivo({
  processo,
  sumiu,
  foco,
  aoFechar,
}: {
  processo: ProcessoNaLista;
  /** Saiu da lista ou foi arquivado com a janela aberta. */
  sumiu: boolean;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    arquivarProcesso,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      if (r.recusa) router.refresh();
    },
  );
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={() => {
        if (!enviando) aoFechar();
      }}
      devolverFocoA={foco}
      titulo="Arquivar o processo?"
      texto={`${TIPOS_DE_PROCESSO[processo.tipo]}, ${processo.edificacao}. Ele sai desta lista e continua no histórico. Não dá para reativar.`}
    >
      <AvisoDeErro
        mensagem={
          sumiu
            ? "Este processo não está mais na lista, e nada foi feito agora. Volte e confira."
            : estado.recusa === "versao"
              ? "O processo mudou enquanto a janela estava aberta. Já lemos de novo: confira e confirme outra vez."
              : estado.erro
        }
        resposta={estado}
      />
      <BotoesDoDialogo>
        <Botao
          variante="perigo"
          tamanho="grande"
          carregando={enviando}
          disabled={sumiu}
          onClick={() => {
            const dados = new FormData();
            dados.set("id", processo.id);
            dados.set("versao", String(processo.versao));
            enviar(dados);
          }}
        >
          Arquivar
        </Botao>
        <Botao
          variante="secundario"
          tamanho="grande"
          disabled={enviando}
          onClick={aoFechar}
        >
          Voltar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

function Situacao({ p }: { p: ProcessoNaLista }) {
  if (p.arquivado) {
    return (
      <Etiqueta tom="neutra" icone={Archive}>
        Arquivado
      </Etiqueta>
    );
  }
  const icone =
    p.situacao === "concluido"
      ? CircleCheck
      : p.situacao === "encerrado"
        ? CircleSlash
        : p.situacao === "em_analise"
          ? Clock
          : Pencil;
  return (
    <Etiqueta tom="neutra" icone={icone}>
      {SITUACOES_DO_PROCESSO[p.situacao]}
    </Etiqueta>
  );
}

export function Processos({
  itens,
  total,
  temMais,
  filtros,
  ondeGerir,
  variasUnidades,
  hoje,
  aoAgir,
  aoRegistrarDocumento,
}: Lista & {
  filtros: { edificacaoId: string; situacao?: string };
  ondeGerir: { id: string; nome: string }[];
  variasUnidades: boolean;
  hoje: Data;
  /** Uma linha pode sumir: quem chama cuida do foco. */
  aoAgir: () => void;
  /** A janela do documento é de quem chama. */
  aoRegistrarDocumento: (p: ProcessoNaLista, foco: HTMLElement) => void;
}) {
  const [janela, setJanela] = useState<Janela>();
  // O que está à mostra: o id do processo (exigências) ou "v:" e o id
  // (vistorias). Pode haver mais de uma coisa.
  const [abertos, setAbertos] = useState<string[]>([]);
  // O que as áreas abertas leram depois que a lista chegou. Vale só para a
  // linha como ela estava (`de`): lista nova do servidor manda de novo.
  const [lidas, setLidas] = useState<
    Record<string, { de: ProcessoNaLista; tem: boolean }>
  >({});
  const {
    todos,
    temMais: haMais,
    buscando,
    falha,
    mostrarMais,
  } = usePaginas(itens, temMais, filtros, (pagina) =>
    listarMaisProcessos({ ...filtros, pagina }),
  );

  const predio = (p: ProcessoNaLista) =>
    [variasUnidades && p.unidade, p.edificacao].filter(Boolean).join(" › ");
  const saber = (chave: string, de: ProcessoNaLista) => (pendente: boolean) =>
    setLidas((l) => ({
      ...l,
      [chave]: {
        de,
        tem:
          pendente && !de.arquivado && SITUACOES_ABERTAS.includes(de.situacao),
      },
    }));
  const marca = (chave: string, p: ProcessoNaLista, doServidor: boolean) =>
    lidas[chave]?.de === p ? lidas[chave].tem : doServidor;
  const [vinculo, setVinculo] = useState<{
    o: "ligar" | "desligar";
    processo: ProcessoNaLista;
    foco: HTMLElement;
  }>();
  const pedirVinculo = (v: NonNullable<typeof vinculo>) => {
    aoAgir();
    setVinculo(v);
  };
  const doVinculo = vinculo
    ? todos.find((p) => p.id === vinculo.processo.id)
    : undefined;
  const pedir = (j: Janela) => {
    aoAgir();
    setJanela(j);
  };
  // O da lista de agora; sem ele, o processo saiu dela.
  const escolhido =
    janela && janela.o !== "abrir"
      ? todos.find((p) => p.id === janela.processo.id)
      : undefined;
  // O botão da linha pode ter saído junto com ela.
  const foco = () =>
    janela && (janela.o === "abrir" || escolhido)
      ? janela.foco
      : document.querySelector<HTMLElement>("[data-conteudo]");
  const fechar = () => setJanela(undefined);

  // Sem processo e sem quem possa abrir, a seção não tem o que dizer.
  if (todos.length === 0 && ondeGerir.length === 0 && !janela) return null;

  return (
    <>
      <section
        aria-labelledby="processos"
        className="grid grid-cols-1 gap-3 text-corpo"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="processos" className="text-subtitulo">
            Processos{total > 0 ? ` (${total})` : ""}
          </h2>
          {ondeGerir.length > 0 && (
            <Botao
              variante="secundario"
              onClick={(e) => pedir({ o: "abrir", foco: e.currentTarget })}
            >
              Abrir processo
            </Botao>
          )}
        </div>
        {todos.length === 0 ? (
          <p className="text-texto-suave">
            Nenhum processo junto aos bombeiros.
          </p>
        ) : (
          <ul className="divide-y divide-linha border-y border-linha">
            {todos.map((p) => {
              const nome = `${TIPOS_DE_PROCESSO[p.tipo]}, ${predio(p)}`;
              return (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 wrap-anywhere"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium">{TIPOS_DE_PROCESSO[p.tipo]}</p>
                    <p className="text-texto-suave">{predio(p)}</p>
                    <p className="text-texto-suave">
                      {[
                        p.protocolo && `Protocolo ${p.protocolo}`,
                        p.orgao,
                        p.protocoladoEm &&
                          `Protocolado em ${dataPorExtenso(p.protocoladoEm)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {p.documento && (
                      <p>Documento registrado: {p.documento.nome}</p>
                    )}
                  </div>
                  <Situacao p={p} />
                  {marca(p.id, p, p.comExigencia) && (
                    <Etiqueta tom="atencao" icone={TriangleAlert}>
                      Com exigência
                    </Etiqueta>
                  )}
                  {marca(`v:${p.id}`, p, p.aguardandoVistoria) && (
                    <Etiqueta tom="atencao" icone={CalendarClock}>
                      Aguardando vistoria
                    </Etiqueta>
                  )}
                  {p.podeRegistrarDocumento && (
                    <Botao
                      variante="secundario"
                      aria-label={`Registrar o documento: ${nome}`}
                      onClick={(e) => {
                        aoAgir();
                        aoRegistrarDocumento(p, e.currentTarget);
                      }}
                    >
                      Registrar o documento
                    </Botao>
                  )}
                  {p.podeLigarDocumento && (
                    <Botao
                      variante="secundario"
                      aria-label={`Ligar documento que já existe: ${nome}`}
                      onClick={(e) =>
                        pedirVinculo({
                          o: "ligar",
                          processo: p,
                          foco: e.currentTarget,
                        })
                      }
                    >
                      Ligar documento que já existe
                    </Botao>
                  )}
                  {p.podeDesligarDocumento && (
                    <Botao
                      variante="secundario"
                      aria-label={`Desligar documento: ${nome}`}
                      onClick={(e) =>
                        pedirVinculo({
                          o: "desligar",
                          processo: p,
                          foco: e.currentTarget,
                        })
                      }
                    >
                      Desligar documento
                    </Botao>
                  )}
                  <Botao
                    variante="secundario"
                    aria-expanded={abertos.includes(p.id)}
                    aria-controls={`exigencias-${p.id}`}
                    aria-label={`Exigências: ${nome}`}
                    onClick={() =>
                      setAbertos((a) =>
                        a.includes(p.id)
                          ? a.filter((i) => i !== p.id)
                          : [...a, p.id],
                      )
                    }
                  >
                    {abertos.includes(p.id)
                      ? "Esconder exigências"
                      : "Exigências"}
                  </Botao>
                  <Botao
                    variante="secundario"
                    aria-expanded={abertos.includes(`v:${p.id}`)}
                    aria-controls={`vistorias-${p.id}`}
                    aria-label={`Vistorias: ${nome}`}
                    onClick={() =>
                      setAbertos((a) =>
                        a.includes(`v:${p.id}`)
                          ? a.filter((i) => i !== `v:${p.id}`)
                          : [...a, `v:${p.id}`],
                      )
                    }
                  >
                    {abertos.includes(`v:${p.id}`)
                      ? "Esconder vistorias"
                      : "Vistorias"}
                  </Botao>
                  {p.gerir && !p.arquivado && (
                    <span className="flex flex-wrap gap-3">
                      <Botao
                        variante="secundario"
                        aria-label={`Atualizar: ${nome}`}
                        onClick={(e) =>
                          pedir({
                            o: "atualizar",
                            processo: p,
                            foco: e.currentTarget,
                          })
                        }
                      >
                        Atualizar
                      </Botao>
                      <Botao
                        variante="secundario"
                        aria-label={`Arquivar: ${nome}`}
                        onClick={(e) =>
                          pedir({
                            o: "arquivar",
                            processo: p,
                            foco: e.currentTarget,
                          })
                        }
                      >
                        Arquivar
                      </Botao>
                    </span>
                  )}
                  {abertos.includes(p.id) && (
                    <Exigencias
                      aoSaber={saber(p.id, p)}
                      id={`exigencias-${p.id}`}
                      processoId={p.id}
                      processo={nome}
                      versaoDoProcesso={p.versao}
                      emAberto={
                        !p.arquivado && SITUACOES_ABERTAS.includes(p.situacao)
                      }
                      somenteVer={!p.gerir || p.arquivado}
                      hoje={hoje}
                    />
                  )}
                  {abertos.includes(`v:${p.id}`) && (
                    <Vistorias
                      aoSaber={saber(`v:${p.id}`, p)}
                      id={`vistorias-${p.id}`}
                      processoId={p.id}
                      processo={nome}
                      versaoDoProcesso={p.versao}
                      emAberto={
                        !p.arquivado && SITUACOES_ABERTAS.includes(p.situacao)
                      }
                      somenteVer={!p.gerir || p.arquivado}
                      hoje={hoje}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <AvisoDeErro mensagem={falha} />
        {haMais && (
          <div className="grid justify-items-start gap-2">
            <Botao
              variante="secundario"
              carregando={buscando}
              onClick={mostrarMais}
            >
              Mostrar mais processos
            </Botao>
          </div>
        )}
      </section>
      {vinculo?.o === "ligar" && (
        <LigarDocumento
          processoId={vinculo.processo.id}
          processo={`${TIPOS_DE_PROCESSO[vinculo.processo.tipo]}, ${predio(vinculo.processo)}`}
          // A recusa da leitura relê a página, e o botão sai da linha.
          foco={
            doVinculo?.podeLigarDocumento
              ? vinculo.foco
              : document.querySelector<HTMLElement>("[data-conteudo]")
          }
          aoFechar={() => setVinculo(undefined)}
        />
      )}
      {vinculo?.o === "desligar" && vinculo.processo.documento && (
        <DesligarDocumento
          documento={doVinculo?.documento ?? vinculo.processo.documento}
          sumiu={!doVinculo?.documento}
          foco={vinculo.foco}
          aoFechar={() => setVinculo(undefined)}
        />
      )}
      {janela && janela.o !== "arquivar" && (
        <JanelaDoProcesso
          processo={escolhido}
          ondeGerir={ondeGerir}
          edificacaoInicial={
            ondeGerir.some((p) => p.id === filtros.edificacaoId)
              ? filtros.edificacaoId
              : ""
          }
          hoje={hoje}
          foco={foco()}
          aoFechar={fechar}
        />
      )}
      {janela?.o === "arquivar" && (
        <ConfirmarArquivo
          processo={escolhido ?? janela.processo}
          sumiu={!escolhido || escolhido.arquivado}
          foco={foco()}
          aoFechar={fechar}
        />
      )}
    </>
  );
}
