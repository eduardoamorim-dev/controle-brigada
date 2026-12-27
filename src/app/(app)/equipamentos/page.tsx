import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  listarEquipamentos,
  ultimaEmpresa,
} from "@/modulos/equipamentos/consulta";
import {
  enderecoDaLista,
  lerEstadoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import { hojeEmBrasilia, POR_PAGINA } from "@/modulos/equipamentos/regras";
import { estruturaPronta } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import {
  enderecoSemCpfNaBusca,
  estadoDaTela,
  filtrosDoEstado,
} from "./estado-da-lista";
import { lerFichaAberta } from "./ficha-aberta";
import { ListaDeEquipamentos } from "./lista-de-equipamentos";

export const metadata: Metadata = { title: "Equipamentos" };

type Busca = PageProps<"/equipamentos">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md): a empresa e quem pede
  // saem dela, nunca do endereço.
  const { ator } = await exigirContexto();
  if (!pode(ator, "equipamentos.ver")) return <SemAcesso />;

  // Do endereço sai só o que a lista mostra: tudo passa por listas fechadas e
  // por conferência de id, e a consulta corta de novo pelo alcance da pessoa.
  const lido = await busca;
  // Um link que chega com CPF na busca: o leitor a descarta, mas o número
  // ficaria na barra e no histórico. Desvia para o mesmo endereço sem ela,
  // antes de qualquer leitura da lista.
  const semCpf = enderecoSemCpfNaBusca(lido);
  if (semCpf) redirect(semCpf);
  const estado = estadoDaTela(lerEstadoDaLista(lido));
  const hoje = hojeEmBrasilia();
  const [resultado, doFiltro, doCadastro, empresa, montada, aberta] =
    await Promise.all([
      listarEquipamentos(ator, estado.tipo, filtrosDoEstado(estado), {
        pagina: estado.pagina,
        hoje,
        ordem: estado.ordem,
      }),
      edificacoesParaEquipamentos(ator, "ver"),
      edificacoesParaEquipamentos(ator, "editar"),
      ultimaEmpresa(ator),
      estruturaPronta(ator),
      // O equipamento aberto na janela: o `item` do endereço já passou pela
      // conferência de id, e a leitura corta pelo alcance de quem pede.
      estado.item ? lerFichaAberta(estado.item, lido.etiqueta, hoje) : null,
    ]);

  // Página além do fim (a lista encolheu, ou o endereço é velho): vai para a
  // última que existe, com os mesmos filtros.
  if (estado.pagina > 0 && resultado.itens.length === 0) {
    redirect(
      enderecoDaLista({
        ...estado,
        pagina: Math.max(0, Math.ceil(resultado.total / POR_PAGINA) - 1),
      }),
    );
  }

  // A empresa não tem equipamento nenhum, nem retirado? `totalSemFiltro` conta
  // os do tipo pedido que não estão retirados, sem os outros filtros. Só dá
  // para dizer sem tipo e sem situação no endereço, e a segunda leitura (os
  // retirados) só acontece com a primeira zerada.
  const semNenhum =
    estado.tipo === null &&
    estado.situacao === null &&
    resultado.totalSemFiltro === 0 &&
    (await listarEquipamentos(ator, null, { situacao: "retirado" }, { hoje }))
      .totalSemFiltro === 0;

  return (
    <LimparAoSair>
      <ListaDeEquipamentos
        resultado={resultado}
        estado={estado}
        semNenhum={semNenhum}
        estruturaPronta={montada}
        podeAdicionar={doCadastro.length > 0}
        podeMontar={pode(ator, "empresa.estrutura")}
        podeEtiquetar={pode(ator, "equipamentos.etiquetas")}
        podeImportar={pode(ator, "equipamentos.editar")}
        veRondas={pode(ator, "rondas.ver")}
        doFiltro={doFiltro}
        edificacoes={doCadastro}
        hoje={hoje}
        empresaAnterior={empresa ?? ""}
        aberta={aberta}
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
        <div className="h-9 w-96 max-w-full rounded-controle bg-recuado" />
        <div className="h-comando w-64 max-w-full rounded-controle bg-recuado" />
        <div className="h-96 rounded-cartao border border-borda bg-recuado" />
      </div>
    </div>
  );
}

export default function Pagina({ searchParams }: PageProps<"/equipamentos">) {
  return (
    <Suspense fallback={<Esperando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
