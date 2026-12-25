"use client";

// A ronda sem sinal, por pavimento: com sinal, guarda o pacote no aparelho;
// depois, a inspeção acontece DENTRO desta página, sem trocar de endereço.
// Sem rede, qualquer navegação derruba a página (o navegador tenta buscar a
// outra e mostra a tela de erro dele): por isso aqui não há link.

import { CloudOff, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { pacoteDoPavimento } from "@/modulos/rondas/acoes";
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
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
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
import {
  aoMudar,
  guardarPacote,
  type NaFila,
  pacotesDaRonda,
  porNaFila,
  temGuarda,
} from "./guarda";
import { useConectado } from "./use-guardado";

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

const quando = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** Os pacotes desta conta para a ronda, por pavimento, relidos a cada mudança. */
export function usePacotes(chaveLocal: string, rondaId: string) {
  const [pacotes, setPacotes] = useState(
    () => new Map<string, PacoteDoPavimento>(),
  );
  useEffect(() => {
    if (!temGuarda()) return;
    let vivo = true;
    const ler = () =>
      pacotesDaRonda(chaveLocal, rondaId)
        .then((p) => {
          if (vivo) setPacotes(p);
        })
        .catch(() => {});
    void ler();
    const parar = aoMudar(() => void ler());
    return () => {
      vivo = false;
      parar();
    };
  }, [chaveLocal, rondaId]);
  return pacotes;
}

export function SemSinalNoPavimento({
  rondaId,
  pavimentoId,
  pavimento,
  pacote,
  fila,
  usuarioId,
}: {
  rondaId: string;
  pavimentoId: string;
  pavimento: string;
  /** O que está guardado neste aparelho para este pavimento, se houver. */
  pacote?: PacoteDoPavimento;
  /** A fila desta conta: o que já foi concluído sem sinal. */
  fila: NaFila[];
  usuarioId: string;
}) {
  const conectado = useConectado();
  const [baixando, setBaixando] = useState(false);
  const [falha, setFalha] = useState<{ texto: string }>();
  const [aberto, setAberto] = useState(false);
  // Só depois de montar: no servidor não há IndexedDB para perguntar.
  const [podeGuardar, setPodeGuardar] = useState(false);
  useEffect(() => setPodeGuardar(temGuarda()), []);
  if (!podeGuardar) return null;

  const venceu = pacote ? Date.parse(pacote.valeAte) < Date.now() : false;

  const baixar = async () => {
    if (baixando) return;
    setBaixando(true);
    setFalha(undefined);
    try {
      const resposta = await pacoteDoPavimento(rondaId, pavimentoId);
      if ("feito" in resposta) {
        // Só diz "guardado" depois de o aparelho confirmar que gravou.
        await guardarPacote(resposta.feito);
      } else {
        setFalha({ texto: resposta.erro });
      }
    } catch (erro) {
      setFalha({
        texto:
          erro instanceof DOMException
            ? "Este aparelho não deixou guardar. Pode estar sem espaço ou em navegação anônima."
            : "Não deu para baixar agora. Confira a internet e tente de novo.",
      });
    } finally {
      setBaixando(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-2 rounded-controle bg-fundo-recuo px-3 py-3 text-corpo wrap-anywhere">
      {pacote && !venceu ? (
        <p>
          Guardado neste aparelho para usar sem sinal até{" "}
          {quando(pacote.valeAte)}.
        </p>
      ) : (
        <p>
          {venceu
            ? "O que estava guardado para usar sem sinal venceu."
            : "Vai a um lugar sem sinal? Guarde este pavimento no aparelho antes de ir."}
        </p>
      )}
      <AvisoDeErro mensagem={falha?.texto} resposta={falha} />
      <div className="flex flex-wrap gap-3">
        {pacote && !venceu && (
          <Botao variante="secundario" onClick={() => setAberto(true)}>
            <CloudOff className="size-5 shrink-0" aria-hidden="true" />
            Inspecionar sem sinal
          </Botao>
        )}
        <Botao
          variante={pacote && !venceu ? "discreto" : "secundario"}
          carregando={baixando}
          disabled={!conectado}
          onClick={() => void baixar()}
        >
          <Download className="size-5 shrink-0" aria-hidden="true" />
          {pacote ? "Guardar de novo" : "Guardar para usar sem sinal"}
        </Botao>
      </div>
      {!conectado && !pacote && (
        <p className="text-atencao">Sem conexão: guardar precisa de sinal.</p>
      )}
      {pacote && aberto && (
        <ModoSemSinal
          pacote={pacote}
          pavimento={pavimento}
          fila={fila}
          usuarioId={usuarioId}
          conectado={conectado}
          aoFechar={() => setAberto(false)}
        />
      )}
    </div>
  );
}

type Respondendo = {
  equipamento: EquipamentoDoPacote;
  /** Quando a pessoa abriu este equipamento, na hora do aparelho. */
  comecouEm: string;
  respostas: Record<string, Dada>;
  observacao: string;
};

function ModoSemSinal({
  pacote,
  pavimento,
  fila,
  usuarioId,
  conectado,
  aoFechar,
}: {
  pacote: PacoteDoPavimento;
  pavimento: string;
  fila: NaFila[];
  usuarioId: string;
  conectado: boolean;
  aoFechar: () => void;
}) {
  const recado = useRecado();
  const [em, setEm] = useState<Respondendo>();
  const [falha, setFalha] = useState<{ texto: string }>();
  const [guardando, setGuardando] = useState(false);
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
    // O que ficou pela metade neste aparelho volta, menos as fotos.
    const antigo = lerRascunho(chaveDe(equipamento.id));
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
      >
        <div className="grid grid-cols-1 gap-3 text-corpo">
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-atencao">
            {conectado
              ? "Há conexão agora. Aqui valem as mesmas regras de quando não há: o que você concluir fica guardado neste aparelho e é enviado em seguida."
              : "Sem conexão. O que você concluir fica guardado neste aparelho e é enviado quando o sinal voltar."}{" "}
            Não feche nem recarregue esta página sem sinal: ela não abre de novo
            sem internet.
          </output>
          {venceu && (
            <p className="text-critico">
              O que foi guardado venceu. Com sinal, guarde o pavimento de novo.
            </p>
          )}
          <ul className="divide-y divide-linha border-y border-linha">
            {pacote.equipamentos.map((e) => {
              const marca = naFila.has(e.id)
                ? "Guardada neste aparelho, ainda não enviada"
                : e.jaInspecionado
                  ? "Já inspecionado nesta ronda"
                  : e.justificado
                    ? "Sem acesso, já justificado"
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
                    className="flex min-h-14 w-full flex-col items-start justify-center py-3 text-left wrap-anywhere disabled:text-texto-suave"
                  >
                    <span className="text-corpo font-semibold">{e.codigo}</span>
                    <span className="text-corpo text-texto-suave">
                      {[e.endereco.at(-1), e.referencia, e.descricao]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {marca && (
                      <span className="text-corpo text-atencao">{marca}</span>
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
        <BotoesDoDialogo>
          <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
            Fechar
          </Botao>
        </BotoesDoDialogo>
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
    if (Object.keys(em.respostas).length > 0 || em.observacao) {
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
    apagarRascunho(chaveDe(equipamento.id));
    recado(
      `${equipamento.codigo} guardada neste aparelho. Ainda não foi enviada.`,
    );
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
    >
      <div className="grid grid-cols-1 gap-6 text-corpo">
        {itens.map((item, n) => {
          const dada = em.respostas[item.id];
          const aberta = equipamento.abertas.find((a) => a.itemId === item.id);
          return (
            <fieldset key={item.id} className="grid grid-cols-1 gap-3">
              <legend className="text-corpo font-semibold wrap-anywhere">
                {n + 1} de {itens.length}. {item.pergunta}
              </legend>
              {item.comoVerificar && (
                <p className="text-texto-suave wrap-anywhere">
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
                    Item reprovado pede foto, e a foto só é enviada com sinal.
                    Esta inspeção fica como rascunho neste aparelho: termine
                    quando tiver sinal.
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
      <BotoesDoDialogo>
        {reprovado ? (
          <Botao tamanho="grande" onClick={guardarRascunhoDaqui}>
            Guardar como rascunho neste aparelho
          </Botao>
        ) : (
          <Botao
            tamanho="grande"
            carregando={guardando}
            onClick={() => void concluir()}
          >
            Concluir e guardar para enviar
          </Botao>
        )}
        <Botao
          variante="secundario"
          tamanho="grande"
          disabled={guardando}
          onClick={voltar}
        >
          Voltar à lista
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
