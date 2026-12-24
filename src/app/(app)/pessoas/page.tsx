import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  listarCargosParaDar,
  listarEquipe,
} from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { protegido } from "../protegido";
import { ListaDePessoas } from "./lista-de-pessoas";

export const metadata: Metadata = { title: "Pessoas" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const poderes = {
    cadastrar: pode(ator, "brigada.cadastrar", {}),
    convidar: pode(ator, "empresa.convidar", {}),
    atribuir: pode(ator, "empresa.atribuir", {}),
  };
  // Entra quem mexe em pessoas, quem suspende (vê a lista sem contatos) ou
  // quem as vê, ainda que em uma unidade só.
  if (
    !Object.values(poderes).some(Boolean) &&
    !pode(ator, "empresa.remover", {}) &&
    !pode(ator, "brigada.ver")
  ) {
    exigir(ator, "brigada.ver", {});
  }
  const pessoas = await listarEquipe(ator);
  // Quem pode mexer em alguém recebe a lista de cargos da empresa. Quem só vê
  // as pessoas filtra pelos cargos que aparecem nelas.
  const cargos = Object.values(poderes).some(Boolean)
    ? await listarCargosParaDar(ator)
    : [
        ...new Map(pessoas.flatMap((p) => p.cargos).map((c) => [c.id, c.nome])),
      ].map(([id, nome]) => ({
        id,
        nome,
        descricao: null,
        posso: false,
        master: false,
        daCargos: false,
      }));

  return (
    <LimparAoSair>
      <ListaDePessoas pessoas={pessoas} cargos={cargos} poderes={poderes} />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

function Esperando() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando comBotao />
      {/* No celular há um segundo botão embaixo do primário. */}
      <div className="mt-3 h-campo rounded-controle bg-linha md:hidden" />
      <div className="mt-secao h-6 w-16 rounded bg-linha" />
      <div className="mt-2 h-campo max-w-sm rounded-controle bg-linha" />
      {/* No celular a busca por nome, comum em brigada, fica numa linha a mais. */}
      <div className="mt-4 h-6 w-32 rounded bg-linha md:hidden" />
      <div className="mt-2 h-campo rounded-controle bg-linha md:hidden" />
      <div className="mt-4 grid grid-cols-1 rounded-cartao border border-linha">
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="h-17 border-b border-linha bg-fundo-recuo last:border-b-0"
          />
        ))}
      </div>
    </div>
  );
}

export default function Pagina() {
  return (
    <Suspense fallback={<Esperando />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
