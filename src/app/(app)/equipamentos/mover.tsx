"use client";

import { useId, useState } from "react";
import { mover, voltarAoUso } from "@/modulos/equipamentos/acoes";
import type { Item } from "@/modulos/equipamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Campo } from "@/ui/campo";
import {
  ArvoreDeLocais,
  type EdificacaoParaEscolher,
  type LocalEscolhido,
} from "../escolher-local";
import { BuscaDeLocal } from "./busca-de-local";
import { DialogoDeEquipamento, recusaTardia, useChave } from "./dialogo";
import { contarEquipamentos } from "./estado-da-lista";
import { locaisParaVoltar } from "./locais";
import { contar } from "./tipos";

type Base = {
  edificacoes: EdificacaoParaEscolher[];
  aoFechar: () => void;
  foco: HTMLElement | null;
};

const caminhoDe = (i: Item, comUnidade: boolean) =>
  [
    ...(comUnidade ? [i.unidade.nome] : []),
    i.edificacao.nome,
    ...i.caminho,
  ].join(" › ");

export function DialogoDeMover({
  itens,
  aoDarCerto,
  aoJaGravado,
  edificacoes,
  aviso,
  aoFicarVelho,
  aoNaoGravar,
  ...janela
}: Base & {
  itens: Item[];
  /** A recusa chegou depois de a janela fechar: a página mostra a frase. */
  aoNaoGravar?: (frase: string) => void;
  /** Quem dos marcados fica de fora, e por quê. */
  aviso?: string;
  aoFicarVelho?: (semPermissao: boolean) => Promise<string>;
  valeAinda?: () => boolean;
  aoDarCerto?: () => void;
  aoJaGravado?: () => void;
}) {
  const [chave, renovarChave] = useChave();
  const um = itens.length === 1 ? itens[0] : undefined;
  const comUnidade = new Set(edificacoes.map((e) => e.unidade)).size > 1;
  // O lugar de hoje, quando é um só para todos: a janela o diz e abre com ele
  // marcado.
  const juntos = itens.every((i) => i.localId === itens[0].localId);
  // Abre com o lugar atual à vista, quando todos estão no mesmo.
  const [local, setLocal] = useState<LocalEscolhido | null>(() => {
    const [primeiro] = itens;
    return juntos
      ? {
          edificacaoId: primeiro.edificacao.id,
          localId: primeiro.localId,
          caminho: caminhoDe(primeiro, comUnidade),
        }
      : null;
  });
  const [referencia, setReferencia] = useState("");
  const [tentou, setTentou] = useState(0);
  // A recusa do servidor é sobre o local que foi enviado: escolhido outro, ela
  // sai da tela, em vez de ficar até o próximo envio. Guarda-se de qual resposta
  // ela veio, para não reaparecer enquanto o envio seguinte está a caminho.
  const [dispensada, setDispensada] = useState<unknown>();
  // A frase "Hoje está em:" (ou "estão") fica no miolo; a janela aponta para ela, para o
  // leitor de tela a dizer ao abrir, junto do título.
  const lugarDeHoje = useId();
  // O destino só é dito quando é outro lugar. Fica no rodapé: no miolo, acima
  // da lista, a frase mudava de altura e a linha tocada andava.
  const destino =
    local && !itens.every((i) => i.localId === local.localId)
      ? local.caminho
      : undefined;
  return (
    <DialogoDeEquipamento
      {...janela}
      descritaPor={juntos ? lugarDeHoje : undefined}
      noRodape={<Destino caminho={destino} comUnidade={comUnidade} />}
      // Na lista única o lote pode juntar tipos: aí o título não nomeia um.
      titulo={`Mover ${
        um
          ? um.codigo
          : itens.every((i) => i.tipo === itens[0].tipo)
            ? contar(itens[0].tipo, itens.length)
            : contarEquipamentos(itens.length)
      }`}
      aoFicarVelho={aoFicarVelho}
      botao="Mover"
      acao={mover}
      renovarChave={renovarChave}
      aoJaGravado={aoJaGravado}
      aoNaoGravar={(erro, caso) =>
        aoNaoGravar?.(
          caso === "ja_gravado"
            ? // O primeiro envio valeu, e a frase do servidor diz isso.
              erro
            : caso === "sem_resposta"
              ? "Não deu para saber se a mudança de lugar foi gravada. Confira o lugar antes de mover de novo."
              : `A mudança de lugar não foi gravada. ${erro}`,
        )
      }
      campos={() => ({
        chave,
        item: itens.map((i) => `${i.id}:${i.versao}`),
        localId: local?.localId ?? "",
        referencia: um ? referencia : "",
      })}
      visiveis={["localId", "referencia"]}
      conferir={() => {
        setTentou((n) => n + 1);
        return !!local;
      }}
      aoDarCerto={aoDarCerto}
    >
      {(erros, resposta) => {
        // A falta da tela vem antes: a recusa do servidor é do envio anterior.
        const daTela = tentou && !local ? "Escolha o local." : undefined;
        const falta =
          daTela ?? (resposta === dispensada ? undefined : erros.localId);
        return (
          <>
            {/* Fica no miolo, que rola, e não no cabeçalho, que é preso: um
                caminho comprido toma oito linhas na letra de 20 e, lá em
                cima, deixava o miolo com 10 px e as opções cobertas. */}
            {juntos && (
              <p id={lugarDeHoje} className="text-apoio wrap-anywhere">
                Hoje {um ? "está" : "estão"} em:{" "}
                {caminhoDe(itens[0], comUnidade)}.
              </p>
            )}
            {aviso && <p className="text-corpo text-atencao">{aviso}</p>}
            <div
              aria-invalid={falta ? true : undefined}
              tabIndex={-1}
              className="min-w-0"
            >
              <BuscaDeLocal
                naJanela
                comUnidade={comUnidade}
                valor={local}
                aoMudar={(novo) => {
                  setLocal(novo);
                  setDispensada(resposta);
                }}
              />
              <AvisoDeErro
                mensagem={falta}
                // A da tela se repete no clique; a do servidor, quando ele responde.
                resposta={daTela ? tentou : resposta}
              />
            </div>
            {um && (
              <Campo
                rotulo="Ponto de referência (opcional)"
                name="referencia"
                autoComplete="off"
                maxLength={120}
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                erro={erros.referencia}
              />
            )}
          </>
        );
      }}
    </DialogoDeEquipamento>
  );
}

