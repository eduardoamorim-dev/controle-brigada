"use client";

import { useRouter } from "next/navigation";
import type { Filtros } from "@/modulos/equipamentos/consulta";
import { Selecao } from "@/ui/selecao";
import type { EdificacaoParaEscolher } from "../escolher-local";
import { enderecoComFiltros } from "./filtros";

export type EdificacaoDoFiltro = EdificacaoParaEscolher & {
  unidadeId: string;
};

/** Unidade e Edificação. Com uma unidade só, ela não aparece. */
export function FiltrosDeLugar({
  edificacoes,
  filtros,
  aoMudar,
}: {
  edificacoes: EdificacaoDoFiltro[];
  filtros: Filtros;
  aoMudar: (filtros: Filtros) => void;
}) {
  const unidades = [
    ...new Map(edificacoes.map((e) => [e.unidadeId, e.unidade])),
  ];
  const daUnidade = edificacoes.filter(
    (e) => !filtros.unidadeId || e.unidadeId === filtros.unidadeId,
  );
  return (
    <>
      {unidades.length > 1 && (
        <Selecao
          rotulo="Unidade"
          value={filtros.unidadeId ?? ""}
          onChange={(e) =>
            aoMudar({
              ...filtros,
              unidadeId: e.target.value || undefined,
              edificacaoId: undefined,
              localId: undefined,
            })
          }
        >
          <option value="">Todas</option>
          {unidades.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </Selecao>
      )}
      <Selecao
        rotulo="Edificação"
        value={filtros.edificacaoId ?? ""}
        onChange={(e) =>
          aoMudar({
            ...filtros,
            edificacaoId: e.target.value || undefined,
            localId: undefined,
          })
        }
      >
        <option value="">Todas</option>
        {daUnidade.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nome}
          </option>
        ))}
      </Selecao>
    </>
  );
}

/** Na página dos cartões: mudar o filtro troca o endereço. */
export function FiltrosDosCartoes({
  edificacoes,
  filtros,
}: {
  edificacoes: EdificacaoDoFiltro[];
  filtros: Filtros;
}) {
  const router = useRouter();
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[repeat(2,minmax(0,var(--container-formulario)))]">
      <FiltrosDeLugar
        edificacoes={edificacoes}
        filtros={filtros}
        aoMudar={(f) =>
          router.replace(enderecoComFiltros("/equipamentos", f), {
            scroll: false,
          })
        }
      />
    </div>
  );
}
