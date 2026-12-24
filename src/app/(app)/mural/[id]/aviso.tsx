"use client";

import { Archive, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { arquivarAviso, marcarComoLido } from "@/modulos/mural/acoes";
import type { fichaDoAviso } from "@/modulos/mural/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useAcao } from "../../treinamentos/comum";
import { FocoAoChegar, pedirFoco } from "../../treinamentos/foco";
import {
  EtiquetaDaSituacao,
  EtiquetaImportante,
  leram,
  periodo,
} from "../textos";

type Ficha = NonNullable<Awaited<ReturnType<typeof fichaDoAviso>>>;
type Leitor = { nome: string; lidoEm: Date };

const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

function Leituras({
  titulo,
  quantos,
  pessoas,
}: {
  titulo: string;
  quantos: number;
  pessoas: Leitor[] | null;
}) {
  const semNome = pessoas ? quantos - pessoas.length : 0;
  return (
    <div className="grid grid-cols-1 gap-2">
      <h3 className="font-medium">
        {titulo}: {leram(quantos)}
      </h3>
      {pessoas && pessoas.length > 0 && (
        <ul className="divide-y divide-linha">
          {pessoas.map((p) => (
            <li
              key={`${p.nome}${p.lidoEm.toString()}`}
              className="py-2 wrap-anywhere"
            >
              {p.nome}
              <span className="text-texto-suave">, {quando(p.lidoEm)}</span>
            </li>
          ))}
        </ul>
      )}
      {semNome > 0 && (
        <p className="text-texto-suave">
          {pessoas && pessoas.length > 0 ? "E mais " : ""}
          {semNome} sem nome: você não vê quem são.
        </p>
      )}
    </div>
  );
}

export function Aviso({ ficha }: { ficha: Ficha }) {
  const router = useRouter();
  // O que valia ao abrir: depois de marcar, o servidor já diz que foi lido.
  const [mudouDesdeALeitura] = useState(ficha.mudouDepoisDeLido);
  const [relido, setRelido] = useState(false);
  const ler = useAcao(marcarComoLido);
  // Uma vez por versão mostrada. Recusado porque o aviso mudou, a tela relê e a
  // versão nova marca; a mesma versão não é tentada de novo.
  const tentada = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por versão
  useEffect(() => {
    if (!ficha.pode.marcarComoLido || tentada.current === ficha.versao) return;
    let depois: ReturnType<typeof setTimeout> | undefined;
    const naFrente = () => document.visibilityState === "visible";
    const tentar = () => {
      clearTimeout(depois);
      // Aba aberta em segundo plano: a pessoa ainda não viu o aviso. Fica
      // esperando ela chegar.
      if (!naFrente()) return;
      // Um instante depois: a tela que é montada e logo trocada (LimparAoSair
      // em desenvolvimento) cancela o envio, e sai um só.
      depois = setTimeout(() => {
        if (!naFrente()) return;
        document.removeEventListener("visibilitychange", tentar);
        tentada.current = ficha.versao;
        ler.mandar({ id: ficha.id, versao: ficha.versao }, ficha.id);
      }, 150);
    };
    tentar();
    document.addEventListener("visibilitychange", tentar);
    return () => {
      clearTimeout(depois);
      document.removeEventListener("visibilitychange", tentar);
    };
  }, [ficha.versao]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por resposta
  useEffect(() => {
    if (!ler.estado.erro) return;
    setRelido(true);
    router.refresh();
  }, [ler.estado]);

  const [janela, setJanela] = useState<HTMLElement | null>();
  const arquivar = useAcao(arquivarAviso, () => {
    setJanela(undefined);
    pedirFoco("lista");
    router.push("/mural/cuidar");
  });

  const cuido = ficha.leituras !== null;
  // Recusou e a releitura resolveu: o recado explica por que o texto mudou.
  const resolveu = relido && !ler.enviando && !ficha.pode.marcarComoLido;

  return (
    <>
      <FocoAoChegar onde="titulo" />
      <CabecalhoDaPagina
        titulo={ficha.titulo}
        caminho={[{ href: "/mural", rotulo: "Mural" }]}
        secundario={
          ficha.pode.editar
            ? {
                rotulo: "Editar",
                icone: <Pencil aria-hidden="true" />,
                href: `/mural/${ficha.id}/editar`,
              }
            : undefined
        }
        mais={
          ficha.pode.arquivar
            ? [
                {
                  rotulo: "Arquivar",
                  icone: <Archive aria-hidden="true" />,
                  perigo: true,
                  fazer: (foco) => setJanela(foco),
                },
              ]
            : []
        }
      />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        {!resolveu && (
          <AvisoDeErro mensagem={ler.recusa} resposta={ler.estado} />
        )}
        {resolveu && (
          <output className="text-atencao">
            O aviso mudou enquanto você abria. Abaixo está o texto atual.
          </output>
        )}
        {mudouDesdeALeitura && (
          <p className="text-atencao">Este aviso mudou desde que você leu.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {ficha.prioridade === "importante" && <EtiquetaImportante />}
          {cuido && <EtiquetaDaSituacao situacao={ficha.situacao} />}
        </div>
        {/* O cabeçalho corta o título longo: aqui ele aparece inteiro. */}
        <p className="max-w-leitura text-subtitulo wrap-anywhere">
          {ficha.titulo}
        </p>
        {/* Texto comum do React: o que se escreve nunca vira HTML nem link. */}
        <p className="max-w-leitura whitespace-pre-line wrap-anywhere">
          {ficha.texto}
        </p>
        <p className="text-texto-suave wrap-anywhere">
          {ficha.lugar ?? "Empresa inteira"} · {periodo(ficha)}
          {ficha.publicadoPor && ` · Publicado por ${ficha.publicadoPor}`}
        </p>
        {cuido && (
          <section
            aria-labelledby="leituras"
            className="grid grid-cols-1 gap-4"
          >
            <h2 id="leituras" className="text-subtitulo">
              Quem leu
            </h2>
            <Leituras
              titulo="Como está escrito"
              quantos={ficha.leituras ?? 0}
              pessoas={ficha.quemLeu}
            />
            {(ficha.leiturasAntesDaEdicao ?? 0) > 0 && (
              <Leituras
                titulo="Só antes da edição"
                quantos={ficha.leiturasAntesDaEdicao ?? 0}
                pessoas={ficha.quemLeuAntesDaEdicao}
              />
            )}
          </section>
        )}
      </div>
      <Dialogo
        alerta
        aberto={janela !== undefined}
        aoFechar={() => setJanela(undefined)}
        devolverFocoA={janela}
        titulo="Arquivar este aviso?"
        texto="Ele sai do mural de todos. Não tem volta."
      >
        <AvisoDeErro mensagem={arquivar.recusa} resposta={arquivar.estado} />
        <BotoesDoDialogo>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={arquivar.enviando}
            onClick={() => arquivar.mandar({ id: ficha.id }, ficha.id)}
          >
            Arquivar
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setJanela(undefined)}
          >
            Voltar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
