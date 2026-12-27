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
import { Selecao } from "@/ui/selecao";

const PERIODO = [
  ["30", "Últimos 30 dias"],
  ["hoje", "Hoje"],
  ["7", "Últimos 7 dias"],
  ["12m", "Últimos 12 meses"],
  ["tudo", "Desde o começo"],
  ["datas", "Escolher datas"],
];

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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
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
        {filtros.area && pedidos.area === filtros.area && (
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
      </div>
      {periodo === "datas" && (
        <form
          key={`${filtros.de}:${filtros.ate}`}
          noValidate
          onSubmit={aplicar}
          className="flex flex-col gap-3 md:flex-row md:items-end"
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
      {Object.values(filtros).some(Boolean) && (
        <Link
          href={enderecoDeConfiguracoes({ aba: "auditoria" })}
          onNavigate={() => {
            aoEscolherDatas(false);
            aoMudar();
          }}
          className={classesDoBotao({
            variante: "discreto",
            tamanho: "grande",
            className: "justify-self-start",
          })}
        >
          Limpar filtros
        </Link>
      )}
    </div>
  );
}
