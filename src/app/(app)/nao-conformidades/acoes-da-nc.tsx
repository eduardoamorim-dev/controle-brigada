"use client";

// As seis ações de uma não-conformidade, cada uma num diálogo que abre por
// cima da janela de detalhe (o mesmo jeito de Equipamentos). Os campos, os
// textos e os recados são os da ficha antiga; o envio, a recusa do servidor e
// as fotos ficam na `Janela` de `[id]/janelas.tsx`.

import { useState } from "react";
import {
  concluirNaoConformidade,
  definirResponsavel,
  mudarGravidade,
  mudarPrazo,
  reabrirNaoConformidade,
  registrarAndamento,
} from "@/modulos/rondas/acoes";
import {
  type Conclusao,
  GRAVIDADES,
  type Gravidade,
  prazoSugerido,
} from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { Campo } from "@/ui/campo";
import { Selecao } from "@/ui/selecao";
import { dataPorExtenso } from "../equipamentos/textos";
import { Janela } from "./[id]/janelas";
import type { FichaNaTela } from "./para-a-tela";
import { GRAVIDADE_NA_TELA } from "./textos";

/** A não-conformidade como o servidor a manda para a janela. */
export type DadosDaNc = FichaNaTela;
type Dados = DadosDaNc;

export type QualAcao =
  | "responsavel"
  | "contar"
  | "gravidade"
  | "prazo"
  | "concluir"
  | "reabrir";

export type DaJanela = {
  ficha: Dados;
  /** O que toda janela leva para a `Janela`. */
  base: {
    equipamentoId: string;
    aoFechar: () => void;
    devolverFocoA: HTMLElement | null;
    descricaoDaFoto: string;
  };
  /** Fecha e dá o recado. */
  fim: (recado: string) => () => void;
};

