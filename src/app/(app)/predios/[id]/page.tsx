import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { hojeEmBrasilia } from "@/modulos/equipamentos/regras";
import {
  estruturaDaEmpresa,
  pessoasSoAqui,
} from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { podeAbrirPredios } from "@/modulos/predios/abas";
import {
  ABAS_DA_FICHA,
  type AbaDaFicha,
  lerEstadoDaFicha,
} from "@/modulos/predios/endereco";
import { fichaDoPredio } from "@/modulos/predios/ficha";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { SemAcesso } from "../../sem-acesso";
import { ConteudoDaAba } from "../_regularizacao/na-ficha";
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
  const busca = await searchParams;
  const estado = lerEstadoDaFicha(busca);
  // Aba que a pessoa não vê não existe: quem a pede cai na Visão geral.
  const abas = ABAS_DA_FICHA.filter((a) =>
    a === "geral" || a === "locais"
      ? true
      : a === "equipamentos"
        ? ficha.pode.verEquipamentos
        : ficha.pode.verRegularizacao,
  );
  const aba: AbaDaFicha = abas.includes(estado.aba) ? estado.aba : "geral";
  const emUso = !ficha.unidade.arquivado && !ficha.edificacao.arquivado;
  const gerir = ficha.pode.gerirRegularizacao && emUso;
  const hoje = hojeEmBrasilia();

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
        abas={abas}
        aba={aba}
        andares={aba === "locais" && estado.andares}
        hoje={hoje}
      >
        {aba !== "locais" && (
          <ConteudoDaAba
            aba={aba}
            predio={{
              id: ficha.edificacao.id,
              nome: ficha.edificacao.nome,
              unidade: ficha.unidade.nome,
            }}
            estado={estado}
            busca={busca}
            veRegularizacao={ficha.pode.verRegularizacao}
            gerir={gerir}
            hoje={hoje}
          />
        )}
      </FichaDoPredio>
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
