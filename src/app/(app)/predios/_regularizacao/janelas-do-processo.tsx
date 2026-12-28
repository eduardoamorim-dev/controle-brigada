"use client";

// As janelas de abrir, atualizar e arquivar processo, trazidas da tela de
// Regularização de hoje sem mudar o que fazem. A antiga sai na limpeza final.

import { Archive, CircleCheck, CircleSlash, Clock, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  abrirProcesso,
  arquivarProcesso,
  atualizarProcesso,
  type EstadoDaRegularizacao,
} from "@/modulos/regularizacao/acoes";
import type { ProcessoNaLista } from "@/modulos/regularizacao/consulta";
import {
  CHAVES_DOS_PROCESSOS,
  MAXIMOS_DO_PROCESSO,
  SITUACOES_DO_PROCESSO,
  type SituacaoDoProcesso,
  TIPOS_DE_PROCESSO,
  type TipoDeProcesso,
} from "@/modulos/regularizacao/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useEnvio } from "../../use-envio";

const SITUACOES = Object.keys(SITUACOES_DO_PROCESSO) as SituacaoDoProcesso[];

/** Os campos que a janela de atualizar grava, com o nome que a pessoa lê. */
const CAMPOS = {
  situacao: "Situação",
  protocolo: "Protocolo",
  orgao: "Órgão",
  protocoladoEm: "Protocolado em",
} as const;

const valorNaTela = (p: ProcessoNaLista, c: keyof typeof CAMPOS) => {
  if (c === "situacao") return SITUACOES_DO_PROCESSO[p.situacao];
  const v = p[c];
  if (!v) return "vazio";
  return c === "protocoladoEm" ? dataPorExtenso(v as Data) : v;
};

/** Volta o foco ao campo recusado ou ao botão: o envio o desabilitou. */
function useFocoNaRecusa(estado: EstadoDaRegularizacao) {
  const formulario = useRef<HTMLFormElement>(null);
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);
  return formulario;
}

