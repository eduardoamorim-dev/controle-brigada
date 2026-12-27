import {
  edificacoesParaEquipamentos,
  fichaDoEquipamento,
  historicoDoEquipamento,
} from "@/modulos/equipamentos/consulta";
import type { Data } from "@/modulos/equipamentos/regras";
import { ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import { situacaoNaRondaDoMes } from "@/modulos/etiquetas/leitura";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { alcanceDaEdificacao } from "@/modulos/organizacoes/servico";
import { inspecoesDoEquipamento } from "@/modulos/rondas/consulta";
import { enderecoDaRonda } from "@/modulos/rondas/endereco";
import { hojeDasRondas, mesDe } from "@/modulos/rondas/regras";

// O equipamento que está aberto na janela, por cima da lista. É o que a página
// antiga da ficha lia; agora quem pede é a página da lista, quando o endereço
// traz `item`. Este arquivo lê o banco, então ELE obtém a sessão, antes de
// qualquer leitura (CLAUDE.md): não recebe o ator de ninguém. Cada consulta
// corta de novo pelo alcance da pessoa: um id de outra empresa, ou de um
// prédio que ela não vê, devolve `null`.

/** O que a janela precisa para desenhar o equipamento inteiro. */
export type FichaAberta = NonNullable<
  Awaited<ReturnType<typeof lerFichaAberta>>
>;

export async function lerFichaAberta(
  id: string,
  /** O `etiqueta` do endereço, como veio: só vale se for um código de QR. */
  lido: unknown,
  hoje: Data,
) {
  // A sessão primeiro: a empresa e quem pede saem dela, nunca do endereço.
  const { ator } = await exigirContexto();
  if (!pode(ator, "equipamentos.ver")) return null;
  const ficha = await fichaDoEquipamento(ator, id, hoje);
  if (!ficha) return null;
  const [historico, edificacoes, rondas, alcance] = await Promise.all([
    historicoDoEquipamento(ator, id),
    // Para mover, ou para voltar ao uso em outro lugar.
    edificacoesParaEquipamentos(
      ator,
      ficha.situacao === "retirado" ? "excluir" : "editar",
    ),
    inspecoesDoEquipamento(ator, id),
    alcanceDaEdificacao(ator, ficha.edificacao.id),
  ]);
  // Veio de uma etiqueta: inspecionar passa a ser o primeiro botão, e o
  // código vai junto para a inspeção contar como aberta pelo QR.
  const etiquetaLida = ehCodigoDoQr(lido) ? lido : undefined;
  const noMes = etiquetaLida ? await situacaoNaRondaDoMes(ator, id) : null;
  const jaNoMes =
    noMes && !noMes.pendente
      ? {
          href: enderecoDaRonda(noMes.rondaId, { inspecao: noMes.inspecaoId }),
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

  return {
    ficha,
    historico: historico ?? { eventos: [], temMais: false },
    edificacoes,
    rondas,
    veInspecoes: Boolean(alcance && pode(ator, "rondas.ver", alcance)),
    inspecionarNa,
    etiquetaLida,
    jaNoMes,
    podeEtiquetar: Boolean(
      alcance && pode(ator, "equipamentos.etiquetas", alcance),
    ),
  };
}
