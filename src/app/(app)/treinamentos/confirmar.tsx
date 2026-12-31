"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import { confirmarPresenca } from "@/modulos/treinamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { useRecusa } from "../use-envio";
import { useAcao } from "./comum";
import { aparece, nomeDaTurma } from "./foco";

export function ConfirmarPresenca({ id }: { id: string }) {
  // O botão some quando dá certo: o foco vai ao nome do treinamento. A linha
  // é procurada na hora, pelo id: a do clique pode já não estar na página, se
  // a lista trocou de forma (tabela ou linhas) enquanto o envio ia.
  // Só se o foco ficou sem dono (no corpo) ou continua nesta turma: quem já
  // foi para o filtro ou para o menu enquanto o envio ia fica onde está. E
  // sem mover a página se a pessoa rolou para longe da turma nesse meio tempo:
  // a rolagem do clique fica guardada para saber se ela rolou. Sem ter rolado,
  // o foco vai do jeito comum, e o navegador traz o nome para a vista se ele
  // estiver atrás da barra de cima (o botão, logo abaixo dela, estava à vista).
  const rolagem = useRef(0);
  const envio = useAcao(confirmarPresenca, () => {
    const foco = document.activeElement;
    const nestaTurma = foco?.closest(`[data-turma="${CSS.escape(id)}"]`);
    if (foco !== document.body && !nestaTurma) return;
    const nome = nomeDaTurma(id);
    nome?.focus({
      preventScroll: scrollY !== rolagem.current && !aparece(nome),
    });
  });
  const { estado, recusa, enviando, mandar } = envio;
  const devolver = useRecusa(envio);
  return (
    <div className="grid grid-cols-1 gap-2 max-md:basis-full">
      <Botao
        carregando={enviando}
        onClick={(e) => {
          rolagem.current = scrollY;
          devolver(e.currentTarget);
          mandar({ id }, id);
        }}
      >
        <Check className="size-5" aria-hidden="true" />
        Confirmar presença
      </Botao>
      <AvisoDeErro mensagem={recusa} resposta={estado} />
    </div>
  );
}
