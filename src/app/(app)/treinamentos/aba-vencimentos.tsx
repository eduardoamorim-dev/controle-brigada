import { CircleAlert, CircleCheck, Clock } from "lucide-react";
import Link from "next/link";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type Certificado,
  lugaresDoTreinamento,
  oQueVence,
  situacaoDasPessoas,
} from "@/modulos/treinamentos/consulta";
import { Bloco, TABELA, TD, TH, TR } from "@/ui/bloco";
import { cn } from "@/ui/cn";
import { Etiqueta } from "@/ui/etiqueta";
import { dataPorExtenso } from "../equipamentos/textos";
import { FiltrosNoEndereco } from "../rondas/filtros";
import { lerLugar, opcoesDeLugar } from "./lugares";

const DA_VALIDADE = {
  vencido: { tom: "critica", icone: CircleAlert, texto: "Venceu" },
  breve: { tom: "atencao", icone: Clock, texto: "Vence" },
  em_dia: { tom: "ok", icone: CircleCheck, texto: "Vale até" },
} as const;

function Validade({ c }: { c: Certificado }) {
  const { tom, icone, texto } = DA_VALIDADE[c.situacao];
  return (
    <Etiqueta tom={tom} icone={icone}>
      {c.venceEm ? `${texto} ${dataPorExtenso(c.venceEm)}` : "Sem validade"}
    </Etiqueta>
  );
}

function NomeDoCertificado({ c }: { c: Certificado }) {
  const nome = `${c.tipo}, feito em ${dataPorExtenso(c.data)}`;
  return c.treinamentoId ? (
    <Link
      href={`/treinamentos/${c.treinamentoId}`}
      className="link-sublinhado wrap-anywhere"
    >
      {nome}
    </Link>
  ) : (
    <span className="wrap-anywhere">{nome}</span>
  );
}

function Certificados({ lista }: { lista: Certificado[] }) {
  if (lista.length === 0) {
    return <p className="text-apoio">Sem certificado.</p>;
  }
  return (
    <div className="grid justify-items-start gap-1">
      {lista.map((c) => (
        <div key={c.tipoId} className="flex flex-wrap items-center gap-2">
          <NomeDoCertificado c={c} />
          <Validade c={c} />
        </div>
      ))}
    </div>
  );
}

// As duas tabelas viram lista quando o bloco é estreito: a pessoa em cima e os
// certificados embaixo, um por linha.
const LINHAS = "@2xl/bloco:hidden";
const EM_TABELA = "hidden @2xl/bloco:table";
const ITEM = "grid gap-1 border-b border-borda px-4 py-3 last:border-b-0";
/** A célula da tabela não quebra linha (`TD`): quem quebra é o conteúdo. */
const QUEBRA = "block whitespace-normal wrap-anywhere";

export async function AbaDeVencimentos({
  lugar,
}: {
  /** "u:<id>", "e:<id>" ou nada. */
  lugar: string;
}) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  const [vence, pessoas, meus] = await Promise.all([
    oQueVence(ator, lerLugar(lugar)),
    situacaoDasPessoas(ator),
    lugaresDoTreinamento(ator),
  ]);
  const lugares = meus ? opcoesDeLugar(meus) : [];
  const soEu = pessoas.every((p) => p.euMesmo);
  const nomeDe = (p: { nome: string; suspensa: boolean }) =>
    `${p.nome}${p.suspensa ? " (suspensa)" : ""}`;

  return (
    <>
      {lugares.length > 0 && (
        <FiltrosNoEndereco
          filtros={[
            {
              nome: "lugar",
              rotulo: "Lugar",
              valor: lugar,
              opcoes: [{ valor: "", rotulo: "Todos" }, ...lugares],
            },
          ]}
        />
      )}
      <Bloco titulo="Vencido ou vencendo em 30 dias">
        {vence.length === 0 ? (
          <p className="p-4 text-apoio">Nada vencendo.</p>
        ) : (
          <>
            <ul className={LINHAS}>
              {vence.map((c) => (
                <li key={`${c.membroId}-${c.tipoId}`} className={ITEM}>
                  <p className="font-medium wrap-anywhere">{c.nome}</p>
                  <NomeDoCertificado c={c} />
                  <div>
                    <Validade c={c} />
                  </div>
                </li>
              ))}
            </ul>
            <table className={cn(TABELA, EM_TABELA)}>
              <caption className="sr-only">
                Vencido ou vencendo em 30 dias
              </caption>
              <thead>
                <tr>
                  <th className={cn(TH, "w-1/3")}>Pessoa</th>
                  <th className={TH}>Treinamento</th>
                  <th className={cn(TH, "w-52")}>Vencimento</th>
                </tr>
              </thead>
              <tbody>
                {vence.map((c) => (
                  <tr key={`${c.membroId}-${c.tipoId}`} className={TR}>
                    <td className={cn(TD, "py-2")}>
                      <span className={cn(QUEBRA, "font-medium")}>
                        {c.nome}
                      </span>
                    </td>
                    <td className={cn(TD, "py-2")}>
                      <span className={QUEBRA}>
                        <NomeDoCertificado c={c} />
                      </span>
                    </td>
                    <td className={TD}>
                      <Validade c={c} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Bloco>
      {!soEu && lugares.length > 0 && (
        <p className="text-apoio">
          O filtro de lugar não vale para esta lista.
        </p>
      )}
      <Bloco titulo={soEu ? "Os seus certificados" : "Situação das pessoas"}>
        <ul className={LINHAS}>
          {pessoas.map((p) => (
            <li key={p.membroId} className={ITEM}>
              <p className="font-medium wrap-anywhere">{nomeDe(p)}</p>
              <Certificados lista={p.certificados} />
            </li>
          ))}
        </ul>
        <table className={cn(TABELA, EM_TABELA)}>
          <caption className="sr-only">
            {soEu ? "Os seus certificados" : "Situação das pessoas"}
          </caption>
          <thead>
            <tr>
              <th className={cn(TH, "w-1/3")}>Pessoa</th>
              <th className={TH}>Certificados</th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.membroId} className={TR}>
                <td className={cn(TD, "py-2 align-top")}>
                  <span className={cn(QUEBRA, "font-medium")}>{nomeDe(p)}</span>
                </td>
                <td className={cn(TD, "py-2")}>
                  <div className={QUEBRA}>
                    <Certificados lista={p.certificados} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Bloco>
    </>
  );
}
