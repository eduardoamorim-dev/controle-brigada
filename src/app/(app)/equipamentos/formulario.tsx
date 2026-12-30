"use client";

// Adicionar e editar equipamento, no molde novo (T-135d, desenho da Planta):
// largura total, cada seção num bloco, grade de 1, 2 ou 3 colunas pela largura
// da área de conteúdo, "Cada um dos N" em linhas e a barra presa no pé. As
// regras, os textos, as ações e os endereços são os de antes: mudou só o
// desenho.

import { Card, Flex, Grid, Heading, Text } from "@radix-ui/themes";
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
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { useSegurarSaida } from "@/ui/segurar-saida";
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

/**
 * Uma seção do formulário: o bloco do Themes com o título em cima. O `Card`
 * não é recipiente de consulta, e isso importa aqui: com um recipiente
 * dentro do fieldset, quando entra o bloco "Cada um dos N" o Chromium do
 * portal deixava de desenhar os blocos cujo conteúdo mudou (ver `Travavel`).
 */
function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Card size="3" data-bloco>
      <Flex direction="column" gap="4">
        <Heading as="h2" size="4">
          {titulo}
        </Heading>
        {children}
      </Flex>
    </Card>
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
            "flex min-h-12 w-full items-center gap-2 px-6 py-2 text-left hover:bg-recuado",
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
              <span className="block text-leitura font-normal text-apoio">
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

// A receita de formulário do sistema (a mesma do treinamento e da ata).
// Blocos lado a lado, no máximo dois por linha (cada um com pelo menos 28 rem
// ou 40% da largura); sem lugar, um embaixo do outro. O último, quando sobra
// sozinho na linha, ocupa a linha toda: nenhum bloco termina antes da borda.
const BLOCOS = "repeat(auto-fit, minmax(min(100%, max(28rem, 40%)), 1fr))";
const SOZINHO_OCUPA_A_LINHA = "[&>*:last-child:nth-child(odd)]:col-span-full";
// Dentro do bloco, os campos vão em fileiras que SEMPRE fecham na borda:
// cada campo pede uma largura mínima e cresce para dividir a linha com os
// vizinhos, e o que sobra sozinho na última fileira ocupa a linha toda. Quem
// decide quantos cabem é a largura do bloco, não a da tela. (Uma grade de
// colunas iguais deixava o campo que sobra com metade do bloco e um buraco
// ao lado.)
const FILEIRAS = "flex flex-wrap items-start gap-4 [&>*]:min-w-0 [&>*]:flex-1";
// 13 rem no bloco "O que é", que é estreito e tem rótulos curtos.
const CAMPOS = `${FILEIRAS} [&>*]:basis-52`;
// 16 rem em "Mais detalhes": com menos, um rótulo comprido ("Autonomia do
// fabricante (minutos)", "Número do selo do INMETRO") quebra em duas linhas
// e o campo dele desce em relação aos vizinhos.
const DETALHES = `${FILEIRAS} p-6 [&>*]:basis-64`;
// Os prazos vão sempre aos pares (a data que vence ao lado da que a gerou),
// e os rótulos deles são curtos: 11 rem bastam e o par cabe no bloco estreito.
const PARES = "repeat(auto-fit, minmax(min(100%, 11rem), 1fr))";
// Campo curto (número, data, código) não estica na linha inteira. Duas
// regras cuidam do que sobraria sozinho numa fileira, sem abrir buraco:
//
// Em "O que é" cabem no máximo três por fileira. Com quatro campos, o
// quarto sobrava sozinho, com a largura do bloco: os quatro últimos pedem
// então 40% do bloco e vão dois a dois.
const DOIS_A_DOIS = "[&>*:nth-last-child(-n+4)]:basis-[max(13rem,40%)]";
// Com três campos, quando só cabem dois na fileira o terceiro (o código)
// sobrava sozinho. Quem ocupa a linha então é o primeiro, que é sempre uma
// escolha (tipo, agente, categoria) e aguenta ser larga; os dois curtos
// dividem a de baixo. A conta: se o bloco tem menos de 41 rem (três campos
// de 13 rem e dois vãos), a base do primeiro vira um número enorme e ele
// toma a linha; se tem mais, a base volta a 13 rem e os três ficam iguais.
const PRIMEIRO_NA_LINHA =
  "[&>*:first-child]:basis-[max(13rem,(41rem_-_100%)*999)]";
