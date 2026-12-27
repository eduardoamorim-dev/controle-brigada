"use client";

// Adicionar e editar equipamento, no molde novo (T-135d, desenho da Planta):
// largura total, cada seção num bloco, grade de 1, 2 ou 3 colunas pela largura
// da área de conteúdo, "Cada um dos N" em linhas e a barra presa no pé. As
// regras, os textos, as ações e os endereços são os de antes: mudou só o
// desenho.

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  adicionar,
  type EstadoDeEquipamentos,
  editar,
} from "@/modulos/equipamentos/acoes";
import { ESQUEMAS } from "@/modulos/equipamentos/atributos";
import type { Ficha } from "@/modulos/equipamentos/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import {
  CADASTRO_POR_VEZ,
  conferirDatas,
  type Data,
  DO_TIPO,
  ehCodigo,
  faixaDeCodigos,
  type Prazo,
  prazosDe,
  recadoDoCadastro,
  sugerirVencimento,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import {
  type EdificacaoParaEscolher,
  EscolherLocal,
  type LocalEscolhido,
} from "../escolher-local";
import { useEnvio } from "../use-envio";
import { AvisosDaRecarga } from "./avisos";
import { dadosDe, useChave } from "./dialogo";
import {
  ENDERECO_DOS_ESCOLHIDOS,
  guardarEscolhidos,
} from "./etiquetas/escolhidos";
import { locaisParaEditar } from "./locais";
import {
  esquecerRepeticao,
  guardarRepeticao,
  lerRepeticao,
  marcarNovos,
} from "./memoria";
import {
  type CampoDoTipo,
  DA_TELA,
  enderecoDe,
  nomeCurto,
  type Valores,
} from "./tipos";

type Datas = Partial<Record<Prazo, { feitoEm?: string; venceEm?: string }>>;
type DeCada = { referencia: string; selo: string }[];

const DOS_PRAZOS: Record<
  Prazo,
  { feito: string; vence: string; ajuda?: string; ajudaDoVence?: string }
> = {
  recarga: {
    feito: "Última recarga",
    vence: "Recarga vence em",
    ajuda: "Se for novo, use a data de fabricação.",
    ajudaDoVence: "Confira na etiqueta.",
  },
  teste_hidrostatico: {
    feito: "Último teste hidrostático",
    vence: "Teste vence em",
    ajuda: "Se só houver o ano, use 1º de janeiro.",
  },
  inspecao_co2: {
    feito: "Última inspeção técnica",
    vence: "Inspeção vence em",
  },
  ensaio_mangueira: {
    feito: "Último ensaio da mangueira",
    vence: "Ensaio vence em",
  },
  bateria: { feito: "Última troca da bateria", vence: "Bateria vence em" },
};

/** Os dados de um tipo como texto, que é o que os campos guardam. */
const emTexto = (a: Record<string, unknown>): Valores =>
  Object.fromEntries(
    Object.entries(a).map(([k, v]) => [
      k,
      typeof v === "number" ? String(v).replace(".", ",") : String(v),
    ]),
  );

function CampoDinamico({
  campo,
  valores,
  erro,
  aoMudar,
}: {
  campo: CampoDoTipo;
  valores: Valores;
  erro?: string;
  aoMudar: (valor: string) => void;
}) {
  const rotulo =
    typeof campo.rotulo === "string" ? campo.rotulo : campo.rotulo(valores);
  const valor = valores[campo.nome] ?? "";
  if (campo.entrada === "escolha") {
    return (
      <Selecao
        rotulo={rotulo}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        erro={erro}
      >
        <option value="" disabled={!campo.detalhe}>
          {campo.detalhe ? "Não informado" : "Escolha"}
        </option>
        {Object.entries(campo.opcoes ?? {}).map(([v, nome]) => (
          <option key={v} value={v}>
            {nome}
          </option>
        ))}
      </Selecao>
    );
  }
  return (
    <Campo
      rotulo={rotulo}
      name={campo.nome}
      inputMode={campo.entrada === "numero" ? "decimal" : undefined}
      autoComplete="off"
      maxLength={campo.maximo}
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      ajuda={campo.ajuda}
      erro={erro}
    />
  );
}

