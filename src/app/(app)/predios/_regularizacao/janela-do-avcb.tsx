"use client";

import { useRouter } from "next/navigation";
import {
  dispensarAvcb,
  type EstadoDaRegularizacao,
  exigirAvcb,
} from "@/modulos/regularizacao/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../../use-envio";

// "Este prédio não precisa de AVCB" e "Voltar a exigir": ações do "⋯" da lista
// e da ficha. Os textos são os da tela de Regularização de hoje.

const PERGUNTA = {
  dispensar: {
    titulo: "Este prédio não precisa de AVCB?",
    texto:
      "Ele deixa de ser cobrado por AVCB ou CLCB nos Alertas e no Painel. Dá para voltar a exigir depois.",
    botao: "Confirmar",
  },
  exigir: {
    titulo: "Voltar a exigir o AVCB?",
    texto:
      "Enquanto não houver AVCB ou CLCB registrado, o prédio volta a aparecer como em falta.",
    botao: "Voltar a exigir",
  },
} as const;

export function JanelaDoAvcb({
  o,
  predio,
  foco,
  aoFechar,
}: {
  o: keyof typeof PERGUNTA;
  predio: { id: string; nome: string };
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    (_, dados) => (o === "exigir" ? exigirAvcb : dispensarAvcb)({}, dados),
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      if (r.recusa === "indisponivel") router.refresh();
    },
  );
  const p = PERGUNTA[o];
  return (
    <Dialogo
      travaNoEnvio
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={p.titulo}
      texto={`${predio.nome}. ${p.texto}`}
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            onClick={aoFechar}
          >
            Voltar
          </BotaoQueFecha>
          <Botao
            carregando={enviando}
            onClick={() => {
              const dados = new FormData();
              // `id` é a trava do clique duplo; `edificacaoId`, o que a ação lê.
              dados.set("id", predio.id);
              dados.set("edificacaoId", predio.id);
              enviar(dados);
            }}
          >
            {p.botao}
          </Botao>
        </>
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
    </Dialogo>
  );
}
