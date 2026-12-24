"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { criarTipo, editarTipo } from "@/modulos/treinamentos/acoes";
import type { tiposDeTreinamento } from "@/modulos/treinamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useAcao } from "../comum";
import { meses } from "../textos";

type Tipo = Awaited<ReturnType<typeof tiposDeTreinamento>>[number];

/** Vazio é sem validade: o servidor quer `null`, e não zero. */
const validadeDe = (texto: string) =>
  texto.trim() === "" ? null : Number(texto);

function JanelaDoTipo({
  tipo,
  foco,
  aoFechar,
}: {
  tipo?: Tipo;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [nome, setNome] = useState(tipo?.nome ?? "");
  const [validade, setValidade] = useState(
    tipo ? String(tipo.validadeMeses ?? "") : "12",
  );
  const criar = useAcao(criarTipo, aoFechar);
  const editar = useAcao(editarTipo, aoFechar);
  const { estado, enviando } = tipo ? editar : criar;
  const erros = estado.campos ?? {};
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!estado.erro && !estado.campos) return;
    requestAnimationFrame(() =>
      formulario.current
        ?.querySelector<HTMLElement>("[aria-invalid=true]")
        ?.focus(),
    );
  }, [estado]);
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={tipo ? "Editar tipo" : "Novo tipo"}
      texto={
        tipo
          ? "A validade nova vale para os treinamentos criados daqui em diante."
          : undefined
      }
    >
      <form
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const campos = { nome, validadeMeses: validadeDe(validade) };
          if (tipo) {
            editar.mandar(
              { ...campos, id: tipo.id, versao: tipo.versao },
              tipo.id,
            );
          } else criar.mandar(campos);
        }}
      >
        <AvisoDeErro mensagem={estado.erro} resposta={estado} />
        <Campo
          rotulo="Nome"
          name="nome"
          value={nome}
          erro={erros.nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="Validade em meses"
          ajuda="Deixe vazio se não vence."
          name="validadeMeses"
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          value={validade}
          erro={erros.validadeMeses}
          onChange={(e) => setValidade(e.target.value)}
        />
        <BotoesDoDialogo>
          <Botao type="submit" tamanho="grande" carregando={enviando}>
            {tipo ? "Salvar" : "Criar tipo"}
          </Botao>
          <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </form>
    </Dialogo>
  );
}

function Linha({
  tipo,
  aoEditar,
}: {
  tipo: Tipo;
  aoEditar: (foco: HTMLElement) => void;
}) {
  const { estado, recusa, enviando, mandar } = useAcao(editarTipo);
  const arquivar = useRef<HTMLButtonElement>(null);
  const foi = useRef(false);
  useEffect(() => {
    if (enviando) foi.current = true;
    else if (foi.current) {
      foi.current = false;
      if (document.activeElement === document.body) arquivar.current?.focus();
    }
  }, [enviando]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-pagina py-3 text-corpo">
      <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
        <p className="font-medium">{tipo.nome}</p>
        <p className="text-texto-suave">
          {meses(tipo.validadeMeses)}
          {tipo.arquivado ? " · Arquivado" : ""}
        </p>
      </div>
      <Botao variante="secundario" onClick={(e) => aoEditar(e.currentTarget)}>
        Editar<span className="sr-only"> {tipo.nome}</span>
      </Botao>
      <Botao
        ref={arquivar}
        variante="secundario"
        carregando={enviando}
        onClick={() =>
          mandar(
            {
              id: tipo.id,
              versao: tipo.versao,
              nome: tipo.nome,
              validadeMeses: tipo.validadeMeses,
              arquivado: !tipo.arquivado,
            },
            tipo.id,
          )
        }
      >
        {tipo.arquivado ? "Reativar" : "Arquivar"}
        <span className="sr-only"> {tipo.nome}</span>
      </Botao>
      <div className="basis-full empty:hidden">
        <AvisoDeErro mensagem={recusa} resposta={estado} />
      </div>
    </li>
  );
}

export function ListaDeTipos({ tipos }: { tipos: Tipo[] }) {
  const [janela, setJanela] = useState<{
    tipo?: Tipo;
    foco: HTMLElement | null;
  }>();
  const ordenados = [...tipos].sort(
    (a, b) => Number(a.arquivado) - Number(b.arquivado),
  );
  const novo = (foco: HTMLElement | null) => setJanela({ foco });
  return (
    <>
      <CabecalhoDaPagina
        titulo="Tipos de treinamento"
        caminho={[{ href: "/treinamentos", rotulo: "Treinamentos" }]}
        primario={{
          rotulo: "Novo tipo",
          icone: <Plus aria-hidden="true" />,
          cria: true,
          fazer: novo,
        }}
      />
      {tipos.length === 0 ? (
        <p className="mt-secao text-corpo text-texto-suave">
          Nenhum tipo ainda.
        </p>
      ) : (
        <ul className="-mx-pagina mt-secao border-t border-linha">
          {ordenados.map((t) => (
            <Linha
              key={t.id}
              tipo={t}
              aoEditar={(foco) => setJanela({ tipo: t, foco })}
            />
          ))}
        </ul>
      )}
      {janela && (
        <JanelaDoTipo
          tipo={janela.tipo}
          foco={janela.foco}
          aoFechar={() => setJanela(undefined)}
        />
      )}
    </>
  );
}
