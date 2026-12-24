"use client";

// Imprimir etiquetas (qr-code.md, seção 4). O navegador não conta ao sistema se
// imprimiu, por isso a pergunta depois da janela.

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { marcarImpressas } from "@/modulos/etiquetas/acoes";
import type { Etiqueta } from "@/modulos/etiquetas/impressao";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { classesDoBotao } from "@/ui/classes-botao";
import { Selecao } from "@/ui/selecao";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../(acesso)/sem-rede";
import {
  Folhas,
  folhasPara,
  type NomeDoPapel,
  PAPEIS,
  porFolha,
  Rotulo,
} from "./folha";

const PAPEL_GUARDADO = "brigada:papel";
const PX_POR_MM = 96 / 25.4;
/** A borda da prévia, dos dois lados, com folga para o arredondamento. */
const BORDA = 4;

const etiquetas = (n: number) => `${n} ${n === 1 ? "etiqueta" : "etiquetas"}`;

export function TelaDeImpressao({
  itens,
  total,
  passouDoTeto,
  retirados,
  impressao,
  empresa,
}: {
  itens: Etiqueta[];
  total: number;
  passouDoTeto: boolean;
  retirados: string[];
  impressao: "liberada" | "teste" | "bloqueada";
  empresa: string;
}) {
  const [papel, setPapel] = useState<NomeDoPapel>("comum");
  const [inicio, setInicio] = useState(1);
  const [comEmpresa, setComEmpresa] = useState(false);
  const [fora, setFora] = useState(() => new Set<string>());
  const [verLista, setVerLista] = useState(false);
  // Cada vez que sobe, a folha é montada e a janela de impressão abre.
  const [vez, setVez] = useState(0);
  const [fase, setFase] = useState<"escolher" | "perguntar" | "colar">(
    "escolher",
  );
  const [colar, setColar] = useState({
    retirados: [] as string[],
    codigoMudou: [] as string[],
  });
  const [erro, setErro] = useState<{ texto: string; vez: number }>();
  const [gravando, setGravando] = useState(false);
  const umPorVez = useUmPorVez();
  const [largura, setLargura] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const escolhido = PAPEIS[papel];
  const vao = porFolha(escolhido);
  const vao1 = Math.min(inicio, vao);
  const saem = itens.filter((i) => !fora.has(i.id));
  const folhas = folhasPara(saem.length, escolhido, vao1);
  const escala = largura
    ? Math.min(1, largura / (escolhido.largura * PX_POR_MM + BORDA))
    : 1;
  const nome = comEmpresa ? empresa : undefined;
  const teste = impressao === "teste";

  // O aparelho lembra o papel.
  useEffect(() => {
    try {
      const guardado = localStorage.getItem(PAPEL_GUARDADO);
      if (guardado && guardado in PAPEIS) setPapel(guardado as NomeDoPapel);
    } catch {}
  }, []);

  useEffect(() => {
    const e = caixa.current;
    if (!e) return;
    const medir = new ResizeObserver(([m]) => setLargura(m.contentRect.width));
    medir.observe(e);
    return () => medir.disconnect();
  }, []);

  useEffect(() => {
    if (vez === 0) return;
    let vale = true;
    (async () => {
      // Antes das imagens carregarem, a folha sairia sem o QR.
      await Promise.all(
        [
          ...document.querySelectorAll<HTMLImageElement>(
            ".folha-de-etiquetas img",
          ),
        ].map((i) => i.decode().catch(() => {})),
      );
      if (!vale) return;
      window.print();
      setFase("perguntar");
    })();
    return () => {
      vale = false;
    };
  }, [vez]);

  useEffect(() => {
    if (fase !== "escolher") titulo.current?.focus();
  }, [fase]);

  const sim = umPorVez(async () => {
    setGravando(true);
    setErro(undefined);
    const r = await semCair(() =>
      marcarImpressas(saem.map((i) => ({ id: i.id, codigo: i.codigo }))),
    );
    setGravando(false);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setErro((e) => ({ texto, vez: (e?.vez ?? 0) + 1 }));
      return;
    }
    setColar({
      retirados: r.retirados ?? [],
      codigoMudou: r.codigoMudou ?? [],
    });
    setVez(0);
    setFase("colar");
  });

  const avisoDeRetirados = (codigos: string[]) =>
    codigos.length > 0 && (
      <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
        {codigos.length === 1
          ? `${codigos[0]} foi retirado de uso e saiu da impressão.`
          : `${codigos.join(", ")} foram retirados de uso e saíram da impressão.`}
      </p>
    );

  if (fase === "colar") {
    return (
      <div className="flex flex-col gap-4 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao">
        <CircleCheck className="size-8 text-ok" aria-hidden="true" />
        <h2 ref={titulo} tabIndex={-1} className="text-secao">
          Agora, cole cada uma no equipamento certo
        </h2>
        {avisoDeRetirados(colar.retirados)}
        {colar.codigoMudou.length > 0 && (
          <div className="grid justify-items-start gap-3 rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
            <p>
              O código mudou durante a impressão. Imprima de novo, e não cole a
              etiqueta antiga: {colar.codigoMudou.join(", ")}.
            </p>
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={() => window.location.reload()}
            >
              Imprimir de novo
            </Botao>
          </div>
        )}
        <ul className="grid grid-cols-1 gap-1 text-corpo">
          <li>Confira o código e o que está escrito embaixo dele.</li>
          <li>Cole em lugar limpo, seco e fácil de ver.</li>
          <li>
            Não cubra o ponteiro, o lacre, o selo nem as instruções do extintor.
          </li>
          <li>Depois de colar, leia com o celular para conferir.</li>
        </ul>
        <Link
          href="/equipamentos"
          className={classesDoBotao({
            tamanho: "grande",
            className: "w-full md:w-auto md:self-start",
          })}
        >
          Voltar a Equipamentos
        </Link>
      </div>
    );
  }

  return (
    <>
      {avisoDeRetirados(retirados)}
      <div className="grid grid-cols-1 gap-3">
        <output className="block text-subtitulo">
          {etiquetas(saem.length)}, em {folhas}{" "}
          {folhas === 1 ? "folha" : "folhas"}.
        </output>
        {passouDoTeto && (
          <p className="text-corpo">
            São {total} etiquetas. Imprima em partes: escolha uma edificação.
          </p>
        )}
        <Botao
          variante="secundario"
          tamanho="grande"
          aria-expanded={verLista}
          onClick={() => setVerLista((v) => !v)}
          className="justify-self-stretch md:justify-self-start"
        >
          {verLista ? "Esconder a lista" : "Ver a lista"}
        </Botao>
        {verLista && (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-x-4">
            {itens.map((i) => (
              <li key={i.id}>
                <Caixa
                  rotulo={`${i.codigo} · ${i.descricao}`}
                  marcada={!fora.has(i.id)}
                  aoMudar={(marcada) =>
                    setFora((f) => {
                      const novo = new Set(f);
                      if (marcada) novo.delete(i.id);
                      else novo.add(i.id);
                      return novo;
                    })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid max-w-formulario grid-cols-1 gap-4">
        <div>
          <Selecao
            rotulo="Papel"
            value={papel}
            onChange={(e) => {
              const novo = e.target.value as NomeDoPapel;
              setPapel(novo);
              setInicio(1);
              try {
                localStorage.setItem(PAPEL_GUARDADO, novo);
              } catch {}
            }}
          >
            {Object.entries(PAPEIS).map(([valor, p]) => (
              <option key={valor} value={valor}>
                {p.nome}
              </option>
            ))}
          </Selecao>
          <p className="mt-2 text-corpo text-texto-suave">
            {escolhido.medidas}
          </p>
        </div>
        {escolhido.adesiva && (
          <div>
            <Selecao
              rotulo="Começar na etiqueta"
              value={vao1}
              onChange={(e) => setInicio(Number(e.target.value))}
            >
              {Array.from({ length: vao }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Selecao>
            <p className="mt-2 text-corpo text-texto-suave">
              Para aproveitar uma folha já começada.
            </p>
          </div>
        )}
        <Caixa
          rotulo="Escrever o nome da empresa"
          ajuda="Útil em prédio com mais de uma empresa."
          marcada={comEmpresa}
          aoMudar={setComEmpresa}
        />
      </div>

      <section aria-labelledby="previa" className="grid grid-cols-1 gap-2">
        <h2 id="previa" className="text-subtitulo">
          Prévia
        </h2>
        <div ref={caixa} className="w-full min-w-0 overflow-hidden">
          {saem[0] ? (
            // Sempre no claro: é papel.
            <div
              className="papel w-fit border border-linha-forte"
              style={{ zoom: escala }}
            >
              <Rotulo
                etiqueta={saem[0]}
                papel={escolhido}
                empresa={nome}
                teste={teste}
              />
            </div>
          ) : (
            <p className="text-corpo text-texto-suave">
              Nenhuma etiqueta marcada.
            </p>
          )}
        </div>
      </section>

      {impressao === "bloqueada" ? (
        <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
          A impressão começa quando o endereço definitivo do sistema estiver no
          ar.
        </p>
      ) : fase === "perguntar" ? (
        <>
          <div className="grid grid-cols-1 gap-3">
            <h2 ref={titulo} tabIndex={-1} className="text-secao">
              As etiquetas saíram certas?
            </h2>
            <AvisoDeErro mensagem={erro?.texto} resposta={erro?.vez} />
          </div>
          <BarraDeAcoes>
            <Botao
              variante="secundario"
              tamanho="grande"
              disabled={gravando}
              onClick={() => {
                setVez(0);
                setErro(undefined);
                setFase("escolher");
              }}
            >
              Não imprimi
            </Botao>
            <Botao
              variante="secundario"
              tamanho="grande"
              disabled={gravando}
              onClick={() => setVez((v) => v + 1)}
            >
              Imprimir de novo
            </Botao>
            <Botao tamanho="grande" carregando={gravando} onClick={sim}>
              Sim, saíram
            </Botao>
          </BarraDeAcoes>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3">
            <p className="max-w-leitura text-corpo">
              Na janela de impressão, escolha tamanho real (100%) e tire
              cabeçalho e rodapé. Imprima primeiro uma folha em papel comum e
              compare com a adesiva.
            </p>
            <p className="text-corpo text-texto-suave md:hidden">
              A folha sai melhor pelo computador.
            </p>
          </div>
          <BarraDeAcoes>
            <Link
              href="/equipamentos"
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Cancelar
            </Link>
            <Botao
              tamanho="grande"
              disabled={saem.length === 0}
              onClick={() => setVez((v) => v + 1)}
            >
              Imprimir {etiquetas(saem.length)}
            </Botao>
          </BarraDeAcoes>
        </>
      )}

      {vez > 0 &&
        createPortal(
          <div className="folha-de-etiquetas hidden">
            <Folhas
              // Remontada a cada impressão, para as imagens valerem.
              key={vez}
              etiquetas={saem}
              papel={escolhido}
              inicio={vao1}
              empresa={nome}
              teste={teste}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
