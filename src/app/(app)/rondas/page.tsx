import { CalendarClock, ClipboardCheck, ListChecks, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { listarRondas } from "@/modulos/rondas/consulta";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { AcoesNoPe, CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { FiltrosNoEndereco } from "./filtros";
import { diaEMes, EtiquetaDaRonda, mesPorExtenso, nomeDoMes } from "./textos";

export const metadata: Metadata = { title: "Rondas" };

type Busca = PageProps<"/rondas">["searchParams"];

const um = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

async function Conteudo({ busca }: { busca: Busca }) {
  const { ator } = await exigirContexto();
  if (!pode(ator, "rondas.ver")) return <SemAcesso />;
  const pedido = await busca;
  const { mes, rondas } = await listarRondas(ator, { mes: um(pedido.mes) });
  const atual = mesDe(hojeDasRondas());
  const planeja = pode(ator, "rondas.planejar");

  // Recém-planejada "por pavimento": segue para distribuir a primeira.
  const tipos = um(pedido.tipos)?.split(",") ?? [];
  const distribuirNa = rondas.find(
    (r) =>
      r.aberta &&
      r.unidadeId === um(pedido.distribuir) &&
      tipos.includes(r.tipo),
  );
  if (distribuirNa && pode(ator, "rondas.distribuir")) {
    redirect(`/rondas/${distribuirNa.id}/distribuir`);
  }

  const unidades = [...new Map(rondas.map((r) => [r.unidadeId, r.unidade]))];
  const unidadeId = unidades.some(([id]) => id === um(pedido.unidade))
    ? um(pedido.unidade)
    : undefined;
  // As com pavimento da pessoa vêm na frente.
  const aVista = rondas
    .filter((r) => !unidadeId || r.unidadeId === unidadeId)
    .sort((a, b) => Number(b.seus.length > 0) - Number(a.seus.length > 0));
  const faz = (r: (typeof rondas)[number]) =>
    r.aberta && r.possoInspecionar && r.total > r.resolvidos;
  const esperando = aVista.filter((r) => r.justificativasEsperando > 0);
  const total = esperando.reduce((n, r) => n + r.justificativasEsperando, 0);

  const meses = Array.from({ length: 12 }, (_, i) => somarAoMes(atual, -i));
  if (!meses.includes(mes)) meses.push(mes);

  return (
    <>
      <CabecalhoDaPagina
        titulo="Rondas"
        // Quem só executa tem o leitor como ação principal. Com a lista
        // vazia, o botão de planejar fica só no estado vazio.
        primario={
          planeja ? (
            aVista.length > 0 && {
              rotulo: "Planejar rondas",
              icone: <Plus aria-hidden="true" />,
              cria: true,
              href: "/rondas/planejar",
            }
          ) : (
            <BotaoLerQr noCabecalho primario className="max-md:hidden" />
          )
        }
        secundario={planeja && <BotaoLerQr noCabecalho />}
        mais={[
          ...(planeja
            ? [
                {
                  rotulo: "Programação",
                  icone: <CalendarClock aria-hidden="true" />,
                  href: "/rondas/programacao",
                },
              ]
            : []),
          {
            rotulo: "Checklists",
            icone: <ListChecks aria-hidden="true" />,
            href: "/rondas/checklists",
          },
        ]}
      />
      <p className="mt-6 text-corpo text-texto-suave">{mesPorExtenso(mes)}</p>
      {/* No celular ficam embaixo, para a ronda ser a primeira coisa. */}
      <div className="mt-secao flex flex-col gap-secao">
        <FiltrosNoEndereco
          filtros={[
            {
              nome: "mes",
              rotulo: "Mês",
              valor: mes,
              opcoes: meses.map((m) => ({
                valor: m,
                rotulo: mesPorExtenso(m),
              })),
            },
            ...(unidades.length > 1
              ? [
                  {
                    nome: "unidade",
                    rotulo: "Unidade",
                    valor: unidadeId ?? "",
                    opcoes: [
                      { valor: "", rotulo: "Todas" },
                      ...unidades.map(([id, nome]) => ({
                        valor: id,
                        rotulo: nome ?? "",
                      })),
                    ],
                  },
                ]
              : []),
          ]}
        />
        {total > 0 && (
          <div className="flex flex-col gap-3 rounded-cartao bg-atencao-suave p-cartao text-atencao md:flex-row md:items-center md:justify-between">
            <p className="text-corpo font-medium">
              {total === 1
                ? "1 justificativa espera você."
                : `${total} justificativas esperam você.`}
            </p>
            <Link
              href={`/rondas/${esperando[0].id}`}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Ver justificativas
            </Link>
          </div>
        )}
        {aVista.length === 0 ? (
          <EstadoVazio
            icone={ClipboardCheck}
            titulo={
              mes === atual
                ? "Nenhuma ronda por enquanto"
                : `Nenhuma ronda em ${mesPorExtenso(mes).toLocaleLowerCase("pt-BR")}`
            }
            texto={
              mes !== atual
                ? `Não houve ronda em ${nomeDoMes(mes)} nos lugares que você vê.`
                : planeja
                  ? "Escolha o que inspecionar e o sistema cria a lista todo mês."
                  : "Quando o chefe de brigada planejar, ela aparece aqui."
            }
          >
            {planeja && (
              <Link
                href="/rondas/planejar"
                className={classesDoBotao({ tamanho: "grande" })}
              >
                Planejar rondas
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-grade">
            {aVista.map((r) => {
              const nome = DO_TIPO[r.tipo as Tipo].nome;
              return (
                <li
                  key={r.id}
                  className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
                >
                  <div>
                    <h2 className="text-subtitulo">{nome}</h2>
                    <p className="text-corpo text-texto-suave">
                      {r.unidade} · Fazer até {diaEMes(r.fazerAte)}
                    </p>
                  </div>
                  <BarraDeProgresso
                    feito={r.resolvidos}
                    total={r.total}
                    rotulo={`Ronda de ${nome.toLocaleLowerCase("pt-BR")}`}
                  />
                  <p className="text-corpo">
                    {r.resolvidos} de {r.total} resolvidos
                  </p>
                  <div>
                    <EtiquetaDaRonda
                      situacao={r.situacao}
                      dias={r.dias}
                      faltam={r.total - r.resolvidos}
                    />
                  </div>
                  {r.seus.length > 0 && (
                    <p className="text-corpo">
                      Seus: {new Intl.ListFormat("pt-BR").format(r.seus)}
                    </p>
                  )}
                  <Link
                    href={`/rondas/${r.id}`}
                    className={classesDoBotao({
                      // O vermelho da tela é o do cabeçalho ou o da barra do pé.
                      variante: "secundario",
                      tamanho: "grande",
                      className: "mt-auto w-full",
                    })}
                  >
                    {!faz(r)
                      ? "Ver ronda"
                      : r.resolvidos > 0
                        ? "Continuar ronda"
                        : "Começar ronda"}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {!planeja && <AcoesNoPe acoes={[<BotaoLerQr key="qr" primario />]} />}
    </>
  );
}

export default function Pagina({ searchParams }: PageProps<"/rondas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
