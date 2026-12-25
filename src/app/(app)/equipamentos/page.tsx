import { FileUp, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  resumoPorTipo,
} from "@/modulos/equipamentos/consulta";
import { DO_TIPO } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { EtiquetaDePrazo } from "./etiqueta-de-prazo";
import { enderecoComFiltros, filtrosDe } from "./filtros";
import { FiltrosDosCartoes } from "./lugar";
import { contagemDePrazo } from "./textos";
import { enderecoDe } from "./tipos";

export const metadata: Metadata = { title: "Equipamentos" };

type Busca = PageProps<"/equipamentos">["searchParams"];

const SITUACOES = ["vencido", "breve", "sem_data"] as const;

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  if (!pode(ator, "equipamentos.ver")) return <SemAcesso />;
  const { unidadeId, edificacaoId } = filtrosDe(await busca);
  const filtros = { unidadeId, edificacaoId };
  const [resumo, edificacoes] = await Promise.all([
    resumoPorTipo(ator, filtros),
    edificacoesParaEquipamentos(ator, "ver"),
  ]);

  return (
    <>
      <CabecalhoDaPagina
        titulo="Equipamentos"
        secundario={<BotaoLerQr noCabecalho />}
        mais={[
          ...(pode(ator, "equipamentos.editar")
            ? [
                {
                  rotulo: "Importar planilha",
                  icone: <FileUp aria-hidden="true" />,
                  href: "/equipamentos/importar",
                },
              ]
            : []),
          ...(pode(ator, "equipamentos.etiquetas")
            ? [
                {
                  rotulo: "Imprimir etiquetas",
                  icone: <Printer aria-hidden="true" />,
                  href: "/equipamentos/etiquetas",
                },
              ]
            : []),
        ]}
      />
      <div className="mt-secao grid grid-cols-1 gap-secao">
        {edificacoes.length > 1 && (
          <FiltrosDosCartoes edificacoes={edificacoes} filtros={filtros} />
        )}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-grade">
          {resumo.map((r) => {
            const emUso = r.emUso;
            const total = emUso + r.manutencao;
            const nome = DO_TIPO[r.tipo].nome;
            const alertas = SITUACOES.filter((s) => r[s] > 0);
            return (
              <li
                key={r.tipo}
                className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
              >
                <h2 className="text-subtitulo">{nome}</h2>
                <p className="text-corpo text-texto-suave">
                  {total === 0
                    ? "Nenhum cadastrado"
                    : [
                        `${emUso} em uso`,
                        r.manutencao > 0 && `${r.manutencao} em manutenção`,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                </p>
                {/* Sem prazo a acompanhar, não há o que estar em dia. */}
                {r.comPrazo > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {alertas.length === 0 ? (
                      <EtiquetaDePrazo situacao="em_dia">
                        Em dia
                      </EtiquetaDePrazo>
                    ) : (
                      alertas.map((s) => (
                        <EtiquetaDePrazo key={s} situacao={s}>
                          {contagemDePrazo(s, r[s])}
                        </EtiquetaDePrazo>
                      ))
                    )}
                  </div>
                )}
                <Link
                  href={enderecoComFiltros(enderecoDe(r.tipo), filtros)}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                    className: "mt-auto w-full",
                  })}
                >
                  {/* O nome inteiro quebrava no hífen, e o cartão já o traz no título. */}
                  Ver{" "}
                  {r.tipo === "rota"
                    ? "portas e rotas"
                    : nome.toLocaleLowerCase("pt-BR")}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

export default function Pagina({ searchParams }: PageProps<"/equipamentos">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
