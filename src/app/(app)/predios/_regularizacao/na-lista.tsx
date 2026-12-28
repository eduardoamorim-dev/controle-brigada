import type { Data } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import type { EstadoDePredios } from "@/modulos/predios/endereco";
import {
  documentoPeloId,
  listarDocumentos,
  listarProcessos,
  processoPeloId,
} from "@/modulos/regularizacao/consulta";
import {
  CHAVES_DOS_TIPOS,
  SITUACOES,
  TIPOS_DE_DOCUMENTO,
} from "@/modulos/regularizacao/regras";
import { FiltrosNoEndereco } from "../../rondas/filtros";
import { AbasDePredios } from "./abas-de-predios";
import { CabecalhoDaLista } from "./cabecalho-da-lista";
import { TabelaDeDocumentos } from "./documentos";
import { NOME_DA_SITUACAO } from "./nomes";
import { PainelDeProcessos } from "./painel-de-processos";

/** As abas Documentos e Processos da lista: os prédios todos, com filtro. */
export async function RegularizacaoNaLista({
  estado,
  hoje,
}: {
  estado: EstadoDePredios & { aba: "documentos" | "processos" };
  hoje: Data;
}) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  const filtros = {
    edificacaoId: estado.edificacaoId ?? "",
    tipo: estado.tipo ?? "",
    situacao: estado.situacao ?? "",
  };
  // Os processos arquivados entram com "Todos, com os antigos".
  const doProcesso = {
    edificacaoId: filtros.edificacaoId,
    situacao: filtros.situacao === "todos" ? "todos" : undefined,
  };
  const daAba = estado.aba === "documentos";
  // Os prédios do filtro vêm junto com os documentos, nas duas abas.
  const [lista, processos, documento, processo] = await Promise.all([
    listarDocumentos(ator, daAba ? filtros : {}, hoje),
    daAba ? null : listarProcessos(ator, doProcesso),
    daAba && estado.documento ? documentoPeloId(ator, estado.documento) : null,
    !daAba && estado.processo ? processoPeloId(ator, estado.processo) : null,
  ]);

  const variasUnidades =
    new Set(lista.edificacoes.map((e) => e.unidadeId)).size > 1;
  const nomeDo = (e: { unidade: string; nome: string }) =>
    variasUnidades ? `${e.unidade} › ${e.nome}` : e.nome;
  const ondeGerir = lista.edificacoes
    .filter((e) => e.gerir && !e.arquivada)
    .map((e) => ({ id: e.id, nome: nomeDo(e) }));

  const predio = {
    nome: "predio",
    rotulo: "Prédio",
    valor: filtros.edificacaoId,
    opcoes: [
      { valor: "", rotulo: "Todos" },
      ...lista.edificacoes.map((e) => ({
        valor: e.id,
        rotulo: nomeDo(e) + (e.arquivada ? " (arquivado)" : ""),
      })),
    ],
  };

  return (
    <>
      <CabecalhoDaLista
        aba={estado.aba}
        ondeGerir={ondeGerir}
        predioFiltrado={filtros.edificacaoId}
        hoje={hoje}
      />
      <div className="pt-4 md:pt-6">
        <AbasDePredios aba={estado.aba} predio={estado.edificacaoId}>
          <FiltrosNoEndereco
            // Sem teto de largura: os filtros vão até a borda do conteúdo.
            largura=""
            filtros={
              daAba
                ? [
                    predio,
                    {
                      nome: "tipo",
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
                      nome: "situacao",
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
                  ]
                : [
                    predio,
                    {
                      nome: "situacao",
                      rotulo: "Situação",
                      valor: filtros.situacao,
                      opcoes: [
                        { valor: "", rotulo: "Sem os arquivados" },
                        { valor: "todos", rotulo: "Todos, com os antigos" },
                      ],
                    },
                  ]
            }
          />
          {processos ? (
            <PainelDeProcessos
              itens={processos.itens}
              total={processos.total}
              temMais={processos.temMais}
              filtros={doProcesso}
              ondeGerir={ondeGerir}
              onde={{ tipo: "lista" }}
              hoje={hoje}
              aberto={processo}
            />
          ) : (
            <TabelaDeDocumentos
              itens={lista.itens}
              total={lista.total}
              temMais={lista.temMais}
              filtros={filtros}
              ondeGerir={ondeGerir}
              onde={{ tipo: "lista" }}
              hoje={hoje}
              aberto={documento}
            />
          )}
        </AbasDePredios>
      </div>
    </>
  );
}
