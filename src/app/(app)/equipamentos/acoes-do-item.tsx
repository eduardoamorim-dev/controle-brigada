"use client";

import {
  Archive,
  ArrowRightLeft,
  ClipboardCheck,
  Pencil,
  Undo2,
  Wrench,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { voltarDaManutencao } from "@/modulos/equipamentos/acoes";
import type { Item } from "@/modulos/equipamentos/consulta";
import type { Data } from "@/modulos/equipamentos/regras";
import { useRecado } from "@/ui/recado";
import type { Acao } from "../empresa/estrutura/mais-acoes";
import type { EdificacaoParaEscolher } from "../escolher-local";
import { useEnvio } from "../use-envio";
import { dadosDe } from "./dialogo";
import {
  DialogoDeManutencao,
  DialogoDeRetirada,
  DialogoDeServico,
} from "./dialogos";
import { DialogoDeMover } from "./mover";
import { enderecoDe } from "./tipos";

export type DasJanelas = {
  hoje: Data;
  empresaAnterior: string;
  /** Onde a pessoa pode cadastrar e para onde pode mover. */
  edificacoes: EdificacaoParaEscolher[];
};

type Aberto = {
  o: "servico" | "mover" | "manutencao" | "retirar";
  item: Item;
  foco: HTMLElement | null;
};

/**
 * O que dá para fazer com um equipamento, na lista e na ficha: os itens do
 * "⋯" e as janelas que eles abrem.
 */
export function useAcoesDoItem(
  { hoje, empresaAnterior, edificacoes }: DasJanelas,
  /** O que a tela mostra agora. */
  atuais: Item[],
) {
  const router = useRouter();
  const recado = useRecado();
  const [aberto, setAberto] = useState<Aberto>();
  // A recusa que chegou depois de a janela fechar. Objeto novo a cada vez, para
  // a mesma frase ser anunciada de novo.
  const [naoGravou, setNaoGravou] = useState<{ frase: string }>();
  const avisarQueNaoGravou = (frase?: string) =>
    setNaoGravou(frase ? { frase } : undefined);
  const fechar = () => setAberto(undefined);
  const volta = useEnvio(voltarDaManutencao, (r) => {
    if (r.aviso) recado(r.aviso);
  });

  const abrir = (o: Aberto["o"], item: Item, foco: HTMLElement | null) => {
    setNaoGravou(undefined);
    setAberto({ o, item, foco });
  };

  /** Na ordem da especificação. `semServico` e `semEditar`: já há botão. */
  function acoesDe(
    item: Item,
    { semServico = false, semEditar = false } = {},
  ): Acao[] {
    if (item.situacao === "retirado") return [];
    const manutencao = item.situacao === "manutencao";
    const lista: (Acao | false)[] = [
      !semServico &&
        item.podeEditar &&
        item.prazos.length > 0 && {
          rotulo: "Registrar serviço",
          icone: ClipboardCheck,
          fazer: (foco) => abrir("servico", item, foco),
        },
      !semEditar &&
        item.podeEditar && {
          rotulo: "Editar",
          icone: Pencil,
          fazer: () =>
            router.push(`${enderecoDe(item.tipo)}/${item.id}/editar`),
        },
      item.podeEditar && {
        rotulo: "Mover",
        icone: ArrowRightLeft,
        fazer: (foco) => abrir("mover", item, foco),
      },
      item.podeEditar && {
        rotulo: manutencao ? "Voltou da manutenção" : "Enviar para manutenção",
        icone: manutencao ? Undo2 : Wrench,
        fazer: (foco) => {
          if (!manutencao) return abrir("manutencao", item, foco);
          // A recusa antiga não fica na frente da resposta deste envio.
          setNaoGravou(undefined);
          volta.enviar(dadosDe({ id: item.id, versao: String(item.versao) }));
        },
      },
      item.podeRetirar && {
        rotulo: "Retirar de uso",
        icone: Archive,
        perigo: true,
        fazer: (foco) => abrir("retirar", item, foco),
      },
    ];
    return lista.filter((a) => a !== false);
  }

  // A janela usa o item como está agora, não como estava ao abrir: depois de um
  // "já gravado", o segundo envio precisa da versão nova.
  const item =
    aberto && (atuais.find((i) => i.id === aberto.item.id) ?? aberto.item);

  const janelas = aberto && item && (
    <>
      {aberto.o === "servico" && (
        <DialogoDeServico
          itens={[item]}
          hoje={hoje}
          empresaAnterior={empresaAnterior}
          foco={aberto.foco}
          aoNaoGravar={avisarQueNaoGravou}
          aoFechar={fechar}
        />
      )}
      {aberto.o === "mover" && (
        <DialogoDeMover
          itens={[item]}
          edificacoes={edificacoes}
          foco={aberto.foco}
          aoNaoGravar={avisarQueNaoGravou}
          aoFechar={fechar}
        />
      )}
      {aberto.o === "manutencao" && (
        <DialogoDeManutencao
          item={item}
          empresaAnterior={empresaAnterior}
          foco={aberto.foco}
          aoNaoGravar={avisarQueNaoGravou}
          aoFechar={fechar}
        />
      )}
      {aberto.o === "retirar" && (
        <DialogoDeRetirada
          item={item}
          foco={aberto.foco}
          aoNaoGravar={avisarQueNaoGravou}
          aoFechar={fechar}
        />
      )}
    </>
  );

  return {
    acoesDe,
    abrir,
    janelas,
    /** Para a janela de lote, que mora na lista. */
    avisarQueNaoGravou,
    recusa: naoGravou?.frase ?? volta.recusa,
    resposta: naoGravou ?? volta.estado,
  };
}
