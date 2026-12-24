"use client";

import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { EstadoDeEquipamentos } from "@/modulos/equipamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../use-envio";

export type AcaoDeEquipamentos = (
  anterior: EstadoDeEquipamentos,
  dados: FormData,
) => Promise<EstadoDeEquipamentos>;

export type Campos = Record<string, string | string[]>;

export function dadosDe(campos: Campos): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) {
    for (const v of [valor].flat()) dados.append(nome, v);
  }
  return dados;
}

/**
 * Um por formulário aberto: o mesmo envio de novo não grava outra vez. Quando o
 * servidor diz que a chave já gravou outra coisa, troca.
 */
export function useChave() {
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const renovar = useCallback(() => setChave(crypto.randomUUID()), []);
  return [chave, renovar] as const;
}

/**
 * Janela com formulário. A recusa de um campo que a janela não mostra vai para
 * o aviso do alto, para nunca sumir.
 */
export function DialogoDeEquipamento({
  titulo,
  texto,
  botao,
  icone,
  perigo = false,
  acao,
  campos,
  visiveis = [],
  renovarChave,
  aoJaGravado,
  conferir,
  recado: recadoDaTela,
  aoDarCerto,
  aoFechar,
  foco,
  children,
}: {
  titulo: string;
  texto?: string;
  botao: string;
  icone?: ReactNode;
  perigo?: boolean;
  acao: AcaoDeEquipamentos;
  campos: () => Campos;
  /** Os nomes em `campos` que a janela sabe mostrar ao lado do campo. */
  visiveis?: string[];
  /** Para quem manda `chave`. */
  renovarChave?: () => void;
  aoJaGravado?: () => void;
  /** Falso segura o envio: a tela já mostrou o erro. */
  conferir?: () => boolean;
  /** No lugar do aviso do servidor. */
  recado?: () => string;
  aoDarCerto?: () => void;
  aoFechar: () => void;
  foco: HTMLElement | null;
  /** `resposta` muda a cada vez que o servidor responde. */
  children?: (erros: Record<string, string>, resposta: unknown) => ReactNode;
}) {
  const recado = useRecado();
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const { estado, enviando, enviar } = useEnvio<EstadoDeEquipamentos>(
    acao,
    (r) => {
      const texto = recadoDaTela?.() ?? r.aviso;
      if (texto) recado(texto);
      aoDarCerto?.();
      aoFechar();
    },
  );
  const erros = estado.campos ?? {};
  const semLugar = Object.entries(erros).find(
    ([nome]) => !visiveis.includes(nome),
  )?.[1];

  /** Depois de desenhar o erro: o foco vai ao primeiro campo com problema. */
  const focarErro = () =>
    requestAnimationFrame(() =>
      formulario.current
        ?.querySelector<HTMLElement>("[aria-invalid=true]")
        ?.focus(),
    );

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada resposta
  useEffect(() => {
    if (estado.erro || estado.campos) focarErro();
    // Já gravou com outros dados: a tela de trás mostra como ficou.
    if (estado.jaGravado) {
      renovarChave?.();
      aoJaGravado?.();
      router.refresh();
    }
  }, [estado]);

  return (
    <Dialogo
      alerta={perigo}
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={titulo}
      texto={texto}
    >
      <form
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (conferir && !conferir()) {
            focarErro();
            return;
          }
          enviar(dadosDe(campos()));
        }}
      >
        <AvisoDeErro mensagem={estado.erro ?? semLugar} resposta={estado} />
        {children && (
          <fieldset
            disabled={enviando}
            className="grid min-w-0 grid-cols-1 gap-4"
          >
            {children(erros, estado)}
          </fieldset>
        )}
        <BotoesDoDialogo>
          <Botao
            type="submit"
            variante={perigo ? "perigo" : "primario"}
            tamanho="grande"
            carregando={enviando}
          >
            {icone}
            {botao}
          </Botao>
          <Botao
            type="button"
            variante="secundario"
            tamanho="grande"
            onClick={aoFechar}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </form>
    </Dialogo>
  );
}
