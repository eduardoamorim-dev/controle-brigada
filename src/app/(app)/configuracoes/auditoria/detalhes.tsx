"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { detalharRegistro } from "@/modulos/auditoria/acoes";
import type {
  LinhaDeAuditoria,
  RegistroCompleto,
} from "@/modulos/auditoria/catalogo";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { enderecoDoCargo } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { enderecoDaFicha, enderecoDePredios } from "@/modulos/predios/endereco";
import { enderecoDaRonda, enderecoDeRondas } from "@/modulos/rondas/endereco";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { apelidoDe } from "../../rondas/checklists/nomes";
import { fraseDoRegistro } from "./frases";
import {
  mudancaEmTexto,
  nomeDaArea,
  nomesDasPermissoes,
  quandoCompleto,
  quemFez,
  tipoDoRegistro,
} from "./textos";

type Destino = NonNullable<RegistroCompleto["destino"]>["tipo"];
/** O que o cargo deixa abrir, decidido no servidor. */
export type Abre = Record<Destino, boolean>;

const ITENS_DE_INICIO = 20;

function botaoDe(r: RegistroCompleto): [string, string] | null {
  const d = r.destino;
  if (!d) return null;
  switch (d.tipo) {
    case "equipamento": {
      const tipo = d.tipoDeEquipamento;
      return tipo && d.id
        ? [
            `Abrir ${r.itens?.[0]?.codigo ?? r.campos.alvo ?? "o equipamento"}`,
            // O equipamento abre em janela, por cima da lista (T-135).
            enderecoDaLista({ item: d.id }),
          ]
        : null;
    }
    case "inspecao":
      // O registro não diz de que ronda é a inspeção: este endereço procura
      // a ronda e abre a inspeção em janela, por cima dela.
      return ["Ver a inspeção", `/rondas/inspecoes/${d.id}`];
    case "ronda":
      return ["Ver a ronda", enderecoDaRonda(d.id ?? "")];
    case "programacao":
      return ["Ver a programação", enderecoDeRondas({ aba: "programacao" })];
    case "checklist":
      return d.tipoDeEquipamento
        ? [
            "Ver o checklist",
            `/rondas/checklists/${apelidoDe(d.tipoDeEquipamento)}`,
          ]
        : null;
    case "nc":
      return [`Ver a nº ${d.numero}`, enderecoDeNc({ item: d.id ?? "" })];
    case "pessoas":
      return ["Ver Pessoas", "/pessoas"];
    case "unidade":
      return ["Ver os prédios", enderecoDePredios()];
    case "edificacao":
      return ["Ver o prédio", enderecoDaFicha(d.id ?? "", { aba: "locais" })];
    case "cargo":
      return ["Ver o cargo", enderecoDoCargo(d.id ?? "")];
  }
}

function Parte({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-corpo text-texto-suave">{nome}</dt>
      <dd className="text-corpo">{children}</dd>
    </div>
  );
}

