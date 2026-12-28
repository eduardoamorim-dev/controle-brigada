"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  criarEdificacao,
  type EstadoDaEstrutura,
} from "@/modulos/estrutura/acoes";
import { enderecoDaFicha } from "@/modulos/predios/endereco";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Escolha } from "@/ui/escolha";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { TEXTOS_DE_SAIDA } from "@/ui/textos-de-saida";
import { useEnvio } from "../use-envio";
import { plural } from "./arvore";
import { CriadorDeAndares, useAndares } from "./criador-de-andares";
import { dadosDe } from "./dialogos";

/**
 * O que a janela diz a quem cuida do endereço: se há rascunho, e como
 * perguntar antes de sair (o "voltar" do navegador usa os dois).
 */
export type ControleDoRascunho = RefObject<{
  sujo: boolean;
  perguntar: () => void;
}>;

/**
 * Adicionar edificação, em janela larga por cima da lista. É o formulário da
 * página antiga: nome, unidade e, com mais de um pavimento, o criador de
 * andares com a prévia.
 */
export function JanelaDeEdificacao({
  unidades,
  unidadePedida,
  controle,
  foco,
  aoFechar,
}: {
  /** Só as unidades em que a pessoa pode criar. */
  unidades: { id: string; nome: string }[];
  /** A unidade que veio no endereço ("Adicionar edificação" de uma unidade). */
  unidadePedida: string | null;
  controle: ControleDoRascunho;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState("");
  const [unidadeId, setUnidadeId] = useState(
    () =>
      unidades.find((u) => u.id === unidadePedida)?.id ??
      (unidades.length === 1 ? unidades[0].id : ""),
  );
  const [unidadeAoAbrir] = useState(unidadeId);
  const [tipo, setTipo] = useState<"terreo" | "mais" | null>(null);
  const andares = useAndares();
  /** Depois da primeira tentativa, os erros da tela aparecem. */
  const [tentou, setTentou] = useState(0);
  const [saindo, setSaindo] = useState(false);
  const { estado, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    criarEdificacao,
    (r) => {
      const id = r.ids?.[0];
      marcarNovo(id);
      if (r.aviso) recado(r.aviso);
      // Como antes, quem cria cai no prédio novo, para pôr os locais. A
      // entrada da janela é trocada pela da ficha: o "voltar" leva à lista.
      if (id) router.replace(enderecoDaFicha(id, { aba: "locais" }));
      else aoFechar();
    },
  );

  const sujo =
    nome !== "" ||
    unidadeId !== unidadeAoAbrir ||
    tipo !== null ||
    andares.campos.setores !== "";
  controle.current = { sujo, perguntar: () => setSaindo(true) };
  const sair = () => (sujo ? setSaindo(true) : aoFechar());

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
      <Dialogo
        aberto
        // Com algo preenchido, fechar pergunta antes.
        aoFechar={sair}
        devolverFocoA={foco}
        largura="detalhe"
        titulo="Adicionar edificação"
        rodape={
          <>
            <Botao variante="secundario" onClick={sair}>
              Cancelar
            </Botao>
            <Botao
              type="submit"
              form="adicionar-edificacao"
              carregando={enviando}
            >
              {mais && quantos > 0
                ? `Criar com ${plural(quantos, "pavimento", "pavimentos")}`
                : "Criar edificação"}
            </Botao>
          </>
        }
      >
        <form
          id="adicionar-edificacao"
          ref={formulario}
          method="post"
          noValidate
          className="grid grid-cols-1 gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <fieldset
            disabled={enviando}
            className="grid min-w-0 grid-cols-1 gap-5"
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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
                <p role="alert" className="text-leitura text-vencido">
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
          {estado.erro && (
            <div data-aviso tabIndex={-1}>
              <AvisoDeErro mensagem={estado.erro} resposta={estado} />
            </div>
          )}
        </form>
      </Dialogo>

      <SairSemSalvar
        aberto={saindo}
        aoFicar={() => setSaindo(false)}
        aoSair={() => {
          setSaindo(false);
          aoFechar();
        }}
      />
    </>
  );
}

/** A pergunta de quem fecha (Esc, Cancelar ou "voltar") com algo digitado. */
export function SairSemSalvar({
  aberto,
  aoFicar,
  aoSair,
}: {
  aberto: boolean;
  aoFicar: () => void;
  aoSair: () => void;
}) {
  return (
    <Dialogo
      alerta
      aberto={aberto}
      aoFechar={aoFicar}
      titulo={TEXTOS_DE_SAIDA.novo.titulo}
      texto={TEXTOS_DE_SAIDA.novo.texto}
    >
      <BotoesDoDialogo>
        <Botao tamanho="grande" onClick={aoSair}>
          {TEXTOS_DE_SAIDA.novo.sair}
        </Botao>
        <Botao variante="secundario" tamanho="grande" onClick={aoFicar}>
          Continuar aqui
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