export function JanelaDoProcesso({
  processo,
  ondeGerir,
  edificacaoInicial,
  hoje,
  foco,
  aoFechar,
}: {
  /** Ao atualizar: como o processo está na lista agora. Sem ele, abre um novo. */
  processo?: ProcessoNaLista;
  ondeGerir: { id: string; nome: string }[];
  edificacaoInicial: string;
  hoje: Data;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [inicial] = useState(processo);
  // Uma chave por janela aberta: reenviar o mesmo pedido não abre dois.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [edificacaoId, setEdificacaoId] = useState(
    edificacaoInicial || (ondeGerir.length === 1 ? ondeGerir[0].id : ""),
  );
  const [tipo, setTipo] = useState<TipoDeProcesso | "">("");
  const [situacao, setSituacao] = useState<SituacaoDoProcesso>(
    inicial?.situacao ?? "em_elaboracao",
  );
  const [protocolo, setProtocolo] = useState(inicial?.protocolo ?? "");
  const [orgao, setOrgao] = useState(inicial?.orgao ?? "");
  const [protocoladoEm, setProtocoladoEm] = useState(
    inicial?.protocoladoEm ?? "",
  );
  const [tentou, setTentou] = useState(false);

  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    inicial ? atualizarProcesso : abrirProcesso,
    (r) => {
      if (r.aviso) recado(r.aviso);
      router.refresh();
      aoFechar();
    },
    (r) => {
      // O primeiro envio desta chave valeu, e este era outro.
      if (r.recusa === "ja_registrado") setChave(crypto.randomUUID());
      if (r.recusa) router.refresh();
    },
  );
  const formulario = useFocoNaRecusa(estado);

  const erros = estado.campos ?? {};
  const faltaPredio = !edificacaoId ? "Escolha o prédio." : undefined;
  const faltaTipo = !tipo ? "Escolha o tipo." : undefined;
  // Recusa em campo que esta janela não mostra vai para o aviso do alto.
  const mostrados = inicial
    ? Object.keys(CAMPOS)
    : ["edificacaoId", "tipo", "protocolo", "orgao", "protocoladoEm"];
  const semLugar = Object.entries(erros).find(
    ([campo]) => !mostrados.includes(campo),
  )?.[1];
  // Arquivado ou fora do alcance enquanto a janela estava aberta.
  const sumiu = Boolean(inicial) && (!processo || processo.arquivado);
  // Outra pessoa salvou: o que ficou gravado aparece, porque salvar de novo
  // grava os campos daqui por cima.
  const mudouPorFora =
    inicial && processo && processo.versao !== inicial.versao
      ? (Object.keys(CAMPOS) as (keyof typeof CAMPOS)[])
          .filter((c) => processo[c] !== inicial[c])
          .map((c) => `${CAMPOS[c]}: ${valorNaTela(processo, c)}`)
      : [];

  const idDoFormulario = useId();
  return (
    <Dialogo
      aberto
      // Durante o envio a janela não fecha. Se a resposta demorar 15 s, a peça
      // avisa e deixa sair.
      aoFechar={aoFechar}
      titulo={
        inicial
          ? `Atualizar processo de ${TIPOS_DE_PROCESSO[inicial.tipo]}`
          : "Abrir processo"
      }
      texto={inicial?.edificacao}
      devolverFocoA={foco}
      largura="detalhe"
      perguntaAoFechar={inicial ? "edicao" : "novo"}
      // Os botões ficam no rodapé da janela, fora do que rola: o aviso de
      // demora sai entre o miolo e eles. O de enviar acha o formulário pelo id.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            Cancelar
          </BotaoQueFecha>
          <Botao
            type="submit"
            form={idDoFormulario}
            carregando={enviando}
            disabled={sumiu}
          >
            {inicial ? "Salvar" : "Abrir processo"}
          </Botao>
        </>
      }
    >
      <form
        id={idDoFormulario}
        ref={formulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTentou(true);
          if (sumiu) return;
          if (!inicial && (faltaPredio || faltaTipo)) {
            // Depois do desenho: o erro já está no campo, e o foco vai a ele.
            requestAnimationFrame(() =>
              formulario.current
                ?.querySelector<HTMLElement>("[aria-invalid=true]")
                ?.focus(),
            );
            return;
          }
          const dados = new FormData();
          if (processo) {
            dados.set("id", processo.id);
            dados.set("versao", String(processo.versao));
            dados.set("situacao", situacao);
          } else {
            dados.set("chave", chave);
            dados.set("edificacaoId", edificacaoId);
            dados.set("tipo", tipo);
          }
          dados.set("protocolo", protocolo);
          dados.set("orgao", orgao);
          dados.set("protocoladoEm", protocoladoEm);
          enviar(dados);
        }}
      >
        <AvisoDeErro
          mensagem={
            sumiu
              ? "Este processo não está mais na lista. Feche e confira."
              : estado.recusa === "versao"
                ? "Isto mudou enquanto você preenchia. Já lemos de novo: confira e envie outra vez."
                : (estado.erro ?? semLugar)
          }
          resposta={estado}
        />
        {mudouPorFora.length > 0 && (
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere">
            {`Outra pessoa salvou antes de você. Ficou gravado: ${mudouPorFora.join("; ")}. Salvar grava o que está nos campos abaixo por cima.`}
          </output>
        )}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          {inicial ? (
            <Selecao
              rotulo="Situação"
              value={situacao}
              disabled={enviando}
              onChange={(e) =>
                setSituacao(
                  SITUACOES.find((s) => s === e.target.value) ?? situacao,
                )
              }
              erro={erros.situacao}
            >
              {SITUACOES.map((s) => (
                <option key={s} value={s}>
                  {SITUACOES_DO_PROCESSO[s]}
                </option>
              ))}
            </Selecao>
          ) : (
            <>
              <Selecao
                rotulo="Prédio"
                value={edificacaoId}
                disabled={enviando}
                onChange={(e) => setEdificacaoId(e.target.value)}
                erro={erros.edificacaoId ?? (tentou ? faltaPredio : undefined)}
              >
                <option value="" disabled>
                  Escolha o prédio
                </option>
                {ondeGerir.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </Selecao>
              <Selecao
                rotulo="Tipo de processo"
                value={tipo}
                disabled={enviando}
                onChange={(e) =>
                  setTipo(
                    CHAVES_DOS_PROCESSOS.find((t) => t === e.target.value) ??
                      "",
                  )
                }
                erro={erros.tipo ?? (tentou ? faltaTipo : undefined)}
              >
                <option value="" disabled>
                  Escolha o tipo
                </option>
                {CHAVES_DOS_PROCESSOS.map((t) => (
                  <option key={t} value={t}>
                    {TIPOS_DE_PROCESSO[t]}
                  </option>
                ))}
              </Selecao>
            </>
          )}
          <Campo
            rotulo="Protocolo (opcional)"
            name="protocolo"
            autoComplete="off"
            maxLength={MAXIMOS_DO_PROCESSO.protocolo}
            value={protocolo}
            disabled={enviando}
            onChange={(e) => setProtocolo(e.target.value)}
            erro={erros.protocolo}
          />
          <Campo
            rotulo="Órgão (opcional)"
            name="orgao"
            autoComplete="off"
            maxLength={MAXIMOS_DO_PROCESSO.orgao}
            value={orgao}
            disabled={enviando}
            onChange={(e) => setOrgao(e.target.value)}
            erro={erros.orgao}
          />
          <Campo
            rotulo="Protocolado em (opcional)"
            name="protocoladoEm"
            type="date"
            max={hoje}
            value={protocoladoEm}
            disabled={enviando}
            onChange={(e) => setProtocoladoEm(e.target.value)}
            erro={erros.protocoladoEm}
          />
        </div>
      </form>
    </Dialogo>
  );
}

