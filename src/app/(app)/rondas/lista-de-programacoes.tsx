"use client";

import { Pencil, Square } from "lucide-react";
import { useRef, useState } from "react";
import { pararProgramacao } from "@/modulos/rondas/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { MaisAcoes } from "@/ui/mais-acoes";
import { useRecado } from "@/ui/recado";
import { semCair } from "../../(acesso)/sem-rede";
import { useJanelaNoEndereco } from "./janela-no-endereco";

export type Linha = {
  id: string;
  titulo: string;
  texto: string;
  /** Os pedaços do texto, um por coluna da tabela. */
  tipo: string;
  unidade: string;
  repete: string;
  ate: string;
  edificacoes: string;
  /** "janeiro de 2027", ou vazio quando não há próxima. */
  proxima: string;
  /** O endereço da aba com a janela "Mudar programação" desta linha. */
  mudar: string;
  possoMudar: boolean;
  /** A pergunta e a consequência, ao parar. */
  parar: { titulo: string; texto: string };
};

// As células quebram a linha em vez de cortar: nome de unidade e de prédio é
// o que a pessoa escreveu. Não partem do `TD` do molde, que fixa a altura e
// proíbe a quebra.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

// Edificações e Próxima só são colunas com espaço (lista de 1024 para cima).
// Sem elas, o que mostram desce para a segunda linha do tipo.
const DE_1024 = "hidden @5xl/programacao:table-cell";

export function ListaDaProgramacao({ linhas }: { linhas: Linha[] }) {
  const janela = useJanelaNoEndereco();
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

  const acoesDe = (l: Linha) =>
    l.possoMudar && (
      <MaisAcoes
        de={l.titulo}
        acoes={[
          {
            rotulo: "Mudar",
            icone: Pencil,
            // O "⋯" segue junto: é a ele que o foco volta ao fechar.
            fazer: (botao) => janela.abrir(l.mudar, botao),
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
    );
  const algumaAcao = linhas.some((l) => l.possoMudar);
  return (
    <>
      <AvisoDeErro mensagem={falhaNaLista} />
      {/* No computador (de 768 de tela para cima), a tabela. A linha de quem
          pode mudar abre "Mudar programação"; a de quem não pode não abre
          nada, porque não há mais o que ver. */}
      <div
        data-programacao
        className="@container/programacao overflow-hidden rounded-cartao border border-borda bg-tela max-md:hidden"
      >
        <table className={TABELA}>
          <thead>
            <tr>
              <th scope="col" className={TH}>
                Tipo
              </th>
              <th scope="col" className={`${TH} w-36`}>
                Unidade
              </th>
              <th scope="col" className={`${TH} w-32`}>
                Repete
              </th>
              <th scope="col" className={`${TH} w-36`}>
                Fazer até
              </th>
              <th scope="col" className={`${TH} ${DE_1024} w-48`}>
                Edificações
              </th>
              <th scope="col" className={`${TH} ${DE_1024} w-36`}>
                Próxima
              </th>
              {algumaAcao && (
                <th scope="col" className={`${TH} w-14`}>
                  <span className="sr-only">Ações</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={l.id}
                className={l.possoMudar ? `${TR} cursor-pointer` : "group"}
                onClick={
                  l.possoMudar
                    ? (e) => {
                        // O "⋯" e o menu dele cuidam do próprio clique.
                        if (
                          (e.target as HTMLElement).closest(
                            "button, a, [role=menu]",
                          )
                        ) {
                          return;
                        }
                        // Clique na linha: o foco volta ao "⋯" dela, que
                        // é o que a linha tem de alcançável pelo teclado.
                        janela.abrir(
                          l.mudar,
                          e.currentTarget.querySelector("button"),
                        );
                      }
                    : undefined
                }
              >
                <td className={CELULA}>
                  <span className="block font-medium">{l.tipo}</span>
                  <span className="block text-apoio @5xl/programacao:hidden">
                    {[l.edificacoes, l.proxima && `Próxima: ${l.proxima}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </td>
                <td className={CELULA}>{l.unidade}</td>
                <td className={CELULA}>{l.repete}</td>
                <td className={CELULA}>{l.ate}</td>
                <td className={`${CELULA} ${DE_1024}`}>{l.edificacoes}</td>
                <td className={`${CELULA} ${DE_1024}`}>{l.proxima}</td>
                {algumaAcao && (
                  <td className={`${CELULA} px-2 text-right`}>{acoesDe(l)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* A mesma moldura da lista de checklists: uma caixa, uma linha por
          programação. */}
      <ul className="overflow-hidden rounded-cartao border border-borda bg-tela md:hidden">
        {linhas.map((l) => (
          <li
            key={l.id}
            className="flex items-center gap-3 border-b border-borda py-3 pr-1 pl-4 last:border-b-0"
          >
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p className="text-leitura font-semibold">{l.titulo}</p>
              <p className="text-leitura text-apoio">{l.texto}</p>
            </div>
            {acoesDe(l)}
          </li>
        ))}
      </ul>
      <Dialogo
        travaNoEnvio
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
          <BotaoQueFecha
            variante="secundario"
            tamanho="grande"
            disabled={enviando !== undefined && enviando === parando?.id}
            onClick={fechar}
          >
            Voltar
          </BotaoQueFecha>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
