"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { criarAta, editarAta } from "@/modulos/atas/acoes";
import {
  DELIBERACAO_MAXIMA,
  DELIBERACOES_POR_ATA,
  TEXTO_MAXIMO,
  TITULO_MAXIMO,
} from "@/modulos/atas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { Selecao } from "@/ui/selecao";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "../treinamentos/comum";
import { type Lugares, lerLugar, opcoesDeLugar } from "../treinamentos/lugares";
import {
  EscolherPessoas,
  type PessoaDaLista,
} from "../treinamentos/participantes";

export type Opcoes = Lugares & {
  pessoas: PessoaDaLista[];
  empresaInteira: boolean;
};

export type AtaEditada = {
  id: string;
  versao: number;
  data: string;
  titulo: string;
  texto: string;
  unidadeId: string | null;
  edificacaoId: string | null;
  lugar: string | null;
  participantes: { membroId: string; nome: string }[];
  deliberacoes: {
    id: string;
    texto: string;
    /** Null: a conta do responsável foi apagada. O servidor pede outro. */
    responsavelId: string | null;
    responsavel: string | null;
    /** Há responsável, mas quem edita não o vê em Pessoas. */
    responsavelOculto: boolean;
    prazo: string;
  }[];
};

// `n` só serve de chave ao React: a ordem da lista é a que vai ao servidor.
type Deliberacao = {
  n: number;
  /** Só as que a ata já tinha: com ele o servidor sabe quem era o responsável. */
  id?: string;
  /** O responsável existe e não aparece na lista: vazio quer dizer "fica". */
  oculto: boolean;
  texto: string;
  responsavelId: string;
  prazo: string;
};