/**
 * Duas linhas sempre, escolhido ou não: a janela não muda de tamanho e a lista
 * fica onde está. A primeira diz o prédio; a segunda, o andar e o que vem
 * dentro dele. Ficam sempre o prédio, o andar e o último nível, que distinguem
 * um local do outro: o que não cabe é cortado no começo do trecho (`rtl` nele,
 * o texto em `ltr` dentro), e o andar tem lugar próprio para não sumir junto.
 */
function Destino({
  caminho,
  comUnidade,
}: {
  caminho?: string;
  comUnidade: boolean;
}) {
  const partes = caminho?.split(" › ") ?? [];
  const doPredio = comUnidade ? 2 : 1;
  const [andar, ...dentro] = partes.slice(doPredio);
  const corta = "min-w-0 truncate text-left [direction:rtl]";
  return (
    <p className="h-[2lh] min-w-0 text-apoio leading-[1.2] [contain:inline-size]">
      {caminho && (
        <>
          <span className="flex gap-1">
            <span className="shrink-0">Vai para:</span>
            <span className={corta}>
              <bdi dir="ltr">{partes.slice(0, doPredio).join(" › ")}</bdi>
            </span>
          </span>
          {dentro.length ? (
            <span className="flex gap-1">
              {/* Nome de andar muito comprido não toma a linha toda. */}
              <span className="max-w-1/2 shrink-0 truncate">{andar}</span>
              <span className="shrink-0">›</span>
              <span className={corta}>
                <bdi dir="ltr">{dentro.join(" › ")}</bdi>
              </span>
            </span>
          ) : (
            <span className={`block ${corta}`}>
              <bdi dir="ltr">{andar}</bdi>
            </span>
          )}
        </>
      )}
    </p>
  );
}

/** Só quando o lugar em que ele ficava foi arquivado. */
export function DialogoDeVolta({
  item,
  edificacoes,
  aoNaoGravar,
  ...janela
}: Base & {
  item: Item;
  /** A recusa chegou depois de a janela fechar: a página mostra a frase. */
  aoNaoGravar?: (frase: string) => void;
}) {
  const [local, setLocal] = useState<LocalEscolhido | null>(null);
  const [tentou, setTentou] = useState(0);
  return (
    <DialogoDeEquipamento
      {...janela}
      titulo={`Voltar ${item.codigo} ao uso`}
      texto="O lugar onde ele ficava está arquivado. Escolha outro."
      botao="Voltar ao uso"
      acao={voltarAoUso}
      aoNaoGravar={recusaTardia(
        aoNaoGravar,
        "A volta ao uso não foi gravada.",
        "Não deu para saber se a volta ao uso foi gravada. Confira a situação dele antes de tentar de novo.",
      )}
      campos={() => ({
        id: item.id,
        versao: String(item.versao),
        localId: local?.localId ?? "",
      })}
      visiveis={["localId"]}
      conferir={() => {
        setTentou((n) => n + 1);
        return !!local;
      }}
    >
      {(erros, resposta) => {
        // A falta da tela vem antes: a recusa do servidor é do envio anterior.
        const daTela = tentou && !local ? "Escolha o local." : undefined;
        const falta = daTela ?? erros.localId;
        return (
          <div
            aria-invalid={falta ? true : undefined}
            tabIndex={-1}
            className="min-w-0"
          >
            <ArvoreDeLocais
              edificacoes={edificacoes}
              carregar={locaisParaVoltar}
              valor={local}
              aoMudar={setLocal}
            />
            <AvisoDeErro
              mensagem={falta}
              // A da tela se repete no clique; a do servidor, quando ele responde.
              resposta={daTela ? tentou : resposta}
            />
          </div>
        );
      }}
    </DialogoDeEquipamento>
  );
}
