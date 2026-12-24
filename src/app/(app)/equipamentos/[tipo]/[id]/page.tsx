import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  edificacoesParaEquipamentos,
  fichaDoEquipamento,
  historicoDoEquipamento,
  ultimaEmpresa,
} from "@/modulos/equipamentos/consulta";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import { situacaoNaRondaDoMes } from "@/modulos/etiquetas/leitura";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { inspecoesDoEquipamento } from "@/modulos/rondas/consulta";
import { hojeDasRondas, mesDe } from "@/modulos/rondas/regras";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../../loading";
import { SemAcesso } from "../../../sem-acesso";
import { tipoDoEndereco } from "../../tipos";
import { Ficha } from "./ficha";

export const metadata: Metadata = { title: "Equipamento" };

type Busca = PageProps<"/equipamentos/[tipo]/[id]">["searchParams"];
type Parametros = PageProps<"/equipamentos/[tipo]/[id]">["params"];

async function Conteudo({
  parametros,
  busca,
}: {
  parametros: Parametros;
  busca: Busca;
}) {
  const { ator } = await exigirContexto();
  const { tipo, id } = await parametros;
  if (!pode(ator, "equipamentos.ver")) return <SemAcesso />;
  const qual = tipoDoEndereco(tipo);
  if (!qual) notFound();
  const hoje = hojeEmBrasilia();
  const ficha = await fichaDoEquipamento(ator, id, hoje);
  if (!ficha || ficha.tipo !== qual) notFound();
  const [historico, empresa, edificacoes, rondas] = await Promise.all([
    historicoDoEquipamento(ator, id),
    ultimaEmpresa(ator),
    // Para mover, ou para voltar ao uso em outro lugar.
    edificacoesParaEquipamentos(
      ator,
      ficha.situacao === "retirado" ? "excluir" : "editar",
    ),
    inspecoesDoEquipamento(ator, id),
  ]);
  const alcance = await alcanceDaEdificacao(ator, ficha.edificacao.id);
  // Veio de uma etiqueta: inspecionar passa a ser o primeiro botão, e o
  // código vai junto para a inspeção contar como aberta pelo QR.
  const lido = (await busca).etiqueta;
  const etiqueta = ehCodigoDoQr(lido) ? lido : undefined;
  const noMes = etiqueta ? await situacaoNaRondaDoMes(ator, id) : null;
  const jaNoMes =
    noMes && !noMes.pendente
      ? {
          href: `/rondas/${noMes.rondaId}/inspecoes/${noMes.inspecaoId}`,
          em: new Date(noMes.em).toLocaleDateString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          }),
        }
      : undefined;
  const mes = mesDe(hojeDasRondas());
  // "Inspecionar agora": há ronda no mês e falta este equipamento.
  const inspecionarNa =
    rondas?.rondaId &&
    !rondas.inspecoes.some((i) => !i.substituida && i.mes === mes)
      ? rondas.rondaId
      : null;

  return (
    <LimparAoSair key={id}>
      <Ficha
        ficha={ficha}
        historico={historico ?? { eventos: [], temMais: false }}
        hoje={hoje}
        empresaAnterior={empresa ?? ""}
        edificacoes={edificacoes}
        rondas={rondas}
        veInspecoes={Boolean(alcance && pode(ator, "rondas.ver", alcance))}
        inspecionarNa={inspecionarNa}
        etiquetaLida={etiqueta}
        jaNoMes={jaNoMes}
        podeEtiquetar={Boolean(
          alcance && pode(ator, "equipamentos.etiquetas", alcance),
        )}
      />
    </LimparAoSair>
  );
}

export default function Pagina({
  params,
  searchParams,
}: PageProps<"/equipamentos/[tipo]/[id]">) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo parametros={params} busca={searchParams} />
    </Suspense>
  );
}
