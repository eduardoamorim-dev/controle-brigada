"use client";

import { Archive, ArrowDown, ArrowUp } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { RadioGroup } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { EstadoDaEstrutura } from "@/modulos/estrutura/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../../use-envio";

export type AcaoDaEstrutura = (
  anterior: EstadoDaEstrutura,
  dados: FormData,
) => Promise<EstadoDaEstrutura>;

export type Campos = Record<string, string | string[]>;

export function dadosDe(campos: Campos): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) {
    for (const v of [valor].flat()) dados.append(nome, v);
  }
  return dados;
}

type DoDialogo = {
  aoFechar: () => void;
  foco: HTMLElement | null;
};

/**
 * Janela com um formulário: envia, confirma no recado e fecha. Recusada, leva o
 * foco ao campo com problema.
 */
export function DialogoDeFormulario({
  titulo,
  texto,
  botao,
  acao,
  campos,
  conferir,
  aoDarCerto,
  confirmacao,
  aoFechar,
  foco,
  children,
}: DoDialogo & {
  titulo: string;
  texto?: string;
  botao: string;
  acao: AcaoDaEstrutura;
  campos: () => Campos;
  /** Falso segura o envio: a tela já mostrou o erro. */
  conferir?: () => boolean;
  aoDarCerto?: (resposta: EstadoDaEstrutura) => void;
  /** Título enquanto o servidor pede um sim, e o que desfazer no "Voltar". */
  confirmacao?: { titulo: string; aoVoltar: () => void };
  children: (estado: EstadoDaEstrutura, limpar: () => void) => ReactNode;
}) {
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const { estado, enviando, enviar, limpar } = useEnvio<EstadoDaEstrutura>(
    acao,
    (r) => {
      // Pedido de confirmação não é sucesso: nada foi gravado.
      if (r.confirmar) return;
      if (r.aviso) recado(r.aviso);
      aoDarCerto?.(r);
      aoFechar();
    },
  );

  const pede = estado.confirmar ? confirmacao : undefined;

  // O pedido de um sim troca a janela: o foco vai para o título, onde um Enter
  // a mais não confirma nada.
  useEffect(() => {
    if (!estado.confirmar) return;
    const titulo = formulario.current
      ?.closest("[role=dialog]")
      ?.querySelector("h2");
    titulo?.setAttribute("tabindex", "-1");
    titulo?.focus();
  }, [estado]);

  useEffect(() => {
    if (!estado.erro && !estado.campos) return;
    formulario.current
      ?.querySelector<HTMLElement>("[aria-invalid=true]")
      ?.focus();
  }, [estado]);

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={pede?.titulo ?? titulo}
      texto={pede ? undefined : texto}
    >
      <form
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (conferir && !conferir()) return;
          enviar(dadosDe(campos()));
        }}
      >
        <AvisoDeErro mensagem={estado.erro} resposta={estado} />
        <fieldset
          disabled={enviando}
          className="grid min-w-0 grid-cols-1 gap-4"
        >
          {children(estado, limpar)}
        </fieldset>
        <BotoesDoDialogo>
          <Botao type="submit" tamanho="grande" carregando={enviando}>
            {estado.confirmar ? "Mudar mesmo assim" : botao}
          </Botao>
          <Botao
            type="button"
            variante="secundario"
            tamanho="grande"
            onClick={() => {
              if (!pede) return aoFechar();
              pede.aoVoltar();
              limpar();
              requestAnimationFrame(() =>
                formulario.current
                  ?.querySelector<HTMLElement>("select, input")
                  ?.focus(),
              );
            }}
          >
            {pede ? "Voltar" : "Cancelar"}
          </Botao>
        </BotoesDoDialogo>
      </form>
    </Dialogo>
  );
}

export function DialogoArquivar({
  titulo,
  texto,
  acao,
  id,
  nome,
  ver,
  aoFechar,
  foco,
}: DoDialogo & {
  titulo: string;
  texto: string;
  acao: AcaoDaEstrutura;
  id: string;
  nome: string;
  /** Onde estão os equipamentos que impedem de arquivar, para quem os vê. */
  ver?: string;
}) {
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    acao,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
    },
  );
  // Com equipamento no lugar, repetir "Arquivar" não adianta: a janela passa a
  // mostrar o caminho.
  const temEquipamento = !!estado.comEquipamento;
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={temEquipamento ? `${nome} ainda tem equipamentos` : titulo}
      texto={temEquipamento ? undefined : texto}
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        {temEquipamento ? (
          ver && (
            <Link href={ver} className={classesDoBotao({ tamanho: "grande" })}>
              Ver equipamentos
            </Link>
          )
        ) : (
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={enviando}
            onClick={() => enviar(dadosDe({ id }))}
          >
            <Archive className="size-5 shrink-0" aria-hidden="true" />
            Arquivar
          </Botao>
        )}
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          {temEquipamento ? "Fechar" : "Cancelar"}
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

