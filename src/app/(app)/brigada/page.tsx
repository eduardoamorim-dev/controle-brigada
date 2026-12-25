import { Archive, Network } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { brigadaPorLugar } from "@/modulos/organograma/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import Carregando from "../loading";
import {
  CARGOS_POR_LUGAR,
  enderecoDoLugar,
  LUGARES_POR_VEZ,
  nomeDoLugar,
  quantas,
} from "./textos";

export const metadata: Metadata = { title: "Brigada por lugar" };

// O recuo de cada nível da árvore: empresa, unidade, prédio. Lista recuada
// funciona no celular, onde um desenho de caixas e linhas não caberia.
const RECUO = ["", "pl-6", "pl-12"] as const;

type Busca = PageProps<"/brigada">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // Sem permissão também entra: cada pessoa vê ao menos os próprios cargos. O
  // servidor só devolve os lugares e os números do que ela pode ver.
  const { ator } = await exigirContexto();
  const { nos, cortado, veOutrasPessoas } = await brigadaPorLugar(ator);
  // Quantos lugares mostrar: cresce de LUGARES_POR_VEZ em LUGARES_POR_VEZ pelo
  // endereço ("Ver mais lugares"). Número torto ou pequeno vira o primeiro lote.
  const pedido = (await busca).mostrar;
  const mostrar = Math.min(
    nos.length,
    Math.max(
      LUGARES_POR_VEZ,
      Math.trunc(Number(typeof pedido === "string" ? pedido : "")) || 0,
    ),
  );
  const naTela = nos.slice(0, mostrar);
  const faltam = nos.length - naTela.length;

  return (
    <>
      <CabecalhoDaPagina titulo="Brigada por lugar" />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        <p className="text-texto-suave">
          {veOutrasPessoas
            ? "Quem tem cargo em cada lugar da empresa. Os números contam só as pessoas que você pode ver."
            : "Você vê só os seus cargos e os lugares em que eles valem."}
        </p>
        {cortado && (
          <output className="block text-atencao">
            A empresa tem lugares e cargos demais para uma tela só: a lista
            abaixo está incompleta.
          </output>
        )}
        {nos.length === 0 ? (
          <EstadoVazio
            icone={Network}
            titulo="Nenhum cargo para mostrar"
            texto={
              veOutrasPessoas
                ? "Quando alguém receber um cargo, o lugar aparece aqui."
                : "Você ainda não tem um cargo. Fale com quem administra a empresa."
            }
          />
        ) : (
          <ul
            aria-label={quantas(nos.length, "lugar", "lugares")}
            className="-mx-pagina border-t border-linha"
          >
            {naTela.map((no) => {
              const nome = nomeDoLugar(no);
              const outrosCargos = no.cargos.length - CARGOS_POR_LUGAR;
              return (
                <li
                  key={`${no.unidadeId ?? ""}/${no.edificacaoId ?? ""}`}
                  className="border-b border-linha px-pagina py-4"
                >
                  <div
                    className={`flex flex-wrap items-start justify-between gap-3 ${RECUO[no.nivel]}`}
                  >
                    <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
                      <h2 className="text-subtitulo">{nome}</h2>
                      <p className="text-texto-suave">
                        {quantas(no.pessoas, "pessoa")} com cargo dado aqui
                      </p>
                      {no.arquivado && (
                        <p className="mt-2">
                          <Etiqueta tom="neutra" icone={Archive}>
                            Lugar arquivado
                          </Etiqueta>
                        </p>
                      )}
                      {/* Cada cargo abre a lista já filtrada por ele. */}
                      <ul className="mt-2 grid gap-1">
                        {no.cargos.slice(0, CARGOS_POR_LUGAR).map((c) => (
                          <li key={c.id}>
                            <Link
                              href={enderecoDoLugar(no, { cargo: c.id })}
                              className="link-sublinhado"
                            >
                              {c.nome}
                            </Link>
                            <span className="text-texto-suave">
                              {" · "}
                              {quantas(c.pessoas, "pessoa")}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {outrosCargos > 0 && (
                        <p className="mt-2">
                          <Link
                            href={enderecoDoLugar(no)}
                            className="link-sublinhado"
                            aria-label={`Mais ${quantas(outrosCargos, "cargo")}: ver as pessoas de ${nome}`}
                          >
                            Mais {quantas(outrosCargos, "cargo")}
                          </Link>
                          <span className="text-texto-suave">
                            {" · "}
                            nas pessoas do lugar
                          </span>
                        </p>
                      )}
                      {/* Só acontece com a árvore cortada: a contagem do lugar
                          continua certa, a lista de cargos é que parou. */}
                      {no.cargosIncompletos && (
                        <p className="mt-2 text-atencao">
                          A lista de cargos deste lugar está incompleta. Abra as
                          pessoas para ver todos.
                        </p>
                      )}
                    </div>
                    <Link
                      href={enderecoDoLugar(no)}
                      className={classesDoBotao({
                        variante: "secundario",
                        className: "max-md:basis-full",
                      })}
                      aria-label={`Ver pessoas: ${nome}`}
                    >
                      Ver pessoas
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {faltam > 0 && (
          <nav aria-label="Mais lugares" className="grid gap-3">
            <p className="text-texto-suave">
              Mostrando {naTela.length} de{" "}
              {quantas(nos.length, "lugar", "lugares")}.
            </p>
            <div>
              {/* Sem rolar para o alto: a lista cresce onde a pessoa está. */}
              <Link
                href={`/brigada?mostrar=${mostrar + LUGARES_POR_VEZ}`}
                scroll={false}
                className={classesDoBotao({ variante: "secundario" })}
              >
                Ver mais lugares
              </Link>
            </div>
          </nav>
        )}
      </div>
    </>
  );
}

export default function Pagina(props: PageProps<"/brigada">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={props.searchParams} />
    </Suspense>
  );
}
