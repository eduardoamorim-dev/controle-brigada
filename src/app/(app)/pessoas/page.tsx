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
import {
  lugaresOndeAtribuo,
  lugaresParaAdicionar,
} from "@/modulos/organizacoes/lugares";
import {
  listarCargosParaDar,
  podeAbrirPessoas,
} from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { brigadaPorLugar } from "@/modulos/organograma/consulta";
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
  const { ator, ehMaster } = await exigirContexto();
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
  // `pessoa` vai junto só para a LINHA dela vir mesmo estando em outra página
  // (`resultado.aberta`): é dado de lista, sem auditoria, e dá à janela aberta
  // pelo link as mesmas ações de quem clicou na linha.
  const resultado = await listarPessoas(ator, filtrosDePessoas(estado), {
    pessoa: estado.pessoa,
  });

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

  // A janela de adicionar (`?adicionar=uma`): os lugares do formulário só são
  // lidos quando o endereço pede a janela, e só para quem pode adicionar. Sem
  // o poder, a chave é ignorada e a lista abre normal.
  const adicionar =
    estado.adicionar === "uma" && (poderes.cadastrar || poderes.convidar)
      ? {
          email: poderes.convidar,
          cpf: poderes.cadastrar,
          master: ehMaster,
          cargos,
          lugares: await lugaresParaAdicionar(ator),
        }
      : null;

  // A brigada por lugar (a antiga tela /brigada): só na aba Brigada, para o
  // botão "Por lugar". O servidor conta só o que quem pede pode ver.
  const arvore =
    resultado.aba === "brigada" ? await brigadaPorLugar(ator) : null;

  return (
    <LimparAoSair>
      <ListaDePessoas
        resultado={resultado}
        // Sem poder de adicionar, a chave do endereço não segue adiante: senão
        // ficaria colada em cada troca de aba ou de filtro.
        estado={{
          ...estado,
          pessoa: null,
          adicionar: adicionar ? estado.adicionar : null,
        }}
        porPagina={PESSOAS_POR_PAGINA}
        cargos={cargos}
        lugares={lugares}
        poderes={poderes}
        adicionar={adicionar}
        arvore={arvore}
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
