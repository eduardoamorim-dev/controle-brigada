"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { Selecao } from "@/ui/selecao";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "../treinamentos/comum";
import { pedirFoco } from "../treinamentos/foco";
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

export function FormularioDeAviso({
  opcoes,
  hoje,
  editado,
}: {
  opcoes: Opcoes;
  hoje: string;
  editado?: AvisoEditado;
}) {
  const router = useRouter();
  const [chave, renovarChave] = useChave();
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

  const irParaOAviso = (id: string) => {
    pedirFoco("titulo");
    router.push(`/mural/${id}`);
  };
  const criar = useAcao(criarAviso, (r) => {
    if (r.feito) irParaOAviso(r.feito.id);
  });
  const editar = useAcao(editarAviso, () => {
    if (editado) irParaOAviso(editado.id);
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
        { ...campos, id: editado.id, versao: editado.versao },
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
      className="mt-secao flex flex-1 flex-col gap-secao"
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
            rotulo="Sai do mural depois de (opcional)"
            name="valeAte"
            type="date"
            value={valeAte}
            erro={erros.valeAte}
            onChange={(e) => setValeAte(e.target.value)}
          />
        </div>
      </fieldset>
      <BarraDeAcoes largura="">
        <Link
          href={editado ? `/mural/${editado.id}` : "/mural"}
          className={classesDoBotao({
            variante: "secundario",
            tamanho: "grande",
          })}
        >
          Cancelar
        </Link>
        <Botao type="submit" tamanho="grande" carregando={enviando}>
          {editado ? "Salvar" : "Publicar aviso"}
        </Botao>
      </BarraDeAcoes>
    </form>
  );
}