export function ConfirmarArquivo({
  processo,
  sumiu,
  foco,
  aoFechar,
}: {
  processo: ProcessoNaLista;
  /** Saiu da lista ou foi arquivado com a janela aberta. */
  sumiu: boolean;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    arquivarProcesso,
    (r) => {
      if (r.aviso) recado(r.aviso);
      aoFechar();
      router.refresh();
    },
    (r) => {
      if (r.recusa) router.refresh();
    },
  );
  return (
    <Dialogo
      alerta
      aberto
      aoFechar={aoFechar}
      travaNoEnvio
      devolverFocoA={foco}
      titulo="Arquivar o processo?"
      texto={`${TIPOS_DE_PROCESSO[processo.tipo]}, ${processo.edificacao}. Ele sai desta lista e continua no histórico. Não dá para reativar.`}
      // No rodapé da janela: o aviso de demora sai entre o texto e os botões.
      // A caixa de fora dá a largura toda, que a fileira do rodapé não dá.
      rodape={
        <div className="grow">
          <BotoesDoDialogo>
            <Botao
              variante="perigo"
              tamanho="grande"
              carregando={enviando}
              disabled={sumiu}
              onClick={() => {
                const dados = new FormData();
                dados.set("id", processo.id);
                dados.set("versao", String(processo.versao));
                enviar(dados);
              }}
            >
              Arquivar
            </Botao>
            <BotaoQueFecha
              variante="secundario"
              tamanho="grande"
              disabled={enviando}
              onClick={aoFechar}
            >
              Voltar
            </BotaoQueFecha>
          </BotoesDoDialogo>
        </div>
      }
    >
      <AvisoDeErro
        mensagem={
          sumiu
            ? "Este processo não está mais na lista, e nada foi feito agora. Volte e confira."
            : estado.recusa === "versao"
              ? "O processo mudou enquanto a janela estava aberta. Já lemos de novo: confira e confirme outra vez."
              : estado.erro
        }
        resposta={estado}
      />
    </Dialogo>
  );
}

export function SituacaoDoProcessoNaTela({ p }: { p: ProcessoNaLista }) {
  if (p.arquivado) {
    return (
      <Etiqueta tom="neutra" icone={Archive}>
        Arquivado
      </Etiqueta>
    );
  }
  const icone =
    p.situacao === "concluido"
      ? CircleCheck
      : p.situacao === "encerrado"
        ? CircleSlash
        : p.situacao === "em_analise"
          ? Clock
          : Pencil;
  return (
    <Etiqueta tom="neutra" icone={icone}>
      {SITUACOES_DO_PROCESSO[p.situacao]}
    </Etiqueta>
  );
}
