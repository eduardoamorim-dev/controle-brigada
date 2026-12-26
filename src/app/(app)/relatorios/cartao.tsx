"use client";

import { Download, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  DO_TIPO,
  SITUACOES,
  type Situacao,
  TIPOS,
} from "@/modulos/equipamentos/regras";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";
import {
  SITUACOES as SITUACOES_DO_DOCUMENTO,
  SITUACOES_DO_PROCESSO,
  TIPOS_DE_DOCUMENTO,
  TIPOS_DE_PROCESSO,
} from "@/modulos/regularizacao/regras";
import {
  type EstadoDaFolha,
  type EstadoDoRelatorio,
  exportarRelatorio,
  prepararFolha,
} from "@/modulos/relatorios/acoes";
import {
  DA_SITUACAO_DO_DOCUMENTO,
  DA_SITUACAO_DO_PREDIO,
  type FiltrosDoRelatorio,
  type FolhaDoRelatorio,
  LINHAS_NA_FOLHA,
  RELATORIOS_NA_FOLHA,
  type Relatorio,
  SITUACOES_DA_ATA_NO_RELATORIO,
  SITUACOES_DA_EXIGENCIA_NO_RELATORIO,
  SITUACOES_DA_TURMA_NO_RELATORIO,
  SITUACOES_DO_CERTIFICADO_NO_RELATORIO,
  SITUACOES_DO_PREDIO_NO_RELATORIO,
} from "@/modulos/relatorios/tipos";
import { SITUACOES_DA_NC, type SituacaoDaNc } from "@/modulos/rondas/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { Selecao } from "@/ui/selecao";
import { FiltrosDeLugar } from "../equipamentos/lugar";
import { SITUACAO_NA_TELA as DA_TURMA } from "../treinamentos/textos";
import { useEnvio, useRecusa } from "../use-envio";
import { FolhaNoPapel, useVezNoPapel } from "./folha";

type Campos = keyof FiltrosDoRelatorio;

const DA_SITUACAO: Record<Situacao, string> = {
  em_uso: "Em uso",
  manutencao: "Em manutenção",
  retirado: "Retirado",
};
const DA_ATA: Record<(typeof SITUACOES_DA_ATA_NO_RELATORIO)[number], string> = {
  publicada: "Publicada",
  cancelada: "Cancelada",
};
// As mesmas palavras do arquivo: quem filtra aqui lê igual na coluna.
const DO_CERTIFICADO: Record<
  (typeof SITUACOES_DO_CERTIFICADO_NO_RELATORIO)[number],
  string
> = { em_dia: "Em dia", breve: "Vence em 30 dias", vencido: "Vencido" };
const DA_NC: Record<SituacaoDaNc, string> = {
  aberta: "Aberta",
  em_atendimento: "Em atendimento",
  concluida: "Concluída",
};
const DA_EXIGENCIA: Record<
  (typeof SITUACOES_DA_EXIGENCIA_NO_RELATORIO)[number],
  string
> = {
  aberta: "Abertas (com as vencidas)",
  vencida: "Vencidas",
  cumprida: "Cumpridas",
};

const TIPOS_DE_EQUIPAMENTO: [string, string][] = TIPOS.map((t) => [
  t,
  DO_TIPO[t].nome,
]);

/** O servidor recusa filtro que o relatório não usa: cada um mostra os seus. */
const RELATORIO: Record<
  Relatorio,
  {
    titulo: string;
    texto: string;
    periodo?: string;
    situacoes?: { vazio: string; opcoes: [string, string][] };
    tipos?: [string, string][];
    /** O relatório deixa os prédios arquivados de fora: o filtro também. */
    semArquivados?: boolean;
  }
