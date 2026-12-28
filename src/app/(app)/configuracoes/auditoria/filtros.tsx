"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useOptimistic, useState, useTransition } from "react";
import type { FiltrosDeAuditoria } from "@/modulos/auditoria/catalogo";
import { enderecoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Selecao } from "@/ui/selecao";

const PERIODO = [
  ["30", "Últimos 30 dias"],
  ["hoje", "Hoje"],
  ["7", "Últimos 7 dias"],
  ["12m", "Últimos 12 meses"],
  ["tudo", "Desde o começo"],
  ["datas", "Escolher datas"],
];

// A grade dos seletores, pela largura do contêiner (o painel de filtros),
// por quantos seletores há e por haver ou não o "Limpar filtros". Estreito:
// um por linha. Depois dois a dois. Depois três por linha, cada um com até
// 15rem. O "Limpar filtros" nunca fica sozinho numa linha: ou entra no fim da
// linha dos seletores, ou ocupa a casa ao lado do último (com quatro
// seletores, a segunda linha é Ação e Limpar). Só na pilha de um por linha,
// e na de quatro seletores dois a dois, ele vai para o pé.
const GRADE: Record<string, string> = {
  "2": "@[24rem]:grid-cols-[repeat(2,minmax(0,15rem))]",
  "2+": "@[24rem]:grid-cols-[repeat(2,minmax(0,15rem))] @[30rem]:grid-cols-[repeat(2,minmax(0,15rem))_auto]",
  "3": "@[24rem]:grid-cols-2 @[31rem]:grid-cols-[repeat(3,minmax(0,15rem))]",
  "3+": "@[24rem]:grid-cols-2 @[41rem]:grid-cols-[repeat(3,minmax(0,15rem))_auto]",
  "4+": "@[24rem]:grid-cols-2 @[31rem]:grid-cols-[repeat(3,minmax(0,15rem))] @[52rem]:grid-cols-[repeat(4,minmax(0,15rem))_auto]",
};
// De onde o "Limpar filtros" passa a ter casa na grade: aparece ali, e o do
// pé dos filtros some.
const LIMPAR_NA_LINHA: Record<number, string> = {
  2: "@[30rem]:block",
  3: "@[24rem]:block",
  4: "@[31rem]:block",
};
const LIMPAR_NO_PE: Record<number, string> = {
  2: "@[30rem]:hidden",
  3: "@[24rem]:hidden",
  4: "@[31rem]:hidden",
};

