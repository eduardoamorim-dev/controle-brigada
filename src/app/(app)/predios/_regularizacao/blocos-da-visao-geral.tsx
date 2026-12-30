import Link from "next/link";
import { enderecoDaFicha } from "@/modulos/predios/endereco";
import type {
  DocumentoQueVence,
  ProcessoNaLista,
} from "@/modulos/regularizacao/consulta";
import {
  nomeDoDocumento,
  SITUACOES_ABERTAS,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import { Bloco, TABELA, TD, TH, TR } from "@/ui/bloco";
import { cn } from "@/ui/cn";
import { EtiquetaDePrazo } from "../../equipamentos/etiqueta-de-prazo";
import { DUAS_LINHAS, dataCurta, TRACO } from "../situacao";
import { SituacaoDoProcessoNaTela } from "./janelas-do-processo";

// Os dois blocos da Visão geral da ficha, só para quem vê a regularização. A
// linha leva à aba correspondente, já com a janela aberta.

const VER_TODOS =
  "link-sublinhado inline-flex min-h-comando shrink-0 items-center text-leitura";
const LINK = "inline-flex min-h-comando max-w-full items-center font-medium";
// Quem manda é a largura do bloco, não a da janela: ao lado de outro, no
// computador, ele também pode ser estreito. Estreito, cada item ocupa duas
// linhas e nada é cortado.
const LINHAS = "@lg/bloco:hidden";
const EM_TABELA = "hidden @lg/bloco:table";
const LINHA =
  "grid min-h-16 content-center justify-items-start gap-1 px-4 py-2 hover:bg-recuado";

export function OQueVence({
  edificacaoId,
  documentos,
}: {
  edificacaoId: string;
  documentos: DocumentoQueVence[];
}) {
  return (
    <Bloco
      titulo="O que vence"
      acao={
        <Link
          href={enderecoDaFicha(edificacaoId, { aba: "documentos" })}
          className={VER_TODOS}
        >
          Ver todos
        </Link>
      }
    >
      {documentos.length === 0 ? (
        <p className="p-4 text-apoio">Nenhum documento vencido ou a vencer.</p>
      ) : (
        <div className="@container/bloco">
          <ul aria-label="Documentos vencidos ou a vencer" className={LINHAS}>
            {documentos.map((d) => (
              <li key={d.id} className="border-b border-borda last:border-b-0">
                <Link
                  href={enderecoDaFicha(edificacaoId, {
                    aba: "documentos",
                    documento: d.id,
                  })}
                  className={LINHA}
                >
                  <span className="font-medium wrap-anywhere">
                    {nomeDoDocumento(d)}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-leitura text-apoio">
                    <PrazoDoDocumento d={d} />
                    <span>Vence em {dataCurta(d.venceEm)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <table className={cn(TABELA, EM_TABELA)}>
            <caption className="sr-only">
              Documentos vencidos ou a vencer
            </caption>
            <thead>
              <tr>
                <th className={TH}>Documento</th>
                <th className={cn(TH, "w-28")}>Vence em</th>
                <th className={cn(TH, "w-48")}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {documentos.map((d) => (
                <tr key={d.id} className={TR}>
                  <td className={TD}>
                    <Link
                      href={enderecoDaFicha(edificacaoId, {
                        aba: "documentos",
                        documento: d.id,
                      })}
                      className={LINK}
                      title={nomeDoDocumento(d)}
                    >
                      <span className={DUAS_LINHAS}>{nomeDoDocumento(d)}</span>
                    </Link>
                  </td>
                  <td className={cn(TD, "tabular-nums")}>
                    {dataCurta(d.venceEm)}
                  </td>
                  <td className={TD}>
                    <PrazoDoDocumento d={d} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Bloco>
  );
}

function PrazoDoDocumento({ d }: { d: DocumentoQueVence }) {
  return (
    <EtiquetaDePrazo situacao={d.vencido ? "vencido" : "breve"}>
      {d.vencido ? "Vencido" : "Vence em breve"}
    </EtiquetaDePrazo>
  );
}

export function ProcessosEmAndamento({
  edificacaoId,
  processos,
}: {
  edificacaoId: string;
  /** Os do prédio; aqui ficam só os abertos. */
  processos: ProcessoNaLista[];
}) {
  const abertos = processos.filter(
    (p) => !p.arquivado && SITUACOES_ABERTAS.includes(p.situacao),
  );
  return (
    <Bloco
      titulo="Processos em andamento"
      acao={
        <Link
          href={enderecoDaFicha(edificacaoId, { aba: "processos" })}
          className={VER_TODOS}
        >
          Ver todos
        </Link>
      }
    >
      {abertos.length === 0 ? (
        <p className="p-4 text-apoio">Nenhum processo em andamento.</p>
      ) : (
        <div className="@container/bloco">
          <ul aria-label="Processos em andamento" className={LINHAS}>
            {abertos.map((p) => (
              <li key={p.id} className="border-b border-borda last:border-b-0">
                <Link
                  href={enderecoDaFicha(edificacaoId, {
                    aba: "processos",
                    processo: p.id,
                  })}
                  className={LINHA}
                >
                  <span className="font-medium">
                    {TIPOS_DE_PROCESSO[p.tipo]}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-leitura text-apoio">
                    <SituacaoDoProcessoNaTela p={p} />
                    {p.protocolo && (
                      <span className="wrap-anywhere">
                        Protocolo {p.protocolo}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <table className={cn(TABELA, EM_TABELA)}>
            <caption className="sr-only">Processos em andamento</caption>
            <thead>
              <tr>
                <th className={TH}>Tipo</th>
                <th className={cn(TH, "w-48")}>Situação</th>
                <th className={cn(TH, "w-56")}>Protocolo</th>
              </tr>
            </thead>
            <tbody>
              {abertos.map((p) => (
                <tr key={p.id} className={TR}>
                  <td className={cn(TD, "truncate")}>
                    <Link
                      href={enderecoDaFicha(edificacaoId, {
                        aba: "processos",
                        processo: p.id,
                      })}
                      className={LINK}
                    >
                      {TIPOS_DE_PROCESSO[p.tipo]}
                    </Link>
                  </td>
                  <td className={TD}>
                    <SituacaoDoProcessoNaTela p={p} />
                  </td>
                  <td className={TD}>
                    <span
                      className={DUAS_LINHAS}
                      title={p.protocolo ?? undefined}
                    >
                      {p.protocolo ?? TRACO}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Bloco>
  );
}
