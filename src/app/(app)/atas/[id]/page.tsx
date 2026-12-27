import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  fichaDaAta,
  opcoesDaAta,
  textoDaVersao,
} from "@/modulos/atas/consulta";
import { lerVersaoDaAta } from "@/modulos/atas/endereco";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { Ficha } from "./ficha";

export const metadata: Metadata = { title: "Ata" };

type Props = PageProps<"/atas/[id]">;

async function Conteudo({ params, searchParams }: Props) {
  const { ator } = await exigirContexto();
  const { id } = await params;
  // Quem não a enxerga recebe o mesmo "não encontrado" de um id qualquer.
  const ficha = await fichaDaAta(ator, id);
  if (!ficha) notFound();

  // "?versao=2" mostra um texto que já foi substituído por retificação. Só
  // número inteiro de uma versão anterior; o resto cai na versão atual.
  const numero = lerVersaoDaAta(await searchParams);
  const anterior =
    numero !== null && numero < ficha.versaoDoTexto
      ? await textoDaVersao(ator, id, numero)
      : null;

  const opcoes = ficha.pode.mudarParticipantes ? await opcoesDaAta(ator) : null;

  return (
    <LimparAoSair key={id}>
      <Ficha
        ficha={ficha}
        pessoas={opcoes?.pessoas ?? []}
        anterior={
          anterior && numero !== null ? { ...anterior, versao: numero } : null
        }
      />
    </LimparAoSair>
  );
}

export default function Pagina(props: Props) {
  return (
    <Suspense fallback={<Carregando comBotao />}>
      <Conteudo {...props} />
    </Suspense>
  );
}
