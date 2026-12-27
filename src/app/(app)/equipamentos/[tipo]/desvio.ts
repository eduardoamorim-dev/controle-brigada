import {
  enderecoDaLista,
  LISTA_SEM_FILTRO,
  lerEstadoDaLista,
} from "@/modulos/equipamentos/endereco-da-lista";
import type { Tipo } from "@/modulos/equipamentos/regras";

// A LISTA POR TIPO VIROU FILTRO (T-135c). O endereço antigo era
// /equipamentos/<tipo>?unidade=&edificacao=&local=&situacao=&prazo= e continua
// em links de alertas, do painel e em favoritos. Aqui ele é traduzido para a
// lista única: o tipo vira `tipo`, `edificacao` vira `predio` e `prazo` vira a
// aba. Conta pura, sem banco: quem confere tudo de novo é a página da lista.

type Busca = Record<string, string | string[] | undefined>;

export function enderecoNovoDaLista(tipo: Tipo, busca: Busca): string {
  // A leitura da lista nova faz a limpeza: o que não for id, ou não estiver
  // numa lista fechada, some sem erro.
  const lido = lerEstadoDaLista({
    unidade: busca.unidade,
    predio: busca.edificacao,
    local: busca.local,
    situacao: busca.situacao,
    aba: busca.prazo,
  });
  return enderecoDaLista({ ...LISTA_SEM_FILTRO, ...lido, tipo });
}
