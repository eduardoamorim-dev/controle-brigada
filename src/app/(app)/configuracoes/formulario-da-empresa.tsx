"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type EstadoDaEquipe,
  salvarDadosDaEmpresa,
} from "@/modulos/organizacoes/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Bloco } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { Simbolo } from "@/ui/marca";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { useRecado } from "@/ui/recado";
import { PAPEIS, Rotulo } from "../equipamentos/etiquetas/folha";
import { useEnvio } from "../use-envio";

// O equipamento de exemplo da etiqueta da prévia. O código é a palavra
// EXEMPLO, em letra grande: ninguém toma a prévia por etiqueta válida. O QR
// vem pronto do servidor (`qrDeExemplo`), feito pela função das etiquetas.
const EXEMPLO = {
  id: "exemplo",
  codigo: "EXEMPLO",
  tipo: "extintor" as const,
  nomeDoTipo: "Extintor",
  descricao: "Pó ABC, 6 kg",
  codigoImpresso: null,
};

/**
 * A aba Empresa: dois blocos lado a lado. O formulário (o nome) e a prévia
 * de onde o nome aparece, que muda enquanto a pessoa digita. Ficam juntos
 * aqui porque a prévia usa o que está no campo.
 */
export function FormularioDaEmpresa({
  dados,
  recusaDeMudanca,
  qrDeExemplo,
}: {
  dados: { nome: string; versao: string };
  /** A frase com que o servidor recusa quando outra pessoa gravou antes. */
  recusaDeMudanca: string;
  /** O QR da etiqueta de exemplo, em SVG: verdadeiro, de um endereço de exemplo. */
  qrDeExemplo: string;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [nome, setNome] = useState(dados.nome);
  /**
   * Outra pessoa gravou antes. "relendo": a página foi buscar como ficou.
   * "lido": chegou, e o que a pessoa digitou continua no campo para ela
   * decidir. "resolvido": ela ficou com o nome gravado, e a recusa antiga não
   * tem mais o que dizer.
   */
  const [conflito, setConflito] = useState<"relendo" | "lido" | "resolvido">();
  // Os dados mudaram no servidor. Depois da gravação desta tela, o campo
  // mostra o que ficou lá. Depois de uma recusa, não: apagar o que a pessoa
  // digitou seria perder o trabalho dela.
  const [lida, setLida] = useState(dados.versao);
  if (lida !== dados.versao) {
    setLida(dados.versao);
    if (conflito === "relendo") setConflito("lido");
    else {
      setNome(dados.nome);
      setConflito(undefined);
    }
  }
  const sair = usePerguntaAoSair(nome.trim() !== dados.nome, "edicao");
  const formulario = useRef<HTMLFormElement>(null);
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaEquipe>(
    salvarDadosDaEmpresa,
    (r) => {
      if (r.aviso) recado(r.aviso);
      // O nome como ficou gravado, sem os espaços a mais. Vem também no
      // "Nada mudou.", quando a versão é a mesma e a página não traria nada.
      if (r.valores?.nome) setNome(r.valores.nome);
      setConflito(undefined);
      // A versão nova vem com a página; o nome do menu, também.
      router.refresh();
    },
    (r) => {
      // Relê sozinha: a versão nova vem com a página, e salvar de novo vale.
      if (r.erro === recusaDeMudanca) {
        setConflito("relendo");
        router.refresh();
      } else setConflito(undefined);
    },
  );
  const mudouLa = conflito === "lido";
  // O campo e o botão desabilitam no envio e o foco se perde. Na volta ele
  // vai ao campo recusado ou, sem recusa de campo, ao botão.
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);

  return (
    // Dois blocos na linha quando o CONTEÚDO tem 56rem (a etiqueta da prévia
    // precisa de 10 cm); senão, um embaixo do outro. Na mesma linha têm a
    // mesma altura, e o Salvar fica no pé do bloco.
    <div className="@container">
      {sair.pergunta}
      <div className="grid grid-cols-1 gap-4 md:gap-6 @4xl:grid-cols-2">
        <Bloco titulo="Dados da empresa">
          <form
            ref={formulario}
            noValidate
            className="flex flex-1 flex-col gap-4 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const envio = new FormData();
              envio.set("nome", nome);
              // A que a página leu: se alguém gravou no meio, o servidor recusa.
              envio.set("versao", dados.versao);
              enviar(envio);
            }}
          >
            <AvisoDeErro
              mensagem={
                mudouLa
                  ? dados.nome === nome.trim()
                    ? `Outra pessoa salvou os dados enquanto você editava, com o mesmo nome que você digitou: "${dados.nome}". Nada mais a fazer.`
                    : `Outra pessoa salvou os dados enquanto você editava. O nome gravado agora é "${dados.nome}". O que você digitou continua no campo: salve de novo para trocar, ou use o nome gravado.`
                  : conflito === "resolvido"
                    ? undefined
                    : // Recusa que não é do campo do nome (o freio de gravações vem
                      // com um "campo" que o formulário não tem) aparece aqui.
                      (estado.erro ??
                      (estado.campos?.nome ? undefined : recusa))
              }
              resposta={mudouLa ? dados.versao : estado}
            />
            <Campo
              rotulo="Nome da empresa"
              name="nome"
              maxLength={120}
              autoComplete="organization"
              ajuda="Aparece no menu, nos relatórios e nas etiquetas."
              value={nome}
              erro={estado.campos?.nome}
              disabled={enviando}
              onChange={(e) => setNome(e.target.value)}
            />
            {/* No fim, à direita, com o principal por último; no celular,
          empilhados na largura toda, com o principal em cima. */}
            <div className="mt-auto flex flex-wrap justify-end gap-3 max-md:flex-col max-md:*:last:order-first">
              {mudouLa && dados.nome !== nome.trim() && (
                <Botao
                  variante="secundario"
                  tamanho="grande"
                  disabled={enviando}
                  onClick={() => {
                    setNome(dados.nome);
                    setConflito("resolvido");
                    // O botão some: o foco vai ao campo.
                    formulario.current
                      ?.querySelector<HTMLElement>("input[name=nome]")
                      ?.focus();
                  }}
                >
                  Usar o nome gravado
                </Botao>
              )}
              <Botao type="submit" tamanho="grande" carregando={enviando}>
                Salvar
              </Botao>
            </div>
          </form>
        </Bloco>
        <Bloco titulo="Como o nome aparece">
          <div className="grid grid-cols-1 gap-4 p-4 text-leitura">
            <div className="grid grid-cols-1 gap-2">
              <p className="text-apoio">No menu</p>
              {/* A largura e a linha são as do menu aberto: o nome corta
                  aqui onde corta lá. */}
              <div
                title={nome.trim()}
                className="flex h-10 w-[14rem] max-w-full min-w-0 items-center gap-3 rounded-controle bg-recuado px-2"
              >
                <Simbolo tamanho="pequeno" className="-mx-0.5" />
                <span className="min-w-0 truncate font-medium">
                  {nome.trim()}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <p className="text-apoio">
                Na etiqueta, se você pedir ao imprimir
              </p>
              {/* A etiqueta tem medida de papel (10 cm). Em bloco estreito
                  (celular) ela encolhe inteira para caber. */}
              <div className="justify-self-start rounded-sm border border-borda @max-[26rem]/bloco:[zoom:0.75]">
                <Rotulo
                  etiqueta={{ ...EXEMPLO, svg: qrDeExemplo }}
                  papel={PAPEIS.adesiva14}
                  empresa={nome.trim() || undefined}
                  teste={false}
                />
              </div>
            </div>
          </div>
        </Bloco>
      </div>
    </div>
  );
}
