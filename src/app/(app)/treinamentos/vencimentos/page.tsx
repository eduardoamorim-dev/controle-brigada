import { CircleAlert, CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type Certificado,
  opcoesDoTreinamento,
  oQueVence,
  situacaoDasPessoas,
} from "@/modulos/treinamentos/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Etiqueta } from "@/ui/etiqueta";
import { dataPorExtenso } from "../../equipamentos/textos";
import Carregando from "../../loading";
import { FiltrosNoEndereco } from "../../rondas/filtros";
import { lerLugar, opcoesDeLugar } from "../lugares";

export const metadata: Metadata = { title: "Vencimentos de treinamento" };

type Busca = PageProps<"/treinamentos/vencimentos">["searchParams"];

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

function DoCertificado({ c }: { c: Certificado }) {
  const nome = `${c.tipo}, feito em ${dataPorExtenso(c.data)}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {c.treinamentoId ? (
        <Link
          href={`/treinamentos/${c.treinamentoId}`}
          className="link-sublinhado"
        >
          {nome}
        </Link>
      ) : (
        <span>{nome}</span>
      )}
      <Validade c={c} />
    </div>
  );
}

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  const { lugar } = await busca;
  const escolhido = typeof lugar === "string" ? lugar : "";
  const [vence, pessoas, opcoes] = await Promise.all([
    oQueVence(ator, lerLugar(escolhido)),
    situacaoDasPessoas(ator),
    opcoesDoTreinamento(ator),
  ]);
  const lugares = opcoes ? opcoesDeLugar(opcoes) : [];
  const soEu = pessoas.every((p) => p.euMesmo);

  return (
    <>
      <CabecalhoDaPagina
        titulo="Vencimentos"
        caminho={[{ href: "/treinamentos", rotulo: "Treinamentos" }]}
      />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        <section className="grid grid-cols-1 gap-3">
          <h2 className="text-subtitulo">Vencido ou vencendo em 30 dias</h2>
          {lugares.length > 0 && (
            <FiltrosNoEndereco
              filtros={[
                {
                  nome: "lugar",
                  rotulo: "Lugar",
                  valor: escolhido,
                  opcoes: [{ valor: "", rotulo: "Todos" }, ...lugares],
                },
              ]}
            />
          )}
          {vence.length === 0 ? (
            <p className="text-texto-suave">Nada vencendo.</p>
          ) : (
            <ul className="-mx-pagina border-t border-linha">
              {vence.map((c) => (
                <li
                  key={`${c.membroId}-${c.tipoId}`}
                  className="border-b border-linha px-pagina py-3 wrap-anywhere"
                >
                  <p className="font-medium">{c.nome}</p>
                  <DoCertificado c={c} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="grid grid-cols-1 gap-3">
          <h2 className="text-subtitulo">
            {soEu ? "Os seus certificados" : "Situação das pessoas"}
          </h2>
          {!soEu && lugares.length > 0 && (
            <p className="text-texto-suave">
              O filtro de lugar não vale para esta lista.
            </p>
          )}
          <ul className="-mx-pagina border-t border-linha">
            {pessoas.map((p) => (
              <li
                key={p.membroId}
                className="grid grid-cols-1 gap-2 border-b border-linha px-pagina py-3 wrap-anywhere"
              >
                <p className="font-medium">
                  {p.nome}
                  {p.suspensa ? " (suspensa)" : ""}
                </p>
                {p.certificados.length === 0 ? (
                  <p className="text-texto-suave">Sem certificado.</p>
                ) : (
                  p.certificados.map((c) => (
                    <DoCertificado key={c.tipoId} c={c} />
                  ))
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function Pagina({
  searchParams,
}: PageProps<"/treinamentos/vencimentos">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
