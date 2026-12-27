import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  estruturaDaEmpresa,
  pessoasSoAqui,
} from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { podeAbrirPredios } from "@/modulos/predios/abas";
import { lerEstadoDaFicha } from "@/modulos/predios/endereco";
import { fichaDoPredio } from "@/modulos/predios/ficha";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { FichaDoPredio } from "./ficha";

export const metadata: Metadata = { title: "Prédio" };

type Props = PageProps<"/predios/[id]">;

async function Conteudo({ params, searchParams }: Props) {
  // A sessão vem antes de qualquer leitura (CLAUDE.md).
  const { ator } = await exigirContexto();
  if (!podeAbrirPredios(ator)) return <SemAcesso />;
  const { id } = await params;
  // Prédio que não existe, de outra empresa ou fora do alcance: tudo igual.
  // O arquivado só volta para quem mexe nele: o servidor filtra.
  const ficha = await fichaDoPredio(ator, id);
  if (!ficha) notFound();
  const estado = lerEstadoDaFicha(await searchParams);

  // Para "Mudar de unidade" e para o aviso do "Arquivar": só quem edita.
  const edita = ficha.pode.editar;
  const [unidades, soAqui] = edita
    ? await Promise.all([estruturaDaEmpresa(ator), pessoasSoAqui(ator)])
    : [[], {} as Record<string, number>];
  const estaUnidade = unidades.find((u) => u.id === ficha.unidade.id);

  return (
    <LimparAoSair key={id}>
      <FichaDoPredio
        unidade={{
          id: ficha.unidade.id,
          nome: ficha.unidade.nome,
          arquivada: ficha.unidade.arquivado,
        }}
        edificacao={ficha.edificacao}
        pode={ficha.pode}
        regularizacao={ficha.regularizacao}
        equipamentos={ficha.equipamentos}
        // Só muda de unidade quem edita a de agora e mais alguma.
        destinos={
          estaUnidade?.podeEditar
            ? unidades
                .filter((u) => u.podeEditar && u.id !== ficha.unidade.id)
                .map(({ id, nome }) => ({ id, nome }))
            : []
        }
        soAqui={soAqui[ficha.edificacao.id] ?? 0}
        // Só quem cuida da empresa inteira reativa a unidade.
        daEmpresa={pode(ator, "empresa.estrutura", {})}
        // Nesta primeira parte a ficha tem duas abas. As outras (documentos,
        // processos, exigências, vistorias, equipamentos) chegam depois; até
        // lá, quem as pede no endereço cai na Visão geral.
        aba={estado.aba === "locais" ? "locais" : "geral"}
        andares={estado.aba === "locais" && estado.andares}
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
