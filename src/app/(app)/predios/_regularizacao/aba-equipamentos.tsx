import { FireExtinguisher } from "lucide-react";
import { redirect } from "next/navigation";
import {
  edificacoesParaEquipamentos,
  listarEquipamentos,
  ultimaEmpresa,
} from "@/modulos/equipamentos/consulta";
import {
  buscaVaiAoEndereco,
  type EstadoDaLista,
  enderecoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import { hojeEmBrasilia, POR_PAGINA } from "@/modulos/equipamentos/regras";
import { estruturaPronta } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { estadoDaAbaEquipamentos } from "@/modulos/predios/endereco";
import { EstadoVazio } from "@/ui/estado-vazio";
import {
  estadoDaTela,
  filtrosDoEstado,
} from "../../equipamentos/estado-da-lista";
import { lerFichaAberta } from "../../equipamentos/ficha-aberta";
import { ListaDeEquipamentos } from "../../equipamentos/lista-de-equipamentos";

/**
 * A aba Equipamentos da ficha: a lista de Equipamentos com o prédio travado.
 * Quem chama já leu a ficha e parou se ela veio nula (prédio que a pessoa não
 * abre não chega aqui).
 */
export async function AbaDeEquipamentos({
  predioId,
  base,
  busca,
}: {
  predioId: string;
  /** O endereço da aba: a lista escreve os filtros dela a partir dele. */
  base: string;
  busca: Record<string, string | string[] | undefined>;
}) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  const lido = estadoDaAbaEquipamentos(predioId, busca);
  if (!lido || !pode(ator, "equipamentos.ver")) return null;
  const estado = estadoDaTela(lido);
  const fixo = estado.edificacaoId as string;

  // O prédio não vai ao endereço: quem o fixa é o servidor.
  const enderecoDaAba = (e: EstadoDaLista) =>
    enderecoDaLista({ ...e, unidadeId: null, edificacaoId: null }, base);
  // Um link que chega com CPF na busca: o leitor a descarta, mas o número
  // ficaria na barra e no histórico.
  if (![busca.busca ?? []].flat().every(buscaVaiAoEndereco)) {
    redirect(enderecoDaAba(estado));
  }

  const hoje = hojeEmBrasilia();
  const [resultado, doFiltro, doCadastro, empresa, montada, lida] =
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
      estado.item ? lerFichaAberta(estado.item, busca.etiqueta, hoje) : null,
    ]);

  if (estado.pagina > 0 && resultado.itens.length === 0) {
    redirect(
      enderecoDaAba({
        ...estado,
        pagina: Math.max(0, Math.ceil(resultado.total / POR_PAGINA) - 1),
      }),
    );
  }

  // Prédio sem equipamento nenhum, nem retirado: a tabela vazia da lista só
  // falaria dos retirados. Só dá para dizer sem filtro no endereço.
  const semNenhum =
    !estado.tipo &&
    !estado.situacao &&
    !estado.localId &&
    !estado.aba &&
    !estado.busca &&
    !estado.item &&
    resultado.total === 0 &&
    (
      await listarEquipamentos(
        ator,
        null,
        { edificacaoId: fixo, situacao: "retirado" },
        { hoje },
      )
    ).total === 0;
  if (semNenhum) {
    return (
      <EstadoVazio
        icone={FireExtinguisher}
        titulo="Nenhum equipamento neste prédio"
        texto="Os equipamentos são cadastrados na tela de Equipamentos."
      />
    );
  }

  return (
    <ListaDeEquipamentos
      resultado={resultado}
      estado={estado}
      base={base}
      predioFixo={fixo}
      // O "nenhum na empresa inteira" é da tela de Equipamentos.
      semNenhum={false}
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
      // Aberto por link, o equipamento pode ser de outro prédio que a pessoa
      // também vê: aqui ele conta como não encontrado.
      aberta={lida?.ficha.edificacao.id === fixo ? lida : null}
    />
  );
}
