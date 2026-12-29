"use client";

// A inspeção sem sinal de um pavimento guardado: a lista dos equipamentos e
// as perguntas, tudo dentro de uma janela, sem trocar de endereço. É usada
// pela página da ronda (com a sessão conferida) e pela página sem sessão, que
// abre sem rede. Por isso este arquivo e o que ele importa NÃO falam com o
// servidor: nada de ação, de sessão nem de leitura do banco.

import { useState } from "react";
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
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { dataPorExtenso } from "../../equipamentos/textos";
import { Respostas } from "../[id]/inspecionar/[equipamento]/respostas";
import {
  apagarRascunho,
  chaveDoRascunho,
  type Dada,
  guardarRascunho,
  type ItemDaTela,
  lerRascunho,
} from "../rascunho";
import { type NaFila, porNaFila } from "./guarda";
import { avisoDeFechar, avisoDoModo } from "./textos";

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

type Respondendo = {
  equipamento: EquipamentoDoPacote;
  /** Quando a pessoa abriu este equipamento, na hora do aparelho. */
  comecouEm: string;
  respostas: Record<string, Dada>;
  observacao: string;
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
  const [falha, setFalha] = useState<{ texto: string }>();
  const [guardando, setGuardando] = useState(false);
  /** Na página sem sessão: o que ficou pela metade, só na memória. */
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

  const abrir = (equipamento: EquipamentoDoPacote) => {
    // O que ficou pela metade neste aparelho volta, menos as fotos. Na página
    // sem sessão não se lê rascunho: só o que esta visita deixou na memória.
    const antigo = semSessao
      ? memoria[equipamento.id]
      : lerRascunho(chaveDe(equipamento.id));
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

  if (!em) {
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        titulo={`Sem sinal: ${pavimento}`}
        texto={`Guardado até ${quando(pacote.valeAte)}.`}
        rodape={
          // A chave separa este botão do "Voltar à lista" da outra janela:
          // sem ela o foco ficaria nele e um Enter a mais fecharia tudo.
          <BotaoQueFecha
            key="fechar"
            variante="secundario"
            data-fechar
            onClick={aoFechar}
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
                    : semSessao
                      ? memoria[e.id]
                        ? "Pela metade, só enquanto esta página estiver aberta"
                        : undefined
                      : rascunhos.has(e.id) || lerRascunho(chaveDe(e.id))
                        ? "Pela metade neste aparelho"
                        : undefined;
              const fechado =
                venceu || naFila.has(e.id) || e.jaInspecionado || e.justificado;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    disabled={fechado}
                    onClick={() => abrir(e)}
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
  const falta = itens.find((i) => {
    const d = em.respostas[i.id];
    if (!d) return true;
    return (
      d.resposta === "nao_se_aplica" &&
      i.critico &&
      (d.porque ?? "").trim().length < 3
    );
  });
  const reprovado = itens.some(
    (i) => em.respostas[i.id]?.resposta === "nao_conforme",
  );
  const responder = (itemId: string, mudanca: Partial<Dada>) =>
    setEm(
      (e) =>
        e && {
          ...e,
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
  const guardarDaqui = () => {
    const chave = chaveDe(equipamento.id);
    const antigo = lerRascunho(chave);
    guardarRascunho(chave, {
      codigo: equipamento.codigo,
      inspecaoId: antigo?.inspecaoId ?? crypto.randomUUID(),
      comecouEm: antigo?.comecouEm ?? em.comecouEm,
      checklistVersao: pacote.checklistVersao,
      equipamentoVersao: equipamento.versao,
      itens,
      respostas: em.respostas,
      fotos: antigo?.fotos ?? [],
      codigoLido: antigo?.codigoLido,
      motivoDeRefazer: antigo?.motivoDeRefazer,
      observacao: em.observacao,
      salvoEm: Date.now(),
    });
    // Confere: o aparelho pode estar sem espaço e não ter guardado.
    return lerRascunho(chave)?.salvoEm !== antigo?.salvoEm;
  };

  /** Voltar à lista não joga fora o que já foi respondido. */
  const voltar = () => {
    if (semSessao) {
      // Sem rascunho: fica só na memória desta página.
      setMemoria((m) => ({
        ...m,
        [equipamento.id]: {
          respostas: em.respostas,
          observacao: em.observacao,
        },
      }));
    } else if (Object.keys(em.respostas).length > 0 || em.observacao) {
      if (guardarDaqui()) {
        setRascunhos((x) => new Set(x).add(equipamento.id));
      }
    }
    setFalha(undefined);
    setEm(undefined);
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
    recado(
      `${equipamento.codigo}: rascunho guardado neste aparelho. Termine com sinal, com a foto.`,
    );
    setEm(undefined);
  };

  const concluir = async () => {
    if (guardando) return;
    if (falta) {
      setFalha({ texto: "Responda todas as perguntas." });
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
    if (semSessao) {
      setMemoria(({ [equipamento.id]: _, ...resto }) => resto);
      recado(
        `${equipamento.codigo} guardada neste aparelho. Só é enviada depois que a pessoa dona da conta entrar e confirmar.`,
      );
    } else {
      apagarRascunho(chaveDe(equipamento.id));
      recado(
        `${equipamento.codigo} guardada neste aparelho. Ainda não foi enviada.`,
      );
    }
    setEm(undefined);
  };

  return (
    <Dialogo
      aberto
      // Voltar à lista, e não fechar tudo: as respostas não se perdem à toa.
      aoFechar={() => {
        if (!guardando) voltar();
      }}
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
          return (
            <fieldset key={item.id} className="grid grid-cols-1 gap-3">
              <legend className="text-leitura font-semibold wrap-anywhere">
                {n + 1} de {itens.length}. {item.pergunta}
              </legend>
              {item.comoVerificar && (
                <p className="text-apoio wrap-anywhere">{item.comoVerificar}</p>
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
                  Já há a não-conformidade nº {aberta.numero} aberta neste item.
                </p>
              )}
              <Respostas
                dada={dada?.resposta}
                aoResponder={(resposta: Resposta) =>
                  responder(item.id, { resposta })
                }
              />
              {dada?.resposta === "nao_se_aplica" && item.critico && (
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
          );
        })}
        <AreaDeTexto
          rotulo="Observação da inspeção (opcional)"
          rows={3}
          maxLength={500}
          value={em.observacao}
          onChange={(e) =>
            setEm((x) => x && { ...x, observacao: e.target.value })
          }
        />
        <AvisoDeErro mensagem={falha?.texto} resposta={falha} />
      </div>
    </Dialogo>
  );
}
