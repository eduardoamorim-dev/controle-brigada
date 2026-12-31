"use client";

// A inspeção sem sinal de um pavimento guardado: a lista dos equipamentos e
// as perguntas, tudo dentro de uma janela, sem trocar de endereço. É usada
// pela página da ronda (com a sessão conferida) e pela página sem sessão, que
// abre sem rede. Por isso este arquivo e o que ele importa NÃO falam com o
// servidor: nada de ação, de sessão nem de leitura do banco.

import { CircleAlert } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { PedidoDeInspecao } from "@/modulos/rondas/inspecao";
import type {
  EquipamentoDoPacote,
  PacoteDoPavimento,
} from "@/modulos/rondas/pacote";
import type { Resposta } from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useSegurarVoltarDaJanela } from "@/ui/segurar-saida";
import { TEXTOS_DE_SAIDA } from "@/ui/textos-de-saida";
import { dataPorExtenso } from "../../equipamentos/textos";
import { Respostas } from "../[id]/inspecionar/[equipamento]/respostas";
import {
  apagarRascunho,
  apagarRascunhosDe,
  chaveDoRascunho,
  contarRascunhosDe,
  type Dada,
  guardarRascunho,
  type ItemDaTela,
  lerRascunho,
} from "../rascunho";
import { type NaFila, porNaFila } from "./guarda";
import { aoSairEmOutraAba, saidaApagouRascunhosDe } from "./saida-da-conta";
import { avisoDeFechar, avisoDoModo, oQueFalta } from "./textos";

/** A condição da folha baixa do radix.css, em que a janela rola inteira. */
const FOLHA_BAIXA = "(width < 40rem) and (height < 30rem)";

/**
 * Diz se a janela é uma folha baixa. Na troca (o aparelho girou) os botões da
 * janela "conta saiu" mudam de lugar e são criados de novo: o que estava com o
 * foco é anotado antes e o recebe de volta.
 */
