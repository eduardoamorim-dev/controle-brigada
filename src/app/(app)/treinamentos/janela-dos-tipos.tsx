"use client";

import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { criarTipo, editarTipo } from "@/modulos/treinamentos/acoes";
import type { tiposDeTreinamento } from "@/modulos/treinamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useAcao } from "./comum";
import { meses } from "./textos";

export type Tipo = Awaited<ReturnType<typeof tiposDeTreinamento>>[number];

/** Vazio é sem validade: o servidor quer `null`, e não zero. */
const validadeDe = (texto: string) =>
  texto.trim() === "" ? null : Number(texto);

/**
 * Criar e editar são um passo da mesma janela, nunca outra por cima. Os
 * botões ficam no rodapé da janela: o de enviar acha este formulário pelo
 * `id`, e `aoEnviando` (o `set` de um estado) diz quando ele espera.
 */
function Formulario({
  tipo,
  id,
  aoEnviando,
  aoVoltar,
}: {
  tipo?: Tipo;
  id: string;
  aoEnviando: (enviando: boolean) => void;
  aoVoltar: () => void;
}) {
  const [nome, setNome] = useState(tipo?.nome ?? "");
  const [validade, setValidade] = useState(
    tipo ? String(tipo.validadeMeses ?? "") : "12",
  );
  const criar = useAcao(criarTipo, aoVoltar);
  const editar = useAcao(editarTipo, aoVoltar);
  const { estado, enviando } = tipo ? editar : criar;
  const erros = estado.campos ?? {};
  useEffect(() => {
    aoEnviando(enviando);
    return () => aoEnviando(false);
  }, [enviando, aoEnviando]);
  const formulario = useRef<HTMLFormElement>(null);
  // O passo troca o miolo da janela: o foco vai ao primeiro campo.
  useEffect(() => {
    formulario.current?.querySelector("input")?.focus();
  }, []);
  useEffect(() => {
    if (!estado.erro && !estado.campos) return;
    requestAnimationFrame(() =>
      formulario.current
        ?.querySelector<HTMLElement>("[aria-invalid=true]")
        ?.focus(),
    );
  }, [estado]);
  return (
    <form
      id={id}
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
    </form>
  );
}

function Linha({ tipo, aoEditar }: { tipo: Tipo; aoEditar: () => void }) {
  const { estado, recusa, enviando, mandar } = useAcao(editarTipo);
  const arquivar = useRef<HTMLButtonElement>(null);
  const foi = useRef(false);
  useEffect(() => {
    if (enviando) foi.current = true;
    else if (foi.current) {
      foi.current = false;
      if (!document.activeElement?.closest("li")) arquivar.current?.focus();
    }
  }, [enviando]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-b border-borda py-3 last:border-b-0">
      <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
        <p className="font-medium">{tipo.nome}</p>
        <p className="text-leitura text-apoio">
          {meses(tipo.validadeMeses)}
          {tipo.arquivado ? " · Arquivado" : ""}
        </p>
      </div>
      {/* No celular os dois botões descem para a linha de baixo e a dividem
          por inteiro: nada termina antes da borda. */}
      <div className="flex gap-2 max-sm:basis-full">
        <Botao
          variante="secundario"
          className="max-sm:flex-1"
          data-tipo={tipo.id}
          onClick={aoEditar}
        >
          <Pencil className="size-4" aria-hidden="true" />
          Editar<span className="sr-only"> {tipo.nome}</span>
        </Botao>
        <Botao
          ref={arquivar}
          variante="secundario"
          className="max-sm:flex-1"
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
          {tipo.arquivado ? (
            <ArchiveRestore className="size-4" aria-hidden="true" />
          ) : (
            <Archive className="size-4" aria-hidden="true" />
          )}
          {tipo.arquivado ? "Reativar" : "Arquivar"}
          <span className="sr-only"> {tipo.nome}</span>
        </Botao>
      </div>
      <div className="basis-full empty:hidden">
        <AvisoDeErro mensagem={recusa} resposta={estado} />
      </div>
    </li>
  );
}

export function JanelaDosTipos({
  tipos,
  foco,
  aoFechar,
}: {
  tipos: Tipo[];
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  // Sem passo, a lista; `novo` ou o id do tipo, o formulário.
  const [passo, setPasso] = useState<string>();
  const idDoFormulario = useId();
  const [enviando, setEnviando] = useState(false);
  const editando = tipos.find((t) => t.id === passo);
  const lista = useRef<HTMLDivElement>(null);
  const veioDe = useRef<string>(undefined);
  // De volta à lista, o foco volta ao botão que abriu o passo.
  useEffect(() => {
    if (passo) {
      veioDe.current = passo;
      return;
    }
    if (!veioDe.current) return;
    lista.current
      ?.querySelector<HTMLElement>(`[data-tipo="${veioDe.current}"]`)
      ?.focus();
  }, [passo]);
  const ordenados = [...tipos].sort(
    (a, b) => Number(a.arquivado) - Number(b.arquivado),
  );
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      largura="formulario"
      perguntaAoFechar={passo === "novo" ? "novo" : "edicao"}
      titulo={
        passo === "novo"
          ? "Novo tipo"
          : editando
            ? "Editar tipo"
            : "Tipos de treinamento"
      }
      texto={
        editando
          ? "A validade nova vale para os treinamentos criados daqui em diante."
          : undefined
      }
      // Os botões do passo ficam no rodapé da janela, fora do que rola. O de
      // enviar acha o formulário pelo id. Na lista não há rodapé.
      rodape={
        passo === "novo" || editando ? (
          <>
            <BotaoQueFecha
              variante="secundario"
              disabled={enviando}
              data-fechar
              onClick={() => setPasso(undefined)}
            >
              Cancelar
            </BotaoQueFecha>
            <Botao type="submit" form={idDoFormulario} carregando={enviando}>
              {editando ? "Salvar" : "Criar tipo"}
            </Botao>
          </>
        ) : undefined
      }
    >
      {passo === "novo" || editando ? (
        <Formulario
          key={passo}
          id={idDoFormulario}
          aoEnviando={setEnviando}
          tipo={editando}
          aoVoltar={() => setPasso(undefined)}
        />
      ) : (
        <div ref={lista} className="grid grid-cols-1 gap-3">
          <div>
            {/* Na largura toda: sozinho na linha, mas até a borda. */}
            <Botao
              className="w-full"
              data-tipo="novo"
              onClick={() => setPasso("novo")}
            >
              <Plus className="size-4" aria-hidden="true" />
              Novo tipo
            </Botao>
          </div>
          {tipos.length === 0 ? (
            <p className="text-apoio">Nenhum tipo ainda.</p>
          ) : (
            <ul>
              {ordenados.map((t) => (
                <Linha key={t.id} tipo={t} aoEditar={() => setPasso(t.id)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialogo>
  );
}
