"use client";

// Importar planilha, no molde novo (T-135d, desenho da Planta): três blocos
// numerados, lado a lado quando a área de conteúdo é larga; o resultado
// embaixo, na largura toda, com os erros em tabela; e os botões na barra presa
// no pé. As regras, os textos e as ações de servidor são os de antes: mudou só
// o desenho.

import { Download } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  conferirImportacao,
  type EstadoDeEquipamentos,
  importarEquipamentos,
} from "@/modulos/equipamentos/acoes";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import {
  BYTES_DA_PLANILHA,
  colunasDe,
  LINHAS_POR_PLANILHA,
  modeloDaPlanilha,
} from "@/modulos/equipamentos/planilha";
import { DO_TIPO, TIPOS, type Tipo } from "@/modulos/equipamentos/regras";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Bloco, TABELA, TH } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEstreito } from "@/ui/use-estreito";
import type { LocalEscolhido } from "../../escolher-local";
import { useEnvio } from "../../use-envio";
import { BuscaDeLocal } from "../busca-de-local";
import { marcarNovos } from "../memoria";
import { nomeCurto } from "../tipos";

type Previa = NonNullable<EstadoDeEquipamentos["previa"]>;

/** O navegador baixa o modelo montado aqui mesmo: não vai ao servidor. */
function baixarModelo(tipo: Tipo) {
  const { nome, conteudo } = modeloDaPlanilha(tipo);
  const endereco = URL.createObjectURL(
    new Blob([conteudo], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = endereco;
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(endereco), 1000);
}

/** O miolo de um passo: o recuo do cartão e 16 entre os campos. */
const PASSO = "grid min-w-0 grid-cols-1 content-start gap-4 p-4";
// A célula de erro quebra a linha: a mensagem é uma frase. Não parte do `TD`
// do molde, que fixa a altura e proíbe a quebra: duas classes que se
// contradizem não se resolvem pela ordem em que são escritas, e a mensagem
// longa saía cortada.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

const MUDOU = "O arquivo mudou depois de escolhido. Escolha o arquivo de novo.";
const GRANDE_DEMAIS =
  "O arquivo passa de 1 MB. Divida a planilha em arquivos menores.";

export function Importacao({
  tipoInicial,
  comUnidade,
}: {
  tipoInicial: Tipo;
  comUnidade: boolean;
}) {
  const router = useRouter();
  const recado = useRecado();
  const estreito = useEstreito();
  const doArquivo = useId();
  const [tipo, setTipo] = useState<Tipo>(tipoInicial);
  const [local, setLocal] = useState<LocalEscolhido | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [tentou, setTentou] = useState(false);
  /**
   * O que a conferência achou. `chave` só existe sem erro: é o que identifica
   * a importação, e reenviar com ela não cria dois.
   */
  const [conferido, setConferido] = useState<{
    previa: Previa;
    chave?: string;
    /** Os bytes que foram conferidos: são eles que o Importar envia. */
    copia: File;
  }>();
  /** O que a tela descobriu ao ler o arquivo, na hora de enviar. */
  const [naLeitura, setNaLeitura] = useState<string>();
  /** A cópia que está sendo conferida agora. */
  const enviada = useRef<File | null>(null);
  const lendo = useRef(false);
  const campoDoArquivo = useRef<HTMLInputElement>(null);
  const [recusa, setRecusa] = useState<EstadoDeEquipamentos>();
  const resultado = useRef<HTMLDivElement>(null);
  const formulario = useRef<HTMLFormElement>(null);

  const conferir = useEnvio<EstadoDeEquipamentos>(
    conferirImportacao,
    (r) => {
      setRecusa(undefined);
      const copia = enviada.current;
      setConferido(
        r.previa && copia
          ? {
              previa: r.previa,
              copia,
              chave:
                r.previa.totalDeErros === 0 && r.previa.total > 0
                  ? crypto.randomUUID()
                  : undefined,
            }
          : undefined,
      );
    },
    (r) => {
      setConferido(undefined);
      setRecusa(r);
    },
  );
  const importar = useEnvio<EstadoDeEquipamentos>(
    importarEquipamentos,
    (r) => {
      setRecusa(undefined);
      // O arquivo ou o banco mudaram desde a conferência: nada foi gravado.
      if (r.previa) {
        return setConferido(
          (c) => c && { previa: r.previa as Previa, copia: c.copia },
        );
      }
      marcarNovos(r.ids ?? []);
      if (r.aviso) recado(r.aviso);
      router.push(enderecoDaLista({ tipo }));
    },
    (r) => {
      setRecusa(r);
      // O primeiro envio desta chave já valeu: recomeça da conferência.
      if (r.jaGravado) setConferido(undefined);
    },
  );
  const ocupado = conferir.enviando || importar.enviando;
  const sair = usePerguntaAoSair(arquivo !== null);

  // O botão desabilita no envio e o foco se perde: vai para o que o servidor
  // respondeu, que é também o que a pessoa precisa ler.
  useEffect(() => {
    // Durante o envio os campos estão desabilitados e não recebem foco.
    if (ocupado || (!conferido && !recusa)) return;
    // Recusa de um campo: o foco vai a ele. O resto se lê no resultado.
    (
      formulario.current?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      resultado.current
    )?.focus();
  }, [conferido, recusa, ocupado]);

  /** Mudou o que seria enviado: a conferência anterior não vale mais. */
  const recomecar = () => {
    setConferido(undefined);
    setRecusa(undefined);
  };

  const faltaLocal = !local ? "Escolha o local." : undefined;
  const faltaArquivo = !arquivo
    ? "Escolha o arquivo."
    : arquivo.size > BYTES_DA_PLANILHA
      ? GRANDE_DEMAIS
      : undefined;
  const erroDoLocal =
    recusa?.campos?.localId ?? (tentou ? faltaLocal : undefined);
  const erroDoArquivo =
    naLeitura ??
    recusa?.campos?.arquivo ??
    // Grande demais se diz na hora; a falta, só depois de tentar.
    (arquivo || tentou ? faltaArquivo : undefined);

  const dados = (copia: File, chave?: string) => {
    const envio = new FormData();
    envio.set("tipo", tipo);
    envio.set("localId", local?.localId ?? "");
    envio.set("arquivo", copia);
    if (chave) envio.set("chave", chave);
    return envio;
  };

  /**
   * Lê o arquivo antes de enviar. Quem corrige a planilha e salva por cima
   * muda o arquivo depois de escolhido, e o navegador se recusa a enviá-lo:
   * sem isto, a recusa pareceria falta de internet. O que vai ao servidor é a
   * cópia lida, e a mesma cópia é a que o Importar manda depois.
   */
  async function lerArquivo(): Promise<File | null> {
    if (!arquivo) return null;
    let copia: File | undefined;
    try {
      copia = new File([await arquivo.arrayBuffer()], arquivo.name, {
        type: arquivo.type,
      });
    } catch {
      // Segue para a recusa abaixo.
    }
    if (copia && copia.size <= BYTES_DA_PLANILHA) return copia;
    // Esvazia o campo: assim escolher o mesmo arquivo de novo volta a valer.
    if (campoDoArquivo.current) campoDoArquivo.current.value = "";
    setArquivo(null);
    recomecar();
    setNaLeitura(copia ? GRANDE_DEMAIS : MUDOU);
    requestAnimationFrame(() => campoDoArquivo.current?.focus());
    return null;
  }

  const { previa, chave } = conferido ?? {};
  const nome = (n: number) => `${n} ${nomeCurto(tipo, n)}`;

  return (
    <form
      ref={formulario}
      noValidate
      // Sem JavaScript o envio não pode ir pelo endereço; quem confere e
      // importa são as ações.
      method="post"
      // Largura total: o recipiente com nome decide quando os três passos
      // ficam lado a lado.
      className="@container/importar mt-4 flex grow flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        setTentou(true);
        if (faltaLocal || faltaArquivo) {
          // Depois do desenho, quando a falta já está marcada no campo.
          requestAnimationFrame(() =>
            formulario.current
              ?.querySelector<HTMLElement>("[aria-invalid=true]")
              ?.focus(),
          );
          return;
        }
        if (lendo.current) return;
        lendo.current = true;
        lerArquivo()
          .then((copia) => {
            if (!copia) return;
            recomecar();
            setNaLeitura(undefined);
            enviada.current = copia;
            conferir.enviar(dados(copia));
          })
          .finally(() => {
            lendo.current = false;
          });
      }}
    >
      {sair.pergunta}
      {/* O vão entre os blocos (16, e 24 a partir de 672 de conteúdo) segue a
          largura do recipiente, e não a da janela: com a barra de rolagem, a
          janela de 768 vale 753 e o degrau `md:` não chegava. Um recipiente
          não consulta a si mesmo, por isso esta caixa por dentro dele. */}
      <div className="flex grow flex-col gap-4 @2xl/importar:gap-6">
        {/* Três colunas iguais e da mesma altura no degrau largo. */}
        <div className="grid grid-cols-1 gap-4 @2xl/importar:gap-6 @5xl/importar:grid-cols-3">
          <Bloco titulo="1. Prepare a planilha">
            <fieldset disabled={ocupado} className={PASSO}>
              <Selecao
                rotulo="Tipo de equipamento"
                value={tipo}
                onChange={(e) => {
                  const novo = TIPOS.find((t) => t === e.target.value);
                  if (!novo) return;
                  setTipo(novo);
                  recomecar();
                }}
                erro={recusa?.campos?.tipo}
              >
                {TIPOS.map((t) => (
                  <option key={t} value={t}>
                    {DO_TIPO[t].nome}
                  </option>
                ))}
              </Selecao>
              <p className="text-apoio">
                Um tipo e um local por arquivo, até {LINHAS_POR_PLANILHA}{" "}
                linhas. Salve como CSV. As colunas deste tipo:{" "}
                <span className="wrap-anywhere">
                  {colunasDe(tipo)
                    .map((c) => c.titulo)
                    .join(", ")}
                  .
                </span>
              </p>
              <div>
                <Botao variante="secundario" onClick={() => baixarModelo(tipo)}>
                  <Download className="size-5 shrink-0" aria-hidden="true" />
                  Baixar planilha modelo
                </Botao>
              </div>
            </fieldset>
          </Bloco>

          <Bloco titulo="2. Escolha onde eles ficam">
            <fieldset disabled={ocupado} className={PASSO}>
              <div
                aria-invalid={erroDoLocal ? true : undefined}
                tabIndex={-1}
                className="min-w-0"
              >
                <BuscaDeLocal
                  comUnidade={comUnidade}
                  valor={local}
                  aoMudar={(l) => {
                    setLocal(l);
                    recomecar();
                  }}
                />
                <AvisoDeErro mensagem={erroDoLocal} />
              </div>
            </fieldset>
          </Bloco>

          <Bloco titulo="3. Envie o arquivo">
            <fieldset disabled={ocupado} className={PASSO}>
              <div className="grid grid-cols-1 gap-2">
                <label htmlFor={doArquivo} className="text-corpo font-medium">
                  Arquivo CSV
                </label>
                <input
                  id={doArquivo}
                  name="arquivo"
                  ref={campoDoArquivo}
                  type="file"
                  accept=".csv,text/csv"
                  aria-invalid={erroDoArquivo ? true : undefined}
                  aria-describedby={
                    erroDoArquivo ? `${doArquivo}-erro` : undefined
                  }
                  className="min-h-comando w-full rounded-controle border border-borda-controle bg-tela px-3 py-2 text-leitura text-tinta file:mr-3 file:rounded-controle file:border-0 file:bg-recuado file:px-3 file:py-1 file:text-tinta aria-invalid:border-critico"
                  onChange={(e) => {
                    setArquivo(e.target.files?.[0] ?? null);
                    setNaLeitura(undefined);
                    recomecar();
                  }}
                />
                {erroDoArquivo && (
                  <p
                    id={`${doArquivo}-erro`}
                    className="text-critico wrap-anywhere"
                  >
                    {erroDoArquivo}
                  </p>
                )}
              </div>
            </fieldset>
          </Bloco>
        </div>

        <div
          ref={resultado}
          tabIndex={-1}
          className="grid min-w-0 grid-cols-1 gap-4 rounded-controle focus-visible:outline-none"
        >
          <AvisoDeErro mensagem={recusa?.erro} resposta={recusa} />
          {previa && (
            <section
              aria-labelledby={`${doArquivo}-previa`}
              className="grid min-w-0 grid-cols-1 gap-4"
            >
              <h2 id={`${doArquivo}-previa`} className="text-secao">
                {previa.totalDeErros === 0
                  ? "Planilha conferida"
                  : "A planilha tem erros"}
              </h2>
              {previa.totalDeErros === 0 ? (
                <p className="wrap-anywhere">
                  {previa.total === 1
                    ? `1 linha, sem erro. Vai para ${local?.caminho}.`
                    : `${previa.total} linhas, sem erro. Vão para ${local?.caminho}.`}{" "}
                  Nada foi gravado ainda.
                </p>
              ) : (
                <>
                  <p>
                    {previa.totalDeErros === 1
                      ? "1 erro"
                      : `${previa.totalDeErros} erros`}{" "}
                    em{" "}
                    {previa.total === 1 ? "1 linha" : `${previa.total} linhas`}.
                    Nada foi gravado. Corrija na planilha e envie o arquivo de
                    novo.
                  </p>
                  {previa.erros.length < previa.totalDeErros && (
                    <p className="text-apoio">
                      Aparecem os primeiros {previa.erros.length}.
                    </p>
                  )}
                  {estreito ? (
                    // No celular, duas linhas por erro: onde, e o que é.
                    <ul className="divide-y divide-borda rounded-cartao border border-borda">
                      {previa.erros.map((e, i) => (
                        <li
                          // biome-ignore lint/suspicious/noArrayIndexKey: a lista não muda de ordem
                          key={i}
                          className="px-4 py-3 wrap-anywhere"
                        >
                          <p className="font-medium">
                            Linha {e.linha}
                            {e.coluna ? `, ${e.coluna}` : ""}
                          </p>
                          <p>{e.mensagem}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="overflow-hidden rounded-cartao border border-borda">
                      <table className={TABELA}>
                        <thead>
                          <tr>
                            <th scope="col" className={`${TH} w-24`}>
                              Linha
                            </th>
                            <th scope="col" className={`${TH} w-56`}>
                              Coluna
                            </th>
                            <th scope="col" className={TH}>
                              Erro
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {previa.erros.map((e, i) => (
                            <tr
                              // biome-ignore lint/suspicious/noArrayIndexKey: a lista não muda de ordem
                              key={i}
                              className="group"
                            >
                              <td className={`${CELULA} tabular-nums`}>
                                {e.linha}
                              </td>
                              <td className={CELULA}>{e.coluna ?? ""}</td>
                              <td className={CELULA}>{e.mensagem}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {/* Um botão principal só: antes de conferir, e com erro, é conferir;
          conferida sem erro, é importar, e conferir de novo vira secundário. */}
        <BarraDeAcoes largura="w-full">
          <Link
            href="/equipamentos"
            className={classesDoBotao({ variante: "secundario" })}
          >
            Cancelar
          </Link>
          <Botao
            type="submit"
            variante={chave ? "secundario" : "primario"}
            carregando={conferir.enviando}
            disabled={importar.enviando}
            className={chave && previa ? undefined : "max-md:order-first"}
          >
            {previa ? "Conferir de novo" : "Conferir planilha"}
          </Botao>
          {chave && previa && (
            <Botao
              carregando={importar.enviando}
              disabled={ocupado}
              className="max-md:order-first"
              onClick={() =>
                // A cópia conferida, e não o arquivo como está agora.
                conferido && importar.enviar(dados(conferido.copia, chave))
              }
            >
              Importar {nome(previa.total)}
            </Botao>
          )}
        </BarraDeAcoes>
      </div>
    </form>
  );
}
