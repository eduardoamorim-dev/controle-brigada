import { Archive, CircleSlash, MailCheck, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  brigadaPorLugar,
  pessoasDoLugar,
} from "@/modulos/organograma/consulta";
import { BUSCA_MAXIMA, BUSCA_MINIMA } from "@/modulos/organograma/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import Carregando from "../../loading";
import { FiltrosNoEndereco } from "../../rondas/filtros";
import { enderecoDoLugar, nomeDoLugar, quantas } from "../textos";

export const metadata: Metadata = { title: "Pessoas do lugar" };

type Busca = PageProps<"/brigada/pessoas">["searchParams"];

async function Conteudo({ busca: pedido }: { busca: Busca }) {
  // Sem permissão também entra: o servidor responde só o que a pessoa vê, e
  // `null` para lugar que não existe ou em que ela não vê nada.
  const { ator } = await exigirContexto();
  const q = await pedido;
  const um = (nome: string) => {
    const v = q[nome];
    return typeof v === "string" && v ? v : undefined;
  };
  const lugar = {
    unidadeId: um("unidade") ?? null,
    edificacaoId: um("edificacao") ?? null,
  };
  const cargo = um("cargo");
  const busca = um("busca")?.slice(0, BUSCA_MAXIMA);
  const pagina = Math.max(1, Math.trunc(Number(um("pagina")) || 1));

  const [lista, arvore] = await Promise.all([
    pessoasDoLugar(ator, { ...lugar, cargoId: cargo, busca, pagina }),
    // A árvore dá o nome do lugar e os cargos do filtro, sem consulta nova.
    brigadaPorLugar(ator),
  ]);
  // Lugar de outra empresa, inventado ou fora do alcance: tudo igual.
  if (!lista) notFound();
  const no = arvore.nos.find(
    (n) =>
      n.unidadeId === lugar.unidadeId && n.edificacaoId === lugar.edificacaoId,
  );
  const nome = no ? nomeDoLugar(no) : "Pessoas do lugar";
  const { itens, total, temMais } = lista;
  // Busca curta demais não filtra no servidor: a tela não finge que filtrou.
  const buscou = Boolean(busca && busca.trim().length >= BUSCA_MINIMA);
  const filtrando = Boolean(cargo) || buscou;
  const daPagina = (n: number) =>
    enderecoDoLugar(lugar, { cargo, busca, pagina: n });
  const secundario = classesDoBotao({ variante: "secundario" });

  return (
    <>
      <CabecalhoDaPagina
        titulo={nome}
        caminho={[{ href: "/brigada", rotulo: "Brigada por lugar" }]}
      />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        <p className="text-texto-suave">
          Quem tem cargo dado exatamente neste lugar.
          {arvore.veOutrasPessoas ? "" : " Você vê só os seus cargos."}
        </p>
        {/* A mesma marca da árvore: quem chega pelo endereço também precisa
            saber que o lugar saiu de uso. */}
        {no?.arquivado && (
          <p>
            <Etiqueta tom="neutra" icone={Archive}>
              Lugar arquivado
            </Etiqueta>
          </p>
        )}
        <div className="grid gap-3 md:max-w-[35rem]">
          {/* Formulário comum, por GET: a busca fica no endereço, sem script.
              Nome de pessoa não é CPF nem e-mail. */}
          <form
            action="/brigada/pessoas"
            className="flex flex-wrap items-end gap-3"
          >
            {lugar.unidadeId && (
              <input type="hidden" name="unidade" value={lugar.unidadeId} />
            )}
            {lugar.edificacaoId && (
              <input
                type="hidden"
                name="edificacao"
                value={lugar.edificacaoId}
              />
            )}
            {cargo && <input type="hidden" name="cargo" value={cargo} />}
            <div className="min-w-0 flex-1 basis-48">
              <Campo
                type="search"
                name="busca"
                rotulo="Buscar por nome"
                defaultValue={busca ?? ""}
                maxLength={BUSCA_MAXIMA}
                ajuda={`Ao menos ${BUSCA_MINIMA} letras.`}
              />
            </div>
            <button type="submit" className={secundario}>
              <Search className="size-5" aria-hidden="true" />
              Buscar
            </button>
          </form>
          {no && no.cargos.length > 1 && (
            <FiltrosNoEndereco
              filtros={[
                {
                  nome: "cargo",
                  rotulo: "Cargo",
                  valor: cargo ?? "",
                  opcoes: [
                    { valor: "", rotulo: "Todos os cargos" },
                    ...no.cargos.map((c) => ({ valor: c.id, rotulo: c.nome })),
                  ],
                },
              ]}
            />
          )}
        </div>
        {itens.length === 0 ? (
          <EstadoVazio
            icone={Users}
            // Página além do fim (endereço antigo ou digitado): há gente, só
            // não nesta página.
            titulo={
              pagina > 1
                ? "Esta página não tem pessoas"
                : filtrando
                  ? "Ninguém com estes filtros"
                  : "Ninguém com cargo dado aqui"
            }
            texto={
              pagina > 1
                ? "Volte para a primeira página."
                : filtrando
                  ? "Mude a busca ou o cargo."
                  : "Quando alguém receber um cargo neste lugar, aparece aqui."
            }
          />
        ) : (
          <ul
            aria-label={quantas(
              total,
              "linha de pessoa e cargo",
              "linhas de pessoa e cargo",
            )}
            className="-mx-pagina border-t border-linha"
          >
            {itens.map((p) => (
              // Uma linha por pessoa e cargo: quem tem dois cargos aqui aparece
              // duas vezes, uma em cada.
              <li
                key={`${p.membroId}/${p.cargo.id}`}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-pagina py-3"
              >
                <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
                  {/* Toda linha daqui abre a ficha: a regra de quem vê a pessoa
                      é a mesma nas duas leituras. Sem pré-carga: abrir a ficha
                      de outra pessoa fica na auditoria, e listar ou passar o
                      mouse não é abrir. */}
                  <p>
                    <Link
                      href={`/brigada/pessoas/${p.membroId}`}
                      prefetch={false}
                      className="link-sublinhado font-medium"
                    >
                      {p.nome}
                    </Link>
                    {p.euMesmo ? " (você)" : ""}
                  </p>
                  <p className="text-texto-suave">{p.cargo.nome}</p>
                </div>
                {p.situacao === "suspenso" && (
                  <Etiqueta tom="atencao" icone={CircleSlash}>
                    Acesso suspenso
                  </Etiqueta>
                )}
                {p.situacao === "convidado" && (
                  <Etiqueta tom="neutra" icone={MailCheck}>
                    Convite enviado
                  </Etiqueta>
                )}
              </li>
            ))}
          </ul>
        )}
        {(pagina > 1 || temMais) && (
          <nav aria-label="Páginas" className="flex gap-3">
            {/* Além do fim, a página de antes também estaria vazia. */}
            {pagina > 1 && itens.length === 0 && (
              <Link href={daPagina(1)} className={secundario}>
                Primeira página
              </Link>
            )}
            {pagina > 1 && itens.length > 0 && (
              <Link href={daPagina(pagina - 1)} className={secundario}>
                Anteriores
              </Link>
            )}
            {temMais && (
              <Link href={daPagina(pagina + 1)} className={secundario}>
                Próximas
              </Link>
            )}
          </nav>
        )}
      </div>
    </>
  );
}

export default function Pagina(props: PageProps<"/brigada/pessoas">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={props.searchParams} />
    </Suspense>
  );
}
