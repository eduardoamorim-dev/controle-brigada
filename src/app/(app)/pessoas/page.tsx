import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { lugaresOndeAtribuo } from "@/modulos/organizacoes/lugares";
import {
  listarCargosParaDar,
  listarEquipe,
  podeAbrirPessoas,
} from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { EsqueletoDaLista } from "@/ui/esqueleto";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { protegido } from "../protegido";
import { ListaDePessoas } from "./lista-de-pessoas";

export const metadata: Metadata = { title: "Pessoas" };

async function Conteudo() {
  const { ator } = await exigirContexto();
  const poderes = {
    cadastrar: pode(ator, "brigada.cadastrar", {}),
    convidar: pode(ator, "empresa.convidar", {}),
    atribuir: pode(ator, "empresa.atribuir"),
    atribuirNaEmpresa: pode(ator, "empresa.atribuir", {}),
  };
  // Entra quem mexe em pessoas, mesmo num lugar só, quem suspende ou quem as vê.
  if (!podeAbrirPessoas(ator)) exigir(ator, "brigada.ver", {});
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
        ondePosso: { empresa: false, unidades: [], edificacoes: [] },
        soNaEmpresa: [],
        naoEmEdificacao: [],
      }));
  const lugares = poderes.atribuir
    ? await lugaresOndeAtribuo(ator)
    : { empresaInteira: false, unidades: [] };

  return (
    <LimparAoSair>
      <ListaDePessoas
        pessoas={pessoas}
        cargos={cargos}
        lugares={lugares}
        poderes={poderes}
      />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

function Esperando() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando comBotao />
      <div className="mt-3 flex max-w-formulario gap-3">
        {[1, 2].map((n) => (
          <div key={n} className="flex-1">
            <div className="h-6 w-20 rounded bg-linha" />
            <div className="mt-2 h-campo rounded-controle bg-linha" />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <EsqueletoDaLista />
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
