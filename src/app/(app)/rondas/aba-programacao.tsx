import { ClipboardCheck, Plus } from "lucide-react";
import Link from "next/link";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import { estruturaDaEmpresa } from "@/modulos/estrutura/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { programacoes } from "@/modulos/rondas/consulta";
import type { AbaDeRondas } from "@/modulos/rondas/endereco";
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
import { ondePlanejo } from "./planejar/lugares";
import { ListaDaProgramacao } from "./programacao/lista";
import { mesPorExtenso, nomeDoMes, repeticaoNaTela } from "./textos";

// A ABA PROGRAMAÇÃO: o que se repete todo mês. É o que a página
// `/rondas/programacao` mostrava; esse endereço agora desvia para cá.

export async function AbaProgramacao({ abas }: { abas: AbaDeRondas[] }) {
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
    return {
      id: p.id,
      titulo: `${nome.nome} · ${p.unidade}`,
      texto: [
        `${repeticaoNaTela(p.repeticao)}, ${ate}`,
        p.edificacaoIds
          ? p.edificacaoIds.map((id) => predios.get(id) ?? "").join(", ")
          : "Todas as edificações",
        proximo &&
          `Próxima: ${mesPorExtenso(proximo).toLocaleLowerCase("pt-BR")}`,
      ]
        .filter(Boolean)
        .join(" · "),
      possoMudar: p.possoMudar,
      parar: {
        titulo: `Parar as rondas de ${nome.nome.toLocaleLowerCase("pt-BR")} de ${p.unidade}?`,
        texto: `A de ${nomeDoMes(atual)} continua até o fim do mês. Depois, ninguém mais será chamado a inspecionar estes equipamentos. O que já foi feito fica guardado.`,
      },
    };
  });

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
            href: "/rondas/planejar",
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
              <Link href="/rondas/planejar" className={classesDoBotao({})}>
                Planejar rondas
              </Link>
            )}
          </EstadoVazio>
        ) : (
          <ListaDaProgramacao linhas={linhas} />
        )}
      </div>
    </>
  );
}
