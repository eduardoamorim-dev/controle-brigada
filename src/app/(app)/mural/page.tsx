import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { avisosQueCuido, mural, opcoesDoAviso } from "@/modulos/mural/consulta";
import { enderecoDoMural, lerEstadoDoMural } from "@/modulos/mural/endereco";
import { AVISOS_POR_PAGINA } from "@/modulos/mural/regras";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { ListaDoMural } from "./lista-do-mural";
import { cuidoParaATela, muralParaATela } from "./para-a-tela";

export const metadata: Metadata = { title: "Mural" };

type Busca = PageProps<"/mural">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md). Sem permissão também
  // entra: o mural é de quem tem cargo no lugar do aviso, e a consulta corta.
  const { ator } = await exigirContexto();
  const estado = lerEstadoDoMural(await busca);

  // A PÁGINA NÃO LÊ O AVISO DO ENDEREÇO. Quem lê é a janela, depois de montada
  // no navegador: a busca antecipada e a pré-renderização do Next passam por
  // aqui sem ninguém ver, e ler o aviso é o primeiro passo de marcá-lo como
  // lido. Daqui sai só a lista da aba.
  const cuido = estado.aba === "cuido";
  const lista = cuido
    ? await avisosQueCuido(ator, estado.pagina)
    : await mural(ator, estado.pagina);
  // A aba Avisos que cuido é de quem publica: sem a permissão, a pessoa cai
  // no mural (com o aviso que estivesse aberto).
  if (!lista) redirect(enderecoDoMural({ ...estado, aba: null, pagina: 0 }));

  // Página além do fim (a lista encolheu, ou o endereço é velho): vai para a
  // última que existe.
  if (lista.total > 0 && lista.itens.length === 0) {
    redirect(
      enderecoDoMural({
        ...estado,
        pagina: Math.ceil(lista.total / AVISOS_POR_PAGINA) - 1,
      }),
    );
  }

  const podePublicar = "podePublicar" in lista ? lista.podePublicar : true;
  // A janela Novo aviso pede os lugares em que a pessoa publica. Não é
  // leitura por id e não grava nada; só acontece com `novo=1` no endereço.
  const opcoes = estado.novo && podePublicar ? await opcoesDoAviso(ator) : null;
  if (estado.novo && !opcoes) {
    redirect(enderecoDoMural({ ...estado, novo: false }));
  }

  return (
    <LimparAoSair>
      <ListaDoMural
        estado={estado}
        // Só o que a lista usa sai do servidor (ver `para-a-tela.ts`).
        lista={
          "podePublicar" in lista
            ? muralParaATela(lista)
            : cuidoParaATela(lista)
        }
        podePublicar={podePublicar}
        opcoes={opcoes}
        porPagina={AVISOS_POR_PAGINA}
        hoje={hojeEmBrasilia()}
      />
    </LimparAoSair>
  );
}

function Esperando() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando</span>
      <CabecalhoEsperando comBotao />
      <div className="mt-4 grid animate-pulse grid-cols-1 gap-4">
        <div className="h-9 w-72 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina({ searchParams }: PageProps<"/mural">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
