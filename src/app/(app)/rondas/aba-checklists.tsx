import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { DO_TIPO } from "@/modulos/equipamentos/regras";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { listarChecklists } from "@/modulos/rondas/consulta";
import type { AbaDeRondas } from "@/modulos/rondas/endereco";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { SemAcesso } from "../sem-acesso";
import { apelidoDe } from "./checklists/nomes";
import { FaixaDeAbas } from "./faixa-de-abas";
import { tituloDeRondas } from "./nomes-das-abas";

// A ABA CHECKLISTS (o endereço `/rondas/checklists` desvia para cá): uma tabela de seis
// linhas, uma por família, com o resumo que os cartões mostravam (itens,
// críticos e de quem é a versão). A linha inteira abre a página do checklist.
// No celular a tabela vira lista de duas linhas.

const dia = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

// As células de texto (o nome da família e "Mudado por … em …") quebram a
// linha em vez de cortar: o cartão de antes mostrava tudo, e a dica do
// `title` não aparece, porque o link cobre a linha. Não partem do `TD` do
// molde, que fixa a altura e proíbe a quebra (duas classes que se contradizem
// não se resolvem pela ordem em que são escritas).
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

// O link da primeira célula cobre a linha toda: um alvo só, do tamanho dela.
const LINHA_INTEIRA = "after:absolute after:inset-0";

export async function AbaChecklists({ abas }: { abas: AbaDeRondas[] }) {
  // A sessão antes de qualquer leitura (regra do CLAUDE.md).
  const { ator } = await exigirContexto();
  const checklists = await listarChecklists(ator);
  if (!checklists) return <SemAcesso />;

  const linhas = checklists.map((c) => ({
    tipo: c.tipo,
    nome: DO_TIPO[c.tipo].nome,
    href: `/rondas/checklists/${apelidoDe(c.tipo)}`,
    itens: c.itens,
    criticos: c.criticos,
    versao: c.padrao
      ? "Padrão"
      : [
          "Mudado",
          c.publicadoPor && `por ${c.publicadoPor}`,
          c.publicadoEm && `em ${dia.format(c.publicadoEm)}`,
        ]
          .filter(Boolean)
          .join(" "),
  }));

  return (
    <>
      <CabecalhoDaPagina titulo={tituloDeRondas(abas)} />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="checklists" />
        <div className="overflow-hidden rounded-cartao border border-borda bg-tela">
          {/* Computador e tablet: tabela. */}
          <table className={`${TABELA} max-md:hidden`}>
            <caption className="sr-only">
              Checklists por tipo de equipamento
            </caption>
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Tipo
                </th>
                <th scope="col" className={`${TH} w-24 text-right`}>
                  Itens
                </th>
                <th scope="col" className={`${TH} w-24 text-right`}>
                  Críticos
                </th>
                <th scope="col" className={`${TH} w-2/5`}>
                  Versão
                </th>
                <th className={`${TH} w-12 px-0`}>
                  <span className="sr-only">Abrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.tipo} className={`${TR} relative`}>
                  <td className={`${CELULA} font-medium`}>
                    <Link
                      href={l.href}
                      aria-label={`Ver checklist de ${l.nome}`}
                      className={LINHA_INTEIRA}
                    >
                      {l.nome}
                    </Link>
                  </td>
                  <td className={`${TD} text-right tabular-nums`}>{l.itens}</td>
                  <td className={`${TD} text-right tabular-nums`}>
                    {l.criticos}
                  </td>
                  <td className={`${CELULA} text-apoio`}>{l.versao}</td>
                  <td className={`${TD} px-0`}>
                    <ChevronRight
                      className="mx-auto size-4 text-apoio"
                      aria-hidden="true"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* Celular: duas linhas por família, a linha inteira é o alvo. */}
          <ul
            aria-label="Checklists por tipo de equipamento"
            className="md:hidden"
          >
            {linhas.map((l) => (
              <li
                key={l.tipo}
                className="relative flex min-h-16 items-center gap-3 border-b border-borda px-4 py-2 last:border-b-0 hover:bg-recuado"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={l.href}
                    aria-label={`Ver checklist de ${l.nome}`}
                    className={`${LINHA_INTEIRA} block font-medium wrap-anywhere`}
                  >
                    {l.nome}
                  </Link>
                  {/* Quebra a linha em vez de cortar: "Mudado por … em …" não
                    cabe em 390 e o cartão antigo mostrava inteiro. */}
                  <p className="text-sm text-apoio wrap-anywhere">
                    {l.itens} {l.itens === 1 ? "item" : "itens"}, {l.criticos}{" "}
                    {l.criticos === 1 ? "crítico" : "críticos"} · {l.versao}
                  </p>
                </div>
                <ChevronRight
                  className="size-4 shrink-0 text-apoio"
                  aria-hidden="true"
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