export function FormularioDeAta({
  opcoes,
  hoje,
  editada,
}: {
  opcoes: Opcoes;
  hoje: string;
  editada?: AtaEditada;
}) {
  const router = useRouter();
  const [chave, renovarChave] = useChave();
  const lugarAtual = editada?.edificacaoId
    ? `e:${editada.edificacaoId}`
    : editada?.unidadeId
      ? `u:${editada.unidadeId}`
      : "";

  // O que já está gravado continua escolhível, mesmo arquivado ou suspenso.
  const lugares = opcoesDeLugar(opcoes);
  if (lugarAtual && !lugares.some((l) => l.valor === lugarAtual)) {
    lugares.push({ valor: lugarAtual, rotulo: editada?.lugar ?? "Atual" });
  }
  const [pessoas] = useState(() => {
    const todas = [...opcoes.pessoas];
    const falta = (id: string) => !todas.some((p) => p.id === id);
    for (const p of editada?.participantes ?? []) {
      if (falta(p.membroId)) todas.push({ id: p.membroId, nome: p.nome });
    }
    for (const d of editada?.deliberacoes ?? []) {
      if (d.responsavelId && falta(d.responsavelId)) {
        todas.push({
          id: d.responsavelId,
          nome: d.responsavel ?? "Responsável atual",
        });
      }
    }
    return todas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  });

  const [titulo, setTitulo] = useState(editada?.titulo ?? "");
  const [data, setData] = useState(editada?.data ?? hoje);
  const [lugar, setLugar] = useState(lugarAtual);
  const [texto, setTexto] = useState(editada?.texto ?? "");
  const [marcadas, setMarcadas] = useState(
    () => new Set(editada?.participantes.map((p) => p.membroId)),
  );
  const proximo = useRef(editada?.deliberacoes.length ?? 0);
  const [deliberacoes, setDeliberacoes] = useState<Deliberacao[]>(() =>
    (editada?.deliberacoes ?? []).map((d, n) => ({
      n,
      id: d.id,
      oculto: d.responsavelOculto,
      texto: d.texto,
      responsavelId: d.responsavelId ?? "",
      prazo: d.prazo,
    })),
  );
  const [faltaLugar, setFaltaLugar] = useState(false);

  const irParaAta = (id: string) => router.push(`/atas/${id}`);
  const criar = useAcao(criarAta, (r) => {
    if (r.feito) irParaAta(r.feito.id);
  });
  const editar = useAcao(editarAta, () => {
    if (editada) irParaAta(editada.id);
  });
  const { estado, enviando } = editada ? editar : criar;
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

  const mudarDeliberacao = (n: number, parte: Partial<Deliberacao>) =>
    setDeliberacoes((antes) =>
      antes.map((d) => (d.n === n ? { ...d, ...parte } : d)),
    );
  // Tirar uma deliberação some com o botão que tinha o foco.
  const adicionar = useRef<HTMLButtonElement>(null);

  function enviar() {
    // Sem a empresa inteira, o servidor responderia só "sem permissão".
    if (!opcoes.empresaInteira && !lugar) {
      setFaltaLugar(true);
      focarErro();
      return;
    }
    const campos = {
      titulo,
      data,
      texto,
      ...lerLugar(lugar),
      participantes: [...marcadas],
      // A que já existia vai com o id: sem responsável escolhido, o servidor
      // mantém quem era (é o caso de quem a pessoa não vê).
      deliberacoes: deliberacoes.map((d) => ({
        ...(d.id ? { id: d.id } : {}),
        texto: d.texto,
        responsavelId: d.responsavelId || null,
        prazo: d.prazo,
      })),
    };
    if (editada) {
      editar.mandar(
        { ...campos, id: editada.id, versao: editada.versao },
        editada.id,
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
      <p className="text-corpo text-texto-suave">
        A ata fica como rascunho, só para quem cuida das atas, até ser
        publicada. Depois de publicada, o texto e as deliberações travam e os
        participantes assinam.
      </p>
      <fieldset
        disabled={enviando}
        className="grid min-w-0 grid-cols-1 content-start gap-secao"
      >
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Campo
              rotulo="Título"
              name="titulo"
              maxLength={TITULO_MAXIMO}
              value={titulo}
              erro={erros.titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>
          <Campo
            rotulo="Data da reunião"
            name="data"
            type="date"
            value={data}
            erro={erros.data}
            onChange={(e) => setData(e.target.value)}
          />
          <Selecao
            rotulo="Onde"
            value={lugar}
            erro={
              faltaLugar && !lugar ? "Escolha o lugar." : erros.edificacaoId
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
          <div className="md:col-span-2">
            <AreaDeTexto
              rotulo="Pauta e texto da ata"
              name="texto"
              rows={12}
              maxLength={TEXTO_MAXIMO}
              value={texto}
              erro={erros.texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </div>
        </div>

        <EscolherPessoas
          pessoas={pessoas}
          marcadas={marcadas}
          aoMudar={setMarcadas}
          erro={erros.participantes}
        />

        <fieldset
          aria-invalid={erros.deliberacoes ? true : undefined}
          tabIndex={-1}
          className="grid min-w-0 grid-cols-1 gap-3"
        >
          <legend className="mb-2 text-corpo font-medium">
            Deliberações: {deliberacoes.length}
          </legend>
          {erros.deliberacoes && (
            <p className="text-corpo text-critico">{erros.deliberacoes}</p>
          )}
          {deliberacoes.length === 0 && (
            <p className="text-corpo text-texto-suave">
              Nenhuma. Cada deliberação tem um responsável e um prazo.
            </p>
          )}
          <ol className="grid grid-cols-1 gap-4">
            {deliberacoes.map((d, i) => (
              <li
                key={d.n}
                className="grid grid-cols-1 gap-3 rounded-cartao border border-linha bg-painel p-cartao"
              >
                <AreaDeTexto
                  rotulo={`Deliberação ${i + 1}`}
                  name={`deliberacao-${d.n}`}
                  rows={3}
                  maxLength={DELIBERACAO_MAXIMA}
                  value={d.texto}
                  onChange={(e) =>
                    mudarDeliberacao(d.n, { texto: e.target.value })
                  }
                />
                <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_14rem_auto]">
                  <Selecao
                    rotulo="Responsável"
                    value={d.responsavelId}
                    onChange={(e) =>
                      mudarDeliberacao(d.n, { responsavelId: e.target.value })
                    }
                  >
                    <option value="">
                      {d.oculto ? "Responsável que você não vê" : "Escolha…"}
                    </option>
                    {pessoas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </Selecao>
                  <Campo
                    rotulo="Prazo"
                    name={`prazo-${d.n}`}
                    type="date"
                    value={d.prazo}
                    onChange={(e) =>
                      mudarDeliberacao(d.n, { prazo: e.target.value })
                    }
                  />
                  <Botao
                    variante="secundario"
                    tamanho="campo"
                    aria-label={`Tirar a deliberação ${i + 1}`}
                    onClick={() => {
                      setDeliberacoes((antes) =>
                        antes.filter((o) => o.n !== d.n),
                      );
                      adicionar.current?.focus();
                    }}
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                    Tirar
                  </Botao>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <Botao
              ref={adicionar}
              variante="secundario"
              disabled={deliberacoes.length >= DELIBERACOES_POR_ATA}
              onClick={() => {
                proximo.current += 1;
                setDeliberacoes((antes) => [
                  ...antes,
                  {
                    n: proximo.current,
                    oculto: false,
                    texto: "",
                    responsavelId: "",
                    prazo: "",
                  },
                ]);
              }}
            >
              <Plus className="size-5" aria-hidden="true" />
              Adicionar deliberação
            </Botao>
          </div>
        </fieldset>
      </fieldset>
      <BarraDeAcoes largura="">
        <Link
          href={editada ? `/atas/${editada.id}` : "/atas"}
          className={classesDoBotao({
            variante: "secundario",
            tamanho: "grande",
          })}
        >
          Cancelar
        </Link>
        <Botao type="submit" tamanho="grande" carregando={enviando}>
          {editada ? "Salvar rascunho" : "Criar rascunho"}
        </Botao>
      </BarraDeAcoes>
    </form>
  );
}
