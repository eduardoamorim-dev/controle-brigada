"use client";

import { Pencil, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { pararProgramacao } from "@/modulos/rondas/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../../(acesso)/sem-rede";
import { MaisAcoes } from "../../empresa/estrutura/mais-acoes";

export type Linha = {
  id: string;
  titulo: string;
  texto: string;
  possoMudar: boolean;
  /** A pergunta e a consequência, ao parar. */
  parar: { titulo: string; texto: string };
};

export function ListaDaProgramacao({ linhas }: { linhas: Linha[] }) {
  const router = useRouter();
  const recado = useRecado();
  const [parando, setParando] = useState<Linha>();
  const [origem, setOrigem] = useState<HTMLElement | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string>();

  const fechar = () => {
    setParando(undefined);
    setFalha(undefined);
  };
  const parar = async () => {
    if (!parando) return;
    setEnviando(true);
    const r = await semCair(() => pararProgramacao({ id: parando.id }));
    setEnviando(false);
    if (r.erro) return setFalha(r.erro);
    fechar();
    recado("Programação parada.");
  };

  return (
    <>
      <ul className="border-t border-linha">
        {linhas.map((l) => (
          <li
            key={l.id}
            className="flex items-center gap-3 border-b border-linha py-3"
          >
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p className="text-corpo font-semibold">{l.titulo}</p>
              <p className="text-corpo text-texto-suave">{l.texto}</p>
            </div>
            {l.possoMudar && (
              <MaisAcoes
                de={l.titulo}
                acoes={[
                  {
                    rotulo: "Mudar",
                    icone: Pencil,
                    fazer: () => router.push(`/rondas/programacao/${l.id}`),
                  },
                  {
                    rotulo: "Parar de repetir",
                    icone: Square,
                    perigo: true,
                    fazer: (botao) => {
                      setOrigem(botao);
                      setParando(l);
                    },
                  },
                ]}
              />
            )}
          </li>
        ))}
      </ul>
      <Dialogo
        alerta
        aberto={Boolean(parando)}
        aoFechar={fechar}
        titulo={parando?.parar.titulo ?? ""}
        texto={parando?.parar.texto}
        devolverFocoA={origem}
      >
        <AvisoDeErro mensagem={falha} />
        <BotoesDoDialogo>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={enviando}
            onClick={parar}
          >
            Parar de repetir
          </Botao>
          <Botao variante="secundario" tamanho="grande" onClick={fechar}>
            Voltar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
