"use client";

import { useEffect, useRef, useState } from "react";
import { DO_TIPO, TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import {
  criarProgramacoes,
  type EstadoDaRonda,
  mudarProgramacao,
} from "@/modulos/rondas/acoes";
import { enderecoDeRondas } from "@/modulos/rondas/endereco";
import {
  DIAS_PARA_FAZER,
  fazerAte,
  REPETICOES,
  somarAoMes,
} from "@/modulos/rondas/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { Dialogo } from "@/ui/dialogo";
import { Escolha } from "@/ui/escolha";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../(acesso)/sem-rede";
import {
  quemAbriuAJanela,
  useJanelaNoEndereco,
  useRenascer,
} from "../janela-no-endereco";
import { mesPorExtenso, nomeDoMes, repeticaoNaTela } from "../textos";
import type { UnidadeParaPlanejar } from "./lugares";

export type Programada = {
  id: string;
  versao: number;
  unidadeId: string;
  tipo: string;
  edificacaoIds: string[] | null;
  repeticao: number;
  dia: number | null;
  definirPorPavimento: boolean;
};

const aviso =
  "rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao wrap-anywhere";

/**
 * A janela "Planejar rondas" e, com `mudando`, a janela "Mudar programação".
 * Era uma página; os campos, as recusas e o que acontece depois de gravar são
 * os mesmos. Quem decide abrir é o endereço (`planejar=1`, `mudar=<id>`) e
 * quem lê os lugares é o servidor (`planejar/janela.tsx`).
 */
type Dados = {
  unidades: UnidadeParaPlanejar[];
  /** "unidadeId:tipo" do que já se repete. */
  programados: string[];
  hoje: string;
  /** Ao mudar uma programação: o formulário é o mesmo, para um tipo. */
  mudando?: Programada;
  /** Ao mudar: "Extintores · Matriz", só como texto. */
  de?: string;
  /** O endereço da mesma tela sem a janela. */
  fechado: string;
  /**
   * Quem planeja também distribui (`rondas.distribuir`). Só então, depois de
   * criar "por pavimento", a tela segue para distribuir a ronda nova.
   */
  podeDistribuir?: boolean;
};

export function FormularioDeRonda(dados: Dados) {
  // Pedida de novo logo depois de fechar, nasce uma janela nova, e, se a
  // anterior gravou, já com o que o servidor releu (ver `useRenascer`).
  const { vez, relendo, fechou } = useRenascer(["planejar", "mudar"]);
  if (relendo) return null;
  return <Formulario key={vez} {...dados} fechou={fechou} />;
}

function Formulario({
  unidades,
  programados,
  hoje,
  mudando,
  de,
  fechado,
  podeDistribuir = false,
  fechou,
}: Dados & {
  /** A janela saiu da tela; `gravou` diz se a tela de trás ficou velha. */
  fechou: (gravou: boolean) => void;
}) {
  const recado = useRecado();
  const janela = useJanelaNoEndereco();
  // A janela sai da tela na hora; o endereço acompanha logo depois.
  const [aberta, setAberta] = useState(true);
  // Quem abriu "Mudar programação" (o "⋯" da linha), dito pela lista. Lido
  // uma vez, ao nascer: a janela não adivinha pelo foco, que nessa hora
  // ainda pode estar no item do menu que vai sumir.
  const [origem] = useState(() =>
    mudando ? quemAbriuAJanela(`mudar=${mudando.id}`) : null,
  );
  const fechar = () => {
    setAberta(false);
    fechou(false);
    janela.fechar(fechado);
  };
  const jaTem = new Set(programados);
  const marcaveis = (u: UnidadeParaPlanejar | undefined) =>
    TIPOS.filter((t) => u && u.total[t] > 0 && !jaTem.has(`${u.id}:${t}`));

  const [unidadeId, setUnidadeId] = useState(
    mudando?.unidadeId ?? unidades[0]?.id ?? "",
  );
  const unidade = unidades.find((u) => u.id === unidadeId);
  const [tipos, setTipos] = useState<Tipo[]>(() => marcaveis(unidade));
  const [todas, setTodas] = useState(!mudando?.edificacaoIds);
  const [predios, setPredios] = useState<string[]>(
    mudando?.edificacaoIds ?? [],
  );
  const [repeticao, setRepeticao] = useState(mudando?.repeticao ?? 1);
  const [dia, setDia] = useState<number | null>(mudando?.dia ?? null);
  const [comecaEm, setComecaEm] = useState(0);
  const [quem, setQuem] = useState<"livre" | "definir">(
    mudando?.definirPorPavimento ? "definir" : "livre",
  );
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const [recusa, setRecusa] = useState<{
    campo?: string;
    texto: string;
    vez: number;
  }>();

  const tiposNaTela = useRef<HTMLFieldSetElement>(null);
  const lugarNaTela = useRef<HTMLFieldSetElement>(null);
  // A recusa nasce no grupo, que pode estar fora da vista ou atrás da barra.
  useEffect(() => {
    const grupo =
      recusa?.campo === "tipos"
        ? tiposNaTela.current
        : recusa?.campo === "edificacaoIds"
          ? lugarNaTela.current
          : null;
    const caixa = grupo?.querySelector<HTMLElement>(
      "[role=checkbox]:not(:disabled), input:not(:disabled)",
    );
    (caixa ?? grupo)?.focus({ preventScroll: true });
    grupo?.scrollIntoView({ block: "nearest" });
  }, [recusa]);

  const mesAtual = hoje.slice(0, 7);
  const passou = fazerAte(mesAtual, dia) < hoje;
  const primeiro = passou ? 1 : 0;
  const comeco = Math.max(comecaEm, primeiro);
  const escolhidos = mudando ? [mudando.tipo as Tipo] : tipos;
  const fora = todas
    ? []
    : (unidade?.edificacoes ?? []).filter((e) => !predios.includes(e.id));
  const erro = (campo: string) =>
    recusa?.campo === campo ? recusa.texto : undefined;
  /** O campo da recusa está na janela, para a mensagem aparecer nele? */
  const desenhado = (campo?: string) =>
    campo === "edificacaoIds" ||
    campo === "repeticao" ||
    campo === "dia" ||
    (!mudando &&
      (campo === "tipos" ||
        campo === "comecaEm" ||
        (campo === "unidadeId" && unidades.length > 1)));
  const recusar = (campo: string | undefined, texto: string) =>
    setRecusa((r) => ({ campo, texto, vez: (r?.vez ?? 0) + 1 }));

  const enviar = umPorVez(async () => {
    if (escolhidos.length === 0) {
      return recusar("tipos", "Escolha pelo menos um tipo.");
    }
    if (!todas && predios.length === 0) {
      return recusar("edificacaoIds", "Escolha pelo menos uma edificação.");
    }
    setEnviando(true);
    setRecusa(undefined);
    const comum = {
      edificacaoIds: todas ? null : predios,
      repeticao,
      dia,
      definirPorPavimento: quem === "definir",
    };
    // As duas respostas têm formas diferentes: só a de criar traz o `feito`.
    const r = await semCair<EstadoDaRonda<unknown>>(async () =>
      mudando
        ? await mudarProgramacao({
            id: mudando.id,
            versao: mudando.versao,
            ...comum,
          })
        : await criarProgramacoes({
            tipos: escolhidos,
            unidadeId,
            comecaEm: comeco,
            ...comum,
          }),
    );
    setEnviando(false);
    const [campo, texto] = Object.entries(r.campos ?? {})[0] ?? [
      undefined,
      r.erro,
    ];
    if (texto) return recusar(campo, texto);
    if (mudando) {
      recado("Programação salva.");
      setAberta(false);
      fechou(true);
      janela.fechar(enderecoDeRondas({ aba: "programacao" }), { gravou: true });
      return;
    }
    const feito = r.feito as { rondas: number } | undefined;
    const n = feito?.rondas ?? 0;
    recado(
      n === 0
        ? "Programação criada. A primeira ronda nasce no mês escolhido."
        : n === 1
          ? "1 ronda criada."
          : `${n} rondas criadas.`,
    );
    setAberta(false);
    fechou(true);
    // Voltar não reabre o formulário já enviado: se a lista para onde se vai
    // já é a entrada de trás, volta-se a ela; senão, troca-se a da janela.
    // O endereço da passagem (que leva a distribuir) só para quem distribui:
    // os outros ficariam na lista com esse endereço, numa entrada a mais, e
    // o primeiro "voltar" cairia na mesma lista outra vez.
    janela.fechar(
      quem === "definir" && n > 0 && podeDistribuir
        ? enderecoDeRondas({
            distribuir: { unidadeId, tipos: escolhidos },
          })
        : "/rondas",
      { gravou: true },
    );
  });

  // "Onde?" fica à esquerda ao mudar (não há tipos nem unidade ali) e à
  // direita ao planejar, para as duas colunas fecharem perto uma da outra.
  const onde = (
    <fieldset ref={lugarNaTela}>
      <legend className="text-leitura font-medium">Onde?</legend>
      <Caixa
        rotulo="Todas as edificações"
        ajuda={<p className="text-apoio">Prédio novo entra sozinho.</p>}
        marcada={todas}
        aoMudar={(sim) => {
          setTodas(sim);
          if (!sim) {
            setPredios(unidade?.edificacoes.map((e) => e.id) ?? []);
          }
        }}
      />
      {!todas && (
        <div className="pl-9">
          {unidade?.edificacoes.map((e) => (
            <Caixa
              key={e.id}
              rotulo={e.nome}
              marcada={predios.includes(e.id)}
              aoMudar={(sim) =>
                setPredios((l) =>
                  sim ? [...l, e.id] : l.filter((x) => x !== e.id),
                )
              }
            />
          ))}
        </div>
      )}
      <AvisoDeErro mensagem={erro("edificacaoIds")} resposta={recusa?.vez} />
      {fora.map((e) => {
        const n = escolhidos.reduce((s, t) => s + (e.total[t] ?? 0), 0);
        return (
          <output key={e.id} className={`mt-2 block ${aviso}`}>
            {e.nome} fica fora
            {n > 0
              ? `: ${n} ${n === 1 ? "equipamento não será inspecionado" : "equipamentos não serão inspecionados"}.`
              : "."}
          </output>
        );
      })}
    </fieldset>
  );
  return (
    <Dialogo
      aberto={aberta}
      aoFechar={fechar}
      devolverFocoA={origem}
      largura="detalhe"
      titulo={mudando ? "Mudar programação" : "Planejar rondas"}
      perguntaAoFechar={mudando ? "edicao" : "novo"}
      texto={de}
      rodape={
        <>
          <Botao variante="secundario" data-fechar onClick={fechar}>
            Cancelar
          </Botao>
          <Botao carregando={enviando} onClick={enviar}>
            {mudando
              ? "Salvar"
              : escolhidos.length > 1
                ? `Criar ${escolhidos.length} rondas`
                : "Criar ronda"}
          </Botao>
        </>
      }
    >
      {/* Duas colunas na janela (uma só na folha do celular): o que e onde
          de um lado, quando e quem do outro. Com o salvar a caminho os campos
          não respondem: o que fosse mudado ali não iria no pedido e se
          perderia, sem aviso, quando a janela fechasse. */}
      <Travavel
        travado={enviando}
        className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2"
      >
        <div className="grid grid-cols-1 content-start gap-6">
          {!mudando && (
            <fieldset ref={tiposNaTela} tabIndex={-1}>
              <legend className="text-leitura font-medium">
                O que inspecionar?
              </legend>
              {TIPOS.map((t) => {
                const n = unidade?.total[t] ?? 0;
                const preso = jaTem.has(`${unidadeId}:${t}`);
                return (
                  <Caixa
                    key={t}
                    rotulo={DO_TIPO[t].nome}
                    ajuda={
                      <p className="text-apoio">
                        {n > 0 ? `${n} em uso` : "Nenhum cadastrado"}
                      </p>
                    }
                    motivo={preso ? "Já está na programação" : undefined}
                    travada={preso}
                    marcada={preso || tipos.includes(t)}
                    aoMudar={(sim) =>
                      setTipos((l) =>
                        sim ? [...l, t] : l.filter((x) => x !== t),
                      )
                    }
                  />
                );
              })}
              <AvisoDeErro mensagem={erro("tipos")} resposta={recusa?.vez} />
            </fieldset>
          )}

          {!mudando && unidades.length > 1 && (
            <Selecao
              rotulo="Unidade"
              value={unidadeId}
              erro={erro("unidadeId")}
              onChange={(e) => {
                const nova = unidades.find((u) => u.id === e.target.value);
                setUnidadeId(e.target.value);
                setTipos(marcaveis(nova));
                setPredios([]);
                setTodas(true);
              }}
            >
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </Selecao>
          )}

          {mudando && onde}
        </div>
        <div className="grid grid-cols-1 content-start gap-6">
          {!mudando && onde}
          <div className="grid grid-cols-1 gap-3">
            <Selecao
              rotulo="Repetir"
              value={repeticao}
              erro={erro("repeticao")}
              onChange={(e) => setRepeticao(Number(e.target.value))}
            >
              {REPETICOES.map((r) => (
                <option key={r} value={r}>
                  {repeticaoNaTela(r)}
                </option>
              ))}
            </Selecao>
            {repeticao > 1 && (
              <output className={aviso}>
                Entre uma ronda e outra, ninguém confere estes equipamentos pelo
                sistema.
              </output>
            )}
          </div>

          <Selecao
            rotulo="Fazer até"
            value={dia ?? ""}
            erro={erro("dia")}
            onChange={(e) =>
              setDia(e.target.value ? Number(e.target.value) : null)
            }
          >
            {DIAS_PARA_FAZER.map((d) => (
              <option key={d ?? ""} value={d ?? ""}>
                {d ? `Dia ${d}` : "Último dia do mês"}
              </option>
            ))}
          </Selecao>

          {mudando ? (
            <output className={aviso}>
              Vale a partir da próxima ronda. A de {nomeDoMes(mesAtual)} não
              muda.
            </output>
          ) : (
            <Selecao
              rotulo="Primeira ronda"
              value={comeco}
              erro={erro("comecaEm")}
              onChange={(e) => setComecaEm(Number(e.target.value))}
            >
              {Array.from({ length: 6 - primeiro }, (_, i) => i + primeiro).map(
                (i) => (
                  <option key={i} value={i}>
                    {i === 0
                      ? "Este mês"
                      : mesPorExtenso(somarAoMes(mesAtual, i))}
                  </option>
                ),
              )}
            </Selecao>
          )}
        </div>
        {/* As duas opções lado a lado pedem a largura toda da janela. */}
        <div className="sm:col-span-2">
          <Escolha
            rotulo="Quem faz?"
            valor={quem}
            aoMudar={setQuem}
            opcoes={[
              {
                valor: "livre",
                titulo: "Quem estiver na ronda",
                texto: "Cada um escolhe o pavimento na hora.",
              },
              {
                valor: "definir",
                titulo: "Definir por pavimento",
                texto: "Você escolhe as pessoas logo depois de criar.",
              },
            ]}
          />
        </div>
      </Travavel>
      {/* A recusa geral, e também a de um campo que esta janela não desenha
          (ao mudar não há unidade nem tipos): sem isto o "Salvar" recusado
          pelo servidor não mostrava nada, e parecia não funcionar. */}
      <AvisoDeErro
        mensagem={recusa && !desenhado(recusa.campo) ? recusa.texto : undefined}
        resposta={recusa?.vez}
      />
    </Dialogo>
  );
}
