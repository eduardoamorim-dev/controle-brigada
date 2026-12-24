import { useEffect, useRef, useState, useTransition } from "react";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import type { EstadoDaEquipe } from "@/modulos/organizacoes/acoes";
import { semCair } from "../(acesso)/sem-rede";

type Acao<E> = (anterior: E, dados: FormData) => Promise<E>;

/**
 * Envia uma ação sem `<form action>`: assim o React não limpa o formulário
 * depois de um erro, e as caixas marcadas continuam como estavam.
 */
export function useEnvio<E extends EstadoDoFormulario = EstadoDaEquipe>(
  acao: Acao<E>,
  aoDarCerto?: (resposta: E) => void,
  /** A cada recusa, mesmo com a tela que enviou já fechada. */
  aoRecusar?: (resposta: E) => void,
) {
  const [estado, setEstado] = useState<E>({} as E);
  const [enviando, iniciar] = useTransition();
  // O botão desabilitado só vale depois que a tela redesenha. A trava é por
  // item: numa lista, um envio serve várias linhas, e o do segundo item não
  // pode ser descartado. Só o `id` vira chave; CPF e senha ficam fora.
  const emVoo = useRef(new Set<string>());
  // Com dois envios juntos, o sucesso de um não apaga a recusa do outro.
  const recusada = useRef<E | undefined>(undefined);

  function enviar(dados: FormData) {
    const chave = String(dados.get("id") ?? "");
    if (emVoo.current.has(chave)) return;
    if (emVoo.current.size === 0) recusada.current = undefined;
    emVoo.current.add(chave);
    iniciar(async () => {
      const resposta = await semCair<E>(() => acao({} as E, dados)).finally(
        () => {
          emVoo.current.delete(chave);
        },
      );
      if (resposta.erro || resposta.campos) {
        recusada.current = resposta;
        aoRecusar?.(resposta);
      }
      iniciar(() => {
        setEstado(recusada.current ?? resposta);
        if (!resposta.erro && !resposta.campos) aoDarCerto?.(resposta);
      });
    });
  }

  // Uma recusa pode vir em um campo que a tela não tem: junta tudo.
  const recusa = estado.erro ?? Object.values(estado.campos ?? {})[0];

  return { estado, recusa, enviando, enviar, limpar: () => setEstado({} as E) };
}

/**
 * Para botão solto, fora de formulário. Avisa a cada resposta recusada, mesmo
 * que o texto repita, e devolve o foco: o botão fica desabilitado no envio e o
 * foco cairia no corpo da página. Chame o retorno no clique, com o botão e, se
 * ele puder sumir quando dá certo, o que fica no lugar.
 */
export function useRecusa(
  { estado, enviando, recusa }: ReturnType<typeof useEnvio<EstadoDoFormulario>>,
  aoRecusar?: (erro?: string) => void,
) {
  const origem = useRef<HTMLElement | null>(null);
  const reserva = useRef<HTMLElement | null>(null);
  // `estado` é outro objeto a cada resposta; o texto pode ser o mesmo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por resposta
  useEffect(() => {
    if (enviando || !origem.current) return;
    if (recusa) aoRecusar?.(recusa);
    // No corpo, ou já levado ao título por quem salva o foco: volta.
    const foco = document.activeElement;
    if (
      foco === document.body ||
      foco === origem.current ||
      foco?.tagName === "H1"
    ) {
      (origem.current.isConnected ? origem : reserva).current?.focus();
    }
  }, [estado, enviando]);
  return (botao: HTMLElement | null, noLugar: HTMLElement | null = null) => {
    origem.current = botao;
    reserva.current = noLugar;
    // Some antes de voltar, para o leitor de tela anunciar de novo.
    aoRecusar?.(undefined);
  };
}
