"use client";

import { Archive } from "lucide-react";
import { useState } from "react";
import type { EstadoDePessoas } from "@/modulos/organizacoes/endereco-de-pessoas";
import type { NoDaBrigada } from "@/modulos/organograma/consulta";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Etiqueta } from "@/ui/etiqueta";

/** O que `brigadaPorLugar` devolve: a árvore e o que a tela diz sobre ela. */
export type ArvoreDaBrigada = {
  nos: NoDaBrigada[];
  /** A empresa tem lugares e cargos demais: a árvore veio incompleta. */
  cortado: boolean;
  veOutrasPessoas: boolean;
};

/**
 * O recorte que a pessoa escolheu, já no formato do endereço de Pessoas: a aba
 * Brigada, o lugar EXATO (`lugar`) e, se quis, um cargo dele. Com `lugar`, a
 * lista conta só quem tem cargo dado naquele lugar, como a árvore conta: o
 * número que se vê aqui é o total da lista que abre.
 */
export type RecorteDoLugar = Pick<
  EstadoDePessoas,
  "aba" | "lugar" | "unidadeId" | "edificacaoId" | "cargoId"
>;

const LUGAR_DO_TIPO = {
  empresa: "empresa",
  unidade: "unidade",
  edificacao: "predio",
} as const;

/** O recorte de um nó da árvore, com ou sem um cargo dele. */
export const recorteDoNo = (
  no: Pick<NoDaBrigada, "tipo" | "unidadeId" | "edificacaoId">,
  cargoId: string | null = null,
): RecorteDoLugar => ({
  aba: "brigada",
  lugar: LUGAR_DO_TIPO[no.tipo],
  unidadeId: no.unidadeId,
  edificacaoId: no.edificacaoId,
  cargoId,
});

/**
 * O nome do lugar exato que está filtrando a lista, para o aviso da barra.
 * `null` quando não há recorte exato. O lugar pode não estar na árvore (veio
 * cortada, ou o endereço é velho): aí o aviso fala do lugar sem dar nome.
 */
export function nomeDoRecorte(
  nos: NoDaBrigada[],
  estado: Pick<EstadoDePessoas, "lugar" | "unidadeId" | "edificacaoId">,
): string | null {
  if (!estado.lugar) return null;
  if (estado.lugar === "empresa") return "Empresa inteira";
  const no = nos.find(
    (n) =>
      LUGAR_DO_TIPO[n.tipo] === estado.lugar &&
      n.unidadeId === estado.unidadeId &&
      (estado.lugar === "unidade" || n.edificacaoId === estado.edificacaoId),
  );
  return no ? nomeDoNo(no) : "este lugar";
}

// Os mesmos limites da tela antiga "Brigada por lugar": com a árvore no teto
// do servidor, mostrar tudo de uma vez daria uma janela de dois mil botões.
const LUGARES_POR_VEZ = 50;
const CARGOS_POR_LUGAR = 8;

// O recuo de cada nível: empresa, unidade, prédio. Lista recuada funciona no
// celular, onde um desenho de caixas e linhas não caberia.
const RECUO = ["", "pl-6", "pl-12"] as const;

const quantas = (n: number, uma: string, varias = `${uma}s`) =>
  `${n} ${n === 1 ? uma : varias}`;

/**
 * O prédio leva a unidade junto: o nó da unidade pode não vir (ninguém tem
 * cargo na unidade toda), e o prédio ainda precisa dizer de onde é.
 */
export function nomeDoNo(
  no: Pick<NoDaBrigada, "tipo" | "nome" | "unidadeNome">,
) {
  if (no.tipo === "empresa") return "Empresa inteira";
  const nome = no.nome ?? "Lugar sem nome";
  return no.tipo === "edificacao" && no.unidadeNome
    ? `${no.unidadeNome} › ${nome}`
    : nome;
}

const ALVO =
  "rounded-controle text-left hover:bg-recuado focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta";

/**
 * A brigada por lugar, que era a tela `/brigada`: cada lugar com quantas
 * pessoas têm cargo dado exatamente ali, e os cargos dali com a conta de cada
 * um. Os números contam só as pessoas que quem olha pode ver. Tocar num lugar
 * (ou num cargo do lugar) filtra a lista de Pessoas e fecha a janela.
 */