> = {
  equipamentos: {
    titulo: "Equipamentos",
    texto: "Cada equipamento, onde está e quando vence.",
    situacoes: {
      vazio: "Em uso e em manutenção",
      opcoes: SITUACOES.map((s) => [s, DA_SITUACAO[s]]),
    },
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  inspecoes: {
    titulo: "Inspeções",
    texto: "O que foi conferido nas rondas, com o resultado.",
    periodo: "Feita",
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  "nao-conformidades": {
    titulo: "Não-conformidades",
    texto: "Os problemas abertos, com responsável, prazo e conclusão.",
    periodo: "Aberta",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_NC.map((s) => [s, DA_NC[s]]),
    },
    tipos: TIPOS_DE_EQUIPAMENTO,
  },
  pessoas: {
    titulo: "Pessoas",
    texto: "Quem é da empresa, com os cargos e onde valem.",
  },
  atas: {
    titulo: "Atas",
    // Sem o texto da ata e sem nome de ninguém: só os números.
    texto:
      "Cada ata publicada ou cancelada, com quantos assinaram e as deliberações abertas.",
    periodo: "Reunião",
    situacoes: {
      vazio: "Publicadas e canceladas",
      opcoes: SITUACOES_DA_ATA_NO_RELATORIO.map((s) => [s, DA_ATA[s]]),
    },
  },
  turmas: {
    titulo: "Turmas de treinamento",
    texto:
      "Cada turma, com o instrutor e quantos se inscreveram e estiveram presentes.",
    periodo: "Realizado",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_TURMA_NO_RELATORIO.map((s) => [s, DA_TURMA[s]]),
    },
  },
  certificados: {
    titulo: "Certificados de treinamento",
    // Sem período: é a situação de hoje. O lugar é o do cargo da pessoa.
    texto:
      "O treinamento mais recente de cada pessoa em cada curso, e quando vence.",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DO_CERTIFICADO_NO_RELATORIO.map((s) => [
        s,
        DO_CERTIFICADO[s],
      ]),
    },
  },
  documentos: {
    titulo: "Documentos de regularização",
    // Quem não tem a data do período some quando há período: o cartão avisa.
    texto:
      "Cada AVCB, CLCB, projeto ou laudo, com o vencimento. Com período, os sem vencimento ficam de fora.",
    periodo: "Vence",
    situacoes: {
      vazio: "Em vigor",
      opcoes: SITUACOES_DO_DOCUMENTO.map((s) => [
        s,
        DA_SITUACAO_DO_DOCUMENTO[s],
      ]),
    },
    tipos: Object.entries(TIPOS_DE_DOCUMENTO),
  },
  processos: {
    titulo: "Processos de regularização",
    texto:
      "Cada processo junto aos bombeiros, com as exigências e as vistorias. Com período, os não protocolados ficam de fora.",
    periodo: "Protocolado",
    situacoes: {
      vazio: "Todas",
      opcoes: Object.entries(SITUACOES_DO_PROCESSO),
    },
    tipos: Object.entries(TIPOS_DE_PROCESSO),
  },
  exigencias: {
    titulo: "Exigências dos bombeiros",
    texto:
      "Cada exigência, com o processo, o prazo e quando foi cumprida. Com período, as sem prazo ficam de fora.",
    periodo: "Prazo",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_EXIGENCIA_NO_RELATORIO.map((s) => [
        s,
        DA_EXIGENCIA[s],
      ]),
    },
    tipos: Object.entries(TIPOS_DE_PROCESSO),
  },
  predios: {
    titulo: "Situação por prédio",
    texto:
      "Um prédio por linha: como está o AVCB ou CLCB e se há processo em aberto.",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DO_PREDIO_NO_RELATORIO.map((s) => [
        s,
        s === "irregulares"
          ? "Irregulares (sem documento ou vencido)"
          : DA_SITUACAO_DO_PREDIO[s],
      ]),
    },
    semArquivados: true,
  },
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

/** Relatórios de poucas colunas, que já abrem com o papel em pé. */
const CABEM_EM_PE: Relatorio[] = ["certificados", "pessoas"];

