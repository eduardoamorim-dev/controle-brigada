import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { temEtiquetaNaRonda } from "@/modulos/etiquetas/leitura";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  esperandoVoce,
  FILTROS_DA_RONDA,
  telaDaRonda,
} from "@/modulos/rondas/consulta";
import { chaveLocalDe } from "@/modulos/rondas/pacote";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { Ronda } from "./ronda";

export const metadata: Metadata = { title: "Ronda" };

type Props = PageProps<"/rondas/[id]">;

const um = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

async function Conteudo({
  parametros,
  busca,
}: {
  parametros: Props["params"];
  busca: Props["searchParams"];
}) {
  const { ator } = await exigirContexto();
  const { id } = await parametros;
  if (!pode(ator, "rondas.ver")) return <SemAcesso />;
  const pedido = await busca;
  const mostrar =
    FILTROS_DA_RONDA.find((f) => f === um(pedido.mostrar)) ?? "falta";
  const escolhido = um(pedido.pavimento);
  const pagina = Number(um(pedido.pagina)) || 0;
  const ver = (pavimento: string) =>
    telaDaRonda(ator, id, {
      filtro: mostrar,
      pagina,
      meus: pavimento === "meus",
      pavimentoId: ["meus", "todos"].includes(pavimento)
        ? undefined
        : pavimento,
    });
  // Sem pavimento escolhido, começa nos da pessoa; sem nenhum, vêm todos.
  let pavimento = escolhido ?? "meus";
  const tela = await ver(pavimento);
  if (tela && "grupos" in tela && tela.meusVazio) pavimento = "todos";
  if (!tela) notFound();
  // "Ir para o próximo", vindo da inspeção. O `ir` sempre sai do endereço, para
  // uma atualização sozinha não levar ninguém a uma inspeção depois.
  if (um(pedido.ir) === "proximo") {
    let destino = `/rondas/${id}`;
    if ("grupos" in tela && tela.proximo) {
      const proximo = tela.proximo.id;
      const item = tela.itens.find((i) => i.id === proximo);
      const grupo = tela.grupos.find(
        (g) => g.pavimentoId === item?.pavimentoId,
      );
      // Em pavimento de outra pessoa, a ronda pergunta antes.
      if (grupo?.possoInspecionar && (grupo.meu || grupo.livre)) {
        destino += `/inspecionar/${proximo}`;
      }
    }
    redirect(destino);
  }
  const [esperam, temEtiqueta] = await Promise.all([
    esperandoVoce(ator, id),
    // Com etiqueta colada, ler passa a ser o botão principal.
    temEtiquetaNaRonda(ator, id),
  ]);

  return (
    <LimparAoSair key={id}>
      <Ronda
        tela={tela}
        esperam={esperam}
        temEtiqueta={temEtiqueta}
        usuarioId={ator.usuarioId}
        chaveLocal={chaveLocalDe(ator)}
        podeDistribuir={pode(ator, "rondas.distribuir")}
        mostrar={mostrar}
        pavimento={pavimento}
        pagina={pagina}
      />
    </LimparAoSair>
  );
}

export default function Pagina({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} busca={searchParams} />
    </Suspense>
  );
}
