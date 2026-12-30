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
import { ContaMudou, useAvisoDoAlto } from "./conta-mudou";
import {
  aoMudar,
  guardarPacote,
  type NaFila,
  pacotesDaRonda,
  temGuarda,
} from "./guarda";
import { porMarca, reporMarcaNaAbertura } from "./marca-do-aparelho";
import { ModoSemSinal, quando } from "./modo-sem-sinal";
import { useAbreSemRede } from "./registrar";
import { lembraUmaSaida } from "./saida-da-conta";
import { ENDERECO_SEM_SINAL } from "./textos";
import { useConectado } from "./use-guardado";

/**
 * Os pacotes desta conta para a ronda, por pavimento, relidos a cada mudança.
 *
 * Na primeira leitura depois de cada resposta do servidor, a marca do
 * aparelho volta se há pavimento válido desta conta guardado: quem saiu sem
 * o aparelho deixar apagar e entrou de novo vê o pavimento como guardado, e a
 * página sem internet tem de abri-lo. Nas releituras e na volta pelo
 * histórico, não: ver `reporMarcaNaAbertura`. `carga` é o objeto de dados que
 * o servidor mandou para a página (o mesmo enquanto ela não é pedida de novo).
 */
// Fora do componente, e não num `useRef`: na volta pelo histórico o Next
// monta a página de novo, com os dados que tinha guardado, e a vez não pode
// recomeçar ali. Ver `reporMarcaNaAbertura`.
const cargasComAVezGasta = new WeakSet<object>();

export function usePacotes(
  chaveLocal: string,
  rondaId: string,
  usuarioId: string,
  carga: object,
) {
  const [pacotes, setPacotes] = useState(
    () => new Map<string, PacoteDoPavimento>(),
  );
  useEffect(() => {
    if (!temGuarda()) return;
    let vivo = true;
    const ler = () =>
      pacotesDaRonda(chaveLocal, rondaId)
        .then((p) => {
          if (!vivo) return;
          setPacotes(p);
          reporMarcaNaAbertura(
            cargasComAVezGasta,
            carga,
            { chaveLocal, usuarioId },
            p.values(),
            lembraUmaSaida(),
          );
        })
        .catch(() => {});
    void ler();
    const parar = aoMudar(() => void ler());
    return () => {
      vivo = false;
      parar();
    };
  }, [chaveLocal, rondaId, usuarioId, carga]);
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
  // pessoa saiu e outra conta DA MESMA EMPRESA entrou. O servidor responde
  // pela conta de AGORA, e o pacote que chega é dela: esta página, que só
  // mostra os da conta antiga, guardaria e não mostraria nada. Em vez de
  // guardar calada, não guarda e diz o que fazer.
  // Conta de OUTRA empresa não chega aqui: a ronda não é da empresa dela, o
  // servidor recusa antes de montar o pacote, e a tela mostra a recusa de
  // sempre ("Recarregue a página e tente de novo."), que também serve.
  const [contaMudou, setContaMudou] = useState(false);
  // O mesmo aviso já está no alto da página (a faixa perguntou ao servidor):
  // aqui o convite de guardar some, sem repetir o aviso em cada pavimento.
  const avisoNoAlto = useAvisoDoAlto();
  // Só depois de montar: no servidor não há IndexedDB para perguntar.
  const [podeGuardar, setPodeGuardar] = useState(false);
  useEffect(() => setPodeGuardar(temGuarda()), []);
  if (!podeGuardar) return null;

  const venceu = pacote ? Date.parse(pacote.valeAte) < Date.now() : false;
  // Com o aviso no alto e nada guardado aqui, o cartão ficaria uma caixa
  // vazia: não aparece.
  if (avisoNoAlto && !contaMudou && !(pacote && !venceu)) return null;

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
      ) : contaMudou || avisoNoAlto ? null : (
        // Com a conta mudada não há o que guardar daqui: o convite some.
        <p>
          {venceu
            ? "O que estava guardado para usar sem sinal venceu."
            : "Vai a um lugar sem sinal? Guarde este pavimento no aparelho antes de ir."}
        </p>
      )}
      <AvisoDeErro mensagem={falha?.texto} resposta={falha} />
      {contaMudou && (
        // O aviso toma o lugar do botão de guardar, que tinha o foco.
        <ContaMudou conectado={conectado} nadaGuardado focar />
      )}
      <div className="flex flex-wrap gap-3 empty:hidden">
        {pacote && !venceu && (
          <Botao variante="secundario" onClick={() => setAberto(true)}>
            <CloudOff className="size-5 shrink-0" aria-hidden="true" />
            Inspecionar sem sinal
          </Botao>
        )}
        {!contaMudou && !avisoNoAlto && (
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
      {!conectado && !pacote && !contaMudou && !avisoNoAlto && (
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
