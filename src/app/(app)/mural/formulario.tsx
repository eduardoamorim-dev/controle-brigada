"use client";

import { useEffect, useRef, useState } from "react";
import { criarAviso, editarAviso } from "@/modulos/mural/acoes";
import {
  PRIORIDADES,
  type Prioridade,
  TEXTO_MAXIMO,
  TITULO_MAXIMO,
} from "@/modulos/mural/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotoesDoDialogo } from "@/ui/dialogo";
import { Selecao } from "@/ui/selecao";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "../treinamentos/comum";
import { type Lugares, lerLugar, opcoesDeLugar } from "../treinamentos/lugares";

export type Opcoes = Lugares & { empresaInteira: boolean };

export type AvisoEditado = {
  id: string;
  versao: number;
  titulo: string;
  texto: string;
  prioridade: Prioridade;
  valeDe: string;
  valeAte: string | null;
  unidadeId: string | null;
  edificacaoId: string | null;
  lugar: string | null;
};

const PRIORIDADE: Record<Prioridade, string> = {
  normal: "Normal",
  importante: "Importante",
};

/**
 * O formulário de um aviso, novo ou editado, para caber no corpo de uma
 * janela: os botões vêm no fim, e quem o abre diz o que fazer ao cancelar e
 * ao dar certo.
 */
export function FormularioDeAviso({
  opcoes,
  hoje,
  editado,
  aoCancelar,
  aoDarCerto,
}: {
  opcoes: Opcoes;
  hoje: string;
  editado?: AvisoEditado;
  aoCancelar: () => void;
  /** Com o id do aviso publicado ou salvo. */
  aoDarCerto: (id: string) => void;
}) {
  const [chave, renovarChave] = useChave();
  // A versão com que o formulário ABRIU, a do texto que está nos campos. A
  // janela relê o aviso com o formulário aberto (ao marcar como lido), e
  // `editado.versao` passa a ser a nova: mandá-la faria o servidor aceitar o
  // texto antigo por cima da mudança de outra pessoa, sem aviso.
  const [versao] = useState(editado?.versao);
  const lugarAtual = editado?.edificacaoId
    ? `e:${editado.edificacaoId}`
    : editado?.unidadeId
      ? `u:${editado.unidadeId}`
      : "";
  // Continuar onde já está vale, mesmo com o lugar arquivado.
  const lugares = opcoesDeLugar(opcoes);
  if (lugarAtual && !lugares.some((l) => l.valor === lugarAtual)) {
    lugares.push({ valor: lugarAtual, rotulo: editado?.lugar ?? "Atual" });
  }

  const [titulo, setTitulo] = useState(editado?.titulo ?? "");
  const [texto, setTexto] = useState(editado?.texto ?? "");
  const [prioridade, setPrioridade] = useState<string>(
    editado?.prioridade ?? "normal",
  );
  const [valeDe, setValeDe] = useState(editado?.valeDe ?? hoje);
  const [valeAte, setValeAte] = useState(editado?.valeAte ?? "");
  const [lugar, setLugar] = useState(lugarAtual);
  const [faltaLugar, setFaltaLugar] = useState(false);

  const criar = useAcao(criarAviso, (r) => {
    if (r.feito) aoDarCerto(r.feito.id);
  });
  const editar = useAcao(editarAviso, () => {
    if (editado) aoDarCerto(editado.id);
  });
  const { estado, enviando } = editado ? editar : criar;
  const erros = estado.campos ?? {};

  const formulario = useRef<HTMLFormElement>(null);
  const focarErro = () =>
    requestAnimationFrame(() => {
      const f = formulario.current;
      (
        f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
        f?.querySelector<HTMLElement>("[type=submit]")
      )?.focus();
    });
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada resposta
  useEffect(() => {
    if (estado.jaGravado) renovarChave();
    if (estado.erro || estado.campos) focarErro();
  }, [estado]);

  function enviar() {
    // Sem a empresa inteira, o servidor responderia só "sem permissão".
    if (!opcoes.empresaInteira && !lugar) {
      setFaltaLugar(true);
      focarErro();
      return;
    }
    const campos = {
      titulo,
      texto,
      prioridade,
      valeDe,
      valeAte: valeAte || null,
      ...lerLugar(lugar),
    };
    if (editado) {
      editar.mandar(
        { ...campos, id: editado.id, versao: versao ?? editado.versao },
        editado.id,
      );
    } else {
      criar.mandar({ ...campos, chave });
    }
  }

  return (
    <form
      ref={formulario}
      noValidate
      className="grid grid-cols-1 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <AvisoDeErro mensagem={estado.erro} resposta={estado} />
      <fieldset
        disabled={enviando}
        className="grid min-w-0 grid-cols-1 content-start gap-4"
      >
        {editado && (
          <p>
            Mudar o título ou o texto deixa o aviso como não lido para quem já
            leu.
          </p>
        )}
        <Campo
          rotulo="Título"
          name="titulo"
          maxLength={TITULO_MAXIMO}
          value={titulo}
          erro={erros.titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <AreaDeTexto
          rotulo="Texto do aviso"
          name="texto"
          rows={6}
          maxLength={TEXTO_MAXIMO}
          ajuda={`${texto.length.toLocaleString("pt-BR")} de ${TEXTO_MAXIMO.toLocaleString("pt-BR")} letras.`}
          value={texto}
          erro={erros.texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <Selecao
            rotulo="Prioridade"
            value={prioridade}
            erro={erros.prioridade}
            onChange={(e) => setPrioridade(e.target.value)}
          >
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                {PRIORIDADE[p]}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Onde"
            value={lugar}
            erro={
              faltaLugar && !lugar ? "Escolha onde vale." : erros.edificacaoId
            }
            onChange={(e) => setLugar(e.target.value)}
          >
            <option value="">
              {opcoes.empresaInteira ? "Empresa inteira" : "Escolha…"}
            </option>
            {lugares.map((l) => (
              <option key={l.valor} value={l.valor}>
                {l.rotulo}
              </option>
            ))}
          </Selecao>
          <Campo
            rotulo="Aparece a partir de"
            name="valeDe"
            type="date"
            value={valeDe}
            erro={erros.valeDe}
            onChange={(e) => setValeDe(e.target.value)}
          />
          <Campo
            // "Opcional" vai na ajuda, e não no rótulo: com a letra de 16
            // o rótulo comprido quebrava em duas linhas e descia este campo
            // em relação ao vizinho.
            rotulo="Sai do mural depois de"
            ajuda="Opcional."
            name="valeAte"
            type="date"
            value={valeAte}
            erro={erros.valeAte}
            onChange={(e) => setValeAte(e.target.value)}
          />
        </div>
      </fieldset>
      <BotoesDoDialogo>
        <Botao type="submit" tamanho="grande" carregando={enviando}>
          {editado ? "Salvar" : "Publicar aviso"}
        </Botao>
        <Botao
          type="button"
          variante="secundario"
          tamanho="grande"
          data-fechar
          onClick={aoCancelar}
        >
          Cancelar
        </Botao>
      </BotoesDoDialogo>
    </form>
  );
}
