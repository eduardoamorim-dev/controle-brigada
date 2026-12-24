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
) {
  const [estado, setEstado] = useState<E>({} as E);
  const [enviando, iniciar] = useTransition();

  function enviar(dados: FormData) {
    iniciar(async () => {
      const resposta = await semCair<E>(() => acao({} as E, dados));
      iniciar(() => {
        setEstado(resposta);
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
 * que o texto repita, e devolve o foco a quem enviou: o botão fica desabilitado
 * no envio e o foco cairia no corpo da página. Chame o retorno no clique.
 */
export function useRecusa(
  { estado, enviando, recusa }: ReturnType<typeof useEnvio<EstadoDoFormulario>>,
  aoRecusar?: (erro?: string) => void,
) {
  const origem = useRef<HTMLElement | null>(null);
  // `estado` é outro objeto a cada resposta; o texto pode ser o mesmo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por resposta
  useEffect(() => {
    if (enviando || !recusa) return;
    aoRecusar?.(recusa);
    // No corpo, ou já levado ao título por quem salva o foco: volta ao botão.
    const foco = document.activeElement;
    if (
      foco === document.body ||
      foco === origem.current ||
      foco?.tagName === "H1"
    ) {
      origem.current?.focus();
    }
  }, [estado, enviando]);
  return (botao: HTMLElement | null) => {
    origem.current = botao;
    // Some antes de voltar, para o leitor de tela anunciar de novo.
    aoRecusar?.(undefined);
  };
}
