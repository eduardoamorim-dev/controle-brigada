"use client";

import { Archive } from "lucide-react";
import { useState } from "react";
import {
  corrigirData,
  enviarParaManutencao,
  registrarServico,
  retirar,
} from "@/modulos/equipamentos/acoes";
import type { Item } from "@/modulos/equipamentos/consulta";
import {
  type Data,
  DO_PRAZO,
  MOTIVOS_DE_RETIRADA,
  type Prazo,
  sugerirVencimento,
} from "@/modulos/equipamentos/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { Selecao } from "@/ui/selecao";
import { AvisosDaRecarga } from "./avisos";
import { DialogoDeEquipamento, recusaTardia, useChave } from "./dialogo";
import { marcar, O_PRAZO, quantosTem, servicosDe } from "./servico";
import { dataPorExtenso, MOTIVOS } from "./textos";
import { contar } from "./tipos";

type Base = { aoFechar: () => void; foco: HTMLElement | null };

export function DialogoDeServico({
  itens,
  hoje,
  empresaAnterior,
  aoDarCerto,
  aoJaGravado,
  aoNaoGravar,
  ...janela
}: Base & {
  aoJaGravado?: () => void;
  /** A página mostra a frase: a janela já não está lá para mostrar. */
  aoNaoGravar?: (frase: string) => void;
  aoFicarVelho?: (semPermissao: boolean) => Promise<string>;
  valeAinda?: () => boolean;
  itens: Item[];
  hoje: Data;
  empresaAnterior: string;
  aoDarCerto?: () => void;
}) {
  const [chave, renovarChave] = useChave();
  const disponiveis = servicosDe(itens);
  const [escolhidos, setMarcados] = useState<Prazo[]>([]);
  // O lote pode encolher numa releitura, e levar um serviço junto.
  const marcados = escolhidos.filter((p) => disponiveis.includes(p));
  const [feitoEm, setFeitoEm] = useState(hoje);
  /** Só o que a pessoa digitou: o resto é calculado. */
  const [digitados, setDigitados] = useState<Partial<Record<Prazo, string>>>(
    {},
  );
  const [empresa, setEmpresa] = useState(empresaAnterior);
  const [voltou, setVoltou] = useState(true);
  const [tentou, setTentou] = useState(0);
  const emManutencao = itens.some((i) => i.situacao === "manutencao");
  const venceEm = (p: Prazo) =>
    digitados[p] ?? sugerirVencimento(p, feitoEm) ?? "";
  const deCo2 = itens.filter((i) => i.atributos.agente === "co2");
  const temCo2 = deCo2.length > 0;
  // O teste que vale para o aviso: o que está sendo registrado, ou o que vence
  // primeiro entre os de CO₂.
  const testeVenceEm = marcados.includes("teste_hidrostatico")
    ? venceEm("teste_hidrostatico")
    : deCo2
        .flatMap(
          (i) =>
            i.prazos.find((p) => p.tipo === "teste_hidrostatico")?.venceEm ??
            [],
        )
        .sort()[0];

  return (
    <DialogoDeEquipamento
      {...janela}
      titulo={`Registrar serviço em ${
        itens.length === 1
          ? itens[0].codigo
          : contar(itens[0].tipo, itens.length)
      }`}
      botao="Registrar serviço"
      acao={registrarServico}
      renovarChave={renovarChave}
      aoJaGravado={aoJaGravado}
      aoNaoGravar={(erro, caso) =>
        aoNaoGravar?.(
          caso === "ja_gravado"
            ? // O primeiro envio valeu, e a frase do servidor diz isso.
              erro
            : caso === "sem_resposta"
              ? "Não deu para saber se o serviço foi gravado. Confira no histórico antes de registrar de novo."
              : `O serviço não foi gravado. ${erro}`,
        )
      }
      campos={() => ({
        chave,
        id: itens.map((i) => i.id),
        servico: marcados,
        feitoEm,
        empresa,
        voltouAoUso: emManutencao && voltou ? "on" : "",
        ...Object.fromEntries(
          marcados.map((p) => [`${p}.venceEm`, venceEm(p)]),
        ),
      })}
      visiveis={[
        "servico",
        "feitoEm",
        "empresa",
        ...marcados.map((p) => `${p}.venceEm`),
      ]}
      conferir={() => {
        setTentou((n) => n + 1);
        return marcados.length > 0 && marcados.every(venceEm) && !!feitoEm;
      }}
      recado={() =>
        `Serviço registrado. ${O_PRAZO[marcados[0]]} vence em ${dataPorExtenso(venceEm(marcados[0]))}.`
      }
      aoDarCerto={aoDarCerto}
    >
      {(erros, resposta) => (
        <>
          <fieldset
            aria-invalid={
              erros.servico || (tentou && !marcados.length) ? true : undefined
            }
            tabIndex={-1}
            className="relative min-w-0"
          >
            <legend className="text-corpo font-medium">O que foi feito?</legend>
            {disponiveis.map((p) => (
              <Caixa
                key={p}
                rotulo={DO_PRAZO[p].nome}
                marcada={marcados.includes(p)}
                aoMudar={(m) =>
                  setMarcados((antes) => marcar(antes, p, m, disponiveis))
                }
              />
            ))}
            <AvisoDeErro
              mensagem={
                erros.servico ??
                (tentou && !marcados.length
                  ? "Marque pelo menos um serviço."
                  : undefined)
              }
              resposta={erros.servico ? resposta : tentou}
            />
          </fieldset>
          {itens.length > 1 &&
            marcados.includes("inspecao_co2") &&
            quantosTem(itens, "inspecao_co2") < itens.length && (
              <p className="text-corpo">
                Inspeção técnica: só nos {quantosTem(itens, "inspecao_co2")} de
                CO₂.
              </p>
            )}
          <Campo
            rotulo="Feito em"
            name="feitoEm"
            type="date"
            max={hoje}
            value={feitoEm}
            onChange={(e) => setFeitoEm(e.target.value)}
            erro={
              erros.feitoEm ??
              (tentou && !feitoEm ? "Informe quando foi." : undefined)
            }
          />
          {marcados.map((p) => (
            <div key={p}>
              <Campo
                rotulo={`${DO_PRAZO[p].nome}: vence em`}
                name={`${p}.venceEm`}
                type="date"
                value={venceEm(p)}
                onChange={(e) =>
                  setDigitados((antes) => ({ ...antes, [p]: e.target.value }))
                }
                erro={
                  erros[`${p}.venceEm`] ??
                  (tentou && !venceEm(p) ? "Informe o vencimento." : undefined)
                }
              />
              {p === "recarga" && (
                <AvisosDaRecarga
                  agente={temCo2 ? "co2" : undefined}
                  feitoEm={feitoEm}
                  venceEm={venceEm(p)}
                  testeVenceEm={testeVenceEm}
                />
              )}
            </div>
          ))}
          <Campo
            rotulo="Empresa que fez (opcional)"
            name="empresa"
            autoComplete="off"
            maxLength={120}
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
            erro={erros.empresa}
          />
          {emManutencao && (
            <Caixa
              rotulo="Voltou ao uso"
              marcada={voltou}
              aoMudar={setVoltou}
            />
          )}
        </>
      )}
    </DialogoDeEquipamento>
  );
}

