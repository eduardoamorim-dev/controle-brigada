"use client";

// A fila das inspeções feitas sem sinal: fica no alto de toda página do app,
// porque quem volta do subsolo pode cair em qualquer uma. Envia uma por vez,
// na ordem em que foram concluídas, só com a página aberta, e mostra o que
// está pendente e o que o servidor recusou. Nada daqui aparece como "salvo":
// o que está na fila ainda NÃO foi gravado.

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { contaDaSessao, enviarDaFila } from "@/modulos/rondas/acoes";
import type { RecusaDaFila } from "@/modulos/rondas/pacote";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { chaveDoRascunho, guardarRascunho, type Rascunho } from "../rascunho";
import { mesPorExtenso } from "../textos";
import { aberturaDaConta } from "./abertura-da-conta";
import { avisoDoAltoNaTela, ContaMudou } from "./conta-mudou";
import {
  aoMudar,
  apagarPacotesDeOutrasContas,
  definirConta,
  esperaConfirmacao,
  lerFila,
  limparVencidos,
  marcarInspecionado,
  mudarNaFila,
  type NaFila,
  temGuarda,
  tirarDaFila,
} from "./guarda";
import {
  apagarMarcaDeOutraConta,
  apagarMarcaDestaConta,
} from "./marca-do-aparelho";
import { destinoDaRecusa, fraseDaSuspensa } from "./recusa";
import { conferirContaAberta, lembraUmaSaida } from "./saida-da-conta";
import { useConectado, useFila } from "./use-guardado";

// Espera crescente entre as tentativas sem resposta.
const ESPERAS = [5_000, 15_000, 30_000, 60_000, 120_000];

/** As recusas em que as respostas seguem para a tela com sinal. */
const REFAZ: Partial<Record<RecusaDaFila, string>> = {
  ja_inspecionado: "Inspecionar de novo",
  ronda_fechada: "Gravar na ronda do mês novo",
  perguntas_mudaram: "Responder de novo com sinal",
  checklist_mudou: "Responder de novo com sinal",
  pacote_vencido: "Responder de novo com sinal",
  // O id não serve mais: o rascunho nasce com outro.
  id_recusado: "Responder de novo com sinal",
  // Recusa sem nome próprio (falta foto, por exemplo): as respostas não se
  // perdem, a pessoa termina na tela com sinal.
  recusada: "Responder de novo com sinal",
};

/**
 * Pergunta ao servidor por esta mesma página, sem seguir desvio: desviado
 * quer dizer que a sessão acabou. Sem rede, a pergunta falha e a resposta é
 * "não sei", que conta como não.
 */
async function semSessao() {
  try {
    const resposta = await fetch(window.location.pathname, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
    });
    return resposta.type === "opaqueredirect";
  } catch {
    return false;
  }
}

/**
 * Há sessão? `true` e `false` são o que o servidor disse; `undefined` é "não
 * sei" (sem rede, ou o servidor respondeu outra coisa). Quem decide se uma
 * saída pode ser esquecida não pode tomar "não sei" por "há".
 */
async function haSessao() {
  try {
    const resposta = await fetch(window.location.pathname, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
    });
    if (resposta.type === "opaqueredirect") return false;
    return resposta.ok ? true : undefined;
  } catch {
    return undefined;
  }
}

/**
 * DE QUEM é a sessão de agora: a chave opaca dela, `false` se não há sessão,
 * `undefined` se não deu para saber. Primeiro a pergunta barata, que não
 * passa pela ação: sem o cookie o servidor desviaria a ação para a entrada,
 * e isso chegaria aqui como uma falha qualquer.
 */
async function deQuemEASessao() {
  const ha = await haSessao();
  if (!ha) return ha;
  try {
    const resposta = await contaDaSessao();
    if ("chave" in resposta) return resposta.chave;
    // Cookie que já não vale é "não há". As outras recusas (empresa
    // suspensa, sem empresa) não dizem de quem é: "não sei".
    return resposta.recusa === "sessao_vencida" ? false : undefined;
  } catch {
    // Sem rede, ou página de antes de uma atualização (a ação não existe).
    return undefined;
  }
}