/** Os filtros ficam no endereço; o texto da busca, não. */
export function Filtros({
  filtros,
  areas,
  acoes,
  pessoas,
  desdeOComeco,
  escolhendo,
  aoEscolherDatas,
  aoMudar,
}: {
  filtros: FiltrosDeAuditoria;
  areas: { id: string; nome: string }[];
  acoes: string[];
  pessoas: { id: string; nome: string; suspensa: boolean }[] | null;
  /** A busca foi estendida: a lista não é mais a do período do endereço. */
  desdeOComeco: boolean;
  /** "Escolher datas" aberto e ainda não aplicado. */
  escolhendo: boolean;
  aoEscolherDatas: (abrir: boolean) => void;
  /** Mudar qualquer filtro limpa a busca. */
  aoMudar: () => void;
}) {
  const router = useRouter();
  const [mudando, iniciar] = useTransition();
  // O que foi escolhido aparece já, e a próxima escolha soma com ele, mesmo
  // antes de a página responder.
  const [pedidos, setPedidos] = useOptimistic(filtros);
  const [erro, setErro] = useState<{ texto: string; vez: number }>();
  const periodo = escolhendo
    ? "datas"
    : desdeOComeco
      ? "tudo"
      : (pedidos.periodo ?? "30");

  const comAcao = Boolean(filtros.area && pedidos.area === filtros.area);
  const seletores = 2 + (pessoas ? 1 : 0) + (comAcao ? 1 : 0);
  // Com a Ação à vista há sempre uma área escolhida, logo há o que limpar.
  const temLimpar = comAcao || Object.values(filtros).some(Boolean);

  // "Limpar filtros" tem dois lugares e só um aparece: no fim da linha dos
  // seletores quando cabe; senão no pé, depois das datas, para não ficar
  // entre um filtro e outro.
  // A classe vai num invólucro: no próprio link, o `hidden` perderia para o
  // `inline-flex` do botão.
  const limpar = (className: string) =>
    temLimpar && (
      <div className={className}>
        <Link
          href={enderecoDeConfiguracoes({ aba: "auditoria" })}
          onNavigate={() => {
            aoEscolherDatas(false);
            aoMudar();
          }}
          className={classesDoBotao({
            variante: "discreto",
            tamanho: "grande",
            className: "whitespace-nowrap",
          })}
        >
          Limpar filtros
        </Link>
      </div>
    );

  const ir = (mudancas: Record<string, string | undefined>) => {
    const novos = { ...pedidos, ...mudancas };
    aoMudar();
    iniciar(() => {
      setPedidos(novos);
      // O montador do módulo escreve só o que foge do padrão.
      router.replace(
        enderecoDeConfiguracoes({ aba: "auditoria", filtros: novos }),
        { scroll: false },
      );
    });
  };

  const aplicar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const campos = new FormData(e.currentTarget);
    const de = String(campos.get("de"));
    const ate = String(campos.get("ate"));
    const falha =
      !de && !ate
        ? "Escolha pelo menos uma data."
        : de && ate && de > ate
          ? "A data inicial precisa vir antes da final."
          : "";
    if (falha) {
      setErro((antes) => ({ texto: falha, vez: (antes?.vez ?? 0) + 1 }));
      return;
    }
    setErro(undefined);
    aoEscolherDatas(false);
    ir({ periodo: "datas", de, ate });
  };

  return (
    <div aria-busy={mudando || undefined} className="grid grid-cols-1 gap-3">
      {/* Todos os seletores têm rótulo e controle, e nada embaixo: alinhados
          pelo pé, ficam com o mesmo topo. O "Limpar filtros" tem a altura do
          controle e entra na mesma conta. */}
      <div
        className={cn(
          "grid grid-cols-1 items-end gap-3",
          GRADE[`${seletores}${temLimpar ? "+" : ""}`],
        )}
      >
        <Selecao
          rotulo="Período"
          value={periodo}
          onChange={(e) => {
            setErro(undefined);
            if (e.target.value === "datas") return aoEscolherDatas(true);
            aoEscolherDatas(false);
            ir({
              periodo: e.target.value === "30" ? undefined : e.target.value,
              de: undefined,
              ate: undefined,
            });
          }}
        >
          {PERIODO.map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </Selecao>
        {pessoas && (
          <Selecao
            rotulo="Pessoa"
            value={pedidos.pessoa ?? ""}
            onChange={(e) => ir({ pessoa: e.target.value })}
          >
            <option value="">Todas</option>
            <option value="sistema">Sistema</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
                {p.suspensa ? " (acesso suspenso)" : ""}
              </option>
            ))}
          </Selecao>
        )}
        <Selecao
          rotulo="Área"
          value={pedidos.area ?? ""}
          onChange={(e) => ir({ area: e.target.value, acao: undefined })}
        >
          <option value="">Todas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </Selecao>
        {/* As ações são as da área que já chegou. */}
        {comAcao && (
          <Selecao
            rotulo="Ação"
            value={pedidos.acao ?? ""}
            onChange={(e) => ir({ acao: e.target.value })}
          >
            <option value="">Todas</option>
            {acoes.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Selecao>
        )}
        {limpar(cn("hidden justify-self-start", LIMPAR_NA_LINHA[seletores]))}
      </div>
      {periodo === "datas" && (
        <form
          key={`${filtros.de}:${filtros.ate}`}
          noValidate
          onSubmit={aplicar}
          // De, Até e Aplicar na mesma linha, alinhados pelo pé; estreito,
          // um embaixo do outro, com o botão na largura toda.
          className="grid grid-cols-1 items-end gap-3 @[28rem]:grid-cols-[minmax(0,15rem)_minmax(0,15rem)_auto] @[28rem]:justify-start"
        >
          <Campo
            rotulo="De"
            name="de"
            type="date"
            defaultValue={pedidos.de ?? ""}
          />
          <Campo
            rotulo="Até"
            name="ate"
            type="date"
            defaultValue={pedidos.ate ?? ""}
          />
          <Botao type="submit" variante="secundario" tamanho="grande">
            Aplicar
          </Botao>
        </form>
      )}
      {periodo === "datas" && (
        <p className="text-corpo text-texto-suave">
          A lista muda quando você apertar Aplicar.
        </p>
      )}
      <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
      {limpar(cn("justify-self-start", LIMPAR_NO_PE[seletores]))}
    </div>
  );
}