/** Subir e Descer no lugar de arrastar, que no celular briga com a rolagem. */
export function DialogoDeOrdem({
  itens,
  escolhido,
  acao,
  campos,
  aoFechar,
  foco,
}: DoDialogo & {
  itens: { id: string; nome: string }[];
  escolhido: string;
  acao: AcaoDaEstrutura;
  /** O lugar dos irmãos: unidade, ou edificação e pai. */
  campos: Campos;
}) {
  const recado = useRecado();
  const [ordem, setOrdem] = useState(itens);
  const [marcado, setMarcado] = useState(escolhido);
  const [anuncio, setAnuncio] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const { estado, recusa, enviando, enviar } = useEnvio<EstadoDaEstrutura>(
    acao,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
    },
  );
  const posicao = ordem.findIndex((i) => i.id === marcado);

  // A lista rola por dentro: o escolhido continua à vista.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola de novo quando a ordem muda
  useEffect(() => {
    lista.current
      ?.querySelector(`[data-id="${marcado}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [marcado, ordem]);

  function mover(passo: -1 | 1) {
    const para = posicao + passo;
    if (para < 0 || para >= ordem.length) return;
    const nova = [...ordem];
    [nova[posicao], nova[para]] = [nova[para], nova[posicao]];
    setOrdem(nova);
    setAnuncio(`${nova[para].nome}, posição ${para + 1} de ${nova.length}`);
  }

  const passos = [
    { rotulo: "Subir", icone: ArrowUp, passo: -1, parado: posicao === 0 },
    {
      rotulo: "Descer",
      icone: ArrowDown,
      passo: 1,
      parado: posicao === ordem.length - 1,
    },
  ] as const;

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo="Mudar a ordem"
      texto="Escolha um item e use Subir ou Descer."
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <Botao
        variante="discreto"
        className="shrink-0 justify-self-start"
        onClick={() => {
          setOrdem((antes) => [...antes].reverse());
          setAnuncio("Ordem invertida");
        }}
      >
        Inverter a ordem
      </Botao>
      <RadioGroup.Root
        ref={lista}
        aria-label="Itens na ordem atual"
        value={marcado}
        onValueChange={setMarcado}
        className="grid max-h-[35dvh] min-h-24 grid-cols-1 gap-2 overflow-y-auto"
      >
        {ordem.map((i) => (
          <motion.div
            key={i.id}
            data-id={i.id}
            layout="position"
            transition={{ duration: 0.18 }}
          >
            <RadioGroup.Item
              value={i.id}
              className="group flex min-h-toque w-full items-center gap-3 rounded-controle border-2 border-linha px-3 py-2 text-left text-corpo data-[state=checked]:border-texto"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-texto-suave group-data-[state=checked]:border-texto">
                <RadioGroup.Indicator className="size-2.5 rounded-full bg-texto" />
              </span>
              <span className="min-w-0 wrap-anywhere">{i.nome}</span>
            </RadioGroup.Item>
          </motion.div>
        ))}
      </RadioGroup.Root>
      <p aria-live="polite" className="sr-only">
        {anuncio}
      </p>
      <div className="grid shrink-0 grid-cols-2 gap-3">
        {passos.map(({ rotulo, icone: Icone, passo, parado }) => (
          <Botao
            key={rotulo}
            variante="secundario"
            tamanho="grande"
            // Continua focável na ponta: desabilitado, o foco se perderia.
            aria-disabled={parado || undefined}
            className="aria-disabled:opacity-60"
            onClick={() => mover(passo)}
          >
            <Icone className="size-5 shrink-0" aria-hidden="true" />
            {rotulo}
          </Botao>
        ))}
      </div>
      <div className="grid shrink-0 grid-cols-1 gap-3">
        <Botao
          tamanho="grande"
          carregando={enviando}
          onClick={() =>
            enviar(dadosDe({ ...campos, ids: ordem.map((i) => i.id) }))
          }
        >
          Salvar ordem
        </Botao>
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Cancelar
        </Botao>
      </div>
    </Dialogo>
  );
}