/** O miolo de uma seção: o recuo do cartão e 16 entre o que vai dentro. */
const MIOLO = "grid min-w-0 grid-cols-1 gap-4 p-4";

/**
 * A moldura de uma seção, igual à do `Bloco` do molde (`src/ui/bloco.tsx`),
 * mas SEM o recipiente de consulta dele (`@container/bloco`). Com o
 * recipiente, quando entra o bloco "Cada um dos N" o navegador deixa de
 * desenhar os blocos cujo conteúdo mudou ("O que é" e "Onde fica" ficavam com
 * 2 px, sem campo nenhum, até recarregar). Aqui ninguém consulta a largura do
 * bloco: as colunas saem do recipiente do formulário.
 */
function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section
      data-bloco
      className="flex min-w-0 flex-col overflow-hidden rounded-cartao border border-borda bg-tela"
    >
      <header className="flex h-12 shrink-0 items-center border-b border-borda px-4">
        <h2 className="truncate text-base font-semibold">{titulo}</h2>
      </header>
      {children}
    </section>
  );
}

/**
 * Seção que abre e fecha, com a mesma moldura do `Bloco` do molde: o título é
 * o botão. Fechada, continua no HTML (os campos guardam o que foi digitado).
 */
function BlocoQueAbre({
  titulo,
  texto,
  aberto,
  aoAlternar,
  children,
}: {
  titulo: string;
  texto?: string;
  aberto: boolean;
  aoAlternar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      data-bloco
      className="min-w-0 overflow-hidden rounded-cartao border border-borda bg-tela"
    >
      <h2>
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={id}
          onClick={aoAlternar}
          className={cn(
            "flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left hover:bg-recuado",
            aberto && "border-b border-borda",
          )}
        >
          <ChevronRight
            className={cn(
              "size-4 shrink-0 text-apoio motion-safe:transition-transform motion-safe:duration-200",
              aberto && "rotate-90",
            )}
            aria-hidden="true"
          />
          <span className="min-w-0">
            <span className="block text-base font-semibold">{titulo}</span>
            {texto && (
              <span className="block text-sm font-normal text-apoio">
                {texto}
              </span>
            )}
          </span>
        </button>
      </h2>
      <div id={id} className={cn(!aberto && "hidden")}>
        {children}
      </div>
    </section>
  );
}

/** "extintor", "5 luminárias"; escolhido o tipo, "porta" ou "rota". */
function nomeNoBotao(tipo: Tipo, quantos: number, escolhido?: string) {
  // Corredor, escada, rampa e saída são todos rota; só a porta é porta.
  const doEscolhido = escolhido === "porta" ? "porta" : "rota";
  const nome =
    tipo === "rota" && escolhido
      ? `${doEscolhido}${quantos === 1 ? "" : "s"}`
      : nomeCurto(tipo, quantos);
  return quantos === 1 ? nome : `${quantos} ${nome}`;
}

// A grade dos campos: 1 coluna no celular, 2 no primeiro degrau da área de
// conteúdo, 3 no largo. Quem mede é o recipiente do formulário, e não a tela:
// o menu lateral toma um pedaço dela.
const GRADE =
  "grid grid-cols-1 gap-4 @xl/formulario:grid-cols-2 @5xl/formulario:grid-cols-3";
// Os prazos vão sempre aos pares: a data que vence ao lado da que a gerou.
const PARES = "grid grid-cols-1 gap-4 @xl/formulario:grid-cols-2";
/** Campo largo: ocupa a linha toda da grade. */
const LINHA_TODA = "col-span-full";

