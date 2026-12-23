import { Lock, Users } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { exigir } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { EntradaSuave } from "@/ui/entrada-suave";
import Carregando from "../../loading";
import { protegido } from "../../protegido";

export const metadata: Metadata = { title: "Cargos e permissões" };

function PermissoesPorArea({ permissoes }: { permissoes: Permissao[] }) {
  const tem = new Set<string>(permissoes);
  const areas = Object.values(CATALOGO)
    .map((area) => ({
      titulo: area.titulo,
      itens: Object.entries(area.permissoes).filter(([codigo]) =>
        tem.has(codigo),
      ),
    }))
    .filter((area) => area.itens.length > 0);

  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 @lg:grid-cols-2">
      {areas.map((area) => (
        <div key={area.titulo} className="min-w-0 wrap-anywhere">
          <dt className="text-legenda text-texto-suave">{area.titulo}</dt>
          <dd className="mt-2 text-apoio">
            {area.itens.map(([, rotulo]) => rotulo).join(" · ")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

async function Conteudo() {
  const { ator } = await exigirContexto();
  exigir(ator, "empresa.cargos", {});
  const cargos = await listarCargos(ator);

  return (
    <EntradaSuave>
      <header>
        <h1 className="text-titulo">Cargos e permissões</h1>
        <p className="mt-2 max-w-leitura text-pretty text-corpo text-texto-suave">
          Um cargo é um conjunto de permissões com nome. Estes vieram prontos
          com a empresa; criar e editar cargos é a próxima parte a entrar.
        </p>
      </header>

      <ul className="mt-secao grid grid-cols-1 gap-grade">
        {cargos.map((cargo) => (
          <li
            key={cargo.id}
            className="@container min-w-0 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-subtitulo">
                  <span className="min-w-0 wrap-anywhere">{cargo.nome}</span>
                  {cargo.master && (
                    <Lock
                      className="size-4 shrink-0 text-texto-suave"
                      aria-label="Não pode ser editado"
                    />
                  )}
                </h2>
                {cargo.descricao && (
                  <p className="mt-1 text-apoio text-texto-suave wrap-anywhere">
                    {cargo.descricao}
                  </p>
                )}
              </div>
              <p className="flex items-center gap-2 text-apoio tabular-nums text-texto-suave">
                <Users className="size-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  {cargo.pessoas === 1
                    ? "1 pessoa"
                    : `${cargo.pessoas} pessoas`}
                </span>
              </p>
            </div>

            <div className="mt-4 border-t border-linha pt-4">
              {cargo.master ? (
                <p className="text-sm">
                  Todas as permissões, em toda a empresa.
                </p>
              ) : (
                <PermissoesPorArea permissoes={cargo.permissoes} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </EntradaSuave>
  );
}

const ConteudoProtegido = protegido(Conteudo);

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina() {
  return (
    <div className="mx-auto w-full max-w-lista">
      <Suspense fallback={<Carregando />}>
        <ConteudoProtegido />
      </Suspense>
    </div>
  );
}
