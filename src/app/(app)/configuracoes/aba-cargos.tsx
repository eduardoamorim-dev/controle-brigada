import { Plus } from "lucide-react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type AbaDeConfiguracoes,
  enderecoDoNovoCargo,
} from "@/modulos/organizacoes/endereco-de-configuracoes";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { pode } from "@/modulos/organizacoes/pode";
import { listarCargos } from "@/modulos/organizacoes/servico";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { SemAcesso } from "../sem-acesso";
import { TabelaDeCargos } from "./cargos/tabela-de-cargos";
import { FaixaDeAbas } from "./faixa-de-abas";
import { tituloDeConfiguracoes } from "./nomes-das-abas";

const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** A linha resume por área; as permissões uma a uma são da página do cargo. */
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

// A ABA CARGOS E PERMISSÕES (o endereço `/empresa/cargos` desvia para cá):
// uma tabela, uma linha por cargo, com o resumo que os cartões mostravam.
export async function AbaCargos({ abas }: { abas: AbaDeConfiguracoes[] }) {
  const { ator } = await exigirContexto();
  // `listarCargos` recusa com erro quem não pode: a conferência vem antes.
  if (!pode(ator, "empresa.cargos", {})) return <SemAcesso />;
  const cargos = await listarCargos(ator);
  const vePessoas = pode(ator, "brigada.ver");

  return (
    <EntradaSuave>
      <CabecalhoDaPagina
        titulo={tituloDeConfiguracoes(abas)}
        primario={{
          rotulo: "Criar cargo",
          icone: <Plus aria-hidden="true" />,
          cria: true,
          href: enderecoDoNovoCargo(),
        }}
      />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="cargos" />
        <TabelaDeCargos
          vePessoas={vePessoas}
          cargos={cargos.map((cargo) => ({
            id: cargo.id,
            nome: cargo.nome,
            descricao: cargo.descricao ?? "",
            acessa: cargo.master ? "Todas as áreas" : areasDe(cargo.permissoes),
            pessoas: cargo.pessoas,
            quem: quantasPessoas(cargo.pessoas),
            master: cargo.master,
            // Só exclui quem tem tudo o que o cargo tem.
            podeExcluir: cargo.permissoes.every((p) => pode(ator, p, {})),
          }))}
        />
        {cargos.length === 1 && (
          <p className="text-leitura text-apoio">
            Crie um cargo para dizer o que os outros podem fazer.
          </p>
        )}
      </div>
    </EntradaSuave>
  );
}
