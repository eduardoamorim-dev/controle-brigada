"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import type { FiltrosDeAuditoria } from "@/modulos/auditoria/catalogo";
import { enderecoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeFiltros } from "@/ui/barra-de-filtros";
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

/**
 * A barra de busca e filtros da Auditoria. É a barra de toda lista
 * (`BarraDeFiltros`): a busca fica com as casas que sobram e cada seletor
 * com uma casa igual. Os filtros ficam no endereço; o texto da busca, não.
 */
export function Filtros({
  busca,
  aberto,
  aEspera = false,
  painel,
  filtros,
  areas,
  acoes,
  pessoas,
  desdeOComeco,
  escolhendo,
  aoEscolherDatas,
  aoMudar,
}: {
  /** O campo de busca, com o rótulo, o Buscar e o que anda com ele. */
  busca: ReactNode;
  /** No celular os seletores só aparecem depois do "Filtrar". */
  aberto: boolean;
  /**
   * A largura ainda não se sabe: os seletores foram desenhados à espera, e no
   * celular o CSS os esconde até a página responder.
   */
  aEspera?: boolean;
  /** O id que o "Filtrar" aponta. */
  painel: string;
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
  // Com a Ação à vista há sempre uma área escolhida, logo há o que limpar.
  const temLimpar = comAcao || Object.values(filtros).some(Boolean);

  // "Limpar filtros" é uma casa da barra, como os seletores. Tem em cima um
  // rótulo vazio com a mesma letra dos outros: é isso (e não uma margem) que
  // o põe na linha dos controles, em qualquer letra e densidade.
  const limpar = temLimpar && (
    <div className="grid grid-cols-1 gap-2">
      <span aria-hidden="true" className="invisible text-corpo font-medium">
        &nbsp;
      </span>
      <Link
        href={enderecoDeConfiguracoes({ aba: "auditoria" })}
        onNavigate={() => {
          aoEscolherDatas(false);
          aoMudar();
        }}
        className={classesDoBotao({
          variante: "secundario",
          tamanho: "campo",
          className: "w-full whitespace-nowrap",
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
      <BarraDeFiltros id={painel} busca={busca} soBuscaNoCelular={aEspera}>
        {aberto && (
          <>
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
            {limpar}
          </>
        )}
      </BarraDeFiltros>
      {aberto && periodo === "datas" && (
        <div className={cn("@container", aEspera && "max-md:hidden")}>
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
        </div>
      )}
      {aberto && periodo === "datas" && (
        <p
          className={cn(
            "text-corpo text-texto-suave",
            aEspera && "max-md:hidden",
          )}
        >
          A lista muda quando você apertar Aplicar.
        </p>
      )}
      <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
    </div>
  );
}