export function CartaoDoRelatorio({
  qual,
  edificacoes: todas,
}: {
  qual: Relatorio;
  edificacoes: {
    id: string;
    nome: string;
    unidadeId: string;
    unidade: string;
    arquivado: boolean;
  }[];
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
  // limite por hora e a mesma trilha). Fica na memória da página: imprimir de
  // novo ou virar o papel não chama o servidor outra vez.
  const temFolha = (RELATORIOS_NA_FOLHA as readonly string[]).includes(qual);
  const [folha, setFolha] = useState<FolhaDoRelatorio | null>(null);
  // Poucas colunas cabem em pé; as tabelas largas pedem o papel deitado.
  const [deitada, setDeitada] = useState(!CABEM_EM_PE.includes(qual));
  // Conta os pedidos de impressão: a janela só abre depois de a folha estar
  // desenhada, por isso o pedido passa por um efeito.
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
  // Só a folha de um cartão vai ao papel de cada vez: o último que pediu.
  const [minhaVez, pedirVez] = useVezNoPapel(qual);
  function imprimir() {
    pedirVez();
    setPedidos((n) => n + 1);
  }
  useEffect(() => {
    if (pedidos === 0) return;
    // Um instante depois: os outros cartões já tiraram a folha deles do papel.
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
  // O botão desabilitado no envio perde o foco: volta para ele.
  const voltar = useRecusa(envio);
  const voltarDaFolha = useRecusa(envioDaFolha);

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
    if (Object.keys(ruins).length > 0) return;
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

  return (
    <form
      ref={formulario}
      noValidate
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
      onSubmit={(e) => {
        e.preventDefault();
        // O formulário tem dois botões: quem enviou diz qual saída é.
        const botao = (e.nativeEvent as SubmitEvent).submitter;
        const paraImprimir =
          botao instanceof HTMLButtonElement && botao.value === "folha";
        (paraImprimir ? voltarDaFolha : voltar)(botao);
        exportar(paraImprimir);
      }}
    >
      <div>
        <h2 className="text-subtitulo">{titulo}</h2>
        <p className="text-corpo text-texto-suave">{texto}</p>
      </div>
      {/* Travados no envio: o resultado embaixo é o destes filtros. */}
      <fieldset
        disabled={enviando}
        className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2"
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
          <Selecao
            rotulo="Situação"
            value={filtros.situacao ?? ""}
            erro={campos.situacao}
            onChange={(e) => mudar({ situacao: e.target.value || undefined })}
          >
            <option value="">{situacoes.vazio}</option>
            {situacoes.opcoes.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </Selecao>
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
      </fieldset>
      <div className="mt-auto grid gap-3">
        <AvisoDeErro mensagem={solta} resposta={estado} />
        <output className="block text-corpo">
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
          <div className="grid gap-3 rounded-controle border border-linha p-3">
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
              tamanho="grande"
              className="w-full md:w-auto md:justify-self-start"
              onClick={imprimir}
            >
              <Printer className="size-5 shrink-0" aria-hidden="true" />
              Imprimir de novo
            </Botao>
            <p className="text-corpo text-texto-suave">
              Na janela de impressão, escolha “Salvar como PDF” para guardar o
              arquivo. Feita para o Chrome e o Edge. No Safari a folha pode sair
              em pé e com o cabeçalho só na primeira página: escolha a
              orientação na própria janela de impressão.
            </p>
            {minhaVez && <FolhaNoPapel folha={folha} deitada={deitada} />}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <Botao
            type="submit"
            value="csv"
            variante="secundario"
            tamanho="grande"
            carregando={envio.enviando}
            disabled={envioDaFolha.enviando}
            className="w-full md:w-auto"
          >
            <Download className="size-5 shrink-0" aria-hidden="true" />
            Exportar CSV
          </Botao>
          {temFolha && (
            <Botao
              type="submit"
              value="folha"
              variante="secundario"
              tamanho="grande"
              carregando={envioDaFolha.enviando}
              disabled={envio.enviando}
              className="w-full md:w-auto"
            >
              <Printer className="size-5 shrink-0" aria-hidden="true" />
              Imprimir ou salvar em PDF
            </Botao>
          )}
        </div>
        {temFolha && (
          <p className="text-corpo text-texto-suave">
            A folha de impressão leva até {numero.format(LINHAS_NA_FOLHA)}{" "}
            linhas e pode resumir as colunas. O CSV traz tudo.
          </p>
        )}
      </div>
    </form>
  );
}
