"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { Data } from "@/modulos/equipamentos/regras";
import {
  type EstadoDaRegularizacao,
  editarDocumento,
  registrarDocumento,
} from "@/modulos/regularizacao/acoes";
import type { DocumentoNaLista } from "@/modulos/regularizacao/consulta";
import {
  CHAVES_DOS_TIPOS,
  MAXIMOS,
  nomeDoDocumento,
  TIPOS_DE_DOCUMENTO,
  type TipoDeDocumento,
} from "@/modulos/regularizacao/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useEnvio } from "../../use-envio";
import { origemNoProcesso } from "./situacao-do-documento";

export type Aberta = { foco: HTMLElement | null } & (
  | {
      o: "registrar";
      edificacaoId?: string;
      /** Renovação pedida na lista: o novo entra no lugar deste. */
      substitui?: DocumentoNaLista;
      /** O processo concluído de que o documento saiu: prédio e tipo são os dele. */
      processo?: { id: string; tipo: TipoDeDocumento };
    }
  | { o: "editar"; id: string }
);

/** Os campos que a janela sempre mostra, com o nome que a pessoa lê. */
const CAMPOS = {
  numero: "Número",
  orgao: "Órgão emissor",
  emitidoEm: "Emitido em",
  venceEm: "Vence em",
  observacao: "Observação",
} as const;

/** O documento que o novo vai substituir, como a tela o conhece. */
type Anterior = {
  id: string;
  versao: number;
  nome: string;
  venceEm: Data | null;
};

