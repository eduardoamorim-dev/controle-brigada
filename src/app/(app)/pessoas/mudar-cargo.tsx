"use client";

import { useState } from "react";
import {
  definirCargos,
  mudarCargoDoConvite,
} from "@/modulos/organizacoes/acoes";
import type { Pessoa } from "@/modulos/organizacoes/pessoas";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio } from "../use-envio";
import type { CargoDaTela } from "./tipos";

type Props = {
  pessoa: Pessoa;
  cargos: CargoDaTela[];
  /** O Master não sai desta pessoa: não sobraria outro que entre com e-mail. */
  ultimoMaster: boolean;
  aoFechar: () => void;
  devolverFocoA: HTMLElement | null;
};

const SEM_PERMISSAO = "Tem permissões que você não tem.";

function Aviso({ children }: { children: string }) {
  return <p className="text-corpo text-atencao">{children}</p>;
}

/** Cargos de quem já é da empresa: um ou mais, na empresa inteira. */
export function MudarCargos({
  pessoa,
  cargos,
  ultimoMaster,
  aoFechar,
  devolverFocoA,
}: Props) {
  const recado = useRecado();
  // Só os da empresa inteira: mandar o de uma unidade daria o cargo em todas.
  const [marcados, setMarcados] = useState(
    () => new Set(pessoa.cargos.filter((c) => !c.unidadeId).map((c) => c.id)),
  );
  const [confirmando, setConfirmando] = useState(false);
  const { estado, recusa, enviando, enviar } = useEnvio(definirCargos, () => {
    recado(`Cargos de ${pessoa.nome.split(/\s+/)[0]} salvos.`);
    aoFechar();
  });
  const emUnidade = pessoa.cargos.filter((c) => c.unidadeId);
  const deuMaster = cargos.some(
    (c) =>
      c.master &&
      marcados.has(c.id) &&
      !pessoa.cargos.some((p) => p.id === c.id),
  );
  const perdeAcesso =
    pessoa.euMesmo &&
    pessoa.cargos.some((p) => cargos.find((c) => c.id === p.id)?.daCargos) &&
    !cargos.some((c) => c.daCargos && marcados.has(c.id)) &&
    !emUnidade.some((p) => cargos.find((c) => c.id === p.id)?.daCargos);

  function salvar(confirmado = false) {
    if (perdeAcesso && !confirmado) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
    const dados = new FormData();
    dados.set("membroId", pessoa.id);
    for (const id of marcados) dados.append("cargos", id);
    enviar(dados);
  }

  if (confirmando) {
    return (
      <Dialogo
        alerta
        aberto
        aoFechar={() => setConfirmando(false)}
        devolverFocoA={devolverFocoA}
        titulo="Você vai perder este acesso"
        texto="Depois de salvar, você não consegue mais dar e tirar cargos. Outra pessoa vai precisar devolver a permissão."
      >
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => salvar(true)}>
            Salvar mesmo assim
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setConfirmando(false)}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    );
  }

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      titulo={`Cargos de ${pessoa.nome}`}
      texto="Marque um ou mais. A mudança vale na hora."
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <div className="divide-y divide-linha">
        {cargos.map((c) => {
          const preso = c.master && ultimoMaster && marcados.has(c.id);
          return (
            <Caixa
              key={c.id}
              rotulo={c.nome}
              marcada={marcados.has(c.id)}
              travada={enviando || !c.posso || preso}
              motivo={
                !c.posso
                  ? SEM_PERMISSAO
                  : preso
                    ? "A empresa precisa de pelo menos um Master que entre com e-mail."
                    : undefined
              }
              ajuda={
                c.descricao && <p className="text-texto-suave">{c.descricao}</p>
              }
              aoMudar={(marcar) =>
                setMarcados((antes) => {
                  const depois = new Set(antes);
                  if (marcar) depois.add(c.id);
                  else depois.delete(c.id);
                  return depois;
                })
              }
            />
          );
        })}
      </div>
      {emUnidade.length > 0 && (
        <p className="text-corpo text-texto-suave">
          Também tem, só em uma unidade ou edificação:{" "}
          {emUnidade.map((c) => c.nome).join(", ")}. Isso não muda aqui.
        </p>
      )}
      {deuMaster && (
        <Aviso>
          O Master pode tudo na empresa, inclusive tirar o seu acesso.
        </Aviso>
      )}
      {marcados.size === 0 && (
        <Aviso>Toda pessoa precisa de pelo menos um cargo. Escolha um.</Aviso>
      )}
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
          carregando={enviando}
          disabled={marcados.size === 0}
          onClick={() => salvar()}
        >
          Salvar cargos
        </Botao>
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Cancelar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

/** Quem ainda não aceitou o convite leva um cargo só. */
export function MudarCargoDoConvite({
  pessoa,
  cargos,
  aoFechar,
  devolverFocoA,
}: Omit<Props, "ultimoMaster">) {
  const recado = useRecado();
  const atual = pessoa.cargos[0]?.id ?? "";
  const [cargoId, setCargoId] = useState(atual);
  const { estado, recusa, enviando, enviar } = useEnvio(
    mudarCargoDoConvite,
    (r) => {
      recado(r.aviso ?? "Cargo do convite salvo.");
      aoFechar();
    },
  );
  const preso = cargos.some((c) => c.id === atual && !c.posso);

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      titulo={`Cargo de ${pessoa.nome}`}
      texto="É com este cargo que a pessoa entra quando aceitar o convite."
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <Selecao
        rotulo="Cargo"
        value={cargoId}
        disabled={preso || enviando}
        onChange={(e) => setCargoId(e.target.value)}
      >
        <option value="" disabled>
          Escolha um cargo
        </option>
        {cargos.map((c) => (
          <option key={c.id} value={c.id} disabled={!c.posso}>
            {c.nome}
            {!c.posso && " (tem permissões que você não tem)"}
          </option>
        ))}
      </Selecao>
      {preso && <p className="text-corpo text-texto-suave">{SEM_PERMISSAO}</p>}
      <BotoesDoDialogo>
        {!preso && (
          <Botao
            tamanho="grande"
            carregando={enviando}
            disabled={!cargoId}
            onClick={() => {
              const dados = new FormData();
              dados.set("conviteId", pessoa.id);
              dados.set("cargoId", cargoId);
              enviar(dados);
            }}
          >
            Salvar cargo
          </Botao>
        )}
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Cancelar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
