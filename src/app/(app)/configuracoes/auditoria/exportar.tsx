"use client";

import { Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { exportarAuditoria } from "@/modulos/auditoria/acoes";
import type { FiltrosDeAuditoria } from "@/modulos/auditoria/catalogo";
import { montarCsv } from "@/modulos/auditoria/csv";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { NO_CABECALHO, SO_ICONE_NO_CELULAR } from "@/ui/classes-botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { linhasDoCsv, porExtenso } from "./textos";

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(
    new Blob([conteudo], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // Só depois de o navegador começar a ler.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Exportar({
  filtros,
  periodo,
  pessoa,
  area,
}: {
  filtros: FiltrosDeAuditoria;
  periodo: { de: string | null; ate: string };
  pessoa?: string;
  area?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<{ texto: string; vez: number }>();
  const [gerando, iniciar] = useTransition();
  const recado = useRecado();
  // Dois toques seguidos chegam antes de o botão desabilitar: sem este freio
  // o arquivo sairia duas vezes, e a auditoria registraria duas exportações.
  const noAr = useRef(false);

  const gerar = () => {
    if (noAr.current) return;
    noAr.current = true;
    setErro(undefined);
    const recusar = (texto: string) =>
      setErro((antes) => ({ texto, vez: (antes?.vez ?? 0) + 1 }));
    iniciar(async () => {
      try {
        const r = await exportarAuditoria(filtros);
        if (!r.registros) {
          recusar(
            r.erro ??
              Object.values(r.campos ?? {})[0] ??
              "Não foi possível gerar o arquivo. Tente de novo.",
          );
          return;
        }
        baixar(
          `auditoria-${r.inicio}-a-${r.fim}.csv`,
          montarCsv(linhasDoCsv(r.registros)),
        );
        setAberto(false);
        recado("Arquivo baixado.");
      } catch (e) {
        unstable_rethrow(e);
        recusar("Não foi possível gerar o arquivo. Tente de novo.");
      } finally {
        noAr.current = false;
      }
    });
  };

  const quando = `${periodo.de ? porExtenso(periodo.de) : "do começo"} a ${porExtenso(periodo.ate)}`;
  const resumo = [
    quando,
    pessoa ?? "todas as pessoas",
    area ?? "todas as áreas",
    filtros.acao,
  ].filter(Boolean);

  return (
    <>
      <Botao
        variante="secundario"
        aria-label="Exportar"
        className={`${NO_CABECALHO} ${SO_ICONE_NO_CELULAR}`}
        onClick={() => {
          setErro(undefined);
          setAberto(true);
        }}
      >
        <Download className="size-5 shrink-0" aria-hidden="true" />
        <span className="max-md:sr-only">Exportar</span>
      </Botao>
      <Dialogo
        travaNoEnvio
        avisoDeDemora="Ainda estamos preparando o arquivo. Se fechar, ele não chega: peça de novo."
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        // O primeiro controle é "Baixar arquivo CSV", que baixa e registra
        // sem perguntar: um Enter a mais ao abrir não pode cair nele.
        focoNaMoldura
        titulo="Exportar a auditoria"
      >
        <div className="grid gap-3 text-corpo wrap-anywhere">
          <p>
            Vai para o arquivo o que os filtros mostram agora
            {filtros.busca ? " e a busca que você fez" : ""}:{" "}
            <strong>{resumo.join(", ")}.</strong>
          </p>
          <p>
            O arquivo tem nomes de pessoas e mostra o que a empresa mudou.
            Guarde em um lugar seguro.
          </p>
          <p>Fica registrado que você exportou.</p>
        </div>
        <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
        <BotoesDoDialogo>
          <Botao tamanho="grande" carregando={gerando} onClick={gerar}>
            Baixar arquivo CSV
          </Botao>
          <BotaoQueFecha
            variante="secundario"
            tamanho="grande"
            disabled={gerando}
            onClick={() => setAberto(false)}
          >
            Cancelar
          </BotaoQueFecha>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