export function JanelaDoDocumento({
  aberta,
  documento,
  ondeGerir,
  hoje,
  aoFechar,
}: {
  aberta: Aberta;
  /** Em Editar e em Renovar: o documento como está na lista agora. Some se saiu dela. */
  documento?: DocumentoNaLista;
  ondeGerir: { id: string; nome: string }[];
  hoje: Data;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const editando = aberta.o === "editar";
  // Como estava quando a pessoa pediu Renovar: dá o título e o começo dos
  // campos. O que vale para enviar é `documento`, o da lista de agora.
  const renovando = aberta.o === "registrar" ? aberta.substitui : undefined;
  const de = documento ?? renovando;
  const doProcesso = aberta.o === "registrar" ? aberta.processo : undefined;
  const formulario = useRef<HTMLFormElement>(null);

  // Uma chave por janela aberta: reenviar o mesmo pedido não registra dois.
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [edificacaoId, setEdificacaoId] = useState(
    renovando?.edificacaoId ??
      (aberta.o === "registrar" ? aberta.edificacaoId : undefined) ??
      (ondeGerir.length === 1 ? ondeGerir[0].id : ""),
  );
  const [tipo, setTipo] = useState<TipoDeDocumento | "">(
    renovando?.tipo ?? doProcesso?.tipo ?? "",
  );
  // Na renovação os campos começam vazios: o documento novo é outro.
  const [inicial] = useState(editando ? documento : undefined);
  const [numero, setNumero] = useState(inicial?.numero ?? "");
  const [orgao, setOrgao] = useState(inicial?.orgao ?? renovando?.orgao ?? "");
  const [emitidoEm, setEmitidoEm] = useState(inicial?.emitidoEm ?? "");
  const [venceEm, setVenceEm] = useState(inicial?.venceEm ?? "");
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const [tentou, setTentou] = useState(false);
  /**
   * O que o novo substitui. Em Renovar, é o documento como está na lista
   * AGORA: depois de uma recusa a lista relê, e o envio seguinte leva a versão
   * nova. Fora dele, vem do servidor, quando recusa por já haver um em vigor:
   * nada foi gravado, e a pessoa confirma.
   */
  const [doServidor, setAnterior] = useState<Anterior>();
  const anterior: Anterior | undefined = renovando
    ? documento && {
        id: documento.id,
        versao: documento.versao,
        nome: nomeDoDocumento(documento),
        venceEm: documento.venceEm,
      }
    : doServidor;

  const { estado, enviando, enviar } = useEnvio<EstadoDaRegularizacao>(
    editando ? editarDocumento : registrarDocumento,
    (r) => {
      if (r.aviso) recado(r.aviso);
      router.refresh();
      aoFechar();
    },
    (r) => {
      // Nada foi gravado: a janela passa a pedir a confirmação.
      if (r.recusa === "ha_anterior" && r.anterior) setAnterior(r.anterior);
      // O primeiro envio desta chave valeu, e este era outro: chave nova, e
      // a lista relida mostra o que já foi registrado.
      if (r.recusa === "ja_registrado") {
        setChave(crypto.randomUUID());
        router.refresh();
      }
      if (r.recusa === "versao" || r.recusa === "indisponivel") {
        // O que ia ser substituído mudou: pergunta de novo no próximo envio.
        setAnterior(undefined);
        router.refresh();
      }
      // O processo pode ter mudado, ou já ter o documento: a linha relê.
      if (doProcesso && r.recusa !== "ha_anterior") router.refresh();
    },
  );

  // O botão desabilita no envio e o foco se perde: volta ao campo recusado ou
  // ao aviso, que é o que a pessoa precisa ler.
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);

  const erros = estado.campos ?? {};
  const faltaPredio = !edificacaoId ? "Escolha o prédio." : undefined;
  const faltaTipo = !tipo ? "Escolha o tipo." : undefined;
  // A recusa "há um anterior" vira a pergunta abaixo, e não um erro.
  // Recusa em campo que esta janela não mostra (o prédio, em Editar e em
  // Renovar): vai para o aviso do alto, senão ninguém a veria.
  const escolhe = !editando && !renovando && !doProcesso;
  const semLugar = Object.entries(erros).find(
    ([campo]) =>
      !(campo in CAMPOS) &&
      !(escolhe && (campo === "edificacaoId" || campo === "tipo")),
  )?.[1];
  const erroGeral =
    estado.recusa === "ha_anterior" && anterior
      ? undefined
      : estado.recusa === "versao"
        ? // A lista já foi relida: a frase do servidor mandaria recarregar.
          "Isto mudou enquanto você preenchia. Já lemos de novo: confira e envie outra vez."
        : (estado.erro ?? semLugar);
  // O documento saiu da lista, ou deixou de estar em vigor: não há o que
  // editar nem o que substituir.
  const sumiu =
    (editando || Boolean(renovando)) &&
    (!documento ||
      (Boolean(renovando) &&
        (documento.situacao === "arquivado" ||
          documento.situacao === "substituido")));
  // Outra pessoa salvou enquanto esta janela estava aberta: o que ela mudou
  // fica à vista, porque salvar de novo grava os campos daqui por cima.
  const mudouPorFora =
    editando && inicial && documento && documento.versao !== inicial.versao
      ? (Object.keys(CAMPOS) as (keyof typeof CAMPOS)[])
          .filter((c) => documento[c] !== inicial[c])
          .map((c) => {
            const v = documento[c];
            const data = c === "emitidoEm" || c === "venceEm";
            return `${CAMPOS[c]}: ${v ? (data ? dataPorExtenso(v as Data) : v) : "vazio"}`;
          })
      : [];

  const titulo = editando
    ? `Editar ${de ? nomeDoDocumento(de) : "documento"}`
    : renovando
      ? `Renovar ${nomeDoDocumento(renovando)}`
      : "Registrar documento";

  const idDoFormulario = useId();
  return (
    <Dialogo
      aberto
      // Durante o envio a janela não fecha. Se a resposta demorar 15 s, a peça
      // avisa e deixa sair.
      aoFechar={aoFechar}
      titulo={titulo}
      perguntaAoFechar={editando ? "edicao" : "novo"}
      devolverFocoA={aberta.foco}
      largura="detalhe"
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
            {editando
              ? "Salvar"
              : anterior
                ? "Registrar e substituir o anterior"
                : "Registrar"}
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
          if (!editando && (faltaPredio || faltaTipo)) {
            // Depois do desenho: o erro já está no campo, e o foco vai a ele.
            requestAnimationFrame(() =>
              formulario.current
                ?.querySelector<HTMLElement>("[aria-invalid=true]")
                ?.focus(),
            );
            return;
          }
          const dados = new FormData();
          if (editando && documento) {
            dados.set("id", documento.id);
            dados.set("versao", String(documento.versao));
          } else {
            dados.set("chave", chave);
            dados.set("edificacaoId", edificacaoId);
            dados.set("tipo", tipo);
            if (doProcesso) dados.set("processoId", doProcesso.id);
            if (anterior) {
              dados.set("substituiId", anterior.id);
              dados.set("substituiVersao", String(anterior.versao));
            }
          }
          dados.set("numero", numero);
          dados.set("orgao", orgao);
          dados.set("emitidoEm", emitidoEm);
          dados.set("venceEm", venceEm);
          dados.set("observacao", observacao);
          enviar(dados);
        }}
      >
        <AvisoDeErro
          mensagem={
            sumiu
              ? renovando
                ? "Este documento não está mais em vigor. Feche e confira a lista."
                : "Este documento não está mais na lista. Feche e confira."
              : erroGeral
          }
          resposta={estado}
        />
        {mudouPorFora.length > 0 && (
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere">
            {`Outra pessoa salvou antes de você. Ficou gravado: ${mudouPorFora.join("; ")}. Salvar grava o que está nos campos abaixo por cima.`}
          </output>
        )}
        {/* De leitura: quem edita também precisa saber de onde veio. */}
        {editando && documento?.substituidoPor && (
          <p className="text-corpo text-texto-suave wrap-anywhere">
            Substituído por {documento.substituidoPor.nome}
          </p>
        )}
        {editando && documento?.processo && (
          <p className="text-corpo text-texto-suave wrap-anywhere">
            {origemNoProcesso(documento.processo)}
          </p>
        )}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          {doProcesso ? (
            <p className="text-corpo wrap-anywhere sm:col-span-2">
              {[
                TIPOS_DE_DOCUMENTO[doProcesso.tipo],
                ondeGerir.find((p) => p.id === edificacaoId)?.nome,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : editando || renovando ? (
            <p className="text-corpo wrap-anywhere sm:col-span-2">
              {de ? TIPOS_DE_DOCUMENTO[de.tipo] : ""}
              {de ? ` · ${de.edificacao}` : ""}
            </p>
          ) : (
            <>
              <Selecao
                rotulo="Prédio"
                value={edificacaoId}
                disabled={enviando}
                onChange={(e) => {
                  setEdificacaoId(e.target.value);
                  setAnterior(undefined);
                }}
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
                rotulo="Tipo de documento"
                value={tipo}
                disabled={enviando}
                onChange={(e) => {
                  setTipo(
                    CHAVES_DOS_TIPOS.find((t) => t === e.target.value) ?? "",
                  );
                  setAnterior(undefined);
                }}
                erro={erros.tipo ?? (tentou ? faltaTipo : undefined)}
              >
                <option value="" disabled>
                  Escolha o tipo
                </option>
                {CHAVES_DOS_TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {TIPOS_DE_DOCUMENTO[t]}
                  </option>
                ))}
              </Selecao>
            </>
          )}
          <Campo
            rotulo="Número (opcional)"
            name="numero"
            autoComplete="off"
            maxLength={MAXIMOS.numero}
            value={numero}
            disabled={enviando}
            onChange={(e) => setNumero(e.target.value)}
            erro={erros.numero}
          />
          <Campo
            rotulo="Órgão emissor (opcional)"
            name="orgao"
            autoComplete="off"
            maxLength={MAXIMOS.orgao}
            value={orgao}
            disabled={enviando}
            onChange={(e) => setOrgao(e.target.value)}
            erro={erros.orgao}
          />
          <Campo
            rotulo="Emitido em (opcional)"
            name="emitidoEm"
            type="date"
            max={hoje}
            value={emitidoEm}
            disabled={enviando}
            onChange={(e) => setEmitidoEm(e.target.value)}
            erro={erros.emitidoEm}
          />
          <Campo
            rotulo="Vence em (opcional)"
            name="venceEm"
            type="date"
            ajuda="Sem vencimento, o documento não gera alerta."
            value={venceEm}
            disabled={enviando}
            onChange={(e) => setVenceEm(e.target.value)}
            erro={erros.venceEm}
          />
        </div>
        <AreaDeTexto
          rotulo="Observação (opcional)"
          name="observacao"
          rows={3}
          maxLength={MAXIMOS.observacao}
          value={observacao}
          disabled={enviando}
          onChange={(e) => setObservacao(e.target.value)}
          erro={erros.observacao}
        />
        {/* Antes do botão: a pessoa lê o que acontece com o anterior. */}
        {anterior && (
          <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao wrap-anywhere">
            {`O novo entra no lugar de ${anterior.nome}${
              anterior.venceEm
                ? ` (vence em ${dataPorExtenso(anterior.venceEm)})`
                : ""
            }. O anterior fica marcado como substituído: sai dos alertas e continua no histórico.`}
          </output>
        )}
      </form>
    </Dialogo>
  );
}
