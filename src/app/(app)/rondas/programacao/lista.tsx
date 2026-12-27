"use client";

import { Pencil, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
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
  /** O id da parada que está sendo gravada. */
  const [enviando, setEnviando] = useState<string>();
  const [falha, setFalha] = useState<{ id: string; texto: string }>();
  // A de uma janela que já foi fechada aparece acima da lista.
  const [falhaNaLista, setFalhaNaLista] = useState<string>();
  const ocupado = useRef(false);
  const aberta = useRef<string>(undefined);

  const fechar = () => {
    aberta.current = undefined;
    setParando(undefined);
    setFalha(undefined);
  };
  const parar = async () => {
    if (!parando) return;
    const alvo = parando;
    if (ocupado.current) {
      setFalha({
        id: alvo.id,
        texto: "A parada anterior ainda está sendo gravada. Tente de novo.",
      });
      return;
    }
    ocupado.current = true;
    setEnviando(alvo.id);
    setFalhaNaLista(undefined);
    const r = await semCair(() => pararProgramacao({ id: alvo.id })).finally(
      () => {
        ocupado.current = false;
      },
    );
    setEnviando(undefined);
    // Só a janela que enviou recebe a resposta; outra, aberta no meio, fica.
    const nela = aberta.current === alvo.id;
    if (r.erro) {
      if (nela) setFalha({ id: alvo.id, texto: r.erro });
      else setFalhaNaLista(`${alvo.titulo}: ${r.erro}`);
      return;
    }
    if (nela) fechar();
    recado(
      nela ? "Programação parada." : `${alvo.titulo}: programação parada.`,
    );
  };

  return (
    <>
      <AvisoDeErro mensagem={falhaNaLista} />
      {/* A mesma moldura da lista de checklists: uma caixa, uma linha por
          programação. */}
      <ul className="overflow-hidden rounded-cartao border border-borda bg-tela">
        {linhas.map((l) => (
          <li
            key={l.id}
            className="flex items-center gap-3 border-b border-borda py-3 pr-1 pl-4 last:border-b-0"
          >
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p className="text-leitura font-semibold">{l.titulo}</p>
              <p className="text-leitura text-apoio">{l.texto}</p>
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
                      setFalha(undefined);
                      aberta.current = l.id;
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
        <AvisoDeErro
          mensagem={falha?.id === parando?.id ? falha?.texto : undefined}
        />
        <BotoesDoDialogo>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={enviando !== undefined && enviando === parando?.id}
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
