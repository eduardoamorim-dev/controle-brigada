"use client";

import { useEffect, useRef, useState } from "react";
import { criarLocais, type EstadoDaEstrutura } from "@/modulos/estrutura/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../use-envio";
import { plural } from "./arvore";
import { CriadorDeAndares, useAndares } from "./criador-de-andares";
import { dadosDe } from "./dialogos";
import { type ControleDoRascunho, SairSemSalvar } from "./janela-de-edificacao";

/**
 * Criar vários andares de uma vez num prédio que já existe. É a página
 * antiga, em janela larga: o que já existe aparece travado e não é criado de
 * novo.
 */
export function JanelaDeAndares({
  edificacao,
  existentes,
  controle,
  foco,
  aoFechar,
}: {
  edificacao: { id: string; nome: string };
  /** Nome não se repete entre irmãos: o que já está na raiz trava. */
  existentes: string[];
  controle: ControleDoRascunho;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const andares = useAndares(existentes);
  const inicio = useRef(Object.values(andares.campos).join());
  const [tentou, setTentou] = useState(0);
  const [saindo, setSaindo] = useState(false);
  const { estado, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    criarLocais,
    (r) => {
      marcarNovo(r.ids?.[0]);
      if (r.aviso) recado(r.aviso);
      aoFechar();
    },
  );

  const sujo = Object.values(andares.campos).join() !== inicio.current;
  controle.current = { sujo, perguntar: () => setSaindo(true) };
  const sair = () => (sujo ? setSaindo(true) : aoFechar());

  const quantos = andares.escolhidos.length;
  const tudoExiste =
    andares.itens.length > 0 && andares.itens.every((a) => a.existe);
  const erros = tentou ? andares.erros : {};
  const doServidor = estado.campos?.nomes;

  useEffect(() => {
    if (!tentou && !estado.erro && !estado.campos) return;
    formulario.current
      ?.querySelector<HTMLElement>("[aria-invalid=true], [data-aviso]")
      ?.focus();
  }, [tentou, estado]);

  return (
    <>
      <Dialogo
        aberto
        aoFechar={sair}
        devolverFocoA={foco}
        largura="detalhe"
        titulo="Criar vários andares"
        texto={`Em ${edificacao.nome}. O que já existe não é criado de novo.`}
        rodape={
          <>
            <Botao variante="secundario" onClick={sair}>
              Cancelar
            </Botao>
            {!tudoExiste && (
              <Botao type="submit" form="criar-andares" carregando={enviando}>
                {quantos > 0
                  ? `Criar ${plural(quantos, "pavimento", "pavimentos")}`
                  : "Criar pavimentos"}
              </Botao>
            )}
          </>
        }
      >
        <form
          id="criar-andares"
          ref={formulario}
          method="post"
          noValidate
          className="grid grid-cols-1 gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (tudoExiste) return;
            if (!andares.valido) {
              setTentou((v) => v + 1);
              return;
            }
            enviar(
              dadosDe({
                edificacaoId: edificacao.id,
                paiId: "",
                tipo: "pavimento",
                nomes: andares.escolhidos,
                setores: andares.campos.setores,
              }),
            );
          }}
        >
          <fieldset disabled={enviando} className="min-w-0">
            <CriadorDeAndares
              andares={andares}
              erros={{
                ...erros,
                pavimentos: tudoExiste
                  ? undefined
                  : (doServidor ?? erros.pavimentos),
                setores: estado.campos?.setores ?? erros.setores,
              }}
            />
          </fieldset>
          {estado.erro && (
            <div data-aviso tabIndex={-1}>
              <AvisoDeErro mensagem={estado.erro} resposta={estado} />
            </div>
          )}
          {tudoExiste && (
            <output className="block text-leitura">
              Todos estes pavimentos já existem.
            </output>
          )}
        </form>
      </Dialogo>

      <SairSemSalvar
        aberto={saindo}
        titulo="Sair sem criar?"
        aoFicar={() => setSaindo(false)}
        aoSair={() => {
          setSaindo(false);
          aoFechar();
        }}
      />
    </>
  );
}