export function FormularioDeEquipamento({
  tipo,
  ficha,
  codigoSugerido = "",
  hoje,
  edificacoes = [],
  podeEtiquetar = false,
}: {
  tipo: Tipo;
  /** Com ela, é edição. */
  ficha?: Ficha;
  codigoSugerido?: string;
  hoje: Data;
  edificacoes?: EdificacaoParaEscolher[];
  /** Quem imprime ganha o atalho no recado dos recém-criados. */
  podeEtiquetar?: boolean;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [chave, renovarChave] = useChave();
  const formulario = useRef<HTMLFormElement>(null);
  const editando = !!ficha;
  const doTipo = DA_TELA[tipo];
  // A lista é uma só (T-135): o tipo é um filtro dela, e o equipamento abre
  // em janela, por cima dela.
  const lista = enderecoDaLista({ tipo });
  const voltarPara = ficha ? enderecoDaLista({ item: ficha.id }) : lista;

  const [valores, setValores] = useState<Valores>(() =>
    ficha ? emTexto(ficha.atributos) : { ...doTipo.iniciais },
  );
  /** Null: ainda o sugerido, que muda quando alguém cadastra. */
  const [digitado, setCodigo] = useState<string | null>(ficha?.codigo ?? null);
  const codigo = digitado ?? codigoSugerido;
  const [quantidade, setQuantidade] = useState("1");
  const [local, setLocal] = useState<LocalEscolhido | null>(null);
  const [referencia, setReferencia] = useState(ficha?.referencia ?? "");
  const [observacao, setObservacao] = useState(ficha?.observacao ?? "");
  const [datas, setDatas] = useState<Datas>({});
  const [cada, setCada] = useState<DeCada>([]);
  const [selo, setSelo] = useState(String(ficha?.atributos.selo ?? ""));
  const [detalhes, setDetalhes] = useState(false);
  const [deCadaUm, setDeCadaUm] = useState(false);
  const [escolhendo, setEscolhendo] = useState<HTMLElement>();
  const [saindo, setSaindo] = useState(false);
  const [mudou, setMudou] = useState(false);
  const [tentou, setTentou] = useState(0);

  // "Adicionar outros": o mesmo modelo, no mesmo local.
  useLayoutEffect(() => {
    if (editando) return;
    const repetir = lerRepeticao(tipo);
    if (repetir) {
      setValores(repetir.valores);
      setLocal(repetir.local);
    }
    const depois = setTimeout(esquecerRepeticao, 500);
    return () => clearTimeout(depois);
  }, [editando, tipo]);

  const quantos = Number(quantidade);
  const quantosValem =
    Number.isInteger(quantos) && quantos >= 1 && quantos <= CADASTRO_POR_VEZ
      ? quantos
      : 0;
  const varios = !editando && quantosValem > 1;
  const codigos =
    quantosValem > 0 ? faixaDeCodigos(codigo.trim(), quantosValem) : null;
  const prazos = editando ? [] : prazosDe(tipo, valores);
  const venceEm = (p: Prazo) =>
    datas[p]?.venceEm ?? sugerirVencimento(p, datas[p]?.feitoEm ?? "") ?? "";

  const { estado, enviando, enviar } = useEnvio<EstadoDeEquipamentos>(
    ficha ? editar : adicionar,
    (r) => {
      setMudou(false);
      if (ficha) {
        if (r.aviso) recado(r.aviso);
      } else {
        const ids = r.ids ?? [];
        marcarNovos(ids);
        const repetir = local && {
          tipo,
          local,
          // Só o que define o modelo: o selo é de um só.
          valores,
        };
        recado(recadoDoCadastro(tipo, ids.length, valores.tipo), [
          ...(repetir
            ? [
                {
                  rotulo: "Adicionar outros",
                  fazer: () => {
                    guardarRepeticao(repetir);
                    router.push(`${enderecoDe(tipo)}/novo`);
                  },
                },
              ]
            : []),
          ...(podeEtiquetar && ids.length > 0
            ? [
                {
                  rotulo:
                    ids.length === 1
                      ? "Imprimir etiqueta"
                      : "Imprimir etiquetas",
                  fazer: () => {
                    guardarEscolhidos(ids);
                    router.push(ENDERECO_DOS_ESCOLHIDOS);
                  },
                },
              ]
            : []),
        ]);
      }
      router.push(voltarPara);
    },
  );

  const campos = doTipo.campos.filter((c) => c.visivel?.(valores) ?? true);
  // As mesmas regras do servidor, para apontar tudo de uma vez.
  const faltas: Record<string, string> = {};
  // Só o que está na tela: erro em campo escondido travaria o envio sem aviso.
  const lido = ESQUEMAS[tipo].safeParse(
    Object.fromEntries(campos.map((c) => [c.nome, valores[c.nome] ?? ""])),
  );
  if (!lido.success) {
    for (const falha of lido.error.issues) {
      faltas[`dado.${String(falha.path[0])}`] ??= falha.message;
    }
  }
  if (!codigo.trim()) faltas.codigo = "Informe um código.";
  else if (!ehCodigo(codigo.trim())) {
    faltas.codigo =
      "Use até 30 letras sem acento, números, ponto, hífen ou barra.";
  } else if (quantosValem > 1 && !codigos) {
    faltas.codigo =
      "Para adicionar vários, o código precisa terminar em número.";
  }
  if (!editando) {
    if (!quantosValem) faltas.quantidade = "Informe um número de 1 a 50.";
    if (!local) faltas.localId = "Escolha o local.";
    for (const p of prazos) {
      const falha = conferirDatas(
        p,
        { feitoEm: datas[p]?.feitoEm || null, venceEm: venceEm(p) || null },
        hoje,
      );
      if (falha) faltas[`${p}.${falha.campo}`] = falha.mensagem;
    }
  }

  const doServidor = estado.campos ?? {};
  const erro = (nome: string) =>
    (tentou ? faltas[nome] : undefined) ?? doServidor[nome];

  const nosDetalhes = [
    ...campos.filter((c) => c.detalhe).map((c) => `dado.${c.nome}`),
    "observacao",
    "dado.selo",
  ];
  const naTela = [
    ...campos.map((c) => `dado.${c.nome}`),
    ...prazos.flatMap((p) => [`${p}.feitoEm`, `${p}.venceEm`]),
    "codigo",
    "quantidade",
    "localId",
    "referencia",
    "observacao",
    "cada.referencia",
    "cada.selo",
    "dado.selo",
  ];
  const semLugar = Object.entries(doServidor).find(
    ([nome]) => !naTela.includes(nome),
  )?.[1];

  // A chave já gravou outros dados: troca, para o próximo envio valer.
  useEffect(() => {
    if (estado.jaGravado) renovarChave();
  }, [estado, renovarChave]);

  // Abre o bloco que tem o erro e leva o foco ao primeiro campo com problema.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por tentativa e por resposta
  useEffect(() => {
    if (!tentou && !estado.erro && !estado.campos) return;
    const com = Object.keys({ ...(tentou ? faltas : {}), ...estado.campos });
    if (com.some((nome) => nosDetalhes.includes(nome))) setDetalhes(true);
    if (com.some((nome) => nome.startsWith("cada."))) setDeCadaUm(true);
    const espera = requestAnimationFrame(() =>
      formulario.current
        ?.querySelector<HTMLElement>("[aria-invalid=true], [data-aviso]")
        ?.focus(),
    );
    return () => cancelAnimationFrame(espera);
  }, [tentou, estado]);

  // Ponto de referência e selo são de um só. Ao passar para vários, o que já foi
  // digitado vai para o cartão do primeiro, à vista; voltando a um, retorna.
  function mudarQuantidade(texto: string) {
    const n = Number(texto);
    const valido = Number.isInteger(n) && n >= 1 && n <= CADASTRO_POR_VEZ;
    setQuantidade(texto);
    if (!valido) return;
    if (n > 1 && (referencia || selo)) {
      setCada((antes) => [{ referencia, selo }, ...antes.slice(1)]);
      setReferencia("");
      setSelo("");
      setDeCadaUm(true);
    } else if (n === 1 && (cada[0]?.referencia || cada[0]?.selo)) {
      setReferencia(cada[0].referencia);
      setSelo(cada[0].selo);
      setCada((antes) => [{ referencia: "", selo: "" }, ...antes.slice(1)]);
    }
  }

  function salvar() {
    if (Object.keys(faltas).length > 0) {
      setTentou((v) => v + 1);
      return;
    }
    const dados = Object.fromEntries(
      campos.map((c) => [`dado.${c.nome}`, valores[c.nome] ?? ""]),
    );
    const comum = { codigo, observacao, ...dados };
    if (ficha) {
      enviar(
        dadosDe({
          ...comum,
          referencia,
          ...(tipo === "extintor" && { "dado.selo": selo }),
          id: ficha.id,
          versao: String(ficha.versao),
        }),
      );
      return;
    }
    // Um por equipamento, na ordem, vazios inclusive.
    const deCada = Array.from(
      { length: quantosValem },
      (_, i) => cada[i] ?? { referencia: "", selo: "" },
    );
    enviar(
      dadosDe({
        ...comum,
        chave,
        referencia: varios ? "" : referencia,
        tipo,
        quantidade,
        localId: local?.localId ?? "",
        ...Object.fromEntries(
          prazos.flatMap((p) => [
            [`${p}.feitoEm`, datas[p]?.feitoEm ?? ""],
            [`${p}.venceEm`, venceEm(p)],
          ]),
        ),
        ...(varios
          ? {
              "cada.referencia": deCada.map((c) => c.referencia),
              "cada.selo": deCada.map((c) => c.selo),
            }
          : tipo === "extintor" && selo
            ? { "cada.selo": [selo] }
            : {}),
      }),
    );
  }

  const mudar = (nome: string) => (valor: string) =>
    setValores((v) => ({ ...v, [nome]: valor }));
  const dinamico = (c: CampoDoTipo) => (
    <CampoDinamico
      key={c.nome}
      campo={c}
      valores={valores}
      erro={erro(`dado.${c.nome}`)}
      aoMudar={mudar(c.nome)}
    />
  );
  const segurarSaida = (e: { preventDefault: () => void }) => {
    if (!mudou) return;
    e.preventDefault();
    setSaindo(true);
  };
  const semData = prazos.some((p) => !venceEm(p));
  const titulo = ficha
    ? `Editar ${ficha.codigo}`
    : `Adicionar ${doTipo.varios}`;
  const botao = editando
    ? "Salvar"
    : `Adicionar ${nomeNoBotao(tipo, varios ? quantosValem : 1, valores.tipo)}`;

  return (
    <>
      <CabecalhoDaPagina
        titulo={titulo}
        caminho={[
          {
            href: "/equipamentos",
            rotulo: "Equipamentos",
            aoNavegar: segurarSaida,
          },
          ...(ficha
            ? [
                {
                  href: lista,
                  rotulo: DO_TIPO[tipo].nome,
                  aoNavegar: segurarSaida,
                },
              ]
            : []),
          {
            href: voltarPara,
            rotulo: ficha ? ficha.codigo : DO_TIPO[tipo].nome,
            aoNavegar: segurarSaida,
          },
        ]}
      />
      {editando && (
        <p className="mt-4 text-apoio">
          Os prazos mudam pelo serviço ou pela correção de data.
        </p>
      )}

      <form
        ref={formulario}
        noValidate
        // Sem JavaScript o envio não pode ir pelo endereço (GET poria os
        // campos nele); quem grava é a ação, no `onSubmit`.
        method="post"
        // Largura total; o recipiente com nome decide as colunas da grade.
        className="@container/formulario mt-4 flex grow flex-col gap-4 md:gap-6"
        onChange={() => setMudou(true)}
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {(estado.erro || semLugar) && (
          <div data-aviso tabIndex={-1}>
            <AvisoDeErro mensagem={estado.erro ?? semLugar} resposta={estado} />
            {estado.jaGravado && (
              <Link
                href={lista}
                className={classesDoBotao({
                  variante: "secundario",
                  className: "mt-3",
                })}
              >
                Ver {nomeCurto(tipo, 2)}
              </Link>
            )}
          </div>
        )}
        {/* Trava os campos durante o envio. A grade fica no div de dentro
            do `Travavel` (ver a peça): o bloco "Cada um dos N" aparece e
            some, e não pode ser filho direto de um fieldset. */}
        <Travavel
          travado={enviando}
          className="grid min-w-0 grid-cols-1 gap-4 md:gap-6"
        >
          <Bloco titulo="O que é">
            <div className={cn(MIOLO, GRADE)}>
              {campos.filter((c) => !c.detalhe).map(dinamico)}
              {!editando && (
                <Campo
                  rotulo="Quantos iguais?"
                  name="quantidade"
                  inputMode="numeric"
                  autoComplete="off"
                  value={quantidade}
                  onChange={(e) => mudarQuantidade(e.target.value)}
                  ajuda="De 1 a 50."
                  erro={
                    quantidade && !quantosValem
                      ? "Informe um número de 1 a 50."
                      : erro("quantidade")
                  }
                />
              )}
              <Campo
                rotulo={varios ? "Primeiro código" : "Código"}
                name="codigo"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={30}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                ajuda={
                  varios && codigos
                    ? `Vão de ${codigos[0]} a ${codigos.at(-1)}.`
                    : ficha && codigo.trim() !== ficha.codigo
                      ? "A etiqueta colada no equipamento ainda tem o código antigo."
                      : undefined
                }
                erro={erro("codigo")}
              />
            </div>
          </Bloco>

          <Bloco titulo="Onde fica">
            <div className={MIOLO}>
              {!editando && (
                <div className="grid grid-cols-1 gap-2">
                  <Botao
                    variante="secundario"
                    tamanho="campo"
                    aria-invalid={erro("localId") ? true : undefined}
                    aria-describedby={
                      erro("localId") ? "erro-do-local" : undefined
                    }
                    className="justify-start px-3! whitespace-normal text-left wrap-anywhere aria-invalid:border-critico"
                    onClick={(e) => setEscolhendo(e.currentTarget)}
                  >
                    {local ? local.caminho : "Escolher o local"}
                  </Botao>
                  {erro("localId") && (
                    <p id="erro-do-local" className="text-critico">
                      {erro("localId")}
                    </p>
                  )}
                </div>
              )}
              {!varios && (
                <div className={GRADE}>
                  <Campo
                    rotulo="Ponto de referência (opcional)"
                    name="referencia"
                    autoComplete="off"
                    maxLength={120}
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                    ajuda="Exemplo: ao lado do elevador."
                    erro={erro("referencia") ?? erro("cada.referencia")}
                  />
                </div>
              )}
            </div>
          </Bloco>

          {prazos.length > 0 && (
            <Bloco titulo="Prazos">
              <div className={MIOLO}>
                {prazos.map((p) => (
                  <div key={p} className={PARES}>
                    <Campo
                      rotulo={DOS_PRAZOS[p].feito}
                      name={`${p}.feitoEm`}
                      type="date"
                      max={hoje}
                      value={datas[p]?.feitoEm ?? ""}
                      onChange={(e) =>
                        setDatas((d) => ({
                          ...d,
                          [p]: { ...d[p], feitoEm: e.target.value },
                        }))
                      }
                      ajuda={
                        p === "ensaio_mangueira" &&
                        Number(valores.mangueiras) > 1
                          ? "Se as datas forem diferentes, use a da mangueira que vence primeiro."
                          : DOS_PRAZOS[p].ajuda
                      }
                      erro={erro(`${p}.feitoEm`)}
                    />
                    <div>
                      <Campo
                        rotulo={DOS_PRAZOS[p].vence}
                        name={`${p}.venceEm`}
                        type="date"
                        value={venceEm(p)}
                        onChange={(e) =>
                          setDatas((d) => ({
                            ...d,
                            [p]: { ...d[p], venceEm: e.target.value },
                          }))
                        }
                        ajuda={DOS_PRAZOS[p].ajudaDoVence}
                        erro={erro(`${p}.venceEm`)}
                      />
                      {p === "recarga" && (
                        <AvisosDaRecarga
                          cadastro
                          agente={valores.agente}
                          feitoEm={datas.recarga?.feitoEm}
                          venceEm={venceEm("recarga")}
                          testeVenceEm={venceEm("teste_hidrostatico")}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Bloco>
          )}

          <BlocoQueAbre
            titulo="Mais detalhes"
            aberto={detalhes}
            aoAlternar={() => setDetalhes(!detalhes)}
          >
            <div className={cn(MIOLO, GRADE)}>
              {campos.filter((c) => c.detalhe).map(dinamico)}
              {tipo === "extintor" && !varios && (
                <Campo
                  rotulo="Número do selo do INMETRO"
                  name="selo"
                  autoComplete="off"
                  maxLength={40}
                  value={selo}
                  onChange={(e) => setSelo(e.target.value)}
                  erro={erro("dado.selo") ?? erro("cada.selo")}
                />
              )}
              <div className={LINHA_TODA}>
                <AreaDeTexto
                  rotulo="Observação"
                  rows={3}
                  maxLength={500}
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  erro={erro("observacao")}
                />
              </div>
            </div>
          </BlocoQueAbre>

          {varios && codigos && (
            <BlocoQueAbre
              titulo={`Cada um dos ${quantosValem}`}
              texto="Opcional. Dá para preencher depois."
              aberto={deCadaUm}
              aoAlternar={() => setDeCadaUm(!deCadaUm)}
            >
              {/* Uma linha por equipamento: o código fixo à esquerda e os
                  campos ao lado; no celular, um sobre o outro. */}
              <ul>
                {deCadaUm &&
                  codigos.map((c, i) => {
                    const um = cada[i] ?? { referencia: "", selo: "" };
                    const mudarUm = (novo: Partial<typeof um>) =>
                      setCada((antes) => {
                        const depois = [...antes];
                        depois[i] = { ...um, ...novo };
                        return depois;
                      });
                    return (
                      <li
                        key={c}
                        className={cn(
                          "grid min-w-0 grid-cols-1 items-start gap-x-4 gap-y-2 border-b border-borda p-4 last:border-b-0",
                          tipo === "extintor"
                            ? "@xl/formulario:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)]"
                            : "@xl/formulario:grid-cols-[10rem_minmax(0,1fr)]",
                        )}
                      >
                        {/* Alinhado com o campo, que tem o rótulo em cima. */}
                        <h3 className="font-medium wrap-anywhere @xl/formulario:pt-8">
                          {c}
                        </h3>
                        <Campo
                          rotulo="Ponto de referência"
                          name={`referencia-${i}`}
                          autoComplete="off"
                          maxLength={120}
                          value={um.referencia}
                          onChange={(e) =>
                            mudarUm({ referencia: e.target.value })
                          }
                          erro={i === 0 ? erro("cada.referencia") : undefined}
                        />
                        {tipo === "extintor" && (
                          <Campo
                            rotulo="Número do selo do INMETRO"
                            name={`selo-${i}`}
                            autoComplete="off"
                            maxLength={40}
                            value={um.selo}
                            onChange={(e) => mudarUm({ selo: e.target.value })}
                            erro={i === 0 ? erro("cada.selo") : undefined}
                          />
                        )}
                      </li>
                    );
                  })}
              </ul>
            </BlocoQueAbre>
          )}

          {semData && (
            <p>
              Sem as datas,{" "}
              {varios ? "eles ficam marcados" : "ele fica marcado"} como Sem
              data.
            </p>
          )}
        </Travavel>

        {/* No celular os botões se empilham, com o principal em cima. */}
        <BarraDeAcoes largura="w-full" empilhada>
          <Link
            href={voltarPara}
            onNavigate={segurarSaida}
            className={classesDoBotao({ variante: "secundario" })}
          >
            Cancelar
          </Link>
          <Botao
            type="submit"
            carregando={enviando}
            className="max-md:order-first"
          >
            {botao}
          </Botao>
        </BarraDeAcoes>
      </form>

      {escolhendo && (
        <EscolherLocal
          edificacoes={edificacoes}
          carregar={locaisParaEditar}
          inicial={local}
          aoUsar={(l) => {
            setLocal(l);
            setMudou(true);
          }}
          foco={escolhendo}
          aoFechar={() => setEscolhendo(undefined)}
        />
      )}
      <Dialogo
        alerta
        aberto={saindo}
        aoFechar={() => setSaindo(false)}
        titulo={editando ? "Sair sem salvar?" : "Sair sem adicionar?"}
        texto={
          editando
            ? "O que você mudou vai se perder."
            : "O que você preencheu será perdido."
        }
      >
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => router.push(voltarPara)}>
            {editando ? "Sair sem salvar" : "Sair sem adicionar"}
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setSaindo(false)}
          >
            Continuar aqui
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
