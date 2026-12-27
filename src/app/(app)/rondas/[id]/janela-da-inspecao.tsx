"use client";

import Link from "next/link";
import { useState } from "react";
import type { inspecaoSalva } from "@/modulos/rondas/consulta";
import { classesDoBotao } from "@/ui/classes-botao";
import { Dialogo } from "@/ui/dialogo";
import { ImagemDaFoto } from "@/ui/foto";
import { quandoFoiFeita } from "../hora-da-inspecao";
import { useJanelaNoEndereco } from "../janela-no-endereco";
import { NA_TELA } from "./inspecionar/[equipamento]/na-tela";

// A INSPEÇÃO FEITA, EM JANELA sobre a página da ronda. Era uma página
// (`/rondas/<ronda>/inspecoes/<inspecao>`, que hoje desvia para cá); o que
// ela mostra é o mesmo. Quem lê a inspeção é a página da ronda, no servidor,
// quando o endereço traz `inspecao=<id>`.

export type Salva = NonNullable<Awaited<ReturnType<typeof inspecaoSalva>>>;

const quando = (data: Date, hora = true) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(hora ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "America/Sao_Paulo",
  }).format(data);

export function JanelaDaInspecao({
  salva,
  fechado,
}: {
  salva: Salva;
  /** O endereço da ronda sem a janela. */
  fechado: string;
}) {
  const janela = useJanelaNoEndereco();
  // A janela sai da tela na hora; o endereço acompanha logo depois.
  const [aberta, setAberta] = useState(true);
  const fechar = () => {
    setAberta(false);
    janela.fechar(fechado);
  };
  const { equipamento } = salva;
  const resultado =
    salva.naoConformes === 0
      ? "Conforme"
      : `${salva.naoConformes} não ${salva.naoConformes === 1 ? "conforme" : "conformes"}`;

  return (
    <Dialogo
      aberto={aberta}
      aoFechar={fechar}
      largura="detalhe"
      titulo={`Inspeção de ${equipamento.codigo}`}
      texto={[
        quandoFoiFeita(
          {
            recebidaEm: salva.em,
            daFila: salva.daFila,
            feitaEm: salva.feitaEm,
          },
          quando,
        ),
        salva.autor,
        `Checklist versão ${salva.checklistVersao}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      rodape={
        salva.podeRefazer && (
          <Link
            href={`/rondas/${salva.rondaId}/inspecionar/${equipamento.id}`}
            className={classesDoBotao({ variante: "secundario" })}
          >
            Inspecionar de novo
          </Link>
        )
      }
    >
      {salva.substituidaEm && (
        <p className="rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
          Substituída em {quando(salva.substituidaEm, false)}
          {salva.motivoDaSubstituicao ? `: ${salva.motivoDaSubstituicao}` : "."}
        </p>
      )}
      <p className="text-subtitulo">{resultado}</p>
      <p className="text-leitura text-apoio wrap-anywhere">
        {[
          equipamento.descricao,
          salva.aberta === "qr" ? "Aberta pelo QR Code" : "Aberta pela lista",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {salva.observacao && (
        <p className="text-leitura wrap-anywhere">{salva.observacao}</p>
      )}
      <ul className="border-t border-borda">
        {salva.itens.map((item) => {
          const { icone: Icone, rotulo } = NA_TELA[item.resposta];
          return (
            <li
              key={item.itemId}
              className="grid grid-cols-1 gap-2 border-b border-borda py-3 wrap-anywhere last:border-b-0"
            >
              <p className="text-leitura">{item.pergunta}</p>
              <p
                className={`flex items-center gap-2 text-leitura font-semibold ${
                  item.resposta === "nao_conforme"
                    ? "text-critico"
                    : item.resposta === "conforme"
                      ? "text-ok"
                      : "text-apoio"
                }`}
              >
                <Icone className="size-5 shrink-0" aria-hidden="true" />
                {rotulo}
              </p>
              {item.porque && <p className="text-leitura">{item.porque}</p>}
              {item.observacao && (
                <p className="text-leitura">{item.observacao}</p>
              )}
              {item.fotos.map((f) => (
                <figure
                  key={f.id}
                  className="grid max-w-[35rem] grid-cols-1 gap-1"
                >
                  <ImagemDaFoto
                    url={`/rondas/fotos/${f.id}`}
                    descricao={`Foto de ${equipamento.codigo}: ${item.problema.toLowerCase()}, ${quando(salva.em, false)}`}
                  />
                  {f.daGaleria && (
                    <figcaption className="text-leitura text-apoio">
                      Foto escolhida do aparelho
                    </figcaption>
                  )}
                </figure>
              ))}
            </li>
          );
        })}
      </ul>
    </Dialogo>
  );
}
