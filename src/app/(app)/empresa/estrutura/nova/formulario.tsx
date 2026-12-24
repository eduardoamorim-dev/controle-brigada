"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  criarEdificacao,
  type EstadoDaEstrutura,
} from "@/modulos/estrutura/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { Escolha } from "@/ui/escolha";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio } from "../../../use-envio";
import { plural } from "../arvore";
import { BARRA } from "../barra";
import { CriadorDeAndares, useAndares } from "../criador-de-andares";
import { dadosDe } from "../dialogos";

export function FormularioDaEdificacao({
  unidades,
}: {
  unidades: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const recado = useRecado();
  const pedida = useSearchParams().get("unidade");
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState("");
  const [unidadeId, setUnidadeId] = useState(
    () =>
      unidades.find((u) => u.id === pedida)?.id ??
      (unidades.length === 1 ? unidades[0].id : ""),
  );
  const [tipo, setTipo] = useState<"terreo" | "mais" | null>(null);
  const andares = useAndares();
  /** Depois da primeira tentativa, os erros da tela aparecem. */
  const [tentou, setTentou] = useState(0);
  const { estado, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    criarEdificacao,
    (r) => {
      const id = r.ids?.[0];
      marcarNovo(id);
      if (r.aviso) recado(r.aviso);
      router.push(id ? `/empresa/estrutura/${id}` : "/empresa/estrutura");
    },
  );

  const mais = tipo === "mais";
  const faltas = {
    // A mesma regra do servidor, para apontar tudo de uma vez.
    nome:
      nome.trim().length < 2 ? "Informe um nome de 2 a 120 letras." : undefined,
    unidade: unidadeId ? undefined : "Escolha a unidade.",
    tipo: tipo ? undefined : "Escolha uma opção.",
  };
  const errosDosAndares = tentou && mais ? andares.erros : {};

  // O foco vai ao primeiro campo com problema, ou ao aviso.
  useEffect(() => {
    if (!tentou && !estado.erro && !estado.campos) return;
    formulario.current
      ?.querySelector<HTMLElement>("[aria-invalid=true], [data-aviso]")
      ?.focus();
  }, [tentou, estado]);

  function salvar() {
    if (
      faltas.nome ||
      faltas.unidade ||
      faltas.tipo ||
      (mais && !andares.valido)
    ) {
      setTentou((v) => v + 1);
      return;
    }
    enviar(
      dadosDe({
        unidadeId,
        nome,
        pavimentos: mais ? andares.escolhidos : ["Térreo"],
        setores: mais ? andares.campos.setores : "",
      }),
    );
  }

  const quantos = andares.escolhidos.length;

  return (
    <>
      <CabecalhoDaPagina
        titulo="Adicionar edificação"
        texto="Um prédio, um galpão ou uma portaria. Os andares podem ser criados junto."
        voltar={{ href: "/empresa/estrutura", rotulo: "Estrutura" }}
      />

      <form
        ref={formulario}
        noValidate
        className="mt-secao grid grid-cols-1 gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {estado.erro && (
          <div data-aviso tabIndex={-1} className="max-w-formulario">
            <AvisoDeErro mensagem={estado.erro} resposta={estado} />
          </div>
        )}
        <fieldset
          disabled={enviando}
          className="grid min-w-0 grid-cols-1 gap-5"
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[repeat(2,minmax(0,var(--container-formulario)))]">
            <Campo
              rotulo="Nome da edificação"
              name="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              maxLength={120}
              autoComplete="off"
              ajuda="Exemplo: Prédio administrativo."
              erro={(tentou ? faltas.nome : undefined) ?? estado.campos?.nome}
            />
            {unidades.length > 1 && (
              <Selecao
                rotulo="Unidade"
                value={unidadeId}
                onChange={(e) => setUnidadeId(e.target.value)}
                erro={tentou ? faltas.unidade : undefined}
              >
                <option value="" disabled>
                  Escolha a unidade
                </option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome}
                  </option>
                ))}
              </Selecao>
            )}
          </div>

          <div
            className="grid grid-cols-1 gap-2"
            aria-invalid={tentou && faltas.tipo ? true : undefined}
            tabIndex={-1}
          >
            <Escolha
              rotulo="Quantos pavimentos ela tem?"
              valor={tipo}
              aoMudar={setTipo}
              opcoes={[
                {
                  valor: "terreo",
                  titulo: "Só o térreo",
                  texto: "Galpão, portaria ou área aberta.",
                },
                {
                  valor: "mais",
                  titulo: "Mais de um",
                  texto: "Crie todos os andares de uma vez.",
                },
              ]}
            />
            {tentou > 0 && faltas.tipo && (
              <p role="alert" className="text-corpo text-critico">
                {faltas.tipo}
              </p>
            )}
          </div>

          {mais && (
            <CriadorDeAndares
              andares={andares}
              erros={{
                ...errosDosAndares,
                pavimentos:
                  estado.campos?.pavimentos ?? errosDosAndares.pavimentos,
                setores: estado.campos?.setores ?? errosDosAndares.setores,
              }}
            />
          )}
        </fieldset>

        <div className={BARRA}>
          <Botao
            type="submit"
            tamanho="grande"
            carregando={enviando}
            className="max-md:flex-1"
          >
            {mais && quantos > 0
              ? `Criar com ${plural(quantos, "pavimento", "pavimentos")}`
              : "Criar edificação"}
          </Botao>
          <Link
            href="/empresa/estrutura"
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
