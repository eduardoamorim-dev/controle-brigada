"use client";

import {
  Box,
  Card,
  Checkbox,
  Flex,
  Grid,
  Heading,
  Text,
} from "@radix-ui/themes";
import { useId, useState } from "react";
import { Botao } from "./botao";
import { Campo } from "./campo";

export type PessoaDaLista = {
  id: string;
  nome: string;
  /** O cargo, quando o servidor manda: aparece embaixo do nome. */
  cargo?: string | null;
};

const semAcento = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

/**
 * Busca e marca várias pessoas, num bloco fechado: o título conta quantas
 * estão marcadas de quantas há, a busca e os botões ficam dentro dele, e a
 * lista tem altura limitada com rolagem própria (200 pessoas não esticam a
 * página). A busca não desfaz o que já está marcado.
 *
 * É a mesma peça em todo formulário que escolhe gente (treinamento, ata).
 * Dentro de uma janela use `emJanela`: a janela já é a moldura, e um bloco
 * com borda dentro dela seria moldura dentro de moldura.
 */
export function EscolherPessoas({
  pessoas,
  marcadas,
  aoMudar,
  erro,
  emJanela = false,
}: {
  pessoas: PessoaDaLista[];
  marcadas: Set<string>;
  aoMudar: (marcadas: Set<string>) => void;
  erro?: string;
  /** Sem a moldura de bloco: para dentro de uma janela. */
  emJanela?: boolean;
}) {
  const titulo = useId();
  const [busca, setBusca] = useState("");
  const achadas = pessoas.filter((p) =>
    semAcento(p.nome).includes(semAcento(busca.trim())),
  );
  const mudar = (ids: string[], marcar: boolean) => {
    const depois = new Set(marcadas);
    for (const id of ids) {
      if (marcar) depois.add(id);
      else depois.delete(id);
    }
    aoMudar(depois);
  };
  const grupo = (
    <fieldset
      aria-labelledby={titulo}
      aria-invalid={erro ? true : undefined}
      tabIndex={-1}
      className="min-w-0"
    >
      <Flex direction="column" gap="4">
        <Flex direction="column" gap="1">
          <Heading as="h2" size="4" id={titulo}>
            Participantes: {marcadas.size} de {pessoas.length}
          </Heading>
          {erro && (
            <Text as="p" size="3" color="red">
              {erro}
            </Text>
          )}
        </Flex>
        {/* A busca fica com o que sobra da linha; os dois botões andam
              JUNTOS, alinhados pela base do campo. Sem espaço para os três,
              o par desce inteiro e divide a linha de baixo: nenhum fica
              sozinho, e a linha vai até a borda. */}
        <Flex gap="2" align="end" wrap="wrap">
          <Box flexGrow="999" flexBasis="16rem" minWidth="0">
            <Campo
              rotulo="Procurar pessoa"
              name="procurarPessoa"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              // Enter aqui não pode gravar o formulário.
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            />
          </Box>
          <Flex gap="2" flexGrow="1" wrap="wrap">
            <Botao
              variante="secundario"
              // Numa linha só: sem lugar, o par desce inteiro em vez de quebrar o
              // rótulo e ficar mais alto que o campo ao lado.
              className="flex-1 whitespace-nowrap"
              disabled={achadas.length === 0}
              onClick={() =>
                mudar(
                  achadas.map((p) => p.id),
                  true,
                )
              }
            >
              Marcar {busca.trim() ? "as achadas" : "todas"} ({achadas.length})
            </Botao>
            <Botao
              variante="secundario"
              className="flex-1 whitespace-nowrap"
              disabled={marcadas.size === 0}
              onClick={() => aoMudar(new Set())}
            >
              Desmarcar todas
            </Botao>
          </Flex>
        </Flex>
        {achadas.length === 0 ? (
          <Text as="p" size="3" color="gray">
            Ninguém com esse nome.
          </Text>
        ) : (
          // Cerca de oito linhas à vista; o resto rola aqui dentro, com a
          // rolagem do próprio navegador (a do sistema de quem usa).
          <Box maxHeight="24rem" overflowY="auto">
            <Grid
              columns="repeat(auto-fill, minmax(min(100%, 12rem), 1fr))"
              gapX="4"
              pr="3"
            >
              {achadas.map((p) => (
                <Text
                  as="label"
                  size="3"
                  key={p.id}
                  className="flex min-h-comando min-w-0 cursor-pointer items-center gap-3 py-1"
                >
                  <Checkbox
                    size="3"
                    highContrast
                    className="shrink-0"
                    checked={marcadas.has(p.id)}
                    onCheckedChange={(m) => mudar([p.id], m === true)}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    {/* O nome aparece inteiro, quebrando em quantas linhas
                        precisar: no toque não há dica, e nomes de começo
                        igual, cortados, ficariam iguais na tela. Sem ligadura:
                        quando a quebra cai no meio de um "fi", o navegador
                        mede a linha com a ligadura e a desenha sem ela, e o
                        nome sem espaço passava 4 px da coluna. */}
                    <span className="wrap-anywhere [font-variant-ligatures:none]">
                      {p.nome}
                    </span>
                    {/* O cargo também quebra: no toque não há dica para
                        mostrar o que as reticências esconderiam. */}
                    {p.cargo && (
                      <Text
                        as="span"
                        size="2"
                        color="gray"
                        className="wrap-anywhere [font-variant-ligatures:none]"
                      >
                        {p.cargo}
                      </Text>
                    )}
                  </span>
                </Text>
              ))}
            </Grid>
          </Box>
        )}
      </Flex>
    </fieldset>
  );
  return emJanela ? (
    grupo
  ) : (
    <Card asChild size="3">
      {grupo}
    </Card>
  );
}