export function DialogoDeData({
  item,
  prazo,
  hoje,
  aoNaoGravar,
  ...janela
}: Base & {
  item: Item;
  prazo: Prazo;
  hoje: Data;
  /** A recusa chegou depois de a janela fechar: a página mostra a frase. */
  aoNaoGravar?: (frase: string) => void;
}) {
  const atual = item.prazos.find((p) => p.tipo === prazo);
  const [feitoEm, setFeitoEm] = useState(atual?.feitoEm ?? "");
  const [venceEm, setVenceEm] = useState(atual?.venceEm ?? "");
  // O aviso é da recarga, e olha também o teste: vale ao corrigir qualquer um.
  const de = (p: Prazo) => item.prazos.find((q) => q.tipo === p);
  const recarga = prazo === "recarga" ? { feitoEm, venceEm } : de("recarga");
  return (
    <DialogoDeEquipamento
      {...janela}
      titulo={`${DO_PRAZO[prazo].nome} de ${item.codigo}`}
      botao="Salvar data"
      acao={corrigirData}
      aoNaoGravar={recusaTardia(
        aoNaoGravar,
        "A data não foi gravada.",
        "Não deu para saber se a data foi gravada. Confira o prazo antes de corrigir de novo.",
      )}
      campos={() => ({
        id: item.id,
        versao: String(item.versao),
        prazo,
        feitoEm,
        venceEm,
      })}
      visiveis={["feitoEm", "venceEm"]}
    >
      {(erros) => (
        <>
          <Campo
            rotulo="Feito em"
            name="feitoEm"
            type="date"
            max={hoje}
            value={feitoEm}
            onChange={(e) => {
              const nova = e.target.value;
              // Data digitada à mão não é trocada; a sugerida acompanha.
              const sugerida = sugerirVencimento(prazo, feitoEm) ?? "";
              if (!venceEm || venceEm === sugerida) {
                setVenceEm(sugerirVencimento(prazo, nova) ?? venceEm);
              }
              setFeitoEm(nova);
            }}
            erro={erros.feitoEm}
          />
          <Campo
            rotulo="Vence em"
            name="venceEm"
            type="date"
            value={venceEm}
            onChange={(e) => setVenceEm(e.target.value)}
            erro={erros.venceEm}
          />
          {(prazo === "recarga" || prazo === "teste_hidrostatico") && (
            <AvisosDaRecarga
              agente={String(item.atributos.agente ?? "")}
              feitoEm={recarga?.feitoEm}
              venceEm={recarga?.venceEm}
              testeVenceEm={
                prazo === "teste_hidrostatico"
                  ? venceEm
                  : de("teste_hidrostatico")?.venceEm
              }
            />
          )}
        </>
      )}
    </DialogoDeEquipamento>
  );
}

