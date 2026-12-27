import { ClipboardCheck, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { programacoes } from "@/modulos/rondas/consulta";
import {
  type AbaDeRondas,
  type EstadoDeRondas,
  enderecoDeRondas,
} from "@/modulos/rondas/endereco";
import {
  hojeDasRondas,
  mesDe,
  somarAoMes,
  temRondaNoMes,
} from "@/modulos/rondas/regras";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { SemAcesso } from "../sem-acesso";
import { FaixaDeAbas } from "./faixa-de-abas";
import { tituloDeRondas } from "./nomes-das-abas";
import { JanelaDePlanejar } from "./planejar/janela";
import { ondePlanejo } from "./planejar/lugares";
import { ListaDaProgramacao } from "./programacao/lista";
import { mesPorExtenso, nomeDoMes, repeticaoNaTela } from "./textos";

// A ABA PROGRAMAÇÃO: o que se repete todo mês. É o que a página
// `/rondas/programacao` mostrava; esse endereço agora desvia para cá. No
// computador é uma tabela; "Planejar rondas" e "Mudar" abrem em janela, pelo
// endereço (`planejar=1`, `mudar=<id>`).

export async function AbaProgramacao({
  estado,
  abas,
}: {
  estado: EstadoDeRondas;
  abas: AbaDeRondas[];
}) {
  // A sessão antes de qualquer leitura (regra do CLAUDE.md).
  const { ator } = await exigirContexto();
  if (!pode(ator, "rondas.ver") && !pode(ator, "rondas.planejar")) {
    return <SemAcesso />;
  }
  const [lista, unidades] = await Promise.all([
    programacoes(ator),
    estruturaDaEmpresa(ator),
  ]);
  const predios = new Map(
    unidades.flatMap((u) => u.edificacoes.map((e) => [e.id, e.nome])),
  );
  const atual = mesDe(hojeDasRondas());
  const planeja = ondePlanejo(ator, unidades).length > 0;

  const linhas = lista.map((p) => {
    const nome = DO_TIPO[p.tipo as Tipo];
    const proximo = Array.from({ length: 12 }, (_, i) =>
      somarAoMes(atual, i + 1),
    ).find((m) => temRondaNoMes(p, m));
    const ate = p.dia ? `até o dia ${p.dia}` : "até o último dia";
    const edificacoes = p.edificacaoIds
      ? p.edificacaoIds.map((id) => predios.get(id) ?? "").join(", ")
      : "Todas as edificações";
    const proxima = proximo
      ? mesPorExtenso(proximo).toLocaleLowerCase("pt-BR")
      : "";
    return {
      id: p.id,
      titulo: `${nome.nome} · ${p.unidade}`,
      // A linha do celular, numa frase só, como sempre foi.
      texto: [
        `${repeticaoNaTela(p.repeticao)}, ${ate}`,
        edificacoes,
        proxima && `Próxima: ${proxima}`,
      ]
        .filter(Boolean)
        .join(" · "),
      // Os mesmos pedaços, separados, para as colunas da tabela.
      tipo: nome.nome,
      unidade: p.unidade ?? "",
      repete: repeticaoNaTela(p.repeticao),
      ate,
      edificacoes,
      proxima,
      mudar: enderecoDeRondas({ aba: "programacao", mudar: p.id }),
      possoMudar: p.possoMudar,
      parar: {
        titulo: `Parar as rondas de ${nome.nome.toLocaleLowerCase("pt-BR")} de ${p.unidade}?`,
        texto: `A de ${nomeDoMes(atual)} continua até o fim do mês. Depois, ninguém mais será chamado a inspecionar estes equipamentos. O que já foi feito fica guardado.`,
      },
    };
  });

  const planejar = enderecoDeRondas({ aba: "programacao", planejar: true });
  return (
    <>
      <CabecalhoDaPagina
        titulo={tituloDeRondas(abas)}
        // Lista vazia: o botão fica só no estado vazio.
        primario={
          planeja &&
          linhas.length > 0 && {
            rotulo: "Planejar rondas",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            href: planejar,
          }
        }
      />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="programacao" />
        {linhas.length === 0 ? (
          <EstadoVazio
            icone={ClipboardCheck}
            titulo="Nada se repete por enquanto"
            texto="Escolha o que inspecionar e o sistema cria a lista todo mês."
          >
            {planeja && (
              <Link
                href={planejar}
                scroll={false}
                className={classesDoBotao({})}
              >
                Planejar rondas
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <ListaDaProgramacao linhas={linhas} />
        )}
      </div>
      {/* A janela lê o banco por conta própria: a lista não espera por ela. */}
      <Suspense fallback={null}>
        <JanelaDePlanejar estado={estado} />
      </Suspense>
    </>
  );
}