function Lista({ itens }: { itens: string[] }) {
  return (
    <ul>
      {itens.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

/** Os códigos do lote. Sem saber o tipo, não há como montar o endereço. */
function Itens({ r, abre }: { r: RegistroCompleto; abre: boolean }) {
  const [todos, setTodos] = useState(false);
  const itens = r.itens ?? [];
  const tipo = r.campos.tipo;
  return (
    <>
      <ul className="flex flex-wrap gap-x-4">
        {(todos ? itens : itens.slice(0, ITENS_DE_INICIO)).map((i) => (
          <li key={i.id}>
            {abre && tipo ? (
              <Link
                href={enderecoDaLista({ item: i.id })}
                className="inline-flex min-h-campo items-center font-medium link-sublinhado"
              >
                {i.codigo}
              </Link>
            ) : (
              i.codigo
            )}
          </li>
        ))}
      </ul>
      {!todos && itens.length > ITENS_DE_INICIO && (
        <Botao
          variante="secundario"
          tamanho="grande"
          onClick={() => setTodos(true)}
        >
          Mostrar todos os {itens.length}
        </Botao>
      )}
    </>
  );
}

function Corpo({ r, abre }: { r: RegistroCompleto; abre: Abre }) {
  const lote = (r.itens?.length ?? 0) > 1;
  // Só o servidor sabe se sumiu: sem `destino` também fica quem não tem a
  // permissão, e aí não se diz nada sobre existir. Em "cargo dado ou tirado" e
  // "convite aceito", `existe` fala da pessoa, e não do cargo ou do convite.
  const sumiu =
    r.existe !== false
      ? ""
      : /^cargo\.(criado|editado|excluido)$/.test(r.acao)
        ? "Este cargo foi excluído."
        : r.acao.startsWith("convite.") && r.acao !== "convite.aceito"
          ? "Este convite não existe mais."
          : "";
  // O lote pode ter equipamentos que já saíram do cadastro.
  const total = r.acao.startsWith("equipamento.")
    ? (r.campos.quantidade ?? 0)
    : 0;
  const quantos = total - (r.itens?.length ?? 0);
  const faltam =
    quantos <= 0
      ? ""
      : total === 1
        ? "Este equipamento não está mais no cadastro."
        : quantos === 1
          ? "1 equipamento não está mais no cadastro."
          : `${quantos} equipamentos não estão mais no cadastro.`;
  // Nestas, quem agiu teve de escrever por quê; o texto não vem para cá.
  const temMotivo =
    ["nc.gravidade", "nc.prazo", "nc.reaberta"].includes(r.acao) ||
    (r.acao === "nc.concluida" && r.campos.motivo === "engano");
  const avisos = [
    ...(r.notas ?? []),
    sumiu,
    faltam,
    temMotivo ? "O motivo escrito está na não-conformidade." : "",
  ].filter(Boolean);
  return (
    <dl className="grid grid-cols-1 gap-3 wrap-anywhere">
      <Parte nome="Quando">{quandoCompleto(r.quando)}</Parte>
      <Parte nome="Quem">
        {quemFez(r.autor)}
        {r.autor.tipo === "sistema" && (
          <p className="text-texto-suave">
            Feito automaticamente. Ninguém da empresa pediu.
          </p>
        )}
      </Parte>
      {r.area && <Parte nome="Área">{nomeDaArea(r.area)}</Parte>}
      {r.antes && <Parte nome="Antes">{r.antes}</Parte>}
      {r.depois && <Parte nome="Depois">{r.depois}</Parte>}
      {r.mudancas && r.mudancas.length > 0 && (
        <Parte nome="O que mudou">
          <Lista
            itens={r.mudancas.map((m) => mudancaEmTexto(m, tipoDoRegistro(r)))}
          />
        </Parte>
      )}
      {r.entraram && r.entraram.length > 0 && (
        <Parte nome="Permissões que entraram">
          <Lista itens={nomesDasPermissoes(r.entraram)} />
        </Parte>
      )}
      {r.sairam && r.sairam.length > 0 && (
        <Parte nome="Permissões que saíram">
          <Lista itens={nomesDasPermissoes(r.sairam)} />
        </Parte>
      )}
      {lote && (
        <Parte nome="Itens">
          <Itens r={r} abre={abre.equipamento} />
        </Parte>
      )}
      {avisos.map((t) => (
        <p key={t} className="text-corpo">
          {t}
        </p>
      ))}
    </dl>
  );
}

export function Detalhes({
  linha,
  abre,
  aoFechar,
}: {
  linha?: LinhaDeAuditoria;
  abre: Abre;
  aoFechar: () => void;
}) {
  const [lido, setLido] = useState<{
    id: string;
    registro?: RegistroCompleto | null;
    falhou?: boolean;
  }>();
  const [vez, setVez] = useState(0);
  // A janela ainda mostra o registro enquanto sai da tela.
  const ultima = useRef(linha);
  if (linha) ultima.current = linha;
  const mostrada = ultima.current;
  const id = linha?.id;

  // `vez` muda no "Tentar de novo": é ela que pede outra vez.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refaz o pedido
  useEffect(() => {
    if (!id) return;
    let vale = true;
    setLido({ id });
    detalharRegistro(id).then(
      (registro) => vale && setLido({ id, registro }),
      (e) => {
        unstable_rethrow(e);
        if (vale) setLido({ id, falhou: true });
      },
    );
    return () => {
      vale = false;
    };
  }, [id, vez]);

  const atual = lido && lido.id === mostrada?.id ? lido : undefined;
  const r = atual?.registro;
  const botao =
    r?.destino && abre[r.destino.tipo] && (r.itens?.length ?? 0) <= 1
      ? botaoDe(r)
      : null;

  return (
    <Dialogo
      aberto={Boolean(linha)}
      aoFechar={aoFechar}
      largura="detalhe"
      titulo="Detalhes do registro"
      texto={mostrada && fraseDoRegistro(mostrada.acao, mostrada.campos)}
    >
      {r ? (
        <Corpo key={r.id} r={r} abre={abre} />
      ) : atual?.falhou ? (
        <>
          <AvisoDeErro mensagem="Não foi possível abrir os detalhes." />
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setVez((v) => v + 1)}
          >
            Tentar de novo
          </Botao>
        </>
      ) : (
        <output className="text-corpo">
          {atual && r === null
            ? "Este registro não está disponível."
            : "Carregando…"}
        </output>
      )}
      <BotoesDoDialogo>
        {botao && (
          <Link
            href={botao[1]}
            className={classesDoBotao({ tamanho: "grande" })}
          >
            {botao[0]}
          </Link>
        )}
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Fechar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}
