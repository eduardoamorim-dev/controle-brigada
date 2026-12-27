"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { abrirNaoConformidade } from "@/modulos/rondas/acoes";
import type { inspecoesDoEquipamento } from "@/modulos/rondas/consulta";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import { GRAVIDADES, type Gravidade } from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { Campo } from "@/ui/campo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { Janela } from "../../../nao-conformidades/[id]/janelas";
import {
  EtiquetaDaGravidade,
  GRAVIDADE_NA_TELA,
} from "../../../nao-conformidades/textos";
import { quandoFoiFeita } from "../../../rondas/hora-da-inspecao";
import { dataPorExtenso } from "../../textos";

export type Rondas = NonNullable<
  Awaited<ReturnType<typeof inspecoesDoEquipamento>>
>;

const CARTAO = "rounded-cartao border border-linha bg-painel shadow-cartao";
const LINHA =
  "flex min-h-controle flex-col justify-center gap-1 p-cartao text-corpo underline-offset-4 wrap-anywhere hover:underline";

const dia = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

const resultado = (n: number) =>
  n === 0 ? "conforme" : `${n} não ${n === 1 ? "conforme" : "conformes"}`;

export function NaoConformidadesAbertas({
  abertas,
}: {
  abertas: Rondas["abertas"];
}) {
  if (abertas.length === 0) return null;
  return (
    <section aria-label="Não-conformidades abertas" className="min-w-0">
      <h2 className="text-secao">Não-conformidades abertas</h2>
      <ul className={`mt-4 ${CARTAO}`}>
        {abertas.map((n) => (
          <li key={n.id} className="border-b border-linha last:border-b-0">
            <Link href={enderecoDeNc({ item: n.id })} className={LINHA}>
              <span className="font-semibold">{n.titulo}</span>
              <span className="text-texto-suave">
                Nº {n.numero}
                {n.prazo ? ` · até ${dataPorExtenso(n.prazo)}` : ""}
              </span>
              <span>
                <EtiquetaDaGravidade gravidade={n.gravidade as Gravidade} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A feita sem sinal mostra a hora em que foi feita e a em que chegou. */
const quando = (i: Rondas["inspecoes"][number]) =>
  quandoFoiFeita(
    { recebidaEm: i.salvaEm, daFila: i.daFila, feitaEm: i.feitaEm },
    (data) => dia.format(data),
  );

/** A frase da feita sem sinal já tem vírgulas: o resultado vem depois de "·". */
const quandoEComo = (i: Rondas["inspecoes"][number]) =>
  `${quando(i)}${i.daFila ? " · " : ", "}${resultado(i.naoConformes)}`;

export function Inspecoes({ inspecoes }: { inspecoes: Rondas["inspecoes"] }) {
  const ultima = inspecoes.find((i) => !i.substituida);
  return (
    <section aria-label="Inspeções" className="min-w-0">
      <h2 className="text-secao">Inspeções</h2>
      {ultima && (
        <p className="mt-2 text-corpo">Última: {quandoEComo(ultima)}</p>
      )}
      {inspecoes.length === 0 ? (
        <p className="mt-2 text-corpo">Nenhuma inspeção ainda.</p>
      ) : (
        <ul className={`mt-4 ${CARTAO}`}>
          {inspecoes.slice(0, 12).map((i) => (
            <li key={i.id} className="border-b border-linha last:border-b-0">
              <Link href={`/rondas/inspecoes/${i.id}`} className={LINHA}>
                <span>
                  {quandoEComo(i)}
                  {i.substituida ? " (substituída)" : ""}
                </span>
                {i.autor && <span className="text-texto-suave">{i.autor}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Abrir fora de ronda: problema, foto e gravidade. */
export function DialogoDeAbrirNc({
  equipamento,
  devolverFocoA,
  aoFechar,
}: {
  equipamento: { id: string; codigo: string };
  devolverFocoA: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [titulo, setTitulo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [gravidade, setGravidade] = useState<Gravidade>("media");

  return (
    <Janela
      titulo="Abrir não-conformidade"
      botao="Abrir não-conformidade"
      equipamentoId={equipamento.id}
      fotos
      descricaoDaFoto={`Foto de ${equipamento.codigo}`}
      devolverFocoA={devolverFocoA}
      aoFechar={aoFechar}
      enviar={(fotoIds) =>
        abrirNaoConformidade({
          equipamentoId: equipamento.id,
          titulo,
          observacao,
          gravidade,
          fotoIds,
        })
      }
      aoDarCerto={() => {
        aoFechar();
        recado("Não-conformidade aberta.");
        router.refresh();
      }}
    >
      {(campos) => (
        <>
          <Campo
            rotulo="Qual é o problema?"
            name="titulo"
            maxLength={80}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            erro={campos.titulo}
          />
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
          <AreaDeTexto
            rotulo="Observação (opcional)"
            rows={3}
            maxLength={500}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
          />
        </>
      )}
    </Janela>
  );
}
