"use client";

import { useState } from "react";
import {
  criarLocais,
  editarLocal,
  moverLocal,
} from "@/modulos/estrutura/acoes";
import type { NoLocal } from "@/modulos/estrutura/consulta";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { Campo } from "@/ui/campo";
import { marcarNovo } from "@/ui/item-novo";
import { Selecao } from "@/ui/selecao";
import { linhas } from "../andares";
import {
  contarDentro,
  destinos,
  type Lugar,
  lugares,
  NIVEIS,
  plural,
  TIPOS,
} from "../arvore";
import { DialogoDeFormulario } from "../dialogos";

type Base = { foco: HTMLElement | null; aoFechar: () => void };

function EscolhaDeTipo({
  valor,
  aoMudar,
  erro,
}: {
  valor: NoLocal["tipo"];
  aoMudar: (tipo: NoLocal["tipo"]) => void;
  erro?: string;
}) {
  return (
    <Selecao
      rotulo="Tipo"
      value={valor}
      onChange={(e) => aoMudar(e.target.value as NoLocal["tipo"])}
      erro={erro}
    >
      {TIPOS.map((t) => (
        <option key={t.valor} value={t.valor}>
          {t.rotulo}
        </option>
      ))}
    </Selecao>
  );
}

/** Um ou muitos, no mesmo lugar. */
export function Adicionar({
  edificacaoId,
  locais,
  onde,
  aoCriar,
  foco,
  aoFechar,
}: Base & {
  edificacaoId: string;
  locais: NoLocal[];
  /** Vazio é direto na edificação. */
  onde: string;
  aoCriar: (paiId: string) => void;
}) {
  const [paiId, setPaiId] = useState(onde);
  const [tipo, setTipo] = useState<NoLocal["tipo"]>("setor");
  const [nomes, setNomes] = useState("");
  const [erro, setErro] = useState<string>();
  const quantos = linhas(nomes).length;

  return (
    <DialogoDeFormulario
      titulo="Adicionar locais"
      botao={quantos > 1 ? `Adicionar ${quantos} locais` : "Adicionar local"}
      acao={criarLocais}
      campos={() => ({ edificacaoId, paiId, tipo, nomes })}
      conferir={() => {
        const falta =
          quantos === 0
            ? "Escreva pelo menos um nome."
            : quantos > 100
              ? "São no máximo 100 por vez."
              : undefined;
        setErro(falta);
        return !falta;
      }}
      aoDarCerto={(r) => {
        marcarNovo(r.ids?.[0]);
        aoCriar(paiId);
      }}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <>
          <Selecao
            rotulo="Onde"
            value={paiId}
            onChange={(e) => setPaiId(e.target.value)}
            erro={estado.campos?.paiId}
          >
            <option value="">Direto na edificação</option>
            {lugares(locais)
              .filter((l) => l.nivel < NIVEIS)
              .map((l) => (
                <option key={l.no.id} value={l.no.id}>
                  {l.caminho}
                </option>
              ))}
          </Selecao>
          <EscolhaDeTipo
            valor={tipo}
            aoMudar={setTipo}
            erro={estado.campos?.tipo}
          />
          <AreaDeTexto
            rotulo="Nomes"
            rows={4}
            value={nomes}
            onChange={(e) => {
              setNomes(e.target.value);
              setErro(undefined);
            }}
            ajuda="Um por linha. Para adicionar só um, escreva um nome."
            erro={erro ?? estado.campos?.nomes}
          />
        </>
      )}
    </DialogoDeFormulario>
  );
}

export function Editar({ no, foco, aoFechar }: Base & { no: NoLocal }) {
  const [nome, setNome] = useState(no.nome);
  const [tipo, setTipo] = useState(no.tipo);
  return (
    <DialogoDeFormulario
      titulo={`Editar ${no.nome}`}
      botao="Salvar"
      acao={editarLocal}
      campos={() => ({ id: no.id, versao: no.versao, nome, tipo })}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <>
          <Campo
            rotulo="Nome"
            name="nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={80}
            autoComplete="off"
            erro={estado.campos?.nome}
          />
          <EscolhaDeTipo
            valor={tipo}
            aoMudar={setTipo}
            erro={estado.campos?.tipo}
          />
        </>
      )}
    </DialogoDeFormulario>
  );
}

export function Mover({
  alvo,
  locais,
  aoMover,
  foco,
  aoFechar,
}: Base & {
  alvo: Lugar;
  locais: NoLocal[];
  aoMover: (paiId: string) => void;
}) {
  const opcoes = destinos(locais, alvo);
  const [paiId, setPaiId] = useState(opcoes[0]?.id ?? "");
  const hoje =
    lugares(locais).find((l) => l.no.id === alvo.paiId)?.caminho ??
    "direto na edificação";
  const dentro = contarDentro(alvo.no.filhos);

  return (
    <DialogoDeFormulario
      titulo={`Mover ${alvo.no.nome}`}
      texto={`Hoje está em: ${hoje}.${
        dentro
          ? ` O que está dentro vai junto: ${plural(dentro, "local", "locais")}.`
          : ""
      }`}
      botao="Mover"
      acao={moverLocal}
      campos={() => ({ id: alvo.no.id, versao: alvo.no.versao, paiId })}
      aoDarCerto={() => aoMover(paiId)}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <Selecao
          rotulo="Mover para"
          value={paiId}
          onChange={(e) => setPaiId(e.target.value)}
          erro={estado.campos?.paiId ?? estado.campos?.nome}
        >
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.rotulo}
            </option>
          ))}
        </Selecao>
      )}
    </DialogoDeFormulario>
  );
}
