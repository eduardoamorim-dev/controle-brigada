"use client";

// Os filtros ficam no endereço; o texto da busca, não (painel-e-alertas.md, 5).
// Sem busca, a lista é a que veio do servidor; com busca, a que a ação devolve.

import { CircleCheck, SearchX, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { type ReactNode, useId, useRef, useState, useTransition } from "react";
import { buscarAlertas } from "@/modulos/alertas/acoes";
import type {
  FiltrosDeAlertas,
  listarAlertas,
} from "@/modulos/alertas/consulta";
import type { Grupo } from "@/modulos/alertas/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { type Filtro, FiltrosNoEndereco } from "../../rondas/filtros";
import { Linha } from "./linha";

type Dados = Awaited<ReturnType<typeof listarAlertas>>;

const GRUPO: Record<Grupo, string> = {
  passou: "Já passou do prazo",
  grave: "Gravidade alta",
  resposta: "Esperam a sua resposta",
  proximos: "Nos próximos 30 dias",
  sem_data: "Sem data",
};

export function ListaDeAlertas({
  inicial,
  pedido,
  filtros,
  ativos,
  filtrando,
  hoje,
  anterior,
  proxima,
  vazio,
  porPagina,
  limpar,
}: {
  inicial: Dados;
  pedido: FiltrosDeAlertas;
  filtros: Filtro[];
  ativos: number;
  filtrando: boolean;
  hoje: string;
  anterior: string | null;
  proxima: string | null;
  /** O estado de quando não há alerta nenhum, sem filtro. */
  vazio?: ReactNode;
  porPagina: number;
  /** O endereço da lista sem filtro nenhum. */
  limpar: string;
}) {
  const [achados, setAchados] = useState<{ texto: string; dados: Dados }>();
  const [erro, setErro] = useState<{ texto: string; vez: number }>();
  const [buscando, iniciar] = useTransition();
  const [aberto, setAberto] = useState(false);
  const painel = useId();
  const formulario = useRef<HTMLFormElement>(null);
  const dados = achados?.dados ?? inicial;

  const buscar = (texto: string, pagina = 0) => {
    setErro(undefined);
    if (!texto) {
      setAchados(undefined);
      return;
    }
    iniciar(async () => {
      try {
        const pedir = (n: number) =>
          buscarAlertas({ ...pedido, busca: texto, pagina: n });
        let n = pagina;
        let dados = await pedir(n);
        // A página deixou de existir (resolveram o que havia nela).
        if (dados.total > 0 && dados.itens.length === 0) {
          n = Math.ceil(dados.total / porPagina) - 1;
          dados = await pedir(n);
        }
        setAchados({ texto, dados });
        setPaginaDaBusca(n);
      } catch (e) {
        unstable_rethrow(e);
        setErro((antes) => ({
          texto: "Não foi possível buscar. Confira a internet e tente de novo.",
          vez: (antes?.vez ?? 0) + 1,
        }));
      }
    });
  };
  const [paginaDaBusca, setPaginaDaBusca] = useState(0);

  const grupos = Map.groupBy(dados.itens, (a) => a.grupo);

  return (
    <div className="flex flex-col gap-secao">
      <div className="grid grid-cols-1 gap-3">
        <search>
          <form
            ref={formulario}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const texto = String(new FormData(e.currentTarget).get("busca"));
              buscar(texto.trim());
            }}
          >
            <div className="min-w-0 flex-1">
              <Campo
                rotulo="Código, problema, lugar, pessoa ou curso"
                name="busca"
                type="search"
                enterKeyHint="search"
                maxLength={80}
              />
            </div>
            <Botao
              type="submit"
              variante="secundario"
              tamanho="campo"
              carregando={buscando}
            >
              Buscar
            </Botao>
          </form>
        </search>
        <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
        <div className="md:hidden">
          <Botao
            variante="secundario"
            tamanho="grande"
            aria-expanded={aberto}
            aria-controls={painel}
            onClick={() => setAberto((a) => !a)}
            className="w-full"
          >
            <SlidersHorizontal className="size-5 shrink-0" aria-hidden="true" />
            Filtrar{ativos > 0 ? ` (${ativos})` : ""}
          </Botao>
        </div>
        <div id={painel} className={aberto ? "" : "max-md:hidden"}>
          {/* A linha inteira: os filtros dividem a largura por igual e, quando
              quebram, a última linha também vai até a borda (por isso em
              fila flexível, e não na grade da peça, que deixaria um buraco). */}
          <FiltrosNoEndereco
            filtros={filtros}
            largura="flex! flex-wrap *:min-w-48 *:flex-1"
          />
        </div>
      </div>

      {/* Com busca, o número do alto não é o do que está embaixo. */}
      <output className={achados ? "text-corpo" : "sr-only"}>
        {achados
          ? `${dados.total} ${dados.total === 1 ? "alerta achado" : "alertas achados"}`
          : ""}
      </output>

      {dados.itens.length === 0 ? (
        filtrando || achados ? (
          <EstadoVazio
            icone={SearchX}
            titulo="Nenhum alerta com estes filtros"
            texto="Mude a busca ou tire os filtros."
          >
            <Link
              href={limpar}
              onNavigate={() => {
                setAchados(undefined);
                formulario.current?.reset();
              }}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Limpar filtros
            </Link>
          </EstadoVazio>
        ) : (
          (vazio ?? (
            <EstadoVazio
              icone={CircleCheck}
              titulo="Nada vencido nem atrasado"
              texto="Nos lugares que você vê, até agora."
            />
          ))
        )
      ) : (
        [...grupos].map(([grupo, itens]) => (
          <section
            key={grupo}
            aria-labelledby={`grupo-${grupo}`}
            className="grid grid-cols-1 gap-3"
          >
            <h2 id={`grupo-${grupo}`} className="text-secao">
              {GRUPO[grupo]}
            </h2>
            <ul className="divide-y divide-linha rounded-cartao border border-linha bg-painel px-cartao shadow-cartao">
              {itens.map((a) => (
                <Linha key={a.chave} alerta={a} hoje={hoje} />
              ))}
            </ul>
          </section>
        ))
      )}

      {achados
        ? (paginaDaBusca > 0 || dados.temMais) && (
            <div className="flex flex-col gap-3 md:flex-row md:justify-end">
              {paginaDaBusca > 0 && (
                <Botao
                  variante="secundario"
                  tamanho="grande"
                  onClick={() => buscar(achados.texto, paginaDaBusca - 1)}
                >
                  Anteriores
                </Botao>
              )}
              {dados.temMais && (
                <Botao
                  variante="secundario"
                  tamanho="grande"
                  onClick={() => buscar(achados.texto, paginaDaBusca + 1)}
                >
                  Próximas
                </Botao>
              )}
            </div>
          )
        : (anterior || proxima) && (
            <div className="flex flex-col gap-3 md:flex-row md:justify-end">
              {[
                [anterior, "Anteriores"],
                [proxima, "Próximas"],
              ].map(
                ([href, rotulo]) =>
                  href && (
                    <Link
                      key={rotulo}
                      href={href}
                      className={classesDoBotao({
                        variante: "secundario",
                        tamanho: "grande",
                      })}
                    >
                      {rotulo}
                    </Link>
                  ),
              )}
            </div>
          )}
    </div>
  );
}
