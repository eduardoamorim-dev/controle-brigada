import { useState, useTransition } from "react";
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
