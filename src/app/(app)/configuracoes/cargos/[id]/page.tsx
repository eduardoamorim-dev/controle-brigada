import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { enderecoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { TODAS_AS_PERMISSOES } from "@/modulos/organizacoes/permissoes";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { classesDoBotao } from "@/ui/classes-botao";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { TelaDeEstado } from "@/ui/tela-de-estado";
import Carregando from "../../../loading";
import { protegido } from "../../../protegido";
import { FormularioDoCargo } from "../formulario-do-cargo";

export const metadata: Metadata = { title: "Editar cargo" };

type Parametros = PageProps<"/configuracoes/cargos/[id]">["params"];

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator, cargos: meus } = await exigirContexto();
  exigir(ator, "empresa.cargos", {});
  const { id } = await parametros;
  const cargos = await listarCargos(ator);
  const cargo = cargos.find((c) => c.id === id);

  if (!cargo) {
    return (
      <TelaDeEstado
        icone={SearchX}
        titulo="Este cargo não existe mais."
        texto="Ele pode ter sido excluído por outra pessoa."
      >
        <Link
          href={enderecoDeConfiguracoes({ aba: "cargos" })}
          className={classesDoBotao({ tamanho: "grande" })}
        >
          Voltar aos cargos
        </Link>
      </TelaDeEstado>
    );
  }

  const minhas = TODAS_AS_PERMISSOES.filter((p) => pode(ator, p, {}));
  // Os nomes dos cargos não se repetem na empresa.
  const perderiaAcesso =
    meus.includes(cargo.nome) &&
    cargo.permissoes.includes("empresa.cargos") &&
    !cargos.some(
      (c) =>
        c.id !== cargo.id &&
        meus.includes(c.nome) &&
        c.permissoes.includes("empresa.cargos"),
    );
  const quem =
    cargo.pessoas === 0
      ? "Ninguém tem este cargo ainda."
      : cargo.pessoas === 1
        ? "1 pessoa tem este cargo. O que mudar aqui vale para ela na hora."
        : `${cargo.pessoas} pessoas têm este cargo. O que mudar aqui vale para elas na hora.`;

  return (
    <LimparAoSair key={cargo.versao}>
      <FormularioDoCargo
        titulo={cargo.master ? cargo.nome : "Editar cargo"}
        texto={
          cargo.master
            ? "O Master tem sempre todas as permissões e não pode ser alterado."
            : quem
        }
        cargo={{ id: cargo.id, versao: cargo.versao }}
        nome={cargo.nome}
        descricao={cargo.descricao ?? ""}
        marcadas={cargo.permissoes}
        minhas={minhas}
        travado={cargo.master}
        perderiaAcesso={perderiaAcesso}
        excluir={
          !cargo.master && cargo.permissoes.every((p) => minhas.includes(p))
            ? {
                id: cargo.id,
                nome: cargo.nome,
                pessoas: cargo.pessoas,
                vePessoas: pode(ator, "brigada.ver"),
              }
            : undefined
        }
      />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina({
  params,
}: PageProps<"/configuracoes/cargos/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoProtegido parametros={params} />
    </Suspense>
  );
}
