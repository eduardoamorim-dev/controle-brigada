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
  // Abre com o lugar atual à vista, quando todos estão no mesmo.
  const [local, setLocal] = useState<LocalEscolhido | null>(() => {
    const [primeiro] = itens;
    return itens.every((i) => i.localId === primeiro.localId)
      ? {
          edificacaoId: primeiro.edificacao.id,
          localId: primeiro.localId,
          caminho: caminhoDe(primeiro, comUnidade),
        }
      : null;
  });
  const [referencia, setReferencia] = useState("");
  const [tentou, setTentou] = useState(0);
  // A frase "Hoje está em:" fica no miolo; a janela aponta para ela, para o
  // leitor de tela a dizer ao abrir, junto do título.
  const lugarDeHoje = useId();
  return (
    <DialogoDeEquipamento
      {...janela}
      descritaPor={um ? lugarDeHoje : undefined}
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
        const falta = daTela ?? erros.localId;
        return (
          <>
            {/* Fica no miolo, que rola, e não no cabeçalho, que é preso: um
                caminho comprido toma oito linhas na letra de 20 e, lá em
                cima, deixava o miolo com 10 px e as opções cobertas. */}
            {um && (
              <p id={lugarDeHoje} className="text-apoio wrap-anywhere">
                Hoje está em: {caminhoDe(um, comUnidade)}.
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
                aoMudar={setLocal}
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
