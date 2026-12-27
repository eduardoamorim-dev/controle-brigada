import { temAlertas } from "@/modulos/alertas/consulta";
import { podeVerAuditoria } from "@/modulos/auditoria/catalogo";
import { podeAbrirPessoas } from "@/modulos/organizacoes/pessoas";
import { type Ator, pode } from "@/modulos/organizacoes/pode";
import { tipoDePainel } from "@/modulos/painel/comece";
import { vePrediosNoMenu } from "@/modulos/predios/abas";
import { temRegularizacao } from "@/modulos/regularizacao/comum";
import { podeExportarRelatorio } from "@/modulos/relatorios/consulta";
import { RELATORIOS } from "@/modulos/relatorios/tipos";
import { podeLerChecklist } from "@/modulos/rondas/consulta";
import type { GrupoDoMenu, ItemDeMenu } from "./navegacao";

// O que o menu mostra. Isso é conforto, não segurança: cada página confere a
// permissão de novo.

// PROVISÓRIO, espera o dono: mostrar Programação e Checklists a quem não vê
// rondas mas pode abrir a página. Se o dono disser não, troque para `true`.
const PEDE_TAMBEM_VER_RONDAS = false;

export function gruposDoMenu(
  ator: Ator,
  /** Vem do banco: quem não tem permissão só o vê se está em algum. */
  temTreinamentos: boolean,
  /** Idem: quem não cuida das atas só o vê se participa de alguma. */
  temAtas: boolean,
  avisosPorLer = 0,
): GrupoDoMenu[] {
  const se = (vale: boolean, item: ItemDeMenu) => (vale ? [item] : []);
  const veRondas = pode(ator, "rondas.ver");
  const planejamento = !PEDE_TAMBEM_VER_RONDAS || veRondas;

  const grupos: GrupoDoMenu[] = [
    {
      itens: [
        { href: "/painel", rotulo: "Início", icone: "painel" },
        ...se(tipoDePainel(ator) === "cuida" && temAlertas(ator), {
          href: "/alertas",
          rotulo: "Alertas",
          icone: "alertas",
        }),
        // O mural é de todo cargo; sem cargo nenhum, não há o que ver.
        ...se(tipoDePainel(ator) !== "sem_cargo", {
          href: "/mural",
          rotulo: "Mural",
          icone: "mural",
          porLer: avisosPorLer,
        }),
      ],
    },
    {
      titulo: "Operação",
      itens: [
        ...se(pode(ator, "equipamentos.ver"), {
          href: "/equipamentos",
          rotulo: "Equipamentos",
          icone: "equipamentos",
        }),
        ...se(veRondas, { href: "/rondas", rotulo: "Rondas", icone: "rondas" }),
        ...se(pode(ator, "nao_conformidades.ver"), {
          href: "/nao-conformidades",
          rotulo: "Não-conformidades",
          icone: "nc",
        }),
      ],
    },
    {
      titulo: "Planejamento",
      itens: [
        ...se(temTreinamentos, {
          href: "/treinamentos",
          rotulo: "Treinamentos",
          icone: "treinamentos",
        }),
        ...se(temAtas, { href: "/atas", rotulo: "Atas", icone: "atas" }),
        // Ver ou cuidar dos documentos, em algum lugar.
        ...se(temRegularizacao(ator), {
          href: "/regularizacao",
          rotulo: "Regularização",
          icone: "regularizacao",
        }),
        ...se(planejamento && pode(ator, "rondas.planejar"), {
          href: "/rondas/programacao",
          rotulo: "Programação",
          icone: "programacao",
        }),
        ...se(planejamento && podeLerChecklist(ator), {
          href: "/rondas/checklists",
          rotulo: "Checklists",
          icone: "checklists",
        }),
      ],
    },
    {
      // A brigada é a lista de Pessoas, na aba "Brigada". "Brigada por lugar"
      // saiu do menu: o filtro de lugar da lista faz o mesmo recorte.
      titulo: "Brigada",
      itens: [
        ...se(podeAbrirPessoas(ator), {
          href: "/pessoas",
          rotulo: "Pessoas",
          icone: "pessoas",
        }),
      ],
    },
    {
      titulo: "Empresa",
      itens: [
        // Só na empresa inteira, como a página e a gravação.
        ...se(pode(ator, "empresa.dados", {}), {
          href: "/empresa/dados",
          rotulo: "Dados da empresa",
          icone: "empresa",
        }),
        // Quem via "Estrutura" ou "Regularização" no menu (ver o módulo).
        ...se(vePrediosNoMenu(ator), {
          href: "/predios",
          rotulo: "Prédios",
          icone: "estrutura",
        }),
        ...se(pode(ator, "empresa.cargos", {}), {
          href: "/empresa/cargos",
          rotulo: "Cargos",
          icone: "cargos",
        }),
        ...se(
          RELATORIOS.some((q) => podeExportarRelatorio(ator, q)),
          { href: "/relatorios", rotulo: "Relatórios", icone: "relatorios" },
        ),
        ...se(podeVerAuditoria(ator), {
          href: "/empresa/auditoria",
          rotulo: "Auditoria",
          icone: "auditoria",
        }),
      ],
    },
  ];
  // Grupo sem item permitido some inteiro.
  return grupos.filter((g) => g.itens.length > 0);
}
