"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { criarLocais, type EstadoDaEstrutura } from "@/modulos/estrutura/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../../../../use-envio";
import { plural } from "../../arvore";
import { BARRA } from "../../barra";
import { CriadorDeAndares, useAndares } from "../../criador-de-andares";
import { dadosDe } from "../../dialogos";

export function FormularioDeAndares({
  edificacao,
  existentes,
}: {
  edificacao: { id: string; nome: string };
  existentes: string[];
}) {
  const router = useRouter();
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const andares = useAndares(existentes);
  const [tentou, setTentou] = useState(0);
  const voltar = `/empresa/estrutura/${edificacao.id}`;
  const { estado, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    criarLocais,
    (r) => {
      marcarNovo(r.ids?.[0]);
      if (r.aviso) recado(r.aviso);
      router.push(voltar);
    },
  );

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
      <CabecalhoDaPagina
        titulo="Criar vários andares"
        texto={`Em ${edificacao.nome}. O que já existe não é criado de novo.`}
        voltar={{ href: voltar, rotulo: edificacao.nome }}
      />

      <form
        ref={formulario}
        noValidate
        className="mt-secao grid grid-cols-1 gap-5"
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
        {estado.erro && (
          <div data-aviso tabIndex={-1} className="max-w-formulario">
            <AvisoDeErro mensagem={estado.erro} resposta={estado} />
          </div>
        )}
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

        <div className={BARRA}>
          {tudoExiste ? (
            <output className="w-full text-corpo">
              Todos estes pavimentos já existem.
            </output>
          ) : (
            <Botao
              type="submit"
              tamanho="grande"
              carregando={enviando}
              className="max-md:flex-1"
            >
              {quantos > 0
                ? `Criar ${plural(quantos, "pavimento", "pavimentos")}`
                : "Criar pavimentos"}
            </Botao>
          )}
          <Link
            href={voltar}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Cancelar
          </Link>
        </div>
      </form>
    </>
  );
}