// Em "Mais detalhes" quem fica com o que sobra é o campo largo (a
// Observação): ele divide a fileira com os campos curtos que restaram e
// cresce sozinho. Ele pede o mesmo mínimo dos outros (16 rem): assim, onde
// cabem dois campos por fileira, o curto que sobrou nunca fica sozinho.
const FICA_COM_A_SOBRA = "grow-[999]!";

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
  const ir = useRef(() => {});
  useSegurarSaida(mudou, (destino) => {
    ir.current = destino;
    setSaindo(true);
  });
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
  // Quantos campos há em "O que é": os do tipo, "Quantos iguais?" (só ao
  // criar) e o código. Com três por fileira, sobra um quando são 4, 7...
  const noOQueE =
    campos.filter((c) => !c.detalhe).length + (editando ? 0 : 1) + 1;
  const sobraUm = noOQueE >= 4 && noOQueE % 3 === 1;
  const dinamico = (c: CampoDoTipo) => (
    <CampoDinamico
      key={c.nome}
      campo={c}
      valores={valores}
      erro={erro(`dado.${c.nome}`)}
      aoMudar={mudar(c.nome)}
    />
  );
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
          },
          ...(ficha
            ? [
                {
                  href: lista,
                  rotulo: DO_TIPO[tipo].nome,
                },
              ]
            : []),
          {
            href: voltarPara,
            rotulo: ficha ? ficha.codigo : DO_TIPO[tipo].nome,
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
        className="@container/formulario mt-5 flex flex-col gap-5"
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
        <Travavel travado={enviando}>
          <Flex direction="column" gap="5">
            <Grid
              columns={BLOCOS}
              gap="5"
              align="start"
              className={SOZINHO_OCUPA_A_LINHA}
            >
              <Bloco titulo="O que é">
                <div
                  className={cn(
                    CAMPOS,
                    sobraUm && DOIS_A_DOIS,
                    noOQueE === 3 && PRIMEIRO_NA_LINHA,
                  )}
                >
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
                <Flex direction="column" gap="4">
                  {!editando && (
                    <Flex direction="column" gap="2">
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
                        <Text as="p" size="3" color="red" id="erro-do-local">
                          {erro("localId")}
                        </Text>
                      )}
                    </Flex>
                  )}
                  {!varios && (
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
                  )}
                </Flex>
              </Bloco>

              {prazos.length > 0 && (
                <Bloco titulo="Prazos">
                  <Flex direction="column" gap="4">
                    {prazos.map((p) => (
                      <Grid key={p} columns={PARES} gap="4" align="start">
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
                      </Grid>
                    ))}
                  </Flex>
                </Bloco>
              )}

              <BlocoQueAbre
                titulo="Mais detalhes"
                aberto={detalhes}
                aoAlternar={() => setDetalhes(!detalhes)}
              >
                <div className={DETALHES}>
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
                  <div className={FICA_COM_A_SOBRA}>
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
            </Grid>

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
                              onChange={(e) =>
                                mudarUm({ selo: e.target.value })
                              }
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
              <Text as="p" size="3">
                Sem as datas,{" "}
                {varios ? "eles ficam marcados" : "ele fica marcado"} como Sem
                data.
              </Text>
            )}
          </Flex>
        </Travavel>

        {/* No fim, no fluxo, à direita. No celular, um embaixo do outro com a
            largura toda e o principal em cima (por isso a coluna invertida). */}
        <Flex
          direction={{ initial: "column-reverse", sm: "row" }}
          justify="end"
          gap="2"
        >
          <Link
            href={voltarPara}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Cancelar
          </Link>
          <Botao type="submit" tamanho="grande" carregando={enviando}>
            {botao}
          </Botao>
        </Flex>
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
        // A pergunta de sair, montada aqui: quem responde pelo voltar é a
        // guarda desta tela, e não a pergunta fechando a si mesma.
        perguntaDeSaida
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
          <Botao
            tamanho="grande"
            onClick={() => {
              setSaindo(false);
              ir.current();
            }}
          >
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
