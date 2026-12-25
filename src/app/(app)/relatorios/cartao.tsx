"use client";

import { Download } from "lucide-react";
import { useRef, useState } from "react";
import {
  DO_TIPO,
  SITUACOES,
  type Situacao,
  TIPOS,
} from "@/modulos/equipamentos/regras";
import {
  type EstadoDoRelatorio,
  exportarRelatorio,
} from "@/modulos/relatorios/acoes";
import {
  type FiltrosDoRelatorio,
  type Relatorio,
  SITUACOES_DA_ATA_NO_RELATORIO,
  SITUACOES_DA_TURMA_NO_RELATORIO,
  SITUACOES_DO_CERTIFICADO_NO_RELATORIO,
} from "@/modulos/relatorios/tipos";
import { SITUACOES_DA_NC, type SituacaoDaNc } from "@/modulos/rondas/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { Selecao } from "@/ui/selecao";
import { FiltrosDeLugar } from "../equipamentos/lugar";
import { SITUACAO_NA_TELA as DA_TURMA } from "../treinamentos/textos";
import { useEnvio, useRecusa } from "../use-envio";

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

/** O servidor recusa filtro que o relatório não usa: cada um mostra os seus. */
const RELATORIO: Record<
  Relatorio,
  {
    titulo: string;
    texto: string;
    periodo?: string;
    situacoes?: { vazio: string; opcoes: [string, string][] };
    tipo?: boolean;
  }
> = {
  equipamentos: {
    titulo: "Equipamentos",
    texto: "Cada equipamento, onde está e quando vence.",
    situacoes: {
      vazio: "Em uso e em manutenção",
      opcoes: SITUACOES.map((s) => [s, DA_SITUACAO[s]]),
    },
    tipo: true,
  },
  inspecoes: {
    titulo: "Inspeções",
    texto: "O que foi conferido nas rondas, com o resultado.",
    periodo: "Feita",
    tipo: true,
  },
  "nao-conformidades": {
    titulo: "Não-conformidades",
    texto: "Os problemas abertos, com responsável, prazo e conclusão.",
    periodo: "Aberta",
    situacoes: {
      vazio: "Todas",
      opcoes: SITUACOES_DA_NC.map((s) => [s, DA_NC[s]]),
    },
    tipo: true,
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

export function CartaoDoRelatorio({
  qual,
  edificacoes,
}: {
  qual: Relatorio;
  edificacoes: {
    id: string;
    nome: string;
    unidadeId: string;
    unidade: string;
  }[];
}) {
  const { titulo, texto, periodo, situacoes, tipo } = RELATORIO[qual];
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

  const { estado, enviando, enviar, limpar } = envio;
  // O botão desabilitado no envio perde o foco: volta para ele.
  const voltar = useRecusa(envio);

  const mudar = (mudancas: FiltrosDoRelatorio) => {
    setFiltros((antes) => ({ ...antes, ...mudancas }));
    limpar();
  };
  const campos = estado.campos ?? {};
  const naTela: Campos[] = [
    ...(periodo ? (["de", "ate"] as const) : []),
    ...(situacoes ? (["situacao"] as const) : []),
    ...(tipo ? (["tipo"] as const) : []),
  ];
  // Recusa de um filtro sem campo próprio para mostrá-la aparece embaixo.
  const solta =
    estado.erro ??
    Object.entries(campos).find(([c]) => !naTela.includes(c as Campos))?.[1];

  function exportar() {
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
    enviar(dados);
  }

  return (
    <form
      ref={formulario}
      noValidate
      aria-label={titulo}
      className="flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
      onSubmit={(e) => {
        e.preventDefault();
        voltar(e.currentTarget.querySelector("button[type=submit]"));
        exportar();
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
        {tipo && (
          <Selecao
            rotulo="Tipo"
            value={filtros.tipo ?? ""}
            erro={campos.tipo}
            onChange={(e) => mudar({ tipo: e.target.value || undefined })}
          >
            <option value="">Todos</option>
            {TIPOS.map((t) => (
              <option key={t} value={t}>
                {DO_TIPO[t].nome}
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
          {estado.linhas === 0 && <p>Nada bate com esses filtros.</p>}
          {!!estado.linhas && (
            <p>
              Arquivo baixado com {numero.format(estado.linhas)}{" "}
              {estado.linhas === 1 ? "linha" : "linhas"}.
            </p>
          )}
          {estado.aviso && <p className="text-atencao">{estado.aviso}</p>}
        </output>
        <Botao
          type="submit"
          variante="secundario"
          tamanho="grande"
          carregando={enviando}
          className="w-full md:w-auto md:justify-self-start"
        >
          <Download className="size-5 shrink-0" aria-hidden="true" />
          Exportar CSV
        </Botao>
      </div>
    </form>
  );
}
