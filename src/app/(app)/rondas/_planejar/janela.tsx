import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { programacoes } from "@/modulos/rondas/consulta";
import {
  type EstadoDeRondas,
  enderecoDeRondas,
} from "@/modulos/rondas/endereco";
import { hojeDasRondas } from "@/modulos/rondas/regras";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { FormularioDeRonda } from "./formulario";
import { lugaresParaPlanejar } from "./lugares";

// A JANELA "PLANEJAR RONDAS" (e "Mudar programação"), LIDA NO SERVIDOR. As
// abas Rondas e Programação a põem na página quando o endereço pede
// (`planejar=1`, `mudar=<id>`). As guardas são as das duas páginas de antes:
// planejar pede `rondas.planejar` e uma unidade em que a pessoa planeje;
// mudar pede uma programação que ela possa mudar. Sem isso não há janela: a
// aba abre como se o endereço não pedisse nada.

export async function JanelaDePlanejar({ estado }: { estado: EstadoDeRondas }) {
  if (!estado.planejar && !estado.mudar) return null;
  // A sessão antes de qualquer leitura (regra do CLAUDE.md).
  const { ator } = await exigirContexto();
  const fechado = enderecoDeRondas({ ...estado, planejar: false, mudar: null });

  if (estado.mudar) {
    const achada = (await programacoes(ator)).find(
      (p) => p.id === estado.mudar,
    );
    if (!achada?.possoMudar) return null;
    const unidades = await lugaresParaPlanejar(ator);
    return (
      <LimparAoSair key={`${achada.id}:${achada.versao}`}>
        <FormularioDeRonda
          unidades={unidades}
          programados={[]}
          hoje={hojeDasRondas()}
          de={`${DO_TIPO[achada.tipo as Tipo].nome} · ${achada.unidade}`}
          fechado={fechado}
          mudando={{
            id: achada.id,
            versao: achada.versao,
            unidadeId: achada.unidadeId,
            tipo: achada.tipo,
            edificacaoIds: achada.edificacaoIds,
            repeticao: achada.repeticao,
            dia: achada.dia,
            definirPorPavimento: achada.definirPorPavimento,
          }}
        />
      </LimparAoSair>
    );
  }

  if (!pode(ator, "rondas.planejar")) return null;
  const [unidades, programadas] = await Promise.all([
    lugaresParaPlanejar(ator),
    programacoes(ator),
  ]);
  if (unidades.length === 0) return null;
  return (
    <LimparAoSair>
      <FormularioDeRonda
        unidades={unidades}
        programados={programadas.map((p) => `${p.unidadeId}:${p.tipo}`)}
        hoje={hojeDasRondas()}
        fechado={fechado}
        podeDistribuir={pode(ator, "rondas.distribuir")}
      />
    </LimparAoSair>
  );
}
