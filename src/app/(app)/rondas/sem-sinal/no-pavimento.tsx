"use client";

// A ronda sem sinal, por pavimento: com sinal, guarda o pacote no aparelho;
// depois, a inspeção acontece DENTRO desta página, sem trocar de endereço.
// Sem rede, qualquer navegação derruba a página (o navegador tenta buscar a
// outra e mostra a tela de erro dele): por isso aqui não há link.

import { CloudOff, Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useState } from "react";
import { pacoteDoPavimento } from "@/modulos/rondas/acoes";
import type { PacoteDoPavimento } from "@/modulos/rondas/pacote";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import {
  aoMudar,
  guardarPacote,
  type NaFila,
  pacotesDaRonda,
  temGuarda,
} from "./guarda";
import { porMarca } from "./marca-do-aparelho";
import { ModoSemSinal, quando } from "./modo-sem-sinal";
import { useAbreSemRede } from "./registrar";
import { ENDERECO_SEM_SINAL } from "./textos";
import { useConectado } from "./use-guardado";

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
  chaveLocal,
}: {
  rondaId: string;
  pavimentoId: string;
  pavimento: string;
  /** O que está guardado neste aparelho para este pavimento, se houver. */
  pacote?: PacoteDoPavimento;
  /** A fila desta conta: o que já foi concluído sem sinal. */
  fila: NaFila[];
  usuarioId: string;
  /** A conta para quem esta página foi desenhada (texto opaco). */
  chaveLocal: string;
}) {
  const conectado = useConectado();
  const abreSemRede = useAbreSemRede();
  const [baixando, setBaixando] = useState(false);
  const [falha, setFalha] = useState<{ texto: string }>();
  const [aberto, setAberto] = useState(false);
  // A CONTA DO APARELHO MUDOU e esta página ficou para trás: em outra aba a
  // pessoa saiu e outra conta entrou (ou trocou de empresa). O servidor
  // responde pela conta de AGORA, e o pacote que chega é dela: esta página,
  // que só mostra os da conta antiga, guardaria e não mostraria nada. Em vez
  // de guardar calada, não guarda e diz o que fazer.
  const [contaMudou, setContaMudou] = useState(false);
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
      if ("feito" in resposta && resposta.feito.chaveLocal !== chaveLocal) {
        setContaMudou(true);
      } else if ("feito" in resposta) {
        // Só diz "guardado" depois de o aparelho confirmar que gravou.
        await guardarPacote(resposta.feito);
        // A marca do aparelho: com ela a página sem sessão abre este pacote
        // sem rede. Só leva a chave, o usuário e a validade.
        porMarca({
          chaveLocal: resposta.feito.chaveLocal,
          usuarioId,
          ate: resposta.feito.valeAte,
        });
      } else {
        setFalha({ texto: resposta.erro });
      }
    } catch (erro) {
      // O desvio do servidor (entrar, empresa suspensa) não é falha de baixar.
      unstable_rethrow(erro);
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
    <div className="grid grid-cols-1 gap-2 rounded-controle bg-recuado px-3 py-3 text-leitura wrap-anywhere">
      {pacote && !venceu ? (
        <p>
          Guardado neste aparelho para usar sem sinal até{" "}
          {quando(pacote.valeAte)}.
        </p>
      ) : contaMudou ? null : (
        // Com a conta mudada não há o que guardar daqui: o convite some.
        <p>
          {venceu
            ? "O que estava guardado para usar sem sinal venceu."
            : "Vai a um lugar sem sinal? Guarde este pavimento no aparelho antes de ir."}
        </p>
      )}
      <AvisoDeErro mensagem={falha?.texto} resposta={falha} />
      {contaMudou && (
        <>
          <p role="alert" className="text-atencao">
            A conta aberta neste aparelho mudou, e esta página é da conta
            anterior. Nada foi guardado. Recarregue a página para continuar.
          </p>
          {!conectado && (
            <p className="text-atencao">
              Sem conexão: recarregue quando tiver sinal.
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {contaMudou && (
          <Botao
            variante="secundario"
            // Sem rede, recarregar trocaria esta página pela tela de erro
            // do navegador.
            disabled={!conectado}
            onClick={() => window.location.reload()}
          >
            Recarregar a página
          </Botao>
        )}
        {pacote && !venceu && (
          <Botao variante="secundario" onClick={() => setAberto(true)}>
            <CloudOff className="size-5 shrink-0" aria-hidden="true" />
            Inspecionar sem sinal
          </Botao>
        )}
        {!contaMudou && (
          <Botao
            variante={pacote && !venceu ? "discreto" : "secundario"}
            carregando={baixando}
            disabled={!conectado}
            onClick={() => void baixar()}
          >
            <Download className="size-5 shrink-0" aria-hidden="true" />
            {pacote ? "Guardar de novo" : "Guardar para usar sem sinal"}
          </Botao>
        )}
      </div>
      {pacote && !venceu && abreSemRede && (
        // O menu "Rondas" não abre sem internet; este endereço abre. Link
        // comum, de propósito: é outra página, fora da área logada.
        <p className="text-apoio">
          Sem internet, abra este endereço no aparelho:{" "}
          <a href={ENDERECO_SEM_SINAL} className="link-sublinhado">
            {ENDERECO_SEM_SINAL}
          </a>
          . O menu “Rondas” não abre sem internet.
        </p>
      )}
      {!conectado && !pacote && !contaMudou && (
        <p className="text-atencao">Sem conexão: guardar precisa de sinal.</p>
      )}
      {pacote && aberto && (
        <ModoSemSinal
          pacote={pacote}
          pavimento={pavimento}
          fila={fila}
          usuarioId={usuarioId}
          conectado={conectado}
          abreSemRede={abreSemRede}
          aoFechar={() => setAberto(false)}
        />
      )}
    </div>
  );
}
