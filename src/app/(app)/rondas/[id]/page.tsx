import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { temEtiquetaNaRonda } from "@/modulos/etiquetas/leitura";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import {
  esperandoVoce,
  inspecaoSalva,
  telaDaRonda,
  telaDeDistribuicao,
} from "@/modulos/rondas/consulta";
import { enderecoDaRonda, lerEstadoDaRonda } from "@/modulos/rondas/endereco";
import { chaveLocalDe } from "@/modulos/rondas/pacote";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { Ronda } from "./ronda";

export const metadata: Metadata = { title: "Ronda" };

type Props = PageProps<"/rondas/[id]">;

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
  // O filtro, o pavimento, a página e as duas janelas moram no endereço; o
  // leitor do módulo ignora o que vier torto.
  const estado = lerEstadoDaRonda(await busca);
  const { mostrar, pagina } = estado;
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
  let pavimento = estado.pavimento ?? "meus";
  const tela = await ver(pavimento);
  if (tela && "grupos" in tela && tela.meusVazio) pavimento = "todos";
  if (!tela) notFound();
  // "Ir para o próximo", vindo da inspeção. O `ir` sempre sai do endereço, para
  // uma atualização sozinha não levar ninguém a uma inspeção depois.
  if (estado.ir === "proximo") {
    let destino = enderecoDaRonda(id);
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
  const podeDistribuir = pode(ator, "rondas.distribuir");
  const [esperam, temEtiqueta, inspecao, distribuicao] = await Promise.all([
    esperandoVoce(ator, id),
    // Com etiqueta colada, ler passa a ser o botão principal.
    temEtiquetaNaRonda(ator, id),
    // AS DUAS JANELAS, quando o endereço pede. As guardas são as das páginas
    // de antes: a inspeção tem de ser desta ronda, e distribuir pede a
    // permissão e a ronda aberta. Sem isso a ronda abre sem a janela.
    estado.inspecao ? inspecaoSalva(ator, estado.inspecao) : null,
    estado.distribuir && podeDistribuir && tela.aberta
      ? telaDeDistribuicao(ator, id)
      : null,
  ]);

  return (
    <LimparAoSair key={id}>
      <Ronda
        tela={tela}
        esperam={esperam}
        temEtiqueta={temEtiqueta}
        usuarioId={ator.usuarioId}
        chaveLocal={chaveLocalDe(ator)}
        podeDistribuir={podeDistribuir}
        inspecao={inspecao?.rondaId === id ? inspecao : null}
        distribuicao={distribuicao ?? null}
        estado={{ ...estado, ir: null }}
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
