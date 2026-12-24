"use client";

import { useState } from "react";
import type { EstadoDaEstrutura } from "@/modulos/estrutura/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { useRecado } from "@/ui/recado";
import { useEnvio, useRecusa } from "../../use-envio";
import { type AcaoDaEstrutura, dadosDe } from "./dialogos";

export type Arquivado = {
  id: string;
  nome: string;
  /** Onde ficava. */
  onde: string;
  dentro: string;
  acao: AcaoDaEstrutura;
};

function Linha({
  item,
  aoRecusar,
}: {
  item: Arquivado;
  aoRecusar: (erro?: string) => void;
}) {
  const recado = useRecado();
  const envio = useEnvio<EstadoDaEstrutura>(item.acao, (r) => {
    if (r.aviso) recado(r.aviso);
  });
  // A recusa aparece acima da lista.
  const enviando = envio.enviando;
  const antesDeEnviar = useRecusa(envio, aoRecusar);
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-linha p-cartao last:border-b-0">
      <div className="min-w-[min(12rem,100%)] flex-1 wrap-anywhere">
        <p className="text-corpo font-semibold">{item.nome}</p>
        <p className="text-corpo text-texto-suave">
          {[item.onde, item.dentro].filter(Boolean).join(" · ")}
        </p>
      </div>
      <Botao
        variante="secundario"
        carregando={enviando}
        aria-label={`Reativar ${item.nome}`}
        onClick={(e) => {
          antesDeEnviar(e.currentTarget);
          envio.enviar(dadosDe({ id: item.id }));
        }}
      >
        Reativar
      </Botao>
    </li>
  );
}

export function Arquivados({
  itens,
  abertos = false,
}: {
  itens: Arquivado[];
  abertos?: boolean;
}) {
  const [ver, setVer] = useState(abertos);
  const [recusa, setRecusa] = useState<string>();
  if (itens.length === 0) return null;
  return (
    <div className="mt-secao grid grid-cols-1 gap-4">
      <Botao
        variante="secundario"
        aria-expanded={ver}
        className="justify-self-start"
        onClick={() => setVer(!ver)}
      >
        {ver ? "Esconder arquivados" : `Ver arquivados (${itens.length})`}
      </Botao>
      {ver && (
        <>
          <AvisoDeErro mensagem={recusa} />
          <ul className="rounded-cartao border border-linha bg-painel shadow-cartao">
            {itens.map((item) => (
              <Linha key={item.id} item={item} aoRecusar={setRecusa} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