export function DialogoDeManutencao({
  item,
  empresaAnterior,
  aoNaoGravar,
  ...janela
}: Base & {
  item: Item;
  empresaAnterior: string;
  /** A recusa chegou depois de a janela fechar: a página mostra a frase. */
  aoNaoGravar?: (frase: string) => void;
}) {
  const [empresa, setEmpresa] = useState(empresaAnterior);
  return (
    <DialogoDeEquipamento
      {...janela}
      titulo={`Enviar ${item.codigo} para manutenção?`}
      texto="O lugar dele fica descoberto até a volta. Se puder, coloque outro no lugar."
      botao="Enviar para manutenção"
      acao={enviarParaManutencao}
      aoNaoGravar={recusaTardia(
        aoNaoGravar,
        "O envio para manutenção não foi gravado.",
        "Não deu para saber se o envio para manutenção foi gravado. Confira a situação dele antes de enviar de novo.",
      )}
      campos={() => ({
        id: item.id,
        versao: String(item.versao),
        empresa,
      })}
      visiveis={["empresa"]}
    >
      {(erros) => (
        <Campo
          rotulo="Empresa (opcional)"
          name="empresa"
          autoComplete="off"
          maxLength={120}
          value={empresa}
          onChange={(e) => setEmpresa(e.target.value)}
          erro={erros.empresa}
        />
      )}
    </DialogoDeEquipamento>
  );
}

export function DialogoDeRetirada({
  item,
  aoNaoGravar,
  ...janela
}: Base & {
  item: Item;
  /** A recusa chegou depois de a janela fechar: a página mostra a frase. */
  aoNaoGravar?: (frase: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [tentou, setTentou] = useState(false);
  const faltaMotivo = !motivo ? "Escolha o motivo." : undefined;
  const faltaConta =
    motivo === "outro" && !observacao.trim() ? "Conte o motivo." : undefined;
  return (
    <DialogoDeEquipamento
      {...janela}
      perigo
      titulo={`Retirar ${item.codigo} de uso?`}
      texto="Sai das listas, dos prazos e das próximas rondas. O histórico fica guardado, e dá para voltar atrás."
      botao="Retirar de uso"
      icone={<Archive className="size-5 shrink-0" aria-hidden="true" />}
      acao={retirar}
      aoNaoGravar={recusaTardia(
        aoNaoGravar,
        "A retirada não foi gravada.",
        "Não deu para saber se a retirada foi gravada. Confira a situação dele antes de retirar de novo.",
      )}
      campos={() => ({
        id: item.id,
        versao: String(item.versao),
        motivo,
        observacao,
      })}
      visiveis={["motivo", "observacao"]}
      conferir={() => {
        setTentou(true);
        return !faltaMotivo && !faltaConta;
      }}
    >
      {(erros) => (
        <>
          <Selecao
            rotulo="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            erro={erros.motivo ?? (tentou ? faltaMotivo : undefined)}
          >
            <option value="" disabled>
              Escolha o motivo
            </option>
            {MOTIVOS_DE_RETIRADA.map((m) => (
              <option key={m} value={m}>
                {MOTIVOS[m]}
              </option>
            ))}
          </Selecao>
          <AreaDeTexto
            rotulo={motivo === "outro" ? "Observação" : "Observação (opcional)"}
            rows={3}
            maxLength={500}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            erro={erros.observacao ?? (tentou ? faltaConta : undefined)}
          />
        </>
      )}
    </DialogoDeEquipamento>
  );
}
