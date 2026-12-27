"use client";

import { Download } from "lucide-react";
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
import { Botao } from "@/ui/botao";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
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
      className="mt-secao grid max-w-formulario grid-cols-1 gap-secao text-corpo"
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
      <fieldset disabled={ocupado} className="grid min-w-0 grid-cols-1 gap-4">
        <legend className="mb-4 text-secao">1. Prepare a planilha</legend>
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
        <p className="text-texto-suave">
          Um tipo e um local por arquivo, até {LINHAS_POR_PLANILHA} linhas.
          Salve como CSV. As colunas deste tipo:{" "}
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

      <fieldset disabled={ocupado} className="grid min-w-0 grid-cols-1 gap-4">
        <legend className="mb-4 text-secao">2. Escolha onde eles ficam</legend>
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

      <fieldset disabled={ocupado} className="grid min-w-0 grid-cols-1 gap-4">
        <legend className="mb-4 text-secao">3. Envie o arquivo</legend>
        <div className="grid grid-cols-1 gap-2">
          <label htmlFor={doArquivo} className="font-medium">
            Arquivo CSV
          </label>
          <input
            id={doArquivo}
            name="arquivo"
            ref={campoDoArquivo}
            type="file"
            accept=".csv,text/csv"
            aria-invalid={erroDoArquivo ? true : undefined}
            aria-describedby={erroDoArquivo ? `${doArquivo}-erro` : undefined}
            className="min-h-campo w-full rounded-controle border border-linha-forte bg-painel px-3 py-2 text-corpo text-texto file:mr-3 file:rounded-controle file:border-0 file:bg-fundo-recuo file:px-3 file:py-2 file:text-corpo file:text-texto aria-invalid:border-critico"
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              setNaLeitura(undefined);
              recomecar();
            }}
          />
          {erroDoArquivo && (
            <p id={`${doArquivo}-erro`} className="text-critico wrap-anywhere">
              {erroDoArquivo}
            </p>
          )}
        </div>
        <div>
          <Botao
            type="submit"
            tamanho="grande"
            variante={chave ? "secundario" : "primario"}
            carregando={conferir.enviando}
          >
            {previa ? "Conferir de novo" : "Conferir planilha"}
          </Botao>
        </div>
      </fieldset>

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
              <>
                <p className="wrap-anywhere">
                  {previa.total === 1
                    ? `1 linha, sem erro. Vai para ${local?.caminho}.`
                    : `${previa.total} linhas, sem erro. Vão para ${local?.caminho}.`}{" "}
                  Nada foi gravado ainda.
                </p>
                {chave && (
                  <div>
                    <Botao
                      tamanho="grande"
                      carregando={importar.enviando}
                      disabled={ocupado}
                      onClick={() =>
                        // A cópia conferida, e não o arquivo como está agora.
                        conferido &&
                        importar.enviar(dados(conferido.copia, chave))
                      }
                    >
                      Importar {nome(previa.total)}
                    </Botao>
                  </div>
                )}
              </>
            ) : (
              <>
                <p>
                  {previa.totalDeErros === 1
                    ? "1 erro"
                    : `${previa.totalDeErros} erros`}{" "}
                  em {previa.total === 1 ? "1 linha" : `${previa.total} linhas`}
                  . Nada foi gravado. Corrija na planilha e envie o arquivo de
                  novo.
                </p>
                {previa.erros.length < previa.totalDeErros && (
                  <p className="text-texto-suave">
                    Aparecem os primeiros {previa.erros.length}.
                  </p>
                )}
                <ul className="divide-y divide-linha rounded-controle border border-linha">
                  {previa.erros.map((e, i) => (
                    <li
                      // biome-ignore lint/suspicious/noArrayIndexKey: a lista não muda de ordem
                      key={i}
                      className="px-3 py-3 wrap-anywhere"
                    >
                      <span className="font-medium">
                        Linha {e.linha}
                        {e.coluna ? `, ${e.coluna}` : ""}:
                      </span>{" "}
                      {e.mensagem}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </div>
    </form>
  );
}
