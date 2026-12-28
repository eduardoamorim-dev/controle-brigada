"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { excluirCargo } from "@/modulos/organizacoes/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../../use-envio";

export type CargoAExcluir = {
  id: string;
  nome: string;
  pessoas: number;
  vePessoas: boolean;
};

/** Confirmação de exclusão, ou a explicação de por que não dá. */
export function ExcluirCargo({
  id,
  nome,
  pessoas,
  vePessoas,
  aberto,
  aoFechar,
  aoExcluir,
  devolverFocoA,
}: CargoAExcluir & {
  aberto: boolean;
  aoFechar: () => void;
  aoExcluir?: () => void;
  devolverFocoA?: HTMLElement | null;
}) {
  const recado = useRecado();
  const { estado, recusa, enviando, enviar, limpar } = useEnvio(
    excluirCargo,
    (r) => {
      recado(r.aviso ?? "Cargo excluído.");
      aoFechar();
      aoExcluir?.();
    },
  );
  const fechar = () => {
    limpar();
    aoFechar();
  };
  const emUso = pessoas > 0;

  return (
    <Dialogo
      travaNoEnvio
      alerta
      aberto={aberto}
      aoFechar={fechar}
      devolverFocoA={devolverFocoA}
      titulo={
        emUso ? `O cargo ${nome} está em uso` : `Excluir o cargo ${nome}?`
      }
      texto={
        emUso
          ? `${pessoas === 1 ? "1 pessoa tem" : `${pessoas} pessoas têm`} este cargo. Dê outro cargo a elas antes de excluir.`
          : "Esta ação não pode ser desfeita."
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        {emUso ? (
          vePessoas && (
            <Link
              href={`/pessoas?cargo=${id}`}
              className={classesDoBotao({ tamanho: "grande" })}
            >
              Ver as pessoas
            </Link>
          )
        ) : (
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={enviando}
            onClick={() => {
              const dados = new FormData();
              dados.set("id", id);
              enviar(dados);
            }}
          >
            <Trash2 className="size-5 shrink-0" aria-hidden="true" />
            Excluir cargo
          </Botao>
        )}
        <BotaoQueFecha
          variante="secundario"
          tamanho="grande"
          disabled={enviando}
          onClick={fechar}
        >
          {emUso ? "Fechar" : "Cancelar"}
        </BotaoQueFecha>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