function useFolhaBaixa() {
  const focado = useRef<string | null>(null);
  const [assinar] = useState(() => (avisar: () => void) => {
    const consulta = window.matchMedia(FOLHA_BAIXA);
    const mudou = () => {
      const foco = document.activeElement;
      focado.current = foco?.closest("[data-saidas]") ? foco.textContent : null;
      avisar();
    };
    consulta.addEventListener("change", mudou);
    return () => consulta.removeEventListener("change", mudou);
  });
  const baixa = useSyncExternalStore(
    assinar,
    () => window.matchMedia(FOLHA_BAIXA).matches,
    () => false,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda na troca
  useLayoutEffect(() => {
    const nome = focado.current;
    focado.current = null;
    if (!nome) return;
    const botoes = document.querySelectorAll<HTMLElement>(
      "[data-saidas] button",
    );
    [...botoes].find((b) => b.textContent === nome)?.focus();
  }, [baixa]);
  return baixa;
}

export const quando = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/**
 * As perguntas de um equipamento. O pacote traz cada pergunta uma vez só e,
 * em cada equipamento, os ids das que valem para ele, na ordem. A data da
 * pergunta de prazo vem do cadastro do equipamento (pode não haver).
 */
function itensDe(
  pacote: PacoteDoPavimento,
  equipamento: EquipamentoDoPacote,
): ItemDaTela[] {
  const porId = new Map(pacote.itens.map((i) => [i.id, i]));
  return equipamento.itemIds.flatMap((id) => {
    const item = porId.get(id);
    if (!item) return [];
    return [
      {
        ...item,
        // Já vieram só as que valem para este equipamento.
        vale: [],
        ...(item.prazo
          ? {
              venceEm:
                equipamento.prazos.find((p) => p.tipo === item.prazo)
                  ?.venceEm ?? null,
            }
          : {}),
      },
    ];
  });
}

// Logo depois de a lista voltar, o "Fechar" está onde estava o "Voltar à
// lista": um segundo toque em seguida não pode fechar a janela.
const TOQUE_REPETIDO = 600;

type Respondendo = {
  equipamento: EquipamentoDoPacote;
  /** Quando a pessoa abriu este equipamento, na hora do aparelho. */
  comecouEm: string;
  respostas: Record<string, Dada>;
  observacao: string;
  /** A pessoa mudou alguma coisa desde que abriu. */
  mexeu?: boolean;
};

// Na linha do computador o botão não encolhe sozinho (o Themes trava), e um
// rótulo longo empurrava o "Voltar à lista" para fora da janela.
const PRINCIPAL = "sm:min-w-0 sm:shrink!";

export function ModoSemSinal({
  pacote,
  pavimento,
  fila,
  usuarioId,
  conectado,
  semSessao = false,
  abreSemRede = false,
  aoFechar,
}: {
  pacote: PacoteDoPavimento;
  pavimento: string;
  fila: NaFila[];
  usuarioId: string;
  conectado: boolean;
  /**
   * A página sem sessão: ninguém conferiu quem está com o aparelho. O que for
   * concluído entra na fila marcado, para a dona confirmar depois, e nada
   * vira rascunho (o rascunho seria retomado como se fosse dela).
   */
  semSessao?: boolean;
  /** Este aparelho já guardou a página que abre sem internet. */
  abreSemRede?: boolean;
  aoFechar: () => void;
}) {
  const recado = useRecado();
  const [em, setEm] = useState<Respondendo>();
  const [falha, setFalha] = useState<{
    texto: string;
    /** Na recusa por pergunta em aberto: a primeira delas. */
    noItem?: string;
    /** E o que faltava em cada uma na hora do toque. */
    pendentes?: Record<string, "resposta" | "porque">;
  }>();
  const onde = useRef<HTMLDivElement>(null);
  const [acabouDeVoltar, setAcabouDeVoltar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  /**
   * O que ficou pela metade e só existe na memória: tudo, na página sem
   * sessão; na da ronda, o que o aparelho não deixou guardar.
   */
  const [memoria, setMemoria] = useState<
    Record<string, { respostas: Record<string, Dada>; observacao: string }>
  >({});
  /** Os rascunhos (item reprovado) feitos nesta visita, para a lista marcar. */
  const [rascunhos, setRascunhos] = useState<Set<string>>(() => new Set());

  const chaveDe = (equipamentoId: string) =>
    chaveDoRascunho({ usuarioId, rondaId: pacote.ronda.id, equipamentoId });
  const naFila = new Set(
    fila
      .filter((i) => i.rondaId === pacote.ronda.id)
      .map((i) => i.equipamentoId),
  );
  const venceu = Date.parse(pacote.valeAte) < Date.now();

  const soNaMemoria = Object.keys(memoria).length > 0;
  const respondendoAlgo = Boolean(
    em && (Object.keys(em.respostas).length > 0 || em.observacao),
  );

  // A CONTA SAIU EM OUTRA ABA. Esta janela não fala com o servidor e seguiria
  // aberta, guardando rascunho (e fila) em nome de quem já saiu: é o caso do
  // "Sair mesmo assim", em que o aparelho não deixou apagar o pacote e por
  // isso a janela não some sozinha. Daqui em diante nada mais é gravado, e a
  // janela diz o que houve. Na página sem sessão não há conta aberta nem
  // rascunho: ali quem manda é a marca do aparelho.
  //
  // "agora": o recado chegou com a janela aberta. O que esta pessoa gravou
  // no meio-tempo sai (só os rascunhos DELA: outra conta pode entrar em
  // seguida), e a aba vai para a entrada, como a que pediu para sair.
  // "antes": a conta já tinha saído quando a janela abriu, numa aba parada.
  // Aqui nada se apaga (quem saiu já apagou na hora, e o que há agora pode
  // ser de quem entrou depois) e a aba não sai do lugar sozinha: sem rede,
  // ir para a entrada trocaria esta página pela tela de erro do navegador.
  const contaSaiu = useRef(false);
  const [saiu, setSaiu] = useState<"agora" | "antes">();
  /** A saída apagou respostas pela metade desta pessoa: a janela diz. */
  const [apagouRespostas, setApagouRespostas] = useState(false);
  useEffect(() => {
    if (semSessao) return;
    return aoSairEmOutraAba((aoVivo) => {
      contaSaiu.current = true;
      // O que a aba que saiu disse ter apagado, mais o que esta janela
      // gravou no meio-tempo e apaga agora. Na saída lembrada nada se apaga
      // aqui, então o que houver no aparelho não entra na conta.
      setApagouRespostas(
        saidaApagouRascunhosDe(usuarioId) ||
          (aoVivo && contarRascunhosDe(usuarioId) > 0),
      );
      if (aoVivo) apagarRascunhosDe(usuarioId);
      setSaiu(aoVivo ? "agora" : "antes");
    });
  }, [semSessao, usuarioId]);
  // Só depois de redesenhar: a janela larga antes o aviso de "sair da
  // página?" do navegador (`seguraAba`), que aqui seguraria a aba de uma
  // conta que já não está aberta. Sem rede a aba fica: a janela explica.
  useEffect(() => {
    if (saiu === "agora" && navigator.onLine) {
      window.location.assign("/entrar");
    }
  }, [saiu]);
  // A conta saiu com a janela já aberta e rolada: o conteúdo troca na mesma
  // janela, e a rolagem antiga deixaria o título novo acima da tela. Volta ao
  // topo tudo o que rola em volta do texto (o miolo e, em tela baixa, a
  // janela inteira). O foco não muda.
  const textoDaSaida = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!saiu) return;
    for (
      let e = textoDaSaida.current?.parentElement;
      e && e !== document.body;
      e = e.parentElement
    ) {
      if (e.scrollTop) e.scrollTop = 0;
    }
  }, [saiu]);

  /** Grava o rascunho do que está na tela; diz se o aparelho guardou. */
  const guardarRascunhoDe = ({
    equipamento,
    respostas,
    observacao,
    comecouEm,
  }: Respondendo) => {
    // Depois da saída nada é guardado; a resposta é "não guardou".
    if (contaSaiu.current) return false;
    const chave = chaveDe(equipamento.id);
    const antigo = lerRascunho(chave);
    // Nada respondido nem escrito (a pessoa apagou o que digitou): não sobra
    // "pela metade" vazio. Foto tirada na tela com sinal fica.
    if (
      Object.keys(respostas).length === 0 &&
      !observacao &&
      !antigo?.fotos.length
    ) {
      apagarRascunho(chave);
      return true;
    }
    const salvoEm = Date.now();
    guardarRascunho(chave, {
      codigo: equipamento.codigo,
      inspecaoId: antigo?.inspecaoId ?? crypto.randomUUID(),
      comecouEm: antigo?.comecouEm ?? comecouEm,
      checklistVersao: pacote.checklistVersao,
      equipamentoVersao: equipamento.versao,
      itens: itensDe(pacote, equipamento),
      respostas,
      fotos: antigo?.fotos ?? [],
      codigoLido: antigo?.codigoLido,
      motivoDeRefazer: antigo?.motivoDeRefazer,
      observacao,
      salvoEm,
    });
    // Confere: o aparelho pode estar sem espaço e não ter guardado.
    return lerRascunho(chave)?.salvoEm === salvoEm;
  };

  // Com sessão, cada mudança vira rascunho na hora, como na tela com sinal:
  // o voltar do navegador, um link ou a aba derrubada não levam as respostas.
  // Sem sessão não há rascunho.
  const [naoGuardou, setNaoGuardou] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: grava quando a inspeção muda, e não a cada desenho.
  useEffect(() => {
    if (semSessao || !em?.mexeu) return;
    setNaoGuardou(!guardarRascunhoDe(em));
  }, [em, semSessao]);

  // O que não deu para guardar (aqui ou em outro equipamento, na memória) se
  // perderia no voltar do navegador: aí ele pergunta, uma vez.
  const [sairPara, setSairPara] = useState<() => void>();
  useSegurarVoltarDaJanela(
    !saiu &&
      Boolean(em) &&
      (soNaMemoria || (respondendoAlgo && (semSessao || naoGuardou))),
    {
      haOQuePerder: () => true,
      enviando: () => false,
      perguntar: (sair) => setSairPara(() => sair),
    },
  );
  useEffect(() => {
    if (!acabouDeVoltar) return;
    const espera = setTimeout(() => setAcabouDeVoltar(false), TOQUE_REPETIDO);
    return () => clearTimeout(espera);
  }, [acabouDeVoltar]);

  // Concluir com pergunta em aberto: leva a pessoa até ela. Cada toque cria um
  // `falha` novo, e a tela volta lá. Salto direto, sem deslizar.
  useEffect(() => {
    if (!falha?.noItem || !onde.current) return;
    onde.current.scrollIntoView({ block: "start" });
    const alvo =
      onde.current.querySelector<HTMLElement>("input") ??
      onde.current.querySelector<HTMLElement>("fieldset");
    alvo?.focus({ preventScroll: true });
    // O aviso ainda está abrindo, e ao crescer empurra o campo do motivo. Em
    // tela baixa, rola o que faltar para o campo ficar inteiro.
    if (alvo?.tagName !== "INPUT") return;
    const depois = setTimeout(
      () => alvo.scrollIntoView({ block: "nearest" }),
      400,
    );
    return () => clearTimeout(depois);
  }, [falha]);

  const paraALista = () => {
    setFalha(undefined);
    setNaoGuardou(false);
    setEm(undefined);
    setAcabouDeVoltar(true);
  };
  const fecharALista = () => {
    if (!acabouDeVoltar) aoFechar();
  };

  const abrir = (equipamento: EquipamentoDoPacote) => {
    // O que ficou pela metade neste aparelho volta, menos as fotos. Na página
    // sem sessão não se lê rascunho: só o que esta visita deixou na memória.
    const antigo =
      memoria[equipamento.id] ??
      (semSessao ? undefined : lerRascunho(chaveDe(equipamento.id)));
    const valem = new Set(equipamento.itemIds);
    setFalha(undefined);
    setEm({
      equipamento,
      comecouEm: new Date().toISOString(),
      respostas: Object.fromEntries(
        Object.entries(antigo?.respostas ?? {}).filter(([id]) => valem.has(id)),
      ),
      observacao: antigo?.observacao ?? "",
    });
  };

  const folhaBaixa = useFolhaBaixa();

  // A conta saiu: no lugar das perguntas, o que houve, o que foi feito do
  // que estava no aparelho (só o que é verdade) e o caminho de volta.
  if (saiu) {
    // Também o que estava na tela e nem chegou a ser guardado.
    const perdeu = apagouRespostas || respondendoAlgo || soNaMemoria;
    const semConexao = !conectado && (
      <p className="text-atencao">
        Sem conexão: entre de novo quando tiver sinal.
      </p>
    );
    // Lado a lado quando cabem, um embaixo do outro quando não: em 360x640
    // com a letra 20 e sem conexão, empilhados, o "Fechar" ficava abaixo do
    // pé da tela.
    const saidas = (
      <div data-saidas className="flex flex-wrap gap-2 *:flex-auto">
        <Botao
          tamanho="grande"
          disabled={!conectado}
          // Navegação inteira, de propósito: a sessão acabou.
          onClick={() => window.location.assign("/entrar")}
        >
          Entrar de novo
        </Botao>
        <BotaoQueFecha
          variante="secundario"
          tamanho="grande"
          onClick={aoFechar}
        >
          Fechar
        </BotaoQueFecha>
      </div>
    );
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        titulo="Esta conta saiu neste aparelho"
        texto="Por isso esta página não guarda mais nada."
        // Os botões moram no pé da janela, fora do miolo: em 320x640 com a
        // letra 20 o texto não cabe inteiro, e aí quem rola é só ele, com
        // "Entrar de novo" e "Fechar" sempre à vista. `w-full` e `-mt-2`:
        // a largura inteira e a mesma distância do texto que tinham no miolo.
        //
        // EM FOLHA BAIXA a janela rola inteira, o pé vai junto e, com a letra
        // grande, nenhum botão aparecia. Ali não há pé: os botões vêm antes
        // da explicação, e o aviso de sem conexão depois deles.
        rodape={
          folhaBaixa ? undefined : (
            <div className="-mt-2 grid w-full grid-cols-1 gap-2">
              {semConexao}
              {saidas}
            </div>
          )
        }
      >
        {folhaBaixa && (
          <div className="grid grid-cols-1 gap-2">
            {saidas}
            {semConexao}
          </div>
        )}
        <div
          ref={textoDaSaida}
          className="grid grid-cols-1 gap-2 text-leitura wrap-anywhere"
        >
          {perdeu && (
            <p>As respostas que estavam pela metade foram apagadas ao sair.</p>
          )}
          {/* Esta janela só existe com o pacote no aparelho. Sem conexão, o
              convite de entrar de novo fica só na frase de baixo: dito duas
              vezes, não cabia no celular pequeno com a letra grande. */}
          <p>
            O pavimento continua guardado neste aparelho.
            {conectado &&
              ` Entre de novo para ${perdeu ? "inspecionar" : "continuar a inspeção"}.`}
          </p>
        </div>
      </Dialogo>
    );
  }

  if (!em) {
    return (
      <Dialogo
        aberto
        aoFechar={fecharALista}
        // Com inspeção pela metade só na memória, fechar pergunta antes (e o
        // voltar do navegador e o fechar da aba também).
        perguntaAoFechar={soNaMemoria ? "edicao" : undefined}
        mudou={soNaMemoria}
        titulo={`Sem sinal: ${pavimento}`}
        texto={`Guardado até ${quando(pacote.valeAte)}.`}
        rodape={
          // A chave separa este botão do "Voltar à lista" da outra janela:
          // sem ela o foco ficaria nele e um Enter a mais fecharia tudo.
          <BotaoQueFecha
            key="fechar"
            variante="secundario"
            data-fechar
            // Sem toque por um instante: nem a pergunta deve abrir sozinha.
            className={acabouDeVoltar ? "pointer-events-none" : undefined}
            onClick={fecharALista}
          >
            Fechar
          </BotaoQueFecha>
        }
      >
        <div className="grid grid-cols-1 gap-3 text-leitura">
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-atencao">
            {avisoDoModo({ semSessao, conectado })}{" "}
            {avisoDeFechar({ semSessao, abreSemRede })}
          </output>
          {venceu && (
            <p className="text-critico">
              O que foi guardado venceu. Com sinal, guarde o pavimento de novo.
            </p>
          )}
          <ul className="divide-y divide-borda border-y border-borda">
            {pacote.equipamentos.map((e) => {
              const marca = naFila.has(e.id)
                ? "Guardada neste aparelho, ainda não enviada"
                : e.jaInspecionado
                  ? "Já inspecionado nesta ronda"
                  : e.justificado
                    ? "Sem acesso, já justificado"
                    : memoria[e.id]
                      ? "Pela metade, só enquanto esta página estiver aberta"
                      : !semSessao &&
                          (rascunhos.has(e.id) || lerRascunho(chaveDe(e.id)))
                        ? "Pela metade neste aparelho"
                        : undefined;
              const fechado =
                venceu || naFila.has(e.id) || e.jaInspecionado || e.justificado;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    disabled={fechado}
                    onClick={() => !acabouDeVoltar && abrir(e)}
                    className="flex min-h-14 w-full flex-col items-start justify-center py-3 text-left wrap-anywhere disabled:text-apoio"
                  >
                    <span className="text-leitura font-semibold">
                      {e.codigo}
                    </span>
                    <span className="text-leitura text-apoio">
                      {[e.endereco.at(-1), e.referencia, e.descricao]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {marca && (
                      <span className="text-leitura text-atencao">{marca}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {pacote.equipamentos.length === 0 && (
            <p>Não há equipamento seu para inspecionar neste pavimento.</p>
          )}
        </div>
      </Dialogo>
    );
  }

  const { equipamento } = em;
  const itens = itensDe(pacote, equipamento);
  const pendencia = (i: ItemDaTela) => oQueFalta(em.respostas[i.id], i.critico);
  const falta = itens.find(pendencia);
  const reprovado = itens.some(
    (i) => em.respostas[i.id]?.resposta === "nao_conforme",
  );
  const responder = (itemId: string, mudanca: Partial<Dada>) =>
    setEm(
      (e) =>
        e && {
          ...e,
          mexeu: true,
          respostas: {
            ...e.respostas,
            [itemId]: { ...e.respostas[itemId], ...mudanca } as Dada,
          },
        },
    );

  /**
   * O que foi respondido vira o rascunho de sempre, que a tela com sinal
   * retoma. Se já havia um (começado com sinal, talvez com foto enviada), o id
   * da inspeção, o começo e as fotos dele continuam.
   */
  const guardarDaqui = () => guardarRascunhoDe(em);

  /** Voltar à lista não joga fora o que já foi respondido. */
  const voltar = () => {
    // Sem sessão não há rascunho; com sessão, o aparelho pode não deixar
    // guardar. Nos dois casos fica na memória desta janela.
    const guardou = !semSessao && respondendoAlgo && guardarDaqui();
    if (guardou) setRascunhos((x) => new Set(x).add(equipamento.id));
    setMemoria(({ [equipamento.id]: _, ...resto }) =>
      respondendoAlgo && !guardou
        ? {
            ...resto,
            [equipamento.id]: {
              respostas: em.respostas,
              observacao: em.observacao,
            },
          }
        : resto,
    );
    paraALista();
  };

  /** Item reprovado pede foto, e foto só com sinal: fica o rascunho. */
  const guardarRascunhoDaqui = () => {
    if (!guardarDaqui()) {
      setFalha({
        texto:
          "Este aparelho não deixou guardar o rascunho. Anote as respostas.",
      });
      return;
    }
    setRascunhos((x) => new Set(x).add(equipamento.id));
    setMemoria(({ [equipamento.id]: _, ...resto }) => resto);
    recado(
      `${equipamento.codigo}: rascunho guardado neste aparelho. Termine com sinal, com a foto.`,
    );
    paraALista();
  };

  const concluir = async () => {
    // A conta saiu em outra aba e a entrada ainda não abriu (rede lenta): o
    // toque em "Concluir" nesse intervalo não põe nada na fila de quem saiu.
    if (guardando || contaSaiu.current) return;
    if (falta) {
      setFalha({
        texto: "Responda todas as perguntas.",
        noItem: falta.id,
        pendentes: Object.fromEntries(
          itens.flatMap((i) => {
            const p = pendencia(i);
            return p ? [[i.id, p]] : [];
          }),
        ),
      });
      return;
    }
    if (Date.parse(pacote.valeAte) < Date.now()) {
      setFalha({
        texto:
          "O que foi guardado venceu. Com sinal, guarde o pavimento de novo.",
      });
      return;
    }
    // O instante em que a pessoa concluiu, pelo relógio deste aparelho. O
    // servidor não confia nele sozinho: usa só quanto tempo passou até o envio.
    const feitaEm = new Date().toISOString();
    // Montado uma vez, aqui: é este o pedido que a fila envia, sem mudar.
    const pedido: PedidoDeInspecao = {
      id: crypto.randomUUID(),
      rondaId: pacote.ronda.id,
      equipamentoId: equipamento.id,
      checklistVersao: pacote.checklistVersao,
      comecouEm: em.comecouEm,
      feitaEm,
      // Só existe quando é verdade: o servidor recusa o campo com outro
      // valor. Vai na auditoria da inspeção. Entra no pedido congelado.
      ...(semSessao ? { semSessao: true as const } : {}),
      aberta: "lista",
      ...(em.observacao.trim() ? { observacao: em.observacao.trim() } : {}),
      respostas: itens.map((i) => {
        const d = em.respostas[i.id];
        return {
          itemId: i.id,
          resposta: d.resposta,
          ...(d.resposta === "nao_se_aplica" && d.porque?.trim()
            ? { porque: d.porque.trim() }
            : {}),
        };
      }),
      equipamentoVersao: equipamento.versao,
      pacote: {
        pavimentoId: pacote.pavimento.id,
        saiuEm: pacote.saiuEm,
        valeAte: pacote.valeAte,
        chaveLocal: pacote.chaveLocal,
        selo: pacote.selo,
      },
    };
    setGuardando(true);
    setFalha(undefined);
    try {
      await porNaFila({
        id: pedido.id,
        chaveLocal: pacote.chaveLocal,
        rondaId: pacote.ronda.id,
        pavimentoId: pacote.pavimento.id,
        equipamentoId: equipamento.id,
        codigo: equipamento.codigo,
        concluidaEm: feitaEm,
        filaAte: pacote.filaAte,
        ...(semSessao ? { semSessao: true } : {}),
        pedido,
        itens,
        estado: "pendente",
      });
    } catch {
      setGuardando(false);
      setFalha({
        texto:
          "Este aparelho não deixou guardar a inspeção. Ela NÃO foi guardada nem enviada. Tente de novo ou anote as respostas.",
      });
      return;
    }
    setGuardando(false);
    setMemoria(({ [equipamento.id]: _, ...resto }) => resto);
    if (semSessao) {
      recado(
        `${equipamento.codigo} guardada neste aparelho. Só é enviada depois que a pessoa dona da conta entrar e confirmar.`,
      );
    } else {
      apagarRascunho(chaveDe(equipamento.id));
      recado(
        `${equipamento.codigo} guardada neste aparelho. Ainda não foi enviada.`,
      );
    }
    paraALista();
  };

  return (
    <Dialogo
      aberto
      // Voltar à lista, e não fechar tudo: as respostas não se perdem à toa.
      aoFechar={() => {
        if (!guardando) voltar();
      }}
      // Recarregar ou fechar a aba no meio perderia o que não foi guardado.
      seguraAba={respondendoAlgo || soNaMemoria}
      titulo={equipamento.codigo}
      texto={[
        equipamento.endereco.at(-1),
        equipamento.referencia,
        equipamento.descricao,
      ]
        .filter(Boolean)
        .join(" · ")}
      // Os botões ficam no rodapé da janela, fora do que rola.
      rodape={
        <>
          <BotaoQueFecha
            key="voltar"
            variante="secundario"
            data-fechar
            disabled={guardando}
            onClick={voltar}
          >
            Voltar à lista
          </BotaoQueFecha>
          {reprovado ? (
            !semSessao && (
              <Botao className={PRINCIPAL} onClick={guardarRascunhoDaqui}>
                Guardar como rascunho neste aparelho
              </Botao>
            )
          ) : (
            <Botao
              className={PRINCIPAL}
              carregando={guardando}
              onClick={() => void concluir()}
            >
              Concluir e guardar para enviar
            </Botao>
          )}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 text-leitura">
        {itens.map((item, n) => {
          const dada = em.respostas[item.id];
          const aberta = equipamento.abertas.find((a) => a.itemId === item.id);
          const pende = pendencia(item);
          // O aviso geral aparece junto da primeira em aberto, onde a tela
          // parou. O lugar dele e o espaço da marca ficam como estavam na
          // recusa: se mudassem ao responder, o botão fugiria do dedo.
          const aqui = falha?.noItem === item.id;
          const noMotivo = falha?.pendentes?.[item.id] === "porque";
          const aviso = aqui && (
            // Falta de motivo: a frase curta, numa linha só, para o aviso, o
            // rótulo e o campo caberem juntos em tela baixa com letra grande.
            <AvisoDeErro
              mensagem={noMotivo ? "Falta o motivo." : falha.texto}
              resposta={falha}
            />
          );
          const marca = (texto: string, some = false) => (
            <span
              className={`flex items-center gap-2 text-critico ${some ? "invisible" : ""}`}
            >
              <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
              {texto}
            </span>
          );
          return (
            <div
              key={item.id}
              ref={aqui && !noMotivo ? onde : undefined}
              className="grid grid-cols-1 gap-3"
            >
              {!noMotivo && aviso}
              <fieldset tabIndex={-1} className="grid grid-cols-1 gap-3">
                <legend className="text-leitura font-semibold wrap-anywhere">
                  {falha?.pendentes?.[item.id] === "resposta" &&
                    marca("Falta responder.", Boolean(dada))}
                  {n + 1} de {itens.length}. {item.pergunta}
                </legend>
                {item.comoVerificar && (
                  <p className="text-apoio wrap-anywhere">
                    {item.comoVerificar}
                  </p>
                )}
                {"venceEm" in item && (
                  <p>
                    {item.venceEm
                      ? `No cadastro: vence em ${dataPorExtenso(item.venceEm)}.`
                      : "No cadastro: sem data."}
                  </p>
                )}
                {aberta && (
                  <p className="text-atencao">
                    Já há a não-conformidade nº {aberta.numero} aberta neste
                    item.
                  </p>
                )}
                <Respostas
                  dada={dada?.resposta}
                  aoResponder={(resposta: Resposta) =>
                    responder(item.id, { resposta })
                  }
                />
                {dada?.resposta === "nao_se_aplica" && (
                  // Aqui o que falta é o motivo: a tela vai a ele, e não ao
                  // alto da pergunta.
                  <div
                    ref={aqui && noMotivo ? onde : undefined}
                    className="grid grid-cols-1 gap-3 empty:hidden"
                  >
                    {noMotivo && aviso}
                    {noMotivo &&
                      !aqui &&
                      marca("Falta o motivo.", pende !== "porque")}
                    {item.critico && (
                      <Campo
                        rotulo="Por que não se aplica?"
                        name={`porque-${item.id}`}
                        autoComplete="off"
                        maxLength={200}
                        value={dada.porque ?? ""}
                        onChange={(e) =>
                          responder(item.id, { porque: e.target.value })
                        }
                      />
                    )}
                  </div>
                )}
                {dada?.resposta === "nao_conforme" && (
                  <>
                    <p className="rounded-controle bg-atencao-suave px-3 py-3 text-atencao">
                      {semSessao
                        ? "Item reprovado pede foto e só se registra com sinal, na página da ronda, com a conta de quem inspeciona. Aqui não dá para guardar esta inspeção."
                        : "Item reprovado pede foto, e a foto só é enviada com sinal. Esta inspeção fica como rascunho neste aparelho: termine quando tiver sinal."}
                    </p>
                    <AreaDeTexto
                      rotulo="O que você viu (opcional)"
                      rows={3}
                      maxLength={500}
                      value={dada.observacao ?? ""}
                      onChange={(e) =>
                        responder(item.id, { observacao: e.target.value })
                      }
                    />
                  </>
                )}
              </fieldset>
            </div>
          );
        })}
        <AreaDeTexto
          rotulo="Observação da inspeção (opcional)"
          rows={3}
          maxLength={500}
          value={em.observacao}
          onChange={(e) =>
            setEm((x) => x && { ...x, mexeu: true, observacao: e.target.value })
          }
        />
        <AvisoDeErro
          mensagem={falha?.noItem ? undefined : falha?.texto}
          resposta={falha}
        />
      </div>
      <Dialogo
        alerta
        // A pergunta de sair, montada aqui: quem responde pelo voltar é a
        // guarda desta tela, e não a pergunta fechando a si mesma.
        perguntaDeSaida
        aberto={Boolean(sairPara)}
        aoFechar={() => setSairPara(undefined)}
        titulo={TEXTOS_DE_SAIDA.edicao.titulo}
        texto={TEXTOS_DE_SAIDA.edicao.texto}
      >
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            onClick={() => {
              setSairPara(undefined);
              sairPara?.();
            }}
          >
            {TEXTOS_DE_SAIDA.edicao.sair}
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setSairPara(undefined)}
          >
            Continuar aqui
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </Dialogo>
  );
}
