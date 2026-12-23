import { useState, useTransition } from "react";
import type { EstadoDaEquipe } from "@/modulos/organizacoes/acoes";
import { semCair } from "../(acesso)/sem-rede";

type Acao = (
  anterior: EstadoDaEquipe,
  dados: FormData,
) => Promise<EstadoDaEquipe>;

/**
 * Envia uma ação sem `<form action>`: assim o React não limpa o formulário
 * depois de um erro, e as caixas marcadas continuam como estavam.
 */
export function useEnvio(
  acao: Acao,
  aoDarCerto?: (resposta: EstadoDaEquipe) => void,
) {
  const [estado, setEstado] = useState<EstadoDaEquipe>({});
  const [enviando, iniciar] = useTransition();

  function enviar(dados: FormData) {
    iniciar(async () => {
      const resposta = await semCair<EstadoDaEquipe>(() => acao({}, dados));
      iniciar(() => {
        setEstado(resposta);
        if (!resposta.erro && !resposta.campos) aoDarCerto?.(resposta);
      });
    });
  }

  // Uma recusa pode vir em um campo que a tela não tem: junta tudo.
  const recusa = estado.erro ?? Object.values(estado.campos ?? {})[0];

  return { estado, recusa, enviando, enviar, limpar: () => setEstado({}) };
}
