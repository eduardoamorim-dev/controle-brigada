import { Lock, Users } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { exigir } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { EntradaSuave } from "@/ui/entrada-suave";
import Carregando from "../../loading";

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
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {areas.map((area) => (
        <div key={area.titulo}>
          <dt className="text-xs font-medium uppercase tracking-wide text-texto-suave">
            {area.titulo}
          </dt>
          <dd className="mt-1.5 text-sm leading-relaxed">
            {area.itens.map(([, rotulo]) => rotulo).join(" · ")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

async function Conteudo() {
  const { ator } = await exigirContexto();
  exigir(ator, "empresa.cargos");
  const cargos = await listarCargos(ator);

  return (
    <EntradaSuave>
      <header>
        <h1 className="text-[28px] font-semibold tracking-tight">
          Cargos e permissões
        </h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-texto-suave">
          Um cargo é um conjunto de permissões com nome. Estes vieram prontos
          com a empresa; criar e editar cargos é a próxima parte a entrar.
        </p>
      </header>

      <ul className="mt-8 grid gap-4">
        {cargos.map((cargo) => (
          <li
            key={cargo.id}
            className="rounded-cartao border border-linha bg-painel p-5 shadow-cartao sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  {cargo.nome}
                  {cargo.master && (
                    <Lock
                      className="size-3.5 text-texto-suave"
                      aria-label="Não pode ser editado"
                    />
                  )}
                </h2>
                {cargo.descricao && (
                  <p className="mt-1 text-sm text-texto-suave">
                    {cargo.descricao}
                  </p>
                )}
              </div>
              <p className="flex items-center gap-1.5 text-sm tabular-nums text-texto-suave">
                <Users className="size-4" aria-hidden="true" />
                {cargo.pessoas === 1 ? "1 pessoa" : `${cargo.pessoas} pessoas`}
              </p>
            </div>

            <div className="mt-5 border-t border-linha pt-5">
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

// Cada página abre a própria área de carregamento: assim a troca de página
// é imediata e só o conteúdo espera pelos dados.
export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}
