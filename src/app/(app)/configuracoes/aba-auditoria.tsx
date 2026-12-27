import {
  ACOES,
  AREAS,
  areasDe,
  type FiltrosDeAuditoria,
  podeExportarAuditoria,
  podeVerAuditoria,
} from "@/modulos/auditoria/catalogo";
import { listarAuditoria } from "@/modulos/auditoria/consulta";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import type {
  AbaDeConfiguracoes,
  FiltrosNoEndereco,
} from "@/modulos/organizacoes/endereco-de-configuracoes";
import { pode } from "@/modulos/organizacoes/pode";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import { Auditoria } from "./auditoria/auditoria";
import { FaixaDeAbas } from "./faixa-de-abas";
import { tituloDeConfiguracoes } from "./nomes-das-abas";

// A ABA AUDITORIA (o endereço `/empresa/auditoria` desvia para cá, com os
// filtros). Os filtros chegam já lidos pelo leitor do módulo: período, datas,
// pessoa, área e ação, sem nada torto. Duas conferências dependem de quem
// pede e ficam aqui: a área tem de ser uma das que o cargo deixa ver, e o
// filtro Pessoa pede "ver a brigada".
export async function AbaAuditoria({
  abas,
  pedidos,
}: {
  abas: AbaDeConfiguracoes[];
  pedidos: FiltrosNoEndereco;
}) {
  const { ator } = await exigirContexto();
  // `listarAuditoria` recusa com erro quem não pode: a conferência vem antes.
  if (!podeVerAuditoria(ator)) return <SemAcesso />;

  const filtros: FiltrosDeAuditoria = {
    periodo: pedidos.periodo,
    de: pedidos.de,
    ate: pedidos.ate,
  };
  const area = areasDe(ator).visiveis.find((a) => a === pedidos.area);
  if (area) {
    filtros.area = area;
    filtros.acao = pedidos.acao;
  }
  // Sem ver os nomes, o filtro Pessoa nem existe (o servidor recusaria).
  if (pedidos.pessoa && pode(ator, "brigada.ver", {})) {
    filtros.pessoa = pedidos.pessoa;
  }

  const dados = await listarAuditoria(ator, filtros);
  if (
    filtros.pessoa &&
    filtros.pessoa !== "sistema" &&
    !dados.pessoas?.some((p) => p.id === filtros.pessoa)
  ) {
    delete filtros.pessoa;
  }

  const acoes = filtros.area
    ? [
        ...new Set(
          Object.values(ACOES)
            .filter((a) => a.area === filtros.area)
            .map((a) => a.filtro),
        ),
      ]
    : [];

  return (
    <EntradaSuave>
      <LimparAoSair>
        <Auditoria
          titulo={tituloDeConfiguracoes(abas)}
          faixa={<FaixaDeAbas abas={abas} atual="auditoria" />}
          inicial={dados}
          filtros={filtros}
          acoes={acoes}
          hoje={hojeEmBrasilia()}
          nomeDaArea={area ? AREAS[area].nome : undefined}
          podeExportar={podeExportarAuditoria(ator)}
          abre={{
            equipamento: pode(ator, "equipamentos.ver"),
            inspecao: pode(ator, "rondas.ver"),
            ronda: pode(ator, "rondas.ver"),
            programacao: pode(ator, "rondas.ver"),
            checklist: pode(ator, "rondas.ver"),
            nc: pode(ator, "nao_conformidades.ver"),
            pessoas: pode(ator, "brigada.ver"),
            unidade: pode(ator, "empresa.estrutura"),
            edificacao: pode(ator, "empresa.estrutura"),
            cargo: pode(ator, "empresa.cargos", {}),
          }}
        />
      </LimparAoSair>
    </EntradaSuave>
  );
}
