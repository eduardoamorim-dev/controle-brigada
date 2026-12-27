import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  enderecoDePessoas,
  filtrosDePessoas,
  lerEstadoDePessoas,
} from "@/modulos/organizacoes/endereco-de-pessoas";
import {
  listarPessoas,
  PESSOAS_POR_PAGINA,
} from "@/modulos/organizacoes/lista-de-pessoas";
import { lugaresOndeAtribuo } from "@/modulos/organizacoes/lugares";
import {
  listarCargosParaDar,
  podeAbrirPessoas,
} from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { protegido } from "../protegido";
import { ListaDePessoas } from "./lista-de-pessoas";

export const metadata: Metadata = { title: "Pessoas" };

async function Conteudo({
  searchParams,
}: {
  searchParams: PageProps<"/pessoas">["searchParams"];
}) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md): a empresa e quem pede
  // saem dela, nunca do endereço.
  const { ator } = await exigirContexto();
  const poderes = {
    cadastrar: pode(ator, "brigada.cadastrar", {}),
    convidar: pode(ator, "empresa.convidar", {}),
    atribuir: pode(ator, "empresa.atribuir"),
    atribuirNaEmpresa: pode(ator, "empresa.atribuir", {}),
  };
  // Entra quem mexe em pessoas, mesmo num lugar só, quem suspende ou quem as vê.
  if (!podeAbrirPessoas(ator)) exigir(ator, "brigada.ver", {});

  // Do endereço saem só os filtros da LISTA. O `pessoa` (a janela aberta) é
  // lido no navegador: aqui a ficha nunca é buscada, senão a busca antecipada
  // do Next abriria fichas sozinha (ver janela-da-pessoa.tsx).
  const estado = lerEstadoDePessoas(await searchParams);
  const resultado = await listarPessoas(ator, filtrosDePessoas(estado));

  // Página além do fim (a lista encolheu, ou o endereço é velho): vai para a
  // última que existe, com os mesmos filtros.
  if (estado.pagina > 0 && resultado.itens.length === 0) {
    redirect(
      enderecoDePessoas({
        ...estado,
        pagina: Math.max(
          0,
          Math.ceil(resultado.total / PESSOAS_POR_PAGINA) - 1,
        ),
      }),
    );
  }

  // Só quem mexe em alguém precisa dos cargos e dos lugares que pode dar: são
  // das janelas de cargo. As opções dos filtros vêm com a lista.
  const cargos = Object.values(poderes).some(Boolean)
    ? await listarCargosParaDar(ator)
    : [];
  const lugares = poderes.atribuir
    ? await lugaresOndeAtribuo(ator)
    : { empresaInteira: false, unidades: [] };

  return (
    <LimparAoSair>
      <ListaDePessoas
        resultado={resultado}
        estado={{ ...estado, pessoa: null }}
        porPagina={PESSOAS_POR_PAGINA}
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
      <div className="mt-4 grid animate-pulse grid-cols-1 gap-4">
        <div className="h-9 w-80 max-w-full rounded-controle bg-recuado" />
        <div className="h-comando w-64 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina(props: PageProps<"/pessoas">) {
  return (
    <Suspense fallback={<Esperando />}>
      <ConteudoProtegido searchParams={props.searchParams} />
    </Suspense>
  );
}
