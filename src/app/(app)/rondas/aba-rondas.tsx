import { ClipboardCheck, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { listarRondas } from "@/modulos/rondas/consulta";
import {
  type AbaDeRondas,
  type EstadoDeRondas,
  enderecoDaRonda,
  enderecoDeRondas,
} from "@/modulos/rondas/endereco";
import { hojeDasRondas, mesDe, somarAoMes } from "@/modulos/rondas/regras";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { BotaoLerQr } from "../../_ler-qr/botao-ler-qr";
import Carregando from "../loading";
import { SemAcesso } from "../sem-acesso";
import { JanelaDePlanejar } from "./_planejar/janela";
import { ondePlanejo } from "./_planejar/lugares";
import { FaixaDeAbas } from "./faixa-de-abas";
import { FiltrosNoEndereco } from "./filtros";
import { tituloDeRondas } from "./nomes-das-abas";
import { SeguirPara } from "./seguir-para";
import { type LinhaDeRonda, TabelaDeRondas } from "./tabela-de-rondas";
import { diaEMes, EtiquetaDaRonda, mesPorExtenso, nomeDoMes } from "./textos";

// A ABA RONDAS: as rondas do mês, uma por família e unidade. No computador é
// uma tabela (`tabela-de-rondas.tsx`); no celular, os cartões de sempre.
// "Planejar rondas" abre em janela, pelo endereço (`planejar=1`).

export async function AbaRondas({
  estado,
  abas,
}: {
  estado: EstadoDeRondas;
  abas: AbaDeRondas[];
}) {
  // A sessão antes de qualquer leitura (regra do CLAUDE.md): a página já a
  // obteve, e pedir de novo não custa outra ida ao banco.
  const { ator } = await exigirContexto();
  if (!pode(ator, "rondas.ver")) return <SemAcesso />;
  const { mes, rondas } = await listarRondas(ator, {
    mes: estado.mes ?? undefined,
  });
  const atual = mesDe(hojeDasRondas());
  const planeja = ondePlanejo(ator, await estruturaDaEmpresa(ator)).length > 0;

  // Recém-planejada "por pavimento": segue para distribuir a primeira.
  const passagem = estado.distribuir;
  const distribuirNa =
    passagem &&
    rondas.find(
      (r) =>
        r.aberta &&
        r.unidadeId === passagem.unidadeId &&
        passagem.tipos.includes(r.tipo as Tipo),
    );
  if (distribuirNa && pode(ator, "rondas.distribuir")) {
    // No navegador, e não por redirecionamento do servidor: ver `SeguirPara`.
    // Enquanto a ronda não chega, a mesma espera de qualquer tela.
    return (
      <>
        <SeguirPara
          endereco={enderecoDaRonda(distribuirNa.id, { distribuir: true })}
        />
        <Carregando />
      </>
    );
  }

  const unidades = [...new Map(rondas.map((r) => [r.unidadeId, r.unidade]))];
  const unidadeId = unidades.some(([id]) => id === estado.unidadeId)
    ? (estado.unidadeId ?? undefined)
    : undefined;
  // As com pavimento da pessoa vêm na frente.
  const aVista = rondas
    .filter((r) => !unidadeId || r.unidadeId === unidadeId)
    .sort((a, b) => Number(b.seus.length > 0) - Number(a.seus.length > 0));
  const faz = (r: (typeof rondas)[number]) =>
    r.aberta && r.possoInspecionar && r.total > r.resolvidos;
  const esperando = aVista.filter((r) => r.justificativasEsperando > 0);
  const total = esperando.reduce((n, r) => n + r.justificativasEsperando, 0);

  // O endereço desta aba com a janela de planejar por cima.
  const planejar = enderecoDeRondas({ ...estado, planejar: true });
  const linhas: LinhaDeRonda[] = aVista.map((r) => ({
    id: r.id,
    href: enderecoDaRonda(r.id),
    nome: DO_TIPO[r.tipo as Tipo].nome,
    unidade: r.unidade ?? "",
    fazerAte: diaEMes(r.fazerAte),
    resolvidos: r.resolvidos,
    total: r.total,
    situacao: r.situacao,
    dias: r.dias,
    seus: new Intl.ListFormat("pt-BR").format(r.seus),
    verbo: !faz(r)
      ? "Ver ronda"
      : r.resolvidos > 0
        ? "Continuar ronda"
        : "Começar ronda",
  }));

  const meses = Array.from({ length: 12 }, (_, i) => somarAoMes(atual, -i));
  if (!meses.includes(mes)) meses.push(mes);

  return (
    <>
      <CabecalhoDaPagina
        titulo={tituloDeRondas(abas)}
        // Quem só executa tem o leitor como ação principal. Com a lista
        // vazia, o botão de planejar fica só no estado vazio.
        primario={
          planeja ? (
            aVista.length > 0 && {
              rotulo: "Planejar rondas",
              icone: <Plus aria-hidden="true" />,
              cria: true,
              href: planejar,
            }
          ) : (
            <BotaoLerQr noCabecalho primario />
          )
        }
        secundario={planeja && <BotaoLerQr noCabecalho />}
      />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="rondas" />
        {/* No computador o filtro Mês já diz o mês, ao lado da tabela. */}
        <p className="text-apoio md:hidden">{mesPorExtenso(mes)}</p>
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
          <div className="flex flex-col gap-3 rounded-cartao bg-atencao-suave p-4 text-atencao md:flex-row md:items-center md:justify-between">
            <p className="font-medium">
              {total === 1
                ? "1 justificativa espera você."
                : `${total} justificativas esperam você.`}
            </p>
            <Link
              href={`/rondas/${esperando[0].id}`}
              className={classesDoBotao({ variante: "secundario" })}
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
                href={planejar}
                scroll={false}
                className={classesDoBotao({})}
              >
                Planejar rondas
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <>
            <div className="max-md:hidden">
              <TabelaDeRondas linhas={linhas} />
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4 md:hidden">
              {aVista.map((r) => {
                const nome = DO_TIPO[r.tipo as Tipo].nome;
                return (
                  <li
                    key={r.id}
                    className="flex min-w-0 flex-col gap-3 rounded-cartao border border-borda bg-tela p-4 wrap-anywhere"
                  >
                    <div>
                      <h2 className="text-base font-semibold">{nome}</h2>
                      <p className="text-apoio">
                        {r.unidade} · Fazer até {diaEMes(r.fazerAte)}
                      </p>
                    </div>
                    <BarraDeProgresso
                      feito={r.resolvidos}
                      total={r.total}
                      rotulo={`Ronda de ${nome.toLocaleLowerCase("pt-BR")}`}
                    />
                    <p>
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
                      <p>Seus: {new Intl.ListFormat("pt-BR").format(r.seus)}</p>
                    )}
                    <Link
                      href={`/rondas/${r.id}`}
                      className={classesDoBotao({
                        // O vermelho da tela é o do cabeçalho ou o da barra do pé.
                        variante: "secundario",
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
          </>
        )}
      </div>
      {/* A janela lê o banco por conta própria: a lista não espera por ela. */}
      <Suspense fallback={null}>
        <JanelaDePlanejar estado={estado} />
      </Suspense>
    </>
  );
}
