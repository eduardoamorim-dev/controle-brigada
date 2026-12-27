"use client";

import { useState } from "react";
import { registrarSemAcesso } from "@/modulos/rondas/acoes";
import {
  MOTIVOS_SEM_ACESSO,
  type MotivoSemAcesso,
} from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EscolherFoto, ListaDeFotos } from "@/ui/foto";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../../../(acesso)/sem-rede";
import { useFotos } from "../../../use-fotos";

const GRUPO = "sem-acesso";

export function SemAcessoNaRonda({
  aberto,
  aoFechar,
  aoEnviar,
  rondaId,
  equipamentoId,
  codigo,
}: {
  aberto: boolean;
  aoFechar: () => void;
  aoEnviar: () => void;
  rondaId: string;
  equipamentoId: string;
  codigo: string;
}) {
  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Por que não dá para inspecionar?"
    >
      <Formulario
        aoFechar={aoFechar}
        aoEnviar={aoEnviar}
        rondaId={rondaId}
        equipamentoId={equipamentoId}
        codigo={codigo}
      />
    </Dialogo>
  );
}

function Formulario({
  aoFechar,
  aoEnviar,
  rondaId,
  equipamentoId,
  codigo,
}: {
  aoFechar: () => void;
  aoEnviar: () => void;
  rondaId: string;
  equipamentoId: string;
  codigo: string;
}) {
  // Um por abertura: reenviar o mesmo não cria outra justificativa.
  const [id] = useState(() => crypto.randomUUID());
  const [motivo, setMotivo] = useState<MotivoSemAcesso>();
  const [observacao, setObservacao] = useState("");
  const [tentou, setTentou] = useState(0);
  const [resposta, setResposta] = useState<
    Awaited<ReturnType<typeof registrarSemAcesso>>
  >({});
  // O mês virou no meio: vai para a ronda nova.
  const destino = resposta.rondaNova?.id ?? rondaId;
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const fotos = useFotos(equipamentoId);

  const subindo = fotos.fotos.some((f) => f.situacao === "enviando");
  const enviadas = fotos.fotos.flatMap((f) => (f.id ? [f.id] : []));
  const perdida = fotos.fotos.find((f) => f.situacao === "falhou");
  const falta = {
    motivo: tentou && !motivo ? "Escolha o motivo." : undefined,
    fotos:
      tentou && fotos.fotos.length === 0
        ? "Tire uma foto do lugar."
        : undefined,
    observacao:
      tentou && motivo === "outro" && observacao.trim().length < 3
        ? "Conte o motivo."
        : undefined,
  };

  const enviar = umPorVez(async () => {
    setTentou((t) => t + 1);
    if (!motivo || (motivo === "outro" && observacao.trim().length < 3)) return;
    if (enviadas.length === 0 || subindo || perdida) return;
    setEnviando(true);
    const r = await semCair(() =>
      registrarSemAcesso({
        id,
        rondaId: destino,
        equipamentoId,
        motivo,
        observacao,
        fotoIds: enviadas,
      }),
    );
    setEnviando(false);
    if ("feito" in r && r.feito) aoEnviar();
    else setResposta(r);
  });

  return (
    <>
      <fieldset disabled={enviando} className="grid grid-cols-1 gap-1">
        <legend className="sr-only">Motivo</legend>
        {Object.entries(MOTIVOS_SEM_ACESSO).map(([valor, rotulo]) => (
          <label key={valor} className="flex min-h-toque items-center gap-3">
            <input
              type="radio"
              name="motivo"
              value={valor}
              checked={motivo === valor}
              onChange={() => setMotivo(valor as MotivoSemAcesso)}
              className="size-6 shrink-0 accent-texto"
            />
            <span className="min-w-0 text-leitura">{rotulo}</span>
          </label>
        ))}
        <AvisoDeErro
          mensagem={falta.motivo ?? resposta.campos?.motivo}
          resposta={tentou}
        />
      </fieldset>

      <div className="grid grid-cols-1 gap-3">
        <ListaDeFotos
          fotos={fotos.fotos}
          descricao={`Foto do lugar de ${codigo}`}
          aoRemover={fotos.remover}
          aoTentar={fotos.tentar}
        />
        {fotos.fotos.length === 0 && (
          <>
            <EscolherFoto
              rotulo="Tirar foto do lugar"
              variante="secundario"
              ocupado={fotos.preparando === GRUPO}
              aoEscolher={(a, g) => fotos.adicionar(GRUPO, a, g)}
            />
            <EscolherFoto
              rotulo="Escolher uma foto"
              daGaleria
              aoEscolher={(a, g) => fotos.adicionar(GRUPO, a, g)}
            />
          </>
        )}
        <AvisoDeErro
          mensagem={
            fotos.recusa?.mensagem ?? falta.fotos ?? resposta.campos?.fotos
          }
          resposta={tentou}
        />
      </div>

      <AreaDeTexto
        rotulo={motivo === "outro" ? "Conte o motivo" : "Observação (opcional)"}
        rows={3}
        maxLength={500}
        value={observacao}
        onChange={(e) => setObservacao(e.target.value)}
        erro={falta.observacao ?? resposta.campos?.observacao}
      />

      <AvisoDeErro
        mensagem={
          resposta.erro ??
          resposta.campos?.ronda_fechada ??
          resposta.campos?.saiu_da_ronda ??
          resposta.campos?.ja_gravada
        }
        resposta={resposta}
      />
      <AvisoDeErro
        mensagem={
          perdida
            ? "A foto não foi enviada. Envie de novo ou remova."
            : undefined
        }
        resposta={tentou}
      />
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
          carregando={enviando}
          disabled={subindo}
          onClick={perdida ? () => fotos.tentar(perdida.chave) : enviar}
        >
          {perdida
            ? "Enviar a foto de novo"
            : subindo
              ? "Enviando a foto…"
              : resposta.rondaNova
                ? "Enviar na ronda nova"
                : "Enviar justificativa"}
        </Botao>
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Voltar
        </Botao>
      </BotoesDoDialogo>
    </>
  );
}
