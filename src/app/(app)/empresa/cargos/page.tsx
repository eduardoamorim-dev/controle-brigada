import { Lock, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EntradaSuave } from "@/ui/entrada-suave";
import { ItemNovo } from "@/ui/item-novo";
import Carregando from "../../loading";
import { protegido } from "../../protegido";
import { AcoesDoCargo } from "./acoes-do-cargo";

export const metadata: Metadata = { title: "Cargos e permissões" };

const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** O cartão resume por área; as permissões uma a uma são da tela de edição. */
function areasDe(permissoes: Permissao[]): string {
  const tem = new Set<string>(permissoes);
  const areas = Object.values(CATALOGO)
    .filter((area) => Object.keys(area.permissoes).some((c) => tem.has(c)))
    .map((area) => area.titulo);

  if (areas.length === 0) return "Nada ainda";
  if (areas.length <= 4) return lista.format(areas);
  return `${areas.slice(0, 3).join(", ")} e mais ${areas.length - 3}\u00a0áreas`;
}

function quantasPessoas(total: number): string {
  if (total === 0) return "Ninguém ainda";
  return total === 1 ? "1 pessoa" : `${total} pessoas`;
}

async function Conteudo() {
  const { ator } = await exigirContexto();
  exigir(ator, "empresa.cargos", {});
  const cargos = await listarCargos(ator);
  const vePessoas = pode(ator, "brigada.ver");

  return (
    <EntradaSuave>
      <CabecalhoDaPagina
        titulo="Cargos e permissões"
        texto="O cargo define o que cada pessoa pode fazer no sistema."
        acoes={
          <Link
            href="/empresa/cargos/novo"
            className={classesDoBotao({ tamanho: "grande" })}
          >
            <Plus className="size-5 shrink-0" aria-hidden="true" />
            Criar cargo
          </Link>
        }
      />

      <ul className="mt-secao grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-grade">
        {cargos.map((cargo) => (
          <ItemNovo
            id={cargo.id}
            key={cargo.id}
            className="flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
          >
            <div>
              <h2 className="text-subtitulo">{cargo.nome}</h2>
              {cargo.descricao && (
                <p className="mt-1 text-corpo text-texto-suave">
                  {cargo.descricao}
                </p>
              )}
            </div>

            <dl className="grid grid-cols-1 gap-3 text-corpo">
              <div>
                <dt className="font-medium text-texto-suave">Acessa</dt>
                <dd>
                  {cargo.master ? "Todas as áreas" : areasDe(cargo.permissoes)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-texto-suave">Quem tem</dt>
                <dd className="tabular-nums">
                  {cargo.pessoas > 0 && vePessoas ? (
                    <Link
                      href={`/pessoas?cargo=${cargo.id}`}
                      className="inline-flex min-h-toque items-center font-medium text-acao-texto hover:underline"
                    >
                      {quantasPessoas(cargo.pessoas)}
                    </Link>
                  ) : (
                    quantasPessoas(cargo.pessoas)
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-auto">
              {cargo.master ? (
                <p className="flex min-h-controle items-center gap-2 border-t border-linha pt-3 text-corpo text-texto-suave">
                  <Lock className="size-5 shrink-0" aria-hidden="true" />
                  Não pode ser alterado
                </p>
              ) : (
                <AcoesDoCargo
                  id={cargo.id}
                  nome={cargo.nome}
                  pessoas={cargo.pessoas}
                  // Só exclui quem tem tudo o que o cargo tem.
                  podeExcluir={cargo.permissoes.every((p) => pode(ator, p, {}))}
                  vePessoas={vePessoas}
                />
              )}
            </div>
          </ItemNovo>
        ))}
      </ul>

      {cargos.length === 1 && (
        <p className="mt-4 text-corpo text-texto-suave">
          Crie um cargo para dizer o que os outros podem fazer.
        </p>
      )}
    </EntradaSuave>
  );
}

const ConteudoProtegido = protegido(Conteudo);

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina() {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
