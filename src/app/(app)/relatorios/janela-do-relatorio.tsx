"use client";

// O formulário de um relatório, numa janela: os filtros daquele relatório, o
// arquivo CSV e a folha de impressão. Uma janela por vez; fechar zera os
// filtros, o resultado e a folha (a janela é montada de novo a cada abertura).

import { Download, Printer } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import {
  type EstadoDaFolha,
  type EstadoDoRelatorio,
  exportarRelatorio,
  prepararFolha,
} from "@/modulos/relatorios/acoes";
import {
  type FiltrosDoRelatorio,
  type FolhaDoRelatorio,
  LINHAS_NA_FOLHA,
  RELATORIOS_NA_FOLHA,
  type Relatorio,
} from "@/modulos/relatorios/tipos";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { cn } from "@/ui/cn";
import { Dialogo } from "@/ui/dialogo";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import { FiltrosDeLugar } from "../equipamentos/lugar";
import { useEnvio } from "../use-envio";
import { CABEM_EM_PE, RELATORIO } from "./catalogo";
import { FolhaNoPapel, useVezNoPapel } from "./folha";

type Campos = keyof FiltrosDoRelatorio;

export type EdificacaoDoRelatorio = {
  id: string;
  nome: string;
  unidadeId: string;
  unidade: string;
  arquivado: boolean;
};

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(
    new Blob([conteudo], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // Só depois de o navegador começar a ler.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const numero = new Intl.NumberFormat("pt-BR");

export function JanelaDoRelatorio({
  qual,
  aberto,
  aoFechar,
  devolverFocoA,
  edificacoes: todas,
}: {
  qual: Relatorio;
  aberto: boolean;
  aoFechar: () => void;
  /** A linha da lista que abriu a janela. */
  devolverFocoA: HTMLElement | null;
  edificacoes: EdificacaoDoRelatorio[];
}) {
  const { titulo, texto, periodo, situacoes, tipos, semArquivados } =
    RELATORIO[qual];
  const edificacoes = semArquivados ? todas.filter((e) => !e.arquivado) : todas;
  const [filtros, setFiltros] = useState<FiltrosDoRelatorio>({});
  // Data pela metade chega vazia e o arquivo sairia sem o filtro.
  const [incompletas, setIncompletas] = useState<
    Partial<Record<"de" | "ate", string>>
  >({});
  const formulario = useRef<HTMLFormElement>(null);
  // Conta as recusas de data pela metade: o foco só vai ao campo depois de a
  // tela marcar o campo, por isso passa por um efeito (mais abaixo).
  const [datasRecusadas, setDatasRecusadas] = useState(0);
  // Os botões ficam no rodapé da janela, fora do <form>: ligam-se a ele pelo id.
  const doFormulario = useId();
  const envio = useEnvio<EstadoDoRelatorio>(
    (_, dados) =>
      exportarRelatorio(qual, JSON.parse(String(dados.get("filtros")))),
    (r) => {
      // Sem linha nenhuma, o arquivo seria só o cabeçalho: não se entrega.
      if (r.arquivo && r.conteudo !== undefined && r.linhas) {
        baixar(r.arquivo, r.conteudo);
      }
    },
  );

  // A folha de impressão sai da mesma porta do CSV (outra ação, o mesmo
  // limite por hora e a mesma trilha). Fica na memória da janela: imprimir de
  // novo ou virar o papel não chama o servidor outra vez.
  const temFolha = (RELATORIOS_NA_FOLHA as readonly string[]).includes(qual);
  const [folha, setFolha] = useState<FolhaDoRelatorio | null>(null);
  // Poucas colunas cabem em pé; as tabelas largas pedem o papel deitado.
  const [deitada, setDeitada] = useState(!CABEM_EM_PE.includes(qual));
  // Conta os pedidos de impressão: a janela de impressão só abre depois de a
  // folha estar desenhada, por isso o pedido passa por um efeito.
  const [pedidos, setPedidos] = useState(0);
  const envioDaFolha = useEnvio<EstadoDaFolha>(
    (_, dados) => prepararFolha(qual, JSON.parse(String(dados.get("filtros")))),
    (r) => {
      // Sem linha nenhuma não há o que imprimir.
      if (r.cabecalho && r.colunas && r.linhas?.length) {
        setFolha(r as FolhaDoRelatorio);
        imprimir();
      } else {
        setFolha(null);
      }
    },
  );
  // Só uma folha vai ao papel de cada vez: a de quem pediu por último.
  const [minhaVez, pedirVez] = useVezNoPapel(qual);
  function imprimir() {
    pedirVez();
    setPedidos((n) => n + 1);
  }
  useEffect(() => {
    if (pedidos === 0) return;
    // Um instante depois: a folha já está no corpo da página.
    const espera = setTimeout(() => window.print(), 0);
    return () => clearTimeout(espera);
  }, [pedidos]);

  // O resultado embaixo é sempre o do último botão usado.
  const [ultimo, setUltimo] = useState<"csv" | "folha">("csv");
  const daFolha = ultimo === "folha";
  const estado: EstadoDoFormulario & { aviso?: string } = daFolha
    ? envioDaFolha.estado
    : envio.estado;
  // Um por vez: o servidor recusaria o segundo, e os filtros ficam travados.
  const enviando = envio.enviando || envioDaFolha.enviando;
  // O botão desabilitado no envio perde o foco, e a janela o segura nela
  // mesma (para não cair atrás). Com a resposta, volta para o botão usado:
  // quem navega pelo teclado continua de onde estava.
  const usado = useRef<HTMLElement | null>(null);
  const resultado = useRef<HTMLDivElement>(null);
  // Este efeito também roda quando a janela monta, sem envio nenhum. Rolar
  // nessa hora abriria a janela já rolada no celular, com os primeiros
  // filtros escondidos acima: só rola depois de um envio de verdade.
  const jaEnviou = useRef(false);
  /**
   * Leva à vista e ao foco o primeiro campo recusado, e diz se havia um. Ao
   * centro da área que rola: o rótulo fica acima do campo e a mensagem abaixo.
   */
  const irAoRecusado = () => {
    const campo = formulario.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (!campo) return false;
    campo.focus({ preventScroll: true });
    campo.scrollIntoView({ block: "center" });
    return true;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por resposta; a função só lê o formulário.
  useEffect(() => {
    if (enviando) {
      jaEnviou.current = true;
      return;
    }
    if (!jaEnviou.current) return;
    // Recusa num campo: quem vai à vista e recebe o foco é o campo, e não o
    // bloco do resultado, que nessa hora está vazio.
    if (irAoRecusado()) return;
    // No celular os filtros enchem a folha de baixo: o resultado (ou a recusa
    // sem campo próprio) rola para dentro da vista.
    resultado.current?.scrollIntoView({ block: "nearest" });
    if (!usado.current?.isConnected) return;
    const foco = document.activeElement;
    if (foco === document.body || foco?.matches("[data-janela]")) {
      usado.current.focus();
    }
  }, [enviando]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por recusa; a função só lê o formulário.
  useEffect(() => {
    if (datasRecusadas > 0) irAoRecusado();
  }, [datasRecusadas]);

  const mudar = (mudancas: FiltrosDoRelatorio) => {
    setFiltros((antes) => ({ ...antes, ...mudancas }));
    envio.limpar();
    envioDaFolha.limpar();
    // A folha guardada era dos filtros de antes.
    setFolha(null);
  };
  const campos = estado.campos ?? {};
  const naTela: Campos[] = [
    ...(periodo ? (["de", "ate"] as const) : []),
    ...(situacoes ? (["situacao"] as const) : []),
    ...(tipos ? (["tipo"] as const) : []),
  ];
  // Recusa de um filtro sem campo próprio para mostrá-la aparece embaixo.
  const solta =
    estado.erro ??
    Object.entries(campos).find(([c]) => !naTela.includes(c as Campos))?.[1];

  function exportar(paraImprimir: boolean) {
    const ruins: typeof incompletas = {};
    for (const nome of ["de", "ate"] as const) {
      const campo = formulario.current?.elements.namedItem(nome);
      if (campo instanceof HTMLInputElement && campo.validity.badInput) {
        ruins[nome] = "Complete a data.";
      }
    }
    setIncompletas(ruins);
    if (Object.keys(ruins).length > 0) {
      // Nada foi enviado: o resultado de antes era de outros filtros e sai da
      // tela, e o foco vai para a data que falta completar.
      envio.limpar();
      envioDaFolha.limpar();
      setFolha(null);
      setDatasRecusadas((n) => n + 1);
      return;
    }
    const dados = new FormData();
    dados.set("filtros", JSON.stringify(filtros));
    setUltimo(paraImprimir ? "folha" : "csv");
    if (paraImprimir) {
      setFolha(null);
      envioDaFolha.enviar(dados);
    } else {
      envio.enviar(dados);
    }
  }

  const temFiltro =
    !!periodo || !!situacoes || !!tipos || edificacoes.length > 1;

  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      // Durante o envio a janela não fecha: o arquivo (ou a folha) chegaria
      // com ela fechada, e o limite por hora já teria sido gasto.
      travaNoEnvio
      // Relatório sem filtro nenhum: o primeiro controle é o botão que gera,
      // e gerar gasta o limite por hora. Um Enter a mais ao abrir não pode
      // cair nele. Com filtro, o foco começa no primeiro filtro.
      focoNaMoldura={!temFiltro}
      avisoDeDemora="Ainda estamos preparando o relatório. Se fechar, ele não chega: peça de novo."
      titulo={titulo}
      texto={texto}
      largura="formulario"
      devolverFocoA={devolverFocoA}
      rodape={
        // No celular empilham com o principal em cima: ele vem por último.
        <>
          {temFolha && (
            <Botao
              type="submit"
              form={doFormulario}
              value="folha"
              variante="secundario"
              carregando={envioDaFolha.enviando}
              disabled={envio.enviando}
            >
              <Printer className="size-5 shrink-0" aria-hidden="true" />
              Imprimir ou salvar em PDF
            </Botao>
          )}
          <Botao
            type="submit"
            form={doFormulario}
            value="csv"
            carregando={envio.enviando}
            disabled={envioDaFolha.enviando}
          >
            <Download className="size-5 shrink-0" aria-hidden="true" />
            Exportar CSV
          </Botao>
        </>
      }
    >
      <form
        ref={formulario}
        id={doFormulario}
        noValidate
        aria-label={titulo}
        data-relatorio={qual}
        className="grid min-w-0 grid-cols-1 gap-4 wrap-anywhere"
        onSubmit={(e) => {
          e.preventDefault();
          // O formulário tem dois botões: quem enviou diz qual saída é.
          const botao = (e.nativeEvent as SubmitEvent).submitter;
          const paraImprimir =
            botao instanceof HTMLButtonElement && botao.value === "folha";
          usado.current = botao;
          exportar(paraImprimir);
        }}
      >
        {/* Travados no envio: o resultado embaixo é o destes filtros. */}
        {temFiltro && (
          <Travavel
            travado={enviando}
            // Filtro que sobra sozinho na última linha ocupa as duas colunas: não
            // fica meio campo com um vazio ao lado. A Situação já ocupa duas
            // (ver abaixo), o que troca a conta de par para ímpar.
            className={cn(
              "grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2",
              situacoes
                ? "sm:[&>*:last-child:nth-child(even)]:col-span-2"
                : "sm:[&>*:last-child:nth-child(odd)]:col-span-2",
            )}
          >
            {periodo &&
              (["de", "ate"] as const).map((nome) => (
                <Campo
                  key={nome}
                  type="date"
                  name={nome}
                  rotulo={`${periodo} ${nome === "de" ? "de" : "até"}`}
                  value={filtros[nome] ?? ""}
                  erro={incompletas[nome] ?? campos[nome]}
                  onChange={(e) => {
                    setIncompletas({});
                    mudar({ [nome]: e.target.value || undefined });
                  }}
                />
              ))}
            {situacoes && (
              // A linha inteira: a opção mais longa ("Em uso e em manutenção")
              // é a que vem escolhida e não cabia em meia janela.
              <div className="sm:col-span-2">
                <Selecao
                  rotulo="Situação"
                  value={filtros.situacao ?? ""}
                  erro={campos.situacao}
                  onChange={(e) =>
                    mudar({ situacao: e.target.value || undefined })
                  }
                >
                  <option value="">{situacoes.vazio}</option>
                  {situacoes.opcoes.map(([valor, rotulo]) => (
                    <option key={valor} value={valor}>
                      {rotulo}
                    </option>
                  ))}
                </Selecao>
              </div>
            )}
            {tipos && (
              <Selecao
                rotulo="Tipo"
                value={filtros.tipo ?? ""}
                erro={campos.tipo}
                onChange={(e) => mudar({ tipo: e.target.value || undefined })}
              >
                <option value="">Todos</option>
                {tipos.map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </Selecao>
            )}
            {edificacoes.length > 1 && (
              <FiltrosDeLugar
                edificacoes={edificacoes}
                filtros={{
                  unidadeId: filtros.unidadeId,
                  edificacaoId: filtros.edificacaoId,
                }}
                aoMudar={({ unidadeId, edificacaoId }) =>
                  mudar({ unidadeId, edificacaoId })
                }
              />
            )}
          </Travavel>
        )}
        <div ref={resultado} className="grid grid-cols-1 gap-4 empty:hidden">
          <AvisoDeErro mensagem={solta} resposta={estado} />
          <output className="block empty:hidden">
            {!daFolha && envio.estado.linhas === 0 && (
              <p>Nada bate com esses filtros.</p>
            )}
            {!daFolha && !!envio.estado.linhas && (
              <p>
                Arquivo baixado com {numero.format(envio.estado.linhas)}{" "}
                {envio.estado.linhas === 1 ? "linha" : "linhas"}.
              </p>
            )}
            {daFolha && envioDaFolha.estado.linhas?.length === 0 && (
              <p>Nada bate com esses filtros.</p>
            )}
            {daFolha && folha && (
              <p>
                Folha pronta com {numero.format(folha.linhas.length)}{" "}
                {folha.linhas.length === 1 ? "linha" : "linhas"}
                {folha.colunasNoCsv > folha.colunas.length &&
                  `, resumida: o CSV traz todas as ${folha.colunasNoCsv} colunas`}
                .
              </p>
            )}
            {estado.aviso && <p className="text-atencao">{estado.aviso}</p>}
          </output>
          {daFolha && folha && (
            <div className="grid grid-cols-1 gap-3 rounded-controle border border-borda p-3">
              <Selecao
                rotulo="Papel"
                value={deitada ? "deitada" : "em-pe"}
                onChange={(e) => setDeitada(e.target.value === "deitada")}
              >
                <option value="deitada">A4 deitado (paisagem)</option>
                <option value="em-pe">A4 em pé (retrato)</option>
              </Selecao>
              <Botao
                variante="secundario"
                className="w-full sm:w-auto sm:justify-self-start"
                onClick={imprimir}
              >
                <Printer className="size-5 shrink-0" aria-hidden="true" />
                Imprimir de novo
              </Botao>
              <p className="text-apoio">
                Na janela de impressão, escolha “Salvar como PDF” para guardar o
                arquivo. Feita para o Chrome e o Edge. No Safari a folha pode
                sair em pé e com o cabeçalho só na primeira página: escolha a
                orientação na própria janela de impressão.
              </p>
              {minhaVez && <FolhaNoPapel folha={folha} deitada={deitada} />}
            </div>
          )}
        </div>
        {temFolha && (
          <p className="text-apoio">
            A folha de impressão leva até {numero.format(LINHAS_NA_FOLHA)}{" "}
            linhas e pode resumir as colunas. O CSV traz tudo.
          </p>
        )}
      </form>
    </Dialogo>
  );
}
