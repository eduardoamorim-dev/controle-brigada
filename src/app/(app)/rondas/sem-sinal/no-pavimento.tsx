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
  const abreSemRede = useAbreSemRede();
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
      {pacote && !venceu && abreSemRede && (
        // O menu "Rondas" não abre sem internet; este endereço abre. Link
        // comum, de propósito: é outra página, fora da área logada.
        <p className="text-texto-suave">
          Sem internet, abra este endereço no aparelho:{" "}
          <a href={ENDERECO_SEM_SINAL} className="link-sublinhado">
            {ENDERECO_SEM_SINAL}
          </a>
          . O menu “Rondas” não abre sem internet.
        </p>
      )}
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
          abreSemRede={abreSemRede}
          aoFechar={() => setAberto(false)}
        />
      )}
    </div>
  );
}