export function JanelaPorLugar({
  aberta,
  aoFechar,
  arvore,
  aoEscolher,
  devolverFocoA,
}: {
  aberta: boolean;
  aoFechar: () => void;
  arvore: ArvoreDaBrigada;
  aoEscolher: (recorte: RecorteDoLugar) => void;
  devolverFocoA?: HTMLElement | null;
}) {
  const { nos, cortado, veOutrasPessoas } = arvore;
  const [mostrar, setMostrar] = useState(LUGARES_POR_VEZ);
  const naTela = nos.slice(0, mostrar);
  const faltam = nos.length - naTela.length;

  return (
    <Dialogo
      aberto={aberta}
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      largura="detalhe"
      titulo="Brigada por lugar"
      texto={
        veOutrasPessoas
          ? "Quem tem cargo em cada lugar da empresa. Os números contam só as pessoas que você pode ver. Toque num lugar para ver as pessoas."
          : "Você vê só os seus cargos e os lugares em que eles valem."
      }
      rodape={
        <Botao variante="secundario" onClick={aoFechar}>
          Fechar
        </Botao>
      }
    >
      {cortado && (
        <output className="block text-atencao">
          A empresa tem lugares e cargos demais para uma tela só: a lista abaixo
          está incompleta.
        </output>
      )}
      {nos.length === 0 ? (
        <p className="text-apoio">
          {veOutrasPessoas
            ? "Nenhum cargo para mostrar. Quando alguém receber um cargo, o lugar aparece aqui."
            : "Você ainda não tem um cargo. Fale com quem administra a empresa."}
        </p>
      ) : (
        <ul
          data-por-lugar
          aria-label={quantas(nos.length, "lugar", "lugares")}
          className="divide-y divide-borda rounded-cartao border border-borda"
        >
          {naTela.map((no) => {
            const nome = nomeDoNo(no);
            const outrosCargos = no.cargos.length - CARGOS_POR_LUGAR;
            return (
              <li
                key={`${no.unidadeId ?? ""}/${no.edificacaoId ?? ""}`}
                data-lugar
                className={cn("grid grid-cols-1 gap-1 p-3", RECUO[no.nivel])}
              >
                <button
                  type="button"
                  aria-label={`${nome}: ${quantas(no.pessoas, "pessoa")}. Ver as pessoas`}
                  onClick={() => aoEscolher(recorteDoNo(no))}
                  className={cn(
                    ALVO,
                    "flex min-h-comando flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5",
                  )}
                >
                  <span className="min-w-0 font-medium wrap-anywhere">
                    {nome}
                  </span>
                  <span className="flex items-center gap-2 text-apoio">
                    {no.arquivado && (
                      <Etiqueta tom="neutra" icone={Archive}>
                        Lugar arquivado
                      </Etiqueta>
                    )}
                    <span data-conta className="tabular-nums">
                      {quantas(no.pessoas, "pessoa")}
                    </span>
                  </span>
                </button>
                {/* Cada cargo abre a lista já filtrada por ele, neste lugar. */}
                {no.cargos.length > 0 && (
                  <ul className="flex flex-wrap gap-1 pl-3">
                    {no.cargos.slice(0, CARGOS_POR_LUGAR).map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          aria-label={`${c.nome} em ${nome}: ${quantas(c.pessoas, "pessoa")}. Ver as pessoas`}
                          onClick={() => aoEscolher(recorteDoNo(no, c.id))}
                          className={cn(
                            ALVO,
                            "min-h-comando px-2 py-1 text-apoio wrap-anywhere",
                          )}
                        >
                          <span className="text-tinta underline underline-offset-4">
                            {c.nome}
                          </span>
                          {" · "}
                          <span data-conta className="tabular-nums">
                            {c.pessoas}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {outrosCargos > 0 && (
                  <p className="pl-5 text-apoio">
                    Mais {quantas(outrosCargos, "cargo")}: toque no lugar e
                    escolha no filtro de cargo.
                  </p>
                )}
                {/* Só acontece com a árvore cortada: a contagem do lugar
                    continua certa, a lista de cargos é que parou. */}
                {no.cargosIncompletos && (
                  <p className="pl-5 text-atencao">
                    A lista de cargos deste lugar está incompleta. Toque no
                    lugar para ver todos.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {faltam > 0 && (
        <div className="grid grid-cols-1 justify-items-start gap-2">
          <p className="text-apoio">
            Mostrando {naTela.length} de{" "}
            {quantas(nos.length, "lugar", "lugares")}.
          </p>
          <Botao
            variante="secundario"
            onClick={() => setMostrar((m) => m + LUGARES_POR_VEZ)}
          >
            Ver mais lugares
          </Botao>
        </div>
      )}
    </Dialogo>
  );
}
