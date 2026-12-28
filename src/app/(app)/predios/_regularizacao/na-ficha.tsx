import type { Data } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  type AbaDaFicha,
  type EstadoDaFicha,
  enderecoDaFicha,
} from "@/modulos/predios/endereco";
import {
  documentoPeloId,
  documentosQueVencem,
  listarDocumentos,
  listarProcessos,
  processoPeloId,
} from "@/modulos/regularizacao/consulta";
import {
  exigenciasDoPredio,
  vistoriasDoPredio,
} from "@/modulos/regularizacao/do-predio";
import {
  CHAVES_DOS_TIPOS,
  SITUACOES,
  TIPOS_DE_DOCUMENTO,
} from "@/modulos/regularizacao/regras";
import { FiltrosNoEndereco } from "../../rondas/filtros";
import { AbaDeEquipamentos } from "./aba-equipamentos";
import { OQueVence, ProcessosEmAndamento } from "./blocos-da-visao-geral";
import { TabelaDeDocumentos } from "./documentos";
import { NOME_DA_SITUACAO } from "./nomes";
import { PainelDeProcessos } from "./painel-de-processos";
import { PorProcesso } from "./por-processo";

// O que cada aba da ficha mostra e só o servidor sabe ler. Lê SÓ a aba pedida.
// Quem chama já leu a ficha, parou se ela veio nula e não pede aba que a
// pessoa não vê.

export async function ConteudoDaAba({
  aba,
  predio,
  estado,
  busca,
  veRegularizacao,
  gerir,
  hoje,
}: {
  aba: AbaDaFicha;
  predio: { id: string; nome: string; unidade: string };
  estado: EstadoDaFicha;
  busca: Record<string, string | string[] | undefined>;
  veRegularizacao: boolean;
  /** Cuida da regularização deste prédio e ele está em uso. */
  gerir: boolean;
  hoje: Data;
}) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  const id = predio.id;
  const ondeGerir = gerir ? [{ id, nome: predio.nome }] : [];
  const onde = { tipo: "ficha", edificacaoId: id } as const;
  // Aberto por link, o documento ou o processo pode ser de outro prédio que a
  // pessoa também vê. Ele nem sai do servidor.
  const deste = <T extends { edificacaoId: string }>(item: T | null) =>
    item?.edificacaoId === id ? item : null;

  if (aba === "equipamentos") {
    return (
      <AbaDeEquipamentos
        predioId={id}
        base={enderecoDaFicha(id, { aba: "equipamentos" })}
        busca={busca}
      />
    );
  }
  if (!veRegularizacao) return null;

  if (aba === "geral") {
    const [vencem, processos] = await Promise.all([
      documentosQueVencem(ator, { edificacaoId: id }, hoje),
      listarProcessos(ator, { edificacaoId: id }),
    ]);
    return (
      <>
        <OQueVence edificacaoId={id} documentos={vencem} />
        <ProcessosEmAndamento edificacaoId={id} processos={processos.itens} />
      </>
    );
  }

  if (aba === "documentos") {
    const filtros = {
      edificacaoId: id,
      tipo: estado.tipo ?? "",
      situacao: estado.situacao ?? "",
    };
    const [lista, aberto] = await Promise.all([
      listarDocumentos(ator, filtros, hoje),
      estado.documento
        ? documentoPeloId(ator, estado.documento)
        : Promise.resolve(null),
    ]);
    return (
      <>
        <FiltrosNoEndereco
          // Sem teto de largura: os filtros vão até a borda do conteúdo.
          largura=""
          filtros={[
            {
              nome: "tipo-doc",
              rotulo: "Tipo",
              valor: filtros.tipo,
              opcoes: [
                { valor: "", rotulo: "Todos" },
                ...CHAVES_DOS_TIPOS.map((t) => ({
                  valor: t,
                  rotulo: TIPOS_DE_DOCUMENTO[t],
                })),
              ],
            },
            {
              nome: "estado",
              rotulo: "Situação",
              valor: filtros.situacao,
              opcoes: [
                { valor: "", rotulo: "Em vigor" },
                ...SITUACOES.map((s) => ({
                  valor: s,
                  rotulo: NOME_DA_SITUACAO[s],
                })),
                { valor: "todos", rotulo: "Todos, com os antigos" },
              ],
            },
          ]}
        />
        <TabelaDeDocumentos
          itens={lista.itens}
          total={lista.total}
          temMais={lista.temMais}
          filtros={filtros}
          ondeGerir={ondeGerir}
          onde={onde}
          hoje={hoje}
          aberto={deste(aberto)}
        />
      </>
    );
  }

  if (aba === "processos") {
    const filtros = {
      edificacaoId: id,
      situacao: estado.situacao === "todos" ? "todos" : undefined,
    };
    const [lista, aberto] = await Promise.all([
      listarProcessos(ator, filtros),
      estado.processo
        ? processoPeloId(ator, estado.processo)
        : Promise.resolve(null),
    ]);
    return (
      <>
        <FiltrosNoEndereco
          // Sem teto de largura: os filtros vão até a borda do conteúdo.
          largura=""
          filtros={[
            {
              nome: "estado",
              rotulo: "Situação",
              valor: filtros.situacao ?? "",
              opcoes: [
                { valor: "", rotulo: "Sem os arquivados" },
                { valor: "todos", rotulo: "Todos, com os antigos" },
              ],
            },
          ]}
        />
        <PainelDeProcessos
          itens={lista.itens}
          total={lista.total}
          temMais={lista.temMais}
          filtros={filtros}
          ondeGerir={ondeGerir}
          onde={onde}
          hoje={hoje}
          aberto={deste(aberto)}
        />
      </>
    );
  }

  const dados =
    aba === "exigencias"
      ? await exigenciasDoPredio(ator, id)
      : aba === "vistorias"
        ? await vistoriasDoPredio(ator, id)
        : null;
  if (!dados || (aba !== "exigencias" && aba !== "vistorias")) return null;
  return (
    <PorProcesso
      o={aba}
      dados={dados}
      predio={`${predio.unidade} › ${predio.nome}`}
      hoje={hoje}
    />
  );
}