export function Responsavel({
  ficha,
  hoje,
  base,
  fim,
}: DaJanela & { hoje: string }) {
  const [quem, setQuem] = useState(ficha.responsavelMarcado ?? "");
  const [prazo, setPrazo] = useState(
    ficha.prazo && ficha.prazo >= hoje
      ? ficha.prazo
      : prazoSugerido(ficha.gravidade as Gravidade, hoje),
  );
  const [texto, setTexto] = useState("");
  const nome = ficha.responsaveis.find((r) => r.id === quem)?.nome;
  return (
    <Janela
      {...base}
      titulo="Definir responsável"
      botao="Definir responsável"
      enviar={async () =>
        quem
          ? definirResponsavel({
              id: ficha.id,
              versao: ficha.versao,
              responsavelId: quem,
              prazo,
              recado: texto,
            })
          : { erro: "Escolha quem resolve." }
      }
      aoDarCerto={fim(
        `${nome ?? "A pessoa"} ficou responsável até ${dataPorExtenso(prazo)}.`,
      )}
    >
      {(campos) => (
        <>
          <Selecao
            rotulo="Pessoa"
            value={quem}
            onChange={(e) => setQuem(e.target.value)}
          >
            <option value="">Escolha</option>
            {[...ficha.responsaveis]
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
          </Selecao>
          <Campo
            rotulo="Resolver até"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
          <AreaDeTexto
            rotulo="Recado para a pessoa (opcional)"
            rows={3}
            maxLength={500}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </>
      )}
    </Janela>
  );
}

export function Contar({ ficha, base, fim }: DaJanela) {
  const [texto, setTexto] = useState("");
  return (
    <Janela
      {...base}
      fotos
      titulo="Contar o que foi feito"
      texto="Isto não conclui a não-conformidade."
      botao="Registrar andamento"
      enviar={(fotoIds) =>
        registrarAndamento({
          id: ficha.id,
          versao: ficha.versao,
          texto,
          fotoIds,
        })
      }
      aoDarCerto={fim("Andamento registrado.")}
    >
      {() => (
        <AreaDeTexto
          rotulo="Conte o que você fez"
          rows={3}
          maxLength={500}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      )}
    </Janela>
  );
}

/**
 * O motivo de uma mudança. O limite é o do servidor (200 letras no "por quê"
 * de gravidade, prazo e reabertura; 500 na conclusão): a tela não deixa
 * escrever o que seria recusado, e mostra quanto já foi.
 */
function Porque({
  valor,
  aoMudar,
  rotulo = "Por quê?",
  maximo = 200,
}: {
  valor: string;
  aoMudar: (v: string) => void;
  rotulo?: string;
  maximo?: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-1">
      <AreaDeTexto
        rotulo={rotulo}
        rows={3}
        maxLength={maximo}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
      />
      <p className="text-right text-sm text-apoio tabular-nums">
        {valor.length} de {maximo}
      </p>
    </div>
  );
}

export function Gravidades({ ficha, base, fim }: DaJanela) {
  const [gravidade, setGravidade] = useState(ficha.gravidade as Gravidade);
  const [porque, setPorque] = useState("");
  return (
    <Janela
      {...base}
      titulo="Mudar gravidade"
      texto="O prazo não muda sozinho."
      botao="Mudar gravidade"
      enviar={() =>
        mudarGravidade({
          id: ficha.id,
          versao: ficha.versao,
          gravidade,
          porque,
        })
      }
      aoDarCerto={fim("Gravidade mudada.")}
    >
      {() => (
        <>
          <Selecao
            rotulo="Gravidade"
            value={gravidade}
            onChange={(e) => setGravidade(e.target.value as Gravidade)}
          >
            {GRAVIDADES.map((g) => (
              <option key={g} value={g}>
                {GRAVIDADE_NA_TELA[g]}
              </option>
            ))}
          </Selecao>
          <Porque valor={porque} aoMudar={setPorque} />
        </>
      )}
    </Janela>
  );
}

export function Prazo({ ficha, hoje, base, fim }: DaJanela & { hoje: string }) {
  const [prazo, setPrazo] = useState(ficha.prazo ?? hoje);
  const [porque, setPorque] = useState("");
  return (
    <Janela
      {...base}
      titulo="Mudar prazo"
      botao="Mudar prazo"
      enviar={() =>
        mudarPrazo({ id: ficha.id, versao: ficha.versao, prazo, porque })
      }
      aoDarCerto={fim("Prazo mudado.")}
    >
      {(campos) => (
        <>
          <Campo
            rotulo="Resolver até"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
          <Porque valor={porque} aoMudar={setPorque} />
        </>
      )}
    </Janela>
  );
}

export function Concluir({ ficha, base, fim }: DaJanela) {
  const [conclusao, setConclusao] = useState<Conclusao>("resolvido");
  const [texto, setTexto] = useState("");
  const resolvido = conclusao === "resolvido";
  return (
    <Janela
      {...base}
      fotos={resolvido}
      descricaoDaFoto={`Depois: ${ficha.titulo}`}
      titulo="Concluir a não-conformidade"
      botao="Concluir"
      enviar={(fotoIds) =>
        concluirNaoConformidade({
          id: ficha.id,
          versao: ficha.versao,
          conclusao,
          texto,
          fotoIds: resolvido ? fotoIds : undefined,
        })
      }
      aoDarCerto={fim(`Não-conformidade nº ${ficha.numero} concluída.`)}
    >
      {() => (
        <>
          <Selecao
            rotulo="Como terminou?"
            value={conclusao}
            onChange={(e) => setConclusao(e.target.value as Conclusao)}
          >
            <option value="resolvido">Resolvido</option>
            <option value="engano">Aberta por engano</option>
          </Selecao>
          <Porque
            valor={texto}
            aoMudar={setTexto}
            rotulo={resolvido ? "O que foi feito?" : "Por que foi engano?"}
            maximo={500}
          />
          {resolvido && (
            <p className="text-corpo">Tire uma foto de como ficou.</p>
          )}
        </>
      )}
    </Janela>
  );
}

export function Reabrir({
  ficha,
  hoje,
  base,
  fim,
}: DaJanela & { hoje: string }) {
  const [porque, setPorque] = useState("");
  const [prazo, setPrazo] = useState(
    prazoSugerido(ficha.gravidade as Gravidade, hoje),
  );
  return (
    <Janela
      {...base}
      titulo="Reabrir a não-conformidade"
      botao="Reabrir"
      enviar={() =>
        reabrirNaoConformidade({
          id: ficha.id,
          versao: ficha.versao,
          porque,
          prazo,
        })
      }
      aoDarCerto={fim("Não-conformidade reaberta.")}
    >
      {(campos) => (
        <>
          <Porque
            valor={porque}
            aoMudar={setPorque}
            rotulo="Por que reabrir?"
          />
          <Campo
            rotulo="Novo prazo"
            name="prazo"
            type="date"
            min={hoje}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
            erro={campos.prazo}
          />
        </>
      )}
    </Janela>
  );
}
