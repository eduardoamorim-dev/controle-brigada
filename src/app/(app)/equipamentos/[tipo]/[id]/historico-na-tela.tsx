"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { maisHistorico } from "@/modulos/equipamentos/acoes";
import type { Evento } from "@/modulos/equipamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { enderecoDoEvento, frasesDoEvento } from "../../historico";

const DIA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
});

export function Historico({
  id,
  primeiros,
  temMais,
}: {
  id: string;
  primeiros: Evento[];
  temMais: boolean;
}) {
  // As páginas de trás valem para a primeira que veio junto. Mudou a primeira,
  // recomeça.
  const marca = primeiros[0]?.id;
  const [resto, setResto] = useState<{
    marca?: string;
    eventos: Evento[];
    paginas: number;
    temMais: boolean;
  }>({ eventos: [], paginas: 0, temMais: false });
  const [falha, setFalha] = useState<string>();
  const [buscando, iniciar] = useTransition();
  const vale = resto.marca === marca && resto.paginas > 0;
  const eventos = vale ? [...primeiros, ...resto.eventos] : primeiros;
  const haMais = vale ? resto.temMais : temMais;
  // Na última página o botão some: o foco vai ao primeiro que chegou.
  const lista = useRef<HTMLOListElement>(null);
  const focarEm = useRef<number>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda quando a lista cresce
  useEffect(() => {
    if (focarEm.current === undefined) return;
    const primeiro = lista.current?.children[focarEm.current];
    if (!(primeiro instanceof HTMLElement)) return;
    focarEm.current = undefined;
    primeiro.focus();
  }, [eventos.length]);

  function buscar() {
    const antes = eventos.length;
    setFalha(undefined);
    iniciar(async () => {
      try {
        const pagina = vale ? resto.paginas + 1 : 1;
        const r = await maisHistorico(id, pagina);
        if (!r) return;
        focarEm.current = antes;
        setResto({
          marca,
          eventos: [...(vale ? resto.eventos : []), ...r.eventos],
          paginas: pagina,
          temMais: r.temMais,
        });
      } catch (erro) {
        // O desvio do servidor (entrar, empresa suspensa) não é falta de rede.
        unstable_rethrow(erro);
        setFalha(
          "Não deu para falar com o sistema. Confira a internet e tente de novo.",
        );
      }
    });
  }

  return (
    <section aria-label="Histórico" className="min-w-0">
      <h2 className="text-secao">Histórico</h2>
      <ol
        ref={lista}
        className="mt-4 rounded-cartao border border-linha bg-painel shadow-cartao"
      >
        {eventos.map((e) => (
          <li
            key={e.id}
            tabIndex={-1}
            className="border-b border-linha p-cartao text-corpo wrap-anywhere last:border-b-0"
          >
            {frasesDoEvento(e.acao, e.dados).map((frase) => (
              <p key={frase}>{frase}</p>
            ))}
            <p className="text-texto-suave">
              Registrado{e.por ? ` por ${e.por}` : ""} em{" "}
              {DIA.format(new Date(e.em))}.
            </p>
            {enderecoDoEvento(e.acao, e.dados) && (
              <Link
                href={enderecoDoEvento(e.acao, e.dados) ?? ""}
                className="inline-flex min-h-campo items-center font-medium link-sublinhado"
              >
                Ver o registro
              </Link>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-3 grid justify-items-start gap-3">
        <AvisoDeErro mensagem={falha} />
        {haMais && (
          <Botao variante="secundario" carregando={buscando} onClick={buscar}>
            Mostrar mais
          </Botao>
        )}
      </div>
    </section>
  );
}
