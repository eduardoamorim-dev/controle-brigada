"use client";

import { Flex } from "@radix-ui/themes";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { EstadoDeEquipamentos } from "@/modulos/equipamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { ficouSemResposta } from "../../(acesso)/sem-rede";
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
/**
 * A frase que a página mostra quando a recusa chega com a janela já fechada.
 * `naoGravou` afirma; `semSaber` vale quando a rede caiu e o servidor pode ter
 * gravado.
 */
export const recusaTardia =
  (
    avisar: ((frase: string) => void) | undefined,
    naoGravou: string,
    semSaber: string,
  ) =>
  (erro: string, caso: "recusado" | "ja_gravado" | "sem_resposta") =>
    avisar?.(
      caso === "ja_gravado"
        ? // O primeiro envio valeu, e a frase do servidor diz isso.
          erro
        : caso === "sem_resposta"
          ? semSaber
          : `${naoGravou} ${erro}`,
    );

export function useChave() {
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const renovar = useCallback(() => setChave(crypto.randomUUID()), []);
  return [chave, renovar] as const;
}

// Quem perdeu a permissão em todo lugar, e quem escolheu um destino que não
// pode, recebem esta frase SEM código: ela também pede releitura.
const SEM_PERMISSAO = "Você não tem permissão para fazer isso.";

/**
 * Janela com formulário. A recusa de um campo que a janela não mostra vai para
 * o aviso do alto, para nunca sumir.
 */
export function DialogoDeEquipamento({
  titulo,
  texto,
  descritaPor,
  botao,
  icone,
  noRodape,
  perigo = false,
  acao,
  campos,
  visiveis = [],
  renovarChave,
  aoJaGravado,
  aoFicarVelho,
  valeAinda,
  aoNaoGravar,
  conferir,
  recado: recadoDaTela,
  aoDarCerto,
  aoFechar,
  foco,
  children,
}: {
  titulo: string;
  texto?: string;
  /** O id de um texto do miolo que descreve a janela (ver `Dialogo`). */
  descritaPor?: string;
  botao: string;
  icone?: ReactNode;
  /**
   * Um texto logo acima dos botões, à vista enquanto o miolo rola.
   */
  noRodape?: ReactNode;
  perigo?: boolean;
  acao: AcaoDeEquipamentos;
  campos: () => Campos;
  /** Os nomes em `campos` que a janela sabe mostrar ao lado do campo. */
  visiveis?: string[];
  /** Para quem manda `chave`. */
  renovarChave?: () => void;
  aoJaGravado?: () => void;
  /**
   * Para quem pode reler o que ia gravar: na recusa que uma releitura resolve,
   * relê e devolve a frase que toma o lugar dela. Vazia: a recusa continua.
   */
  aoFicarVelho?: (semPermissao: boolean) => Promise<string>;
  /**
   * Falso quando a resposta chega depois de a janela já ser outra: o recado
   * sai, porque gravou, mas nada da tela de agora é mexido.
   */
  valeAinda?: () => boolean;
  /**
   * A recusa chegou com a janela já fechada, e ninguém a veria: a página que
   * abriu a janela mostra a frase. "ja_gravado": o primeiro envio valeu.
   * "sem_resposta": a rede caiu, e não se sabe se gravou.
   */
  aoNaoGravar?: (
    erro: string,
    caso: "recusado" | "ja_gravado" | "sem_resposta",
  ) => void;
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
  const aberta = useRef(false);
  useEffect(() => {
    aberta.current = true;
    return () => {
      aberta.current = false;
    };
  }, []);
  const { estado, enviando, enviar } = useEnvio<EstadoDeEquipamentos>(
    acao,
    (r) => {
      const texto = recadoDaTela?.() ?? r.aviso;
      if (texto) recado(texto);
      if (valeAinda && !valeAinda()) return;
      aoDarCerto?.();
      aoFechar();
    },
    (r) => {
      if (aberta.current) return;
      const erro = r.erro ?? Object.values(r.campos ?? {})[0];
      if (!erro) return;
      aoNaoGravar?.(
        erro,
        r.jaGravado
          ? "ja_gravado"
          : ficouSemResposta(r.erro)
            ? "sem_resposta"
            : "recusado",
      );
    },
  );
  const erros = estado.campos ?? {};
  // A frase que substitui a recusa daquela resposta.
  const [releitura, setReleitura] = useState<{ de: unknown; frase: string }>();
  const [relendo, setRelendo] = useState(false);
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
    const semPermissao =
      estado.recusa === "permissao" || estado.erro === SEM_PERMISSAO;
    if (aoFicarVelho && (estado.recusa || semPermissao)) {
      setRelendo(true);
      aoFicarVelho(semPermissao)
        .then(
          (frase) => setReleitura({ de: estado, frase }),
          () => {},
        )
        .finally(() => setRelendo(false));
    }
  }, [estado]);
  const recusa = relendo
    ? "Atualizando a lista…"
    : releitura?.de === estado && releitura.frase
      ? releitura.frase
      : estado.erro;

  const idDoFormulario = useId();
  const botoes = (
    <>
      <BotaoQueFecha
        variante="secundario"
        disabled={enviando || relendo}
        data-fechar
        onClick={aoFechar}
      >
        Cancelar
      </BotaoQueFecha>
      <Botao
        type="submit"
        form={idDoFormulario}
        variante={perigo ? "perigo" : "primario"}
        carregando={enviando || relendo}
      >
        {icone}
        {botao}
      </Botao>
    </>
  );
  return (
    <Dialogo
      alerta={perigo}
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={titulo}
      perguntaAoFechar="edicao"
      texto={texto}
      descritaPor={descritaPor}
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      // O de enviar acha o formulário pelo id.
      rodape={
        noRodape ? (
          // O texto toma uma linha inteira, também na janela larga. A margem
          // de cima desfaz a folga a mais do rodapé: a altura dele sai da que
          // o miolo teria.
          <div className="-mt-(--space-2) grid w-full min-w-0 gap-[3px]">
            {noRodape}
            <Flex
              direction={{ initial: "column-reverse", sm: "row" }}
              justify="end"
              gap="2"
            >
              {botoes}
            </Flex>
          </div>
        ) : (
          botoes
        )
      }
    >
      <form
        id={idDoFormulario}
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
        <AvisoDeErro mensagem={recusa ?? semLugar} resposta={estado} />
        {children && (
          <fieldset
            disabled={enviando}
            className="grid min-w-0 grid-cols-1 gap-4"
          >
            {children(erros, estado)}
          </fieldset>
        )}
      </form>
    </Dialogo>
  );
}
