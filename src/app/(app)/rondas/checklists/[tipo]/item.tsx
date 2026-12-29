"use client";

import { useState } from "react";
import type { Tipo } from "@/modulos/equipamentos/regras";
import { type Item, VALE_PARA } from "@/modulos/rondas/checklists";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useUmPorVez } from "@/ui/um-por-vez";
import { marcadosDe, NOME_DO_CAMPO, nomeDoValor } from "../nomes";

/** Editar ou adicionar uma pergunta. */
export function DialogoDoItem({
  tipo,
  item,
  novo,
  devolverFocoA,
  aoFechar,
  aoSalvar,
}: {
  tipo: Tipo;
  item: Item;
  novo: boolean;
  devolverFocoA: HTMLElement | null;
  aoFechar: () => void;
  /** Devolve a recusa, se houver. */
  aoSalvar: (item: Item) => Promise<string | undefined>;
}) {
  const campos = Object.keys(VALE_PARA[tipo]);
  const [pergunta, setPergunta] = useState(item.pergunta);
  const [comoVerificar, setComoVerificar] = useState(item.comoVerificar);
  const [problema, setProblema] = useState(item.problema);
  const [critico, setCritico] = useState(item.critico);
  const [todos, setTodos] = useState(item.vale.length === 0);
  const [marcados, setMarcados] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(campos.map((c) => [c, marcadosDe(item, tipo, c)])),
  );
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const recusar = (texto: string) =>
    setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));

  const salvar = umPorVez(async () => {
    const vale = todos
      ? []
      : campos.flatMap((campo) => {
          const escolhidos = marcados[campo];
          if (escolhidos.length === VALE_PARA[tipo][campo].length) return [];
          // Sem mudança, a condição fica como estava ("menos CO₂").
          const antes = item.vale.find((c) => c.campo === campo);
          const igual =
            antes && marcadosDe(item, tipo, campo).join() === escolhidos.join();
          return [igual ? antes : { campo, em: escolhidos }];
        });
    if (!todos && campos.some((c) => marcados[c].length === 0)) {
      return recusar("Escolha para quais vale.");
    }
    setEnviando(true);
    const recusa = await aoSalvar({
      ...item,
      pergunta,
      comoVerificar,
      problema,
      critico,
      vale,
    });
    setEnviando(false);
    if (recusa) recusar(recusa);
  });

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      titulo={novo ? "Adicionar item" : "Editar item"}
      perguntaAoFechar={novo ? "novo" : "edicao"}
      devolverFocoA={devolverFocoA}
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            Cancelar
          </BotaoQueFecha>
          <Botao carregando={enviando} onClick={salvar}>
            {novo ? "Adicionar item" : "Salvar item"}
          </Botao>
        </>
      }
    >
      <AreaDeTexto
        rotulo="Pergunta"
        ajuda="Escreva para que Sim queira dizer conforme."
        rows={3}
        maxLength={160}
        value={pergunta}
        onChange={(e) => setPergunta(e.target.value)}
      />
      <AreaDeTexto
        rotulo="Como verificar (opcional)"
        ajuda="Diga onde olhar e o que não fazer."
        rows={3}
        maxLength={300}
        value={comoVerificar}
        onChange={(e) => setComoVerificar(e.target.value)}
      />
      <Campo
        rotulo="Nome do problema"
        name="problema"
        ajuda="Exemplo: Ponteiro fora da faixa verde."
        maxLength={80}
        value={problema}
        onChange={(e) => setProblema(e.target.value)}
      />
      <Caixa
        rotulo="Item crítico"
        ajuda={
          <p className="text-apoio">
            Se estiver errado, abre uma não-conformidade de gravidade alta.
          </p>
        }
        marcada={critico}
        aoMudar={setCritico}
      />
      {campos.length > 0 && (
        <div>
          <Caixa rotulo="Vale para todos" marcada={todos} aoMudar={setTodos} />
          {!todos &&
            campos.map((campo) => (
              <fieldset key={campo} className="mt-3 pl-9">
                <legend className="font-medium">
                  {NOME_DO_CAMPO[campo] ?? campo}
                </legend>
                {VALE_PARA[tipo][campo].map((valor) => (
                  <Caixa
                    key={valor}
                    rotulo={nomeDoValor(tipo, campo, valor)}
                    marcada={marcados[campo].includes(valor)}
                    aoMudar={(sim) =>
                      setMarcados((m) => ({
                        ...m,
                        [campo]: VALE_PARA[tipo][campo].filter((v) =>
                          v === valor ? sim : m[campo].includes(v),
                        ),
                      }))
                    }
                  />
                ))}
              </fieldset>
            ))}
        </div>
      )}
      <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
    </Dialogo>
  );
}