const quando = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** O que a inspeção diz, em uma linha, para a dona conferir antes de enviar. */
function resumoDasRespostas(pedido: NonNullable<NaFila["pedido"]>) {
  const nao = pedido.respostas.filter(
    (r) => r.resposta === "nao_se_aplica",
  ).length;
  const sim = pedido.respostas.length - nao;
  return [
    conta(sim, "item conforme", "itens conformes"),
    nao > 0 && conta(nao, "não se aplica", "não se aplicam"),
    pedido.observacao && `Observação: ${pedido.observacao}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

const conta = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

export function AvisoDaFila({
  chaveLocal,
  usuarioId,
}: {
  chaveLocal: string;
  usuarioId: string;
}) {
  const recado = useRecado();
  const conectado = useConectado();
  const { fila, deOutras, falhou } = useFila(chaveLocal);
  const [enviando, setEnviando] = useState(false);
  /** O que parou a fila inteira, e não uma inspeção só. */
  const [pausa, setPausa] = useState<
    "sessao" | "atualizado" | "outra" | "suspensa"
  >();
  const [semResposta, setSemResposta] = useState(false);
  const [aberta, setAberta] = useState(false);

  // A conta desta página deixou de ser a que está aberta no aparelho.
  const [contaMudou, setContaMudou] = useState(false);

  // A ÁREA LOGADA ABRIU NESTA ABA. O que isso muda no aparelho, e em que
  // hora, está em `abertura-da-conta.ts` (com teste): a página é anotada
  // sempre, para o Sair saber de quem é o que apaga; a marca e os pacotes de
  // outra conta saem uma vez só, e nunca só porque a rede voltou.
  const abertura = useRef<ReturnType<typeof aberturaDaConta>>(undefined);
  useEffect(() => {
    const desta = aberturaDaConta(chaveLocal, {
      lembraUmaSaida,
      definirConta,
      limparOAlheio: (chave) => {
        // Uma conta por aparelho, a última que entrou: a marca de outra some.
        apagarMarcaDeOutraConta(chave);
        // E o pacote de outra conta sai do aparelho na hora, não só quando
        // vence. Falhar aqui não pode derrubar a página: ele continua
        // invisível e vence.
        if (temGuarda()) {
          void apagarPacotesDeOutrasContas(chave).catch(() => {});
        }
      },
      conferir: (chave, aindaVale) =>
        conferirContaAberta(chave, deQuemEASessao, aindaVale),
    });
    abertura.current = desta;
    return () => {
      desta.fechar();
      abertura.current = undefined;
    };
  }, [chaveLocal]);

  // Os cartões dos pavimentos tiram o convite de guardar enquanto o aviso
  // está no alto (e voltam a oferecer se esta faixa sair da tela).
  useEffect(() => {
    avisoDoAltoNaTela(contaMudou);
    return () => avisoDoAltoNaTela(false);
  }, [contaMudou]);

  // Com rede, ao abrir e a cada vez que ela volta: avisa as outras abas de
  // que esta conta está aberta. Se a aba lembra uma saída, antes pergunta ao
  // servidor de quem é a sessão (o voltar do navegador traz esta página de
  // volta sem ninguém ter entrado, ou com OUTRA conta aberta em outra aba):
  //   é desta conta: a saída é esquecida;
  //   é de outra: esta página é da conta anterior, e avisa para recarregar;
  //   não há, ou não deu para saber: a saída continua valendo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `chaveLocal` troca a abertura acima, e a conferência recomeça com ela.
  useEffect(() => {
    if (!conectado) return;
    let vale = true;
    void abertura.current?.conferir().then((resultado) => {
      if (vale) setContaMudou(resultado === "outra");
    });
    return () => {
      vale = false;
    };
  }, [chaveLocal, conectado]);

  // Sem conexão, tocar num link derruba a página: o navegador tenta buscar a
  // outra, não consegue e mostra a tela de erro dele, e a página de agora (com
  // o modo sem sinal) não volta sem internet. Aqui o toque é segurado e a
  // pessoa fica onde está. Vale só enquanto o navegador diz que não há rede.
  useEffect(() => {
    const segurar = (e: MouseEvent) => {
      if (navigator.onLine || !(e.target instanceof Element)) return;
      const link = e.target.closest("a[href]");
      if (!link || link.hasAttribute("download")) return;
      e.preventDefault();
      e.stopPropagation();
      recado(
        "Sem conexão: esta página não consegue abrir outra agora. Fique nela até o sinal voltar.",
      );
    };
    document.addEventListener("click", segurar, true);
    return () => document.removeEventListener("click", segurar, true);
  }, [recado]);

  const rodando = useRef(false);
  const falhas = useRef(0);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const parada = useRef(false);

  const esvaziar = useCallback(async () => {
    if (!temGuarda() || rodando.current || parada.current) return;
    rodando.current = true;
    clearTimeout(relogio.current);
    const umaPorVez = async () => {
      await limparVencidos().catch(() => {});
      for (;;) {
        // O que foi feito na página sem sessão espera a dona confirmar.
        const proxima = (await lerFila(chaveLocal)).find(
          (i) => i.estado === "pendente" && i.pedido && !esperaConfirmacao(i),
        );
        if (!proxima?.pedido) return;
        setEnviando(true);
        let resposta: Awaited<ReturnType<typeof enviarDaFila>>;
        try {
          // O pedido vai como foi guardado: nada é remontado aqui. A hora
          // deste aparelho AGORA vai fora dele, lida a cada tentativa: com ela
          // e a de concluir (no pedido) o servidor sabe quanto tempo passou.
          resposta = await enviarDaFila(
            proxima.pedido,
            new Date().toISOString(),
          );
        } catch (erro) {
          // A página é de antes de uma atualização: a ação já não existe.
          if (unstable_isUnrecognizedActionError(erro)) {
            parada.current = true;
            setPausa("atualizado");
            return;
          }
          // Sem o cookie da sessão, o servidor desvia o envio para a entrada
          // antes de a ação responder, e isso chega aqui como falha. Não é
          // falta de sinal: a pessoa precisa entrar de novo.
          if (await semSessao()) {
            parada.current = true;
            setPausa("sessao");
            return;
          }
          // Sem resposta: não se sabe se gravou. O mesmo pedido volta depois.
          setSemResposta(true);
          const espera = ESPERAS[Math.min(falhas.current, ESPERAS.length - 1)];
          falhas.current += 1;
          relogio.current = setTimeout(() => void esvaziar(), espera);
          return;
        }
        falhas.current = 0;
        setSemResposta(false);
        if ("feito" in resposta) {
          // O pacote primeiro, e sem depender dele: se não der para gravar (sem
          // espaço), a inspeção enviada sai da fila do mesmo jeito.
          await marcarInspecionado(
            proxima.rondaId,
            proxima.equipamentoId,
          ).catch(() => {});
          await tirarDaFila(proxima.id);
          recado(`${resposta.feito.codigo} enviado e salvo.`);
          continue;
        }
        // Antes de marcar como recusada: há recusas que só PARAM a fila.
        const destino = destinoDaRecusa(resposta.recusa);
        if (destino === "sessao" || destino === "suspensa") {
          // A fila fica como está: entrar de novo com a mesma conta, ou a
          // empresa voltar e a página ser recarregada, a envia.
          parada.current = true;
          setPausa(destino);
          return;
        }
        if (destino === "outra") {
          // Esta página ficou aberta com a sessão de outra pessoa: a inspeção
          // continua pendente, para a dona enviar quando entrar.
          parada.current = true;
          setPausa("outra");
          // A sessão já não é desta página. Só a marca DESTA conta some: a
          // de quem entrou depois e guardou um pavimento fica (é por ela
          // que a página sem internet se guia).
          apagarMarcaDestaConta(chaveLocal);
          return;
        }
        // Outra inspeção já vale: o pacote não oferece o equipamento de novo.
        if (resposta.recusa === "ja_inspecionado") {
          await marcarInspecionado(
            proxima.rondaId,
            proxima.equipamentoId,
          ).catch(() => {});
        }
        // Recusada: fica na fila, marcada, até a pessoa decidir.
        await mudarNaFila(proxima.id, {
          estado: "recusada",
          recusa: resposta.recusa,
          // A frase do servidor diz quem inspecionou; nome de outra pessoa
          // não fica guardado no aparelho. E a de "id recusado" manda
          // recarregar, o que aqui não adianta: o caminho são os botões.
          erro:
            resposta.recusa === "ja_inspecionado"
              ? "Outra inspeção deste equipamento já vale nesta ronda."
              : resposta.recusa === "id_recusado"
                ? "O sistema não aceitou esta inspeção como foi guardada. Responda de novo com sinal, ou descarte."
                : resposta.erro,
          inspecaoId: resposta.inspecaoId,
          rondaNova: "rondaNova" in resposta ? resposta.rondaNova : undefined,
        });
      }
    };
    try {
      // Duas abas abertas: só uma envia de cada vez. Sem a trava do
      // navegador, o servidor ainda responde igual ao mesmo pedido.
      if (navigator.locks) {
        await navigator.locks.request("brigada-fila-sem-sinal", umaPorVez);
      } else {
        await umaPorVez();
      }
    } catch {
      // O aparelho não deixou ler a fila agora: tenta mais tarde.
      relogio.current = setTimeout(() => void esvaziar(), ESPERAS[2]);
    } finally {
      rodando.current = false;
      setEnviando(false);
    }
  }, [chaveLocal, recado]);

  // Ao abrir, quando o sinal volta, quando a aba volta e quando entra algo.
  useEffect(() => {
    void esvaziar();
    const tentar = () => {
      if (document.visibilityState === "visible") void esvaziar();
    };
    // O sinal voltou: a espera entre as tentativas recomeça curta.
    const voltou = () => {
      falhas.current = 0;
      tentar();
    };
    window.addEventListener("online", voltou);
    document.addEventListener("visibilitychange", tentar);
    const parar = aoMudar(tentar);
    return () => {
      window.removeEventListener("online", voltou);
      document.removeEventListener("visibilitychange", tentar);
      parar();
      clearTimeout(relogio.current);
    };
  }, [esvaziar]);

  const confirmar = fila.filter(esperaConfirmacao);
  const pendentes = fila.filter(
    (i) => i.estado === "pendente" && !esperaConfirmacao(i),
  );
  const decidir = fila.filter((i) => i.estado !== "pendente");

  // Página da conta anterior: o que ela mostraria da fila já não é de quem
  // está aberto. Só o aviso, com o caminho de volta.
  if (contaMudou) {
    return (
      <section
        aria-label="A conta aberta mudou"
        className="mb-6 grid grid-cols-1 gap-3 rounded-cartao border border-borda bg-atencao-suave px-cartao py-4 text-leitura wrap-anywhere"
      >
        <ContaMudou conectado={conectado} />
      </section>
    );
  }

  if (fila.length === 0 && deOutras === 0 && !falhou) return null;

  const situacao =
    pendentes.length === 0
      ? undefined
      : pausa === "suspensa"
        ? fraseDaSuspensa(pendentes, quando)
        : pausa === "sessao"
          ? "Entre de novo para enviar. O que está guardado não se perde."
          : pausa === "outra"
            ? "Outra conta entrou neste aparelho. Recarregue a página e entre com a conta que fez estas inspeções."
            : pausa === "atualizado"
              ? "O sistema foi atualizado. Recarregue a página para enviar."
              : !conectado || semResposta
                ? "Sem conexão agora. O envio recomeça sozinho quando o sinal voltar, com esta página aberta."
                : enviando
                  ? "Enviando, uma por vez."
                  : "Esperando para enviar.";

  return (
    <section
      aria-label="Inspeções guardadas neste aparelho"
      className="mb-6 grid grid-cols-1 gap-3 rounded-cartao border border-borda bg-atencao-suave px-cartao py-4 text-leitura wrap-anywhere"
    >
      <output className="grid grid-cols-1 gap-1 text-atencao">
        {falhou && (
          <span>
            Não deu para ler o que está guardado neste aparelho. Recarregue a
            página.
          </span>
        )}
        {confirmar.length > 0 && (
          <span className="font-semibold">
            {conta(
              confirmar.length,
              "inspeção foi feita neste aparelho sem conferir quem era",
              "inspeções foram feitas neste aparelho sem conferir quem era",
            )}
            . Veja a lista e confirme as que são suas: só então são enviadas.
          </span>
        )}
        {pendentes.length > 0 && (
          <span className="font-semibold">
            {conta(
              pendentes.length,
              "inspeção guardada neste aparelho, ainda não enviada",
              "inspeções guardadas neste aparelho, ainda não enviadas",
            )}
            .
          </span>
        )}
        {situacao && <span>{situacao}</span>}
        {decidir.length > 0 && (
          <span className="font-semibold">
            {conta(
              decidir.length,
              "inspeção não foi aceita e espera a sua decisão",
              "inspeções não foram aceitas e esperam a sua decisão",
            )}
            .
          </span>
        )}
        {deOutras > 0 && (
          <span>
            {conta(
              deOutras,
              "inspeção de outra conta está guardada",
              "inspeções de outra conta estão guardadas",
            )}{" "}
            neste aparelho. Só quem fez pode enviar: peça para a pessoa entrar
            aqui.
          </span>
        )}
      </output>
      <div className="flex flex-wrap gap-3">
        {fila.length > 0 && (
          <Botao variante="secundario" onClick={() => setAberta(true)}>
            Ver as inspeções guardadas
          </Botao>
        )}
        {pausa === "sessao" && (
          // Navegação inteira, de propósito: a sessão acabou.
          <a href="/entrar" className="link-sublinhado self-center font-medium">
            Entrar de novo
          </a>
        )}
        {(pausa === "atualizado" || pausa === "outra") && (
          <Botao variante="secundario" onClick={() => window.location.reload()}>
            Recarregar a página
          </Botao>
        )}
        {!pausa && pendentes.length > 0 && !enviando && (
          <Botao
            variante="discreto"
            onClick={() => {
              falhas.current = 0;
              void esvaziar();
            }}
          >
            Tentar enviar agora
          </Botao>
        )}
      </div>
      <Guardadas
        aberta={aberta && fila.length > 0}
        aoFechar={() => setAberta(false)}
        fila={fila}
        usuarioId={usuarioId}
        conectado={conectado}
      />
    </section>
  );
}

function Guardadas({
  aberta,
  aoFechar,
  fila,
  usuarioId,
  conectado,
}: {
  aberta: boolean;
  aoFechar: () => void;
  fila: NaFila[];
  usuarioId: string;
  conectado: boolean;
}) {
  /** A inspeção em que a pessoa está decidindo, e o quê. */
  const [passo, setPasso] = useState<{
    id: string;
    o: "descartar" | "refazer";
  }>();
  const [motivo, setMotivo] = useState("");
  const [falha, setFalha] = useState<string>();
  const [ocupado, setOcupado] = useState(false);

  const descartar = async (item: NaFila) => {
    setOcupado(true);
    setFalha(undefined);
    try {
      await tirarDaFila(item.id);
      setPasso(undefined);
    } catch {
      setFalha("Não deu para tirar da lista neste aparelho. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  /** A dona diz que a inspeção é dela: a fila passa a poder enviar. */
  const confirmar = async (item: NaFila) => {
    setOcupado(true);
    setFalha(undefined);
    try {
      await mudarNaFila(item.id, { confirmadaEm: new Date().toISOString() });
    } catch {
      setFalha("Não deu para confirmar neste aparelho. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  /**
   * As respostas viram o rascunho de sempre e a tela de inspecionar, com
   * sinal, conclui. O id é NOVO: o antigo pode ter ficado gravado no servidor.
   */
  const refazer = async (item: NaFila) => {
    if (!item.pedido) return;
    const destino =
      item.recusa === "ronda_fechada" && item.rondaNova
        ? item.rondaNova.id
        : item.rondaId;
    const rascunho: Rascunho = {
      codigo: item.codigo,
      inspecaoId: crypto.randomUUID(),
      comecouEm: new Date().toISOString(),
      checklistVersao: item.pedido.checklistVersao,
      equipamentoVersao: item.pedido.equipamentoVersao,
      itens: item.itens,
      respostas: Object.fromEntries(
        item.pedido.respostas.map((r) => [
          r.itemId,
          { resposta: r.resposta, porque: r.porque },
        ]),
      ),
      fotos: [],
      observacao: item.pedido.observacao ?? "",
      motivoDeRefazer:
        item.recusa === "ja_inspecionado" ? motivo.trim() : undefined,
      salvoEm: Date.now(),
    };
    setOcupado(true);
    setFalha(undefined);
    try {
      guardarRascunho(
        chaveDoRascunho({
          usuarioId,
          rondaId: destino,
          equipamentoId: item.equipamentoId,
        }),
        rascunho,
      );
      await tirarDaFila(item.id);
      // Navegação inteira: a tela de inspecionar lê o rascunho ao abrir.
      window.location.assign(
        `/rondas/${destino}/inspecionar/${item.equipamentoId}`,
      );
    } catch {
      setOcupado(false);
      setFalha("Não deu para levar as respostas. Tente de novo.");
    }
  };

  return (
    <Dialogo
      aberto={aberta}
      aoFechar={aoFechar}
      // O primeiro controle é o botão da primeira inspeção da fila, e alguns
      // gravam no mesmo toque ("Fui eu: enviar", refazer): um Enter a mais ao
      // abrir não pode cair neles.
      focoNaMoldura
      titulo="Guardadas neste aparelho"
      texto="Ainda não foram salvas no sistema. Ficam aqui até serem enviadas ou até você decidir."
      // Os botões de cada inspeção ficam junto dela; o da janela, no rodapé.
      rodape={
        <BotaoQueFecha variante="secundario" data-fechar onClick={aoFechar}>
          Fechar
        </BotaoQueFecha>
      }
    >
      <AvisoDeErro mensagem={falha} />
      <ul className="divide-y divide-borda border-y border-borda">
        {fila.map((item) => {
          const acao =
            item.recusa === "ronda_fechada" && !item.rondaNova
              ? undefined
              : item.recusa && REFAZ[item.recusa];
          const neste = passo?.id === item.id ? passo.o : undefined;
          return (
            <li key={item.id} className="grid grid-cols-1 gap-2 py-3">
              <p className="text-leitura font-semibold wrap-anywhere">
                {item.codigo}
              </p>
              <p className="text-leitura text-apoio">
                Concluída em {quando(item.concluidaEm)}, neste aparelho
              </p>
              {item.estado === "pendente" && !esperaConfirmacao(item) && (
                <p className="text-leitura">Ainda não enviada.</p>
              )}
              {esperaConfirmacao(item) && item.pedido && (
                <>
                  <p className="text-leitura text-atencao">
                    Feita sem sinal, numa página aberta sem conferir quem estava
                    com o aparelho. Se foi você, confirme; se não, descarte.
                  </p>
                  <p className="text-leitura wrap-anywhere">
                    {resumoDasRespostas(item.pedido)}
                  </p>
                  <BotoesDoDialogo>
                    <Botao
                      carregando={ocupado && neste === undefined}
                      disabled={ocupado}
                      onClick={() => void confirmar(item)}
                    >
                      Fui eu: enviar
                    </Botao>
                  </BotoesDoDialogo>
                </>
              )}
              {item.estado === "vencida" && (
                <p className="text-leitura text-critico">
                  Venceu sem ser enviada. As respostas foram apagadas deste
                  aparelho: inspecione de novo, com sinal.
                </p>
              )}
              {item.estado === "recusada" && (
                <p className="text-leitura text-critico wrap-anywhere">
                  Não foi aceita: {item.erro}
                </p>
              )}
              {neste === "refazer" && item.recusa === "ja_inspecionado" && (
                <AreaDeTexto
                  rotulo="Por que inspecionar de novo?"
                  ajuda="A inspeção de agora toma o lugar da que já vale."
                  rows={3}
                  maxLength={200}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              )}
              {neste === "refazer" && !conectado && (
                <p className="text-leitura text-atencao">
                  Isto precisa de sinal. Espere a conexão voltar.
                </p>
              )}
              <BotoesDoDialogo>
                {acao && neste !== "descartar" && (
                  <Botao
                    variante="secundario"
                    carregando={ocupado && neste === "refazer"}
                    disabled={
                      ocupado ||
                      (neste === "refazer" &&
                        (!conectado ||
                          (item.recusa === "ja_inspecionado" &&
                            motivo.trim().length < 3)))
                    }
                    onClick={() => {
                      // Com motivo a dar, o primeiro toque só abre o campo.
                      if (neste !== "refazer") {
                        setMotivo("");
                        setPasso({ id: item.id, o: "refazer" });
                        if (item.recusa === "ja_inspecionado" || !conectado) {
                          return;
                        }
                      }
                      void refazer(item);
                    }}
                  >
                    {item.recusa === "ronda_fechada" && item.rondaNova
                      ? `Gravar na ronda de ${mesPorExtenso(item.rondaNova.mes)}`
                      : acao}
                  </Botao>
                )}
                {neste === "descartar" ? (
                  <>
                    <p className="text-leitura">
                      {item.estado === "pendente"
                        ? "Descartar apaga as respostas deste aparelho, e a inspeção não será enviada."
                        : "Tirar da lista apaga o que ficou neste aparelho."}
                    </p>
                    <Botao
                      variante="perigo"
                      carregando={ocupado}
                      onClick={() => void descartar(item)}
                    >
                      {item.estado === "pendente"
                        ? "Descartar a inspeção"
                        : "Tirar da lista"}
                    </Botao>
                    <Botao
                      variante="secundario"
                      disabled={ocupado}
                      onClick={() => setPasso(undefined)}
                    >
                      Manter
                    </Botao>
                  </>
                ) : (
                  <Botao
                    variante="discreto"
                    disabled={ocupado}
                    onClick={() => setPasso({ id: item.id, o: "descartar" })}
                  >
                    {item.estado === "pendente"
                      ? "Descartar"
                      : acao
                        ? "Descartar a minha"
                        : "Entendi, tirar da lista"}
                  </Botao>
                )}
              </BotoesDoDialogo>
            </li>
          );
        })}
      </ul>
    </Dialogo>
  );
}
