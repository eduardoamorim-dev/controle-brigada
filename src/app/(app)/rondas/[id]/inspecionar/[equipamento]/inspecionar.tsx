"use client";

import { ArrowLeft, Ban, WifiOff } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DO_PRAZO, diasEntre } from "@/modulos/equipamentos/regras";
import {
  abrirNaoConformidade,
  salvarInspecao,
  telaDeInspecao,
} from "@/modulos/rondas/acoes";
import { enderecoDaRonda } from "@/modulos/rondas/endereco";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import { FOTOS_POR_ITEM, type Resposta } from "@/modulos/rondas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { Bloco } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Caixa } from "@/ui/caixa";
import { classesDoBotao } from "@/ui/classes-botao";
import { Dialogo } from "@/ui/dialogo";
import { EscolherFoto, ImagemDaFoto, ListaDeFotos } from "@/ui/foto";
import { MaisAcoes } from "@/ui/mais-acoes";
import { useFecharRecado, useRecado } from "@/ui/recado";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../../../(acesso)/sem-rede";
import { dataPorExtenso } from "../../../../equipamentos/textos";
import {
  apagarRascunho,
  chaveDoRascunho,
  type Dada,
  guardarRascunho,
  type ItemDaTela,
  lerRascunho,
  primeiroPendente,
  type Rascunho,
  rascunhoDeOutraRonda,
} from "../../../rascunho";
import { marcarInspecionado } from "../../../sem-sinal/guarda";
import { urlDaFoto, useFotos } from "../../../use-fotos";
import { EtiquetaErrada } from "./etiqueta-errada";
import { Moldura } from "./moldura";
import { NA_TELA } from "./na-tela";
import {
  Checklist,
  DuasColunas,
  idDoItem,
  oQueFalta,
  useNoComputador,
} from "./no-computador";
import { Respostas } from "./respostas";
import { SemAcessoNaRonda } from "./sem-acesso-na-ronda";

// O leitor só é baixado por quem pede para ler outra etiqueta.
const JanelaDeLeitura = dynamic(
  () => import("../../../../../_ler-qr/janela").then((m) => m.JanelaDeLeitura),
  { ssr: false },
);

type Tela = NonNullable<Awaited<ReturnType<typeof telaDeInspecao>>>;

type Passo =
  | { o: "comeco" }
  | { o: "item" | "problema" | "porque"; i: number }
  | { o: "conferir" }
  /** Não dá mais para salvar: outra pessoa salvou, ou saiu da ronda. */
  | {
      o: "outro";
      recado: string;
      porOutro: boolean;
      feita?: string;
      /** A que recusou: pode ser a do mês novo, não a desta tela. */
      ronda: string;
    };

const assinarRede = (avisar: () => void) => {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
};

const conta = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

const nomeDoMes = (mes: string) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(`${mes}-01T12:00:00Z`),
  );

/** O que o cadastro diz do prazo da pergunta. */
function doCadastro(item: ItemDaTela, hoje: string) {
  if (!item.prazo) return undefined;
  const { artigo } = DO_PRAZO[item.prazo];
  if (!item.venceEm) {
    return "O cadastro está sem esta data. Olhe a etiqueta.";
  }
  const verbo = diasEntre(hoje, item.venceEm) < 0 ? "venceu" : "vence";
  return `No cadastro, ${artigo.toLowerCase()} ${verbo} em ${dataPorExtenso(item.venceEm)}.`;
}

/** O que se avisa antes de começar: só o que venceu, falta ou está perto. */
function avisosDePrazo(itens: ItemDaTela[], hoje: string) {
  return itens.flatMap((i) => {
    if (!i.prazo) return [];
    const { nome } = DO_PRAZO[i.prazo];
    if (!i.venceEm) return [`${nome}: sem data no cadastro`];
    const dias = diasEntre(hoje, i.venceEm);
    if (dias > 30) return [];
    if (dias < 0) return [`${nome}: venceu há ${conta(-dias, "dia", "dias")}`];
    return [
      `${nome}: ${dias === 0 ? "vence hoje" : `vence em ${conta(dias, "dia", "dias")}`}`,
    ];
  });
}

export function Inspecionar({
  tela,
  rondaId,
  usuarioId,
  hoje,
  umTipo,
  rondaDoMes,
  qr,
}: {
  tela: Tela;
  rondaId: string;
  usuarioId: string;
  hoje: string;
  umTipo: string;
  /** A ronda aberta agora, quando a desta tela já fechou. */
  rondaDoMes: { id: string; mes: string } | null;
  /** O código lido na etiqueta. O servidor confere antes de acreditar. */
  qr?: string;
}) {
  const router = useRouter();
  const recado = useRecado();
  const { equipamento } = tela;
  const chave = chaveDoRascunho({
    usuarioId,
    rondaId,
    equipamentoId: equipamento.id,
  });
  const daRonda = `/rondas/${rondaId}`;
  // A ronda sabe qual falta e manda direto para ele.
  const proximo = `${daRonda}?ir=proximo`;

  // Como estava ao abrir: depois de salvar, a página volta a ser desenhada com
  // este já inspecionado, e a tela não pode trocar no meio.
  const [aoAbrir] = useState(() => tela);
  const [rascunho, setRascunho] = useState<Rascunho | null>();
  const [passo, setPasso] = useState<Passo>({ o: "comeco" });
  const [semAcesso, setSemAcesso] = useState(false);
  const [errada, setErrada] = useState<HTMLElement>();
  const [lendo, setLendo] = useState<HTMLElement | null>(null);
  const [motivo, setMotivo] = useState("");
  const [faltaMotivo, setFaltaMotivo] = useState(0);
  const [falha, setFalha] = useState<{ mensagem: string; vez: number }>();
  const [salvando, setSalvando] = useState(false);
  const umPorVez = useUmPorVez();
  // Por que a tela voltou a um item sozinha.
  const [mudou, setMudou] = useState(false);
  /** O rascunho veio da ronda de um mês que já fechou. */
  const [doMesPassado, setDoMesPassado] = useState(false);
  // O mês virou no meio e o equipamento está na ronda nova.
  const [mesNovo, setMesNovo] = useState<{ id: string; mes: string }>();
  const fotos = useFotos(equipamento.id);
  // No computador a tela é outra, sobre o mesmo estado.
  const largo = useNoComputador();
  const [tentou, setTentou] = useState(false);
  const [trocar, setTrocar] = useState<{
    item: ItemDaTela;
    resposta: Resposta;
  }>();
  const fecharRecado = useFecharRecado();
  useLayoutEffect(() => {
    if (largo) fecharRecado();
  }, [largo, fecharRecado]);
  const conferindo = useRef(false);
  const entrouEm = useRef(0);
  const salvo = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const online = useSyncExternalStore(
    assinarRede,
    () => navigator.onLine,
    () => true,
  );

  // Uma vez só: ler de novo desfaria o que já se respondeu.
  const lido = useRef(false);
  useLayoutEffect(() => {
    if (lido.current) return;
    lido.current = true;
    let guardado = lerRascunho(chave);
    // Outra pessoa já fez, ou saiu da ronda: o que estava pela metade não
    // serve mais.
    if (
      guardado &&
      (!aoAbrir.naRonda ||
        (aoAbrir.jaInspecionado && !guardado.motivoDeRefazer))
    ) {
      apagarRascunho(chave);
      guardado = null;
    }
    // O mês virou com a inspeção pela metade: as respostas vêm junto.
    if (
      !guardado &&
      aoAbrir.naRonda &&
      aoAbrir.rondaAberta &&
      !aoAbrir.jaInspecionado
    ) {
      const antigo = rascunhoDeOutraRonda(usuarioId, equipamento.id, chave);
      if (antigo) {
        guardado = { ...antigo.rascunho, motivoDeRefazer: undefined };
        guardarRascunho(chave, guardado);
        apagarRascunho(antigo.chave);
        setDoMesPassado(true);
      }
    }
    // Retomada pela etiqueta: passa a contar como aberta por ela.
    if (guardado && qr) guardado = { ...guardado, codigoLido: qr };
    setRascunho(guardado);
    if (!guardado) return;
    fotos.restaurar(guardado.fotos);
    // A foto solta dura sete dias, como o rascunho; na borda, pode já ter ido.
    for (const f of guardado.fotos) {
      fetch(urlDaFoto(f.id), { method: "HEAD" }).then(
        (r) => r.status === 404 && fotos.remover(f.id),
        () => {},
      );
    }
  });

  // As fotos de agora, inclusive as que ainda estão indo.
  const atual: Rascunho | null = rascunho
    ? {
        ...rascunho,
        fotos: fotos.fotos.map((f) => ({
          id: f.id ?? f.chave,
          itemId: f.grupo,
          daGaleria: f.daGaleria,
        })),
      }
    : null;
  const itens = atual?.itens ?? aoAbrir.itens;
  const total = itens.length;

  useEffect(() => {
    if (!rascunho || salvo.current) return;
    if (Object.keys(rascunho.respostas).length === 0) return;
    guardarRascunho(chave, {
      ...rascunho,
      // Só o que chegou ao servidor: o resto não sobrevive a sair da tela.
      fotos: fotos.fotos.flatMap((f) =>
        f.id ? [{ id: f.id, itemId: f.grupo, daGaleria: f.daGaleria }] : [],
      ),
      salvoEm: Date.now(),
    });
  }, [chave, rascunho, fotos.fotos]);

  const onde = "i" in passo ? `${passo.o}:${passo.i}` : passo.o;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a cada passo
  useLayoutEffect(() => {
    entrouEm.current = Date.now();
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    // No computador não há título do passo: o foco vai ao item que falta, e
    // as teclas 1, 2 e 3 já valem.
    if (largo && atual && passo.o === "item") {
      const falta = atual.itens[primeiroPendente(atual)];
      if (falta) irAte(falta);
    }
  }, [onde]);

  // Com o botão desabilitado durante o envio, o foco se perde.
  useEffect(() => {
    if (falha || mesNovo || mudou) {
      aviso.current?.focus({ preventScroll: true });
    }
  }, [falha, mesNovo, mudou]);

  const irConferir = (r: Rascunho) => {
    const falta = primeiroPendente(r);
    if (falta < r.itens.length) setPasso({ o: "item", i: falta });
    else {
      conferindo.current = false;
      setPasso({ o: "conferir" });
    }
  };

  const avancar = (i: number, r: Rascunho) => {
    if (conferindo.current || i + 1 >= r.itens.length) irConferir(r);
    else setPasso({ o: "item", i: i + 1 });
  };

  const comResposta = (itemId: string, dada: Dada): Rascunho => ({
    ...(atual as Rascunho),
    respostas: { ...atual?.respostas, [itemId]: dada },
  });

  const mudarDada = (itemId: string, mais: Partial<Dada>) =>
    setRascunho((r) =>
      r
        ? {
            ...r,
            respostas: {
              ...r.respostas,
              [itemId]: { ...r.respostas[itemId], ...mais },
            },
          }
        : r,
    );

  const responder = (i: number, resposta: Resposta) => {
    // Com o pedido a caminho, a resposta mostrada não seria a gravada.
    if (salvando) return;
    // Dois toques seguidos não respondem o item que ninguém leu.
    if (!atual || Date.now() - entrouEm.current < 300) return;
    navigator.vibrate?.(20);
    const item = atual.itens[i];
    const antes = atual.respostas[item.id];
    const dada: Dada = antes?.resposta === resposta ? antes : { resposta };
    const novo = comResposta(item.id, dada);
    if (resposta !== "nao_conforme") {
      for (const f of fotos.fotos) {
        if (f.grupo === item.id) fotos.remover(f.chave);
      }
    }
    setRascunho(novo);
    if (resposta === "nao_conforme") setPasso({ o: "problema", i });
    else if (resposta === "nao_se_aplica" && item.critico) {
      setPasso({ o: "porque", i });
    } else avancar(i, novo);
  };

  // Uma pergunta por vez, com teclado: 1, 2 e 3 respondem.
  useEffect(() => {
    if (largo || passo.o !== "item") return;
    const tecla = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement;
      if (alvo.closest("input, textarea, select, [role=dialog]")) return;
      const resposta = (Object.keys(NA_TELA) as Resposta[])[Number(e.key) - 1];
      if (resposta) responder(passo.i, resposta);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const aplicar = (item: ItemDaTela, resposta: Resposta) => {
    if (resposta !== "nao_conforme") {
      for (const f of fotos.fotos) {
        if (f.grupo === item.id) fotos.remover(f.chave);
      }
    }
    setRascunho(comResposta(item.id, { resposta }));
  };

  /** Resposta dada na lista: não avança, e não apaga foto sem perguntar. */
  const responderNaLista = (item: ItemDaTela, resposta: Resposta) => {
    const antes = atual?.respostas[item.id];
    if (salvando || !atual) return false;
    if (antes?.resposta === resposta) return true;
    if (
      antes?.resposta === "nao_conforme" &&
      fotos.fotos.some((f) => f.grupo === item.id)
    ) {
      setTrocar({ item, resposta });
      return false;
    }
    aplicar(item, resposta);
    return true;
  };

  const irAte = (item: ItemDaTela) => {
    const linha = document.getElementById(idDoItem(item.id));
    linha?.scrollIntoView({ block: "center" });
    linha?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };

  // A janela estreitou no meio: abre no primeiro item que falta.
  const eraLargo = useRef(largo);
  useEffect(() => {
    const antes = eraLargo.current;
    eraLargo.current = largo;
    if (antes && largo === false && atual && passo.o !== "comeco") {
      if (passo.o !== "outro") irConferir(atual);
    }
  });

  const comecar = () => {
    // Em "Começar de novo" o motivo é o que já estava no rascunho.
    const refazer = aoAbrir.jaInspecionado
      ? motivo.trim() || (rascunho?.motivoDeRefazer ?? "")
      : undefined;
    if (refazer !== undefined && refazer.length < 3) {
      setFaltaMotivo((v) => v + 1);
      return;
    }
    for (const f of fotos.fotos) fotos.remover(f.chave);
    apagarRascunho(chave);
    conferindo.current = false;
    setRascunho({
      codigo: equipamento.codigo,
      inspecaoId: crypto.randomUUID(),
      comecouEm: new Date().toISOString(),
      checklistVersao: tela.checklistVersao,
      equipamentoVersao: tela.equipamento.versao,
      itens: tela.itens,
      respostas: {},
      fotos: [],
      observacao: "",
      codigoLido: qr,
      motivoDeRefazer: refazer,
      salvoEm: Date.now(),
    });
    setPasso({ o: "item", i: 0 });
  };

  /** Sai da inspeção. `texto` é o recado de que deu certo, se deu. */
  const terminar = (texto?: string, para = daRonda) => {
    salvo.current = true;
    apagarRascunho(chave);
    if (texto) recado(texto);
    router.replace(para);
  };

  /** O cadastro do equipamento mudou: ficam as respostas que ainda valem. */
  const atualizarPerguntas = async (r: Rascunho) => {
    const nova = await telaDeInspecao(rondaId, equipamento.id).catch(
      () => null,
    );
    if (!nova) return;
    const novo = {
      ...r,
      checklistVersao: nova.checklistVersao,
      equipamentoVersao: nova.equipamento.versao,
      itens: nova.itens,
      respostas: Object.fromEntries(
        Object.entries(r.respostas).filter(([id]) =>
          nova.itens.some((i) => i.id === id),
        ),
      ),
    };
    for (const f of fotos.fotos) {
      if (!nova.itens.some((i) => i.id === f.grupo)) fotos.remover(f.chave);
    }
    setRascunho(novo);
    irConferir(novo);
  };

  const salvar = umPorVez(async (destino: string = rondaId) => {
    if (!atual) return;
    const pendente = primeiroPendente(atual);
    if (pendente < atual.itens.length) {
      setPasso({ o: "item", i: pendente });
      return;
    }
    setSalvando(true);
    setFalha(undefined);
    setMudou(false);
    // Sempre montado na mesma ordem: o reenvio tem de ser igual.
    const resposta = await semCair(() =>
      salvarInspecao({
        id: atual.inspecaoId,
        rondaId: destino,
        equipamentoId: equipamento.id,
        checklistVersao: atual.checklistVersao,
        comecouEm: atual.comecouEm,
        aberta: atual.codigoLido ? "qr" : "lista",
        codigoLido: atual.codigoLido,
        observacao: atual.observacao,
        // Refazer vale só na ronda em que se decidiu: na do mês novo, quem já
        // inspecionou não pode ser substituído sem aviso.
        motivoDeRefazer:
          destino === rondaId ? atual.motivoDeRefazer : undefined,
        equipamentoVersao: atual.equipamentoVersao,
        respostas: atual.itens.map((item) => {
          const dada = atual.respostas[item.id];
          return {
            itemId: item.id,
            resposta: dada.resposta,
            porque: dada.porque,
            observacao: dada.observacao,
            fotoIds:
              dada.resposta === "nao_conforme"
                ? atual.fotos
                    .filter((f) => f.itemId === item.id)
                    .map((f) => f.id)
                : undefined,
          };
        }),
        abrirNc: atual.itens
          .filter((i) => !i.critico && atual.respostas[i.id].abrirNc)
          .map((i) => i.id),
      }),
    );
    const feito = "feito" in resposta ? resposta.feito : undefined;
    // Salvou: continua travado até a tela sair.
    if (!feito) setSalvando(false);
    // Gravada (por esta tela ou por outra pessoa): o pacote sem sinal deste
    // aparelho não oferece o equipamento de novo.
    if (feito || resposta.campos?.ja_inspecionado) {
      void marcarInspecionado(destino, equipamento.id).catch(() => {});
    }
    if (feito) {
      const n = feito.naoConformidades.length;
      terminar(
        `${feito.codigo} salvo.${n ? ` ${conta(n, "não-conformidade aberta", "não-conformidades abertas")}.` : ""}`,
        `/rondas/${destino}`,
      );
      return;
    }
    const outro = resposta.campos?.ja_inspecionado;
    const saiu = resposta.campos?.saiu_da_ronda;
    if (outro || saiu) {
      setPasso({
        o: "outro",
        recado: outro ?? saiu ?? "",
        porOutro: !!outro,
        ronda: destino,
        feita: outro ? resposta.inspecaoId : undefined,
      });
      return;
    }
    // Nos dois casos, o que resta é buscar as perguntas de agora.
    if (
      resposta.campos?.perguntas_mudaram ||
      resposta.campos?.checklist_mudou
    ) {
      setMudou(true);
      await atualizarPerguntas(atual);
      return;
    }
    if (resposta.campos?.ronda_fechada && resposta.rondaNova) {
      setMesNovo(resposta.rondaNova);
      return;
    }
    const mensagem =
      resposta.erro ?? Object.values(resposta.campos ?? {})[0] ?? "";
    setFalha((f) => ({ mensagem, vez: (f?.vez ?? 0) + 1 }));
  });

  const moldura = (p: {
    passo?: string;
    barra?: number;
    pe: ReactNode;
    children: ReactNode;
  }) => (
    <Moldura
      sair={daRonda}
      codigo={equipamento.codigo}
      passo={p.passo}
      barra={
        p.barra !== undefined && (
          <BarraDeProgresso
            feito={p.barra}
            total={total}
            rotulo="Itens respondidos"
          />
        )
      }
      pe={p.pe}
    >
      {!online && (
        <output className="mb-4 flex items-start gap-2 rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
          <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          Sem internet. Pode responder; para salvar, é preciso conexão.
        </output>
      )}
      {p.children}
    </Moldura>
  );

  const h1 = (texto: string) => (
    <h1
      ref={titulo}
      tabIndex={-1}
      className="text-titulo text-balance wrap-anywhere focus:outline-none"
    >
      {texto}
    </h1>
  );

  const anterior = (i: number, rotulo = "Item anterior") => (
    <Botao
      variante="discreto"
      tamanho="grande"
      // Com o pedido a caminho, voltar deixaria mudar o que já foi enviado.
      disabled={salvando}
      onClick={() => setPasso({ o: "item", i })}
    >
      <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
      {rotulo}
    </Botao>
  );

  const { endereco } = equipamento;
  const temRascunho = Boolean(atual && Object.keys(atual.respostas).length > 0);
  const ja = aoAbrir.jaInspecionado;
  const pergunta = ["extintor", "hidrante"].includes(umTipo)
    ? `Você está neste ${umTipo}?`
    : "É este aqui?";
  const linhas = [
    ["Código", equipamento.codigo],
    ["O que é", equipamento.descricao || umTipo],
    [
      "Onde fica",
      endereco ? [endereco.edificacao, ...endereco.caminho].join(" › ") : "",
    ],
    ["Referência", equipamento.referencia],
  ].filter(([, v]) => v);
  const avisos = avisosDePrazo(itens, hoje);
  if (aoAbrir.naoFoiInspecionadoEm) {
    avisos.push(
      `Não foi inspecionado em ${nomeDoMes(aoAbrir.naoFoiInspecionadoEm)}`,
    );
  }
  const fora = !aoAbrir.naRonda || !aoAbrir.rondaAberta;

  const janelas = (
    <>
      <SemAcessoNaRonda
        aberto={semAcesso}
        aoFechar={() => setSemAcesso(false)}
        aoEnviar={() => {
          setSemAcesso(false);
          terminar(`${equipamento.codigo} marcado como sem acesso.`);
        }}
        rondaId={rondaId}
        equipamentoId={equipamento.id}
        codigo={equipamento.codigo}
      />
      {errada && (
        <EtiquetaErrada
          foco={errada}
          aoFechar={() => setErrada(undefined)}
          equipamentoId={equipamento.id}
          codigo={equipamento.codigo}
          podeAbrirNc={aoAbrir.podeAbrirNc}
          lista={daRonda}
          aoComecar={() => {
            setErrada(undefined);
            if (temRascunho && atual) irConferir(atual);
            else comecar();
          }}
          aoLerOutro={(foco) => {
            setErrada(undefined);
            setLendo(foco);
          }}
        />
      )}
      {lendo !== null && (
        <JanelaDeLeitura
          rondaId={rondaId}
          tipoDaRonda={equipamento.tipo}
          voltarFocoA={lendo}
          aoFechar={() => setLendo(null)}
        />
      )}
    </>
  );

  const avisosDoEquipamento = (avisos.length > 0 ||
    aoAbrir.abertas.length > 0) && (
    <ul className="grid grid-cols-1 gap-2 rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
      {avisos.map((a) => (
        <li key={a}>{a}</li>
      ))}
      {aoAbrir.abertas.map((n) => (
        <li key={n.numero}>
          <Link
            href={enderecoDeNc({ item: n.id })}
            className="inline-flex min-h-campo items-center font-medium text-texto link-sublinhado"
          >
            Não-conformidade nº {n.numero} aberta
          </Link>
        </li>
      ))}
    </ul>
  );

  const situacao = (
    <>
      {!aoAbrir.rondaAberta && (
        <AvisoDeErro
          mensagem={
            temRascunho && rondaDoMes
              ? "Esta ronda já fechou. As suas respostas podem ir para a ronda deste mês."
              : "Esta ronda já fechou."
          }
        />
      )}
      {doMesPassado && (
        <output className="block text-leitura font-medium">
          Você começou antes de o mês virar. As respostas vão para a ronda deste
          mês.
        </output>
      )}
      {!aoAbrir.naRonda && (
        <AvisoDeErro mensagem="Este equipamento saiu da ronda." />
      )}
    </>
  );

  const campoDoMotivo = ja && !temRascunho && (
    <AreaDeTexto
      rotulo="O que houve com a inspeção anterior?"
      rows={3}
      maxLength={200}
      value={motivo}
      onChange={(e) => setMotivo(e.target.value)}
      erro={
        faltaMotivo && motivo.trim().length < 3
          ? "Diga por que inspecionar de novo."
          : undefined
      }
    />
  );

  if (largo) {
    const respondendo = passo.o !== "comeco" && atual !== null;
    const respondidos = atual ? Object.keys(atual.respostas).length : 0;
    const falhas = itens.filter(
      (i) => atual?.respostas[i.id]?.resposta === "nao_conforme",
    );
    const conformes = itens.filter(
      (i) => atual?.respostas[i.id]?.resposta === "conforme",
    ).length;
    const indo = fotos.fotos.filter((f) => f.situacao === "enviando").length;
    const perdidas = fotos.fotos.filter((f) => f.situacao === "falhou");
    const falta = tentou && atual ? oQueFalta(atual) : undefined;

    const esquerda = (
      <>
        {!respondendo && qr && !ja && (
          <p className="text-leitura font-medium wrap-anywhere">
            Etiqueta lida: {equipamento.codigo}
          </p>
        )}
        {respondendo ? (
          <div className="grid grid-cols-1 gap-2">
            <p className="text-leitura font-semibold">
              {respondidos} de {total} respondidos
            </p>
            <BarraDeProgresso
              feito={respondidos}
              total={total}
              rotulo="Itens respondidos"
            />
          </div>
        ) : (
          <h2 className="text-secao text-balance wrap-anywhere">
            {ja ? "Este já foi inspecionado" : pergunta}
          </h2>
        )}
        <dl className="grid grid-cols-2 gap-4 @min-[54rem]/insp:grid-cols-1">
          {linhas.slice(1).map(([nome, valor]) => (
            <div key={nome} className="min-w-0">
              <dt className="text-leitura text-apoio">{nome}</dt>
              <dd className="text-leitura font-medium wrap-anywhere">
                {valor}
              </dd>
            </div>
          ))}
        </dl>
        {situacao}
        {avisosDoEquipamento}
        {!respondendo && campoDoMotivo}
        {!respondendo && fora && temRascunho && rondaDoMes && (
          <Link
            href={`/rondas/${rondaDoMes.id}/inspecionar/${equipamento.id}`}
            className={classesDoBotao({ tamanho: "grande" })}
          >
            Salvar em {nomeDoMes(rondaDoMes.mes)}
          </Link>
        )}
        {!respondendo && fora && (
          <Link
            href={aoAbrir.rondaAberta ? proximo : daRonda}
            className={classesDoBotao({
              tamanho: "grande",
              variante: temRascunho && rondaDoMes ? "secundario" : "primario",
            })}
          >
            {aoAbrir.rondaAberta ? "Ir para o próximo" : "Voltar à ronda"}
          </Link>
        )}
        {!respondendo && !fora && temRascunho && atual && (
          <>
            <Botao tamanho="grande" onClick={() => irConferir(atual)}>
              {primeiroPendente(atual) < total
                ? `Continuar do item ${primeiroPendente(atual) + 1}`
                : "Conferir e salvar"}
            </Botao>
            <Botao variante="secundario" tamanho="grande" onClick={comecar}>
              Começar de novo
            </Botao>
          </>
        )}
        {!respondendo && !fora && !temRascunho && (
          <Botao
            tamanho="grande"
            variante={ja ? "secundario" : "primario"}
            disabled={rascunho === undefined}
            onClick={comecar}
          >
            {ja
              ? "Inspecionar de novo"
              : `Começar, ${conta(total, "item", "itens")}`}
          </Botao>
        )}
        {!respondendo && !fora && !ja && qr && (
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={(e) => setErrada(e.currentTarget)}
          >
            Não é este equipamento
          </Botao>
        )}
        {!respondendo && ja && (
          <>
            <Link
              href={enderecoDaRonda(rondaId, { inspecao: ja.id })}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Ver a inspeção
            </Link>
            <Link
              href={daRonda}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Voltar à ronda
            </Link>
          </>
        )}
      </>
    );

    const lista = (
      <>
        {!online && (
          <output className="flex items-start gap-2 rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
            <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            Sem internet. Pode responder; para salvar, é preciso conexão.
          </output>
        )}
        <AvisoDeErro
          mensagem={
            mudou
              ? "As perguntas mudaram. Responda o que falta e salve de novo."
              : undefined
          }
        />
        <Bloco
          titulo={respondendo ? "Checklist" : "O que vai ser conferido"}
          acao={
            <span className="shrink-0 text-leitura text-apoio">
              {conta(total, "item", "itens")}
            </span>
          }
        >
          {/* Enquanto salva, nada muda: o pedido já foi montado. */}
          <fieldset disabled={salvando} className="min-w-0">
            <Checklist
              itens={itens}
              atual={atual}
              respondendo={respondendo}
              prazoDe={(item) => doCadastro(item, hoje)}
              codigo={equipamento.codigo}
              hoje={hoje}
              podeAbrirNc={aoAbrir.podeAbrirNc}
              abertas={aoAbrir.abertas}
              fotos={fotos}
              tentou={tentou}
              aoResponder={responderNaLista}
              aoMudar={mudarDada}
            />
            {respondendo && atual && (
              <div className="border-t border-borda px-4 py-3">
                <AreaDeTexto
                  rotulo="Observação geral (opcional)"
                  rows={3}
                  maxLength={500}
                  value={atual.observacao}
                  onChange={(e) =>
                    setRascunho((r) =>
                      r ? { ...r, observacao: e.target.value } : r,
                    )
                  }
                />
              </div>
            )}
          </fieldset>
        </Bloco>
        {respondendo && atual && (
          <div className="mt-2 grid grid-cols-1 justify-items-end gap-3">
            <div ref={aviso} tabIndex={-1} className="empty:hidden">
              <AvisoDeErro mensagem={falha?.mensagem} resposta={falha?.vez} />
              {mesNovo && (
                <output className="block text-leitura font-medium">
                  A ronda deste mês fechou. Salvar na de{" "}
                  {nomeDoMes(mesNovo.mes)}?
                </output>
              )}
            </div>
            <AvisoDeErro mensagem={falta?.mensagem} />
            {perdidas.length > 0 && (
              <AvisoDeErro
                mensagem={`${conta(perdidas.length, "foto não foi enviada", "fotos não foram enviadas")}.`}
              />
            )}
            <div className="flex flex-wrap items-center justify-end gap-4">
              <p className="text-leitura text-apoio">
                {[
                  conta(conformes, "conforme", "conformes"),
                  conta(falhas.length, "não conforme", "não conformes"),
                ].join(", ")}
              </p>
              {perdidas.length > 0 ? (
                <Botao
                  tamanho="grande"
                  onClick={() => {
                    for (const f of perdidas) fotos.tentar(f.chave);
                  }}
                >
                  Tentar de novo
                </Botao>
              ) : (
                <Botao
                  tamanho="grande"
                  carregando={salvando}
                  disabled={indo > 0 || fotos.preparandoAlguma}
                  onClick={() => {
                    const pendente = oQueFalta(atual);
                    if (pendente) {
                      setTentou(true);
                      irAte(pendente.item);
                      return;
                    }
                    salvar(mesNovo?.id);
                  }}
                >
                  {indo > 0
                    ? `Enviando ${conta(indo, "foto", "fotos")}…`
                    : mesNovo
                      ? `Salvar em ${nomeDoMes(mesNovo.mes)}`
                      : "Salvar inspeção"}
                </Botao>
              )}
            </div>
          </div>
        )}
      </>
    );

    return (
      <>
        <CabecalhoDaPagina
          titulo={equipamento.codigo}
          caminho={[
            { href: "/rondas", rotulo: "Rondas" },
            { href: daRonda, rotulo: "Ronda" },
          ]}
          secundario={
            !fora &&
            !ja &&
            passo.o !== "outro" && (
              <Botao
                variante="secundario"
                className="shrink-0 whitespace-nowrap"
                disabled={salvando}
                onClick={() => setSemAcesso(true)}
              >
                Não consigo inspecionar
              </Botao>
            )
          }
        />
        <DuasColunas
          esquerda={esquerda}
          direita={
            passo.o === "outro" && atual ? (
              <Outro
                moldura={({ pe, children }) => (
                  <>
                    {children}
                    <div className="flex flex-wrap justify-end gap-3">{pe}</div>
                  </>
                )}
                titulo={h1(passo.recado)}
                falhas={passo.porOutro && aoAbrir.podeAbrirNc ? falhas : []}
                fotos={atual.fotos}
                observacoes={atual.respostas}
                equipamentoId={equipamento.id}
                aoSeguir={() =>
                  terminar(undefined, `/rondas/${passo.ronda}?ir=proximo`)
                }
                verInspecao={
                  passo.feita ? `/rondas/inspecoes/${passo.feita}` : undefined
                }
              />
            ) : (
              lista
            )
          }
        />
        <Dialogo
          aberto={trocar !== undefined}
          aoFechar={() => setTrocar(undefined)}
          titulo="Trocar a resposta?"
          texto="As fotos deste item serão apagadas."
          alerta
          rodape={
            <>
              <Botao variante="secundario" onClick={() => setTrocar(undefined)}>
                Voltar
              </Botao>
              <Botao
                onClick={() => {
                  if (trocar) aplicar(trocar.item, trocar.resposta);
                  setTrocar(undefined);
                }}
              >
                Trocar
              </Botao>
            </>
          }
        >
          {null}
        </Dialogo>
        {janelas}
      </>
    );
  }

  // Enquanto a largura não é conhecida (vinda do servidor), o computador não
  // pinta a tela do celular.
  const celular = (conteudo: ReactNode) => (
    <div className={largo === undefined ? "lg:invisible" : "contents"}>
      {conteudo}
    </div>
  );

  if (passo.o === "comeco") {
    return celular(
      <>
        {moldura({
          pe: fora ? (
            <>
              {temRascunho && rondaDoMes && (
                <Link
                  href={`/rondas/${rondaDoMes.id}/inspecionar/${equipamento.id}`}
                  className={classesDoBotao({ tamanho: "grande" })}
                >
                  Salvar em {nomeDoMes(rondaDoMes.mes)}
                </Link>
              )}
              <Link
                href={aoAbrir.rondaAberta ? proximo : daRonda}
                className={classesDoBotao({
                  tamanho: "grande",
                  variante:
                    temRascunho && rondaDoMes ? "secundario" : "primario",
                })}
              >
                {aoAbrir.rondaAberta ? "Ir para o próximo" : "Voltar à ronda"}
              </Link>
            </>
          ) : (
            <>
              {temRascunho && atual ? (
                <>
                  <Botao tamanho="ronda" onClick={() => irConferir(atual)}>
                    {primeiroPendente(atual) < total
                      ? `Continuar do item ${primeiroPendente(atual) + 1}`
                      : "Conferir e salvar"}
                  </Botao>
                  <Botao
                    variante="secundario"
                    tamanho="grande"
                    onClick={comecar}
                  >
                    Começar de novo
                  </Botao>
                </>
              ) : (
                <Botao
                  tamanho={ja ? "grande" : "ronda"}
                  variante={ja ? "secundario" : "primario"}
                  disabled={rascunho === undefined}
                  onClick={comecar}
                >
                  {ja
                    ? "Inspecionar de novo"
                    : `Começar, ${conta(total, "item", "itens")}`}
                </Botao>
              )}
              {!ja && !qr && (
                <Botao
                  variante={temRascunho ? "discreto" : "secundario"}
                  tamanho="grande"
                  onClick={() => setSemAcesso(true)}
                >
                  Não consigo inspecionar
                </Botao>
              )}
              {/* Vindo da etiqueta, a dúvida é se ela está no lugar certo. */}
              {!ja && qr && (
                <div className="flex items-center gap-2">
                  <Botao
                    variante="secundario"
                    tamanho="grande"
                    className="min-w-0 flex-1"
                    onClick={(e) => setErrada(e.currentTarget)}
                  >
                    Não é este equipamento
                  </Botao>
                  <MaisAcoes
                    de={equipamento.codigo}
                    acoes={[
                      {
                        rotulo: "Não consigo inspecionar",
                        icone: Ban,
                        fazer: () => setSemAcesso(true),
                      },
                    ]}
                  />
                </div>
              )}
              {ja && (
                <Link
                  href={enderecoDaRonda(rondaId, { inspecao: ja.id })}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                  })}
                >
                  Ver a inspeção
                </Link>
              )}
              {ja && (
                <Link
                  href={daRonda}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                  })}
                >
                  Voltar à ronda
                </Link>
              )}
            </>
          ),
          children: (
            <div className="grid grid-cols-1 gap-4">
              {qr && !ja && (
                <p className="text-leitura font-medium wrap-anywhere">
                  Etiqueta lida: {equipamento.codigo}
                </p>
              )}
              {h1(ja ? "Este já foi inspecionado" : pergunta)}
              <dl className="grid grid-cols-1 gap-3">
                {linhas.map(([nome, valor]) => (
                  <div key={nome}>
                    <dt className="text-leitura text-apoio">{nome}</dt>
                    <dd className="text-leitura font-medium wrap-anywhere">
                      {valor}
                    </dd>
                  </div>
                ))}
              </dl>
              {!aoAbrir.rondaAberta && (
                <AvisoDeErro
                  mensagem={
                    temRascunho && rondaDoMes
                      ? "Esta ronda já fechou. As suas respostas podem ir para a ronda deste mês."
                      : "Esta ronda já fechou."
                  }
                />
              )}
              {doMesPassado && (
                <output className="block text-leitura font-medium">
                  Você começou antes de o mês virar. As respostas vão para a
                  ronda deste mês.
                </output>
              )}
              {!aoAbrir.naRonda && (
                <AvisoDeErro mensagem="Este equipamento saiu da ronda." />
              )}
              {(avisos.length > 0 || aoAbrir.abertas.length > 0) && (
                <ul className="grid grid-cols-1 gap-2 rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
                  {avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  {aoAbrir.abertas.map((n) => (
                    <li key={n.numero}>
                      <Link
                        href={enderecoDeNc({ item: n.id })}
                        className="inline-flex min-h-campo items-center font-medium text-texto link-sublinhado"
                      >
                        Não-conformidade nº {n.numero} aberta
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {ja && !temRascunho && (
                <AreaDeTexto
                  rotulo="O que houve com a inspeção anterior?"
                  rows={3}
                  maxLength={200}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  erro={
                    faltaMotivo && motivo.trim().length < 3
                      ? "Diga por que inspecionar de novo."
                      : undefined
                  }
                />
              )}
            </div>
          ),
        })}
        {janelas}
      </>,
    );
  }

  // Daqui em diante há uma inspeção começada.
  if (!atual) return null;

  if (passo.o === "item") {
    const item = atual.itens[passo.i];
    const prazo = doCadastro(item, hoje);
    return moldura({
      passo: `${passo.i + 1} de ${total}`,
      barra: passo.i,
      pe: (
        <>
          <Respostas
            dada={atual.respostas[item.id]?.resposta}
            aoResponder={(r) => responder(passo.i, r)}
          />
          {passo.i > 0 ? (
            anterior(passo.i - 1)
          ) : (
            <Botao
              variante="discreto"
              tamanho="grande"
              onClick={() => setPasso({ o: "comeco" })}
            >
              <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
              Voltar ao começo
            </Botao>
          )}
        </>
      ),
      children: (
        <motion.div
          key={item.id}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.18 }}
          className="grid grid-cols-1 gap-3"
        >
          <AvisoDeErro
            mensagem={
              mudou
                ? "As perguntas mudaram. Responda o que falta e salve de novo."
                : undefined
            }
          />
          {h1(item.pergunta)}
          <p className="sr-only">
            Item {passo.i + 1} de {total}
          </p>
          {item.comoVerificar && (
            <p className="text-leitura text-apoio">{item.comoVerificar}</p>
          )}
          {prazo && <p className="text-leitura font-medium">{prazo}</p>}
          {item.critico && (
            <p className="text-leitura font-semibold text-critico">
              Item crítico
            </p>
          )}
        </motion.div>
      ),
    });
  }

  if (passo.o === "porque") {
    const item = atual.itens[passo.i];
    const texto = atual.respostas[item.id]?.porque ?? "";
    return moldura({
      passo: `${passo.i + 1} de ${total}`,
      barra: passo.i,
      pe: (
        <>
          <Botao
            tamanho="grande"
            disabled={texto.trim().length < 3}
            onClick={() => avancar(passo.i, atual)}
          >
            Continuar
          </Botao>
          {anterior(passo.i, "Voltar ao item")}
        </>
      ),
      children: (
        <div className="grid grid-cols-1 gap-4">
          {h1("Por que não se aplica?")}
          <p className="text-leitura text-apoio">{item.pergunta}</p>
          <AreaDeTexto
            rotulo="Este item é crítico: explique em poucas palavras"
            rows={3}
            maxLength={200}
            value={texto}
            onChange={(e) => mudarDada(item.id, { porque: e.target.value })}
          />
        </div>
      ),
    });
  }

  if (passo.o === "problema") {
    const item = atual.itens[passo.i];
    const suas = fotos.fotos.filter((f) => f.grupo === item.id);
    const aberta = aoAbrir.abertas.find((n) => n.itemId === item.id);
    const adicionar = (a: File, g: boolean) => fotos.adicionar(item.id, a, g);
    const ocupado = fotos.preparando === item.id;
    return moldura({
      passo: `${passo.i + 1} de ${total}`,
      barra: passo.i,
      pe:
        suas.length === 0 ? (
          <>
            <EscolherFoto
              rotulo="Tirar foto"
              ocupado={ocupado}
              aoEscolher={adicionar}
            />
            <EscolherFoto
              rotulo="Escolher uma foto"
              daGaleria
              aoEscolher={adicionar}
            />
          </>
        ) : (
          <Botao
            tamanho="grande"
            disabled={fotos.preparandoAlguma}
            onClick={() => avancar(passo.i, atual)}
          >
            Continuar
          </Botao>
        ),
      children: (
        <div className="grid grid-cols-1 gap-4">
          <div>{anterior(passo.i, "Voltar ao item")}</div>
          {h1("Mostre o problema")}
          <p className="text-leitura text-apoio">{item.pergunta}</p>
          {aberta && (
            <p className="text-leitura">
              Já existe a não-conformidade nº {aberta.numero} para isto. Sua
              foto entra nela.
            </p>
          )}
          {suas.length === 0 && (
            <p className="rounded-cartao border-2 border-dashed border-borda-controle p-cartao text-center text-leitura">
              Tire uma foto de perto, que mostre o problema.
            </p>
          )}
          <ListaDeFotos
            fotos={suas}
            descricao={`Foto de ${equipamento.codigo}: ${item.problema.toLowerCase()}, ${dataPorExtenso(hoje)}`}
            aoRemover={fotos.remover}
            aoTentar={fotos.tentar}
          />
          {suas.length > 0 && suas.length < FOTOS_POR_ITEM && (
            <div className="grid grid-cols-1 gap-3">
              <EscolherFoto
                rotulo="Tirar outra"
                variante="secundario"
                ocupado={ocupado}
                aoEscolher={adicionar}
              />
              <EscolherFoto
                rotulo="Escolher uma foto"
                daGaleria
                aoEscolher={adicionar}
              />
            </div>
          )}
          {fotos.recusa?.grupo === item.id && (
            <AvisoDeErro mensagem={fotos.recusa.mensagem} />
          )}
          <p className="text-leitura text-apoio">
            Evite mostrar rostos e documentos.
          </p>
          <AreaDeTexto
            rotulo="Observação (opcional)"
            ajuda="Conte o que viu."
            rows={3}
            maxLength={500}
            value={atual.respostas[item.id]?.observacao ?? ""}
            onChange={(e) => mudarDada(item.id, { observacao: e.target.value })}
          />
        </div>
      ),
    });
  }

  if (passo.o === "outro") {
    const falhas = atual.itens.filter(
      (i) => atual.respostas[i.id]?.resposta === "nao_conforme",
    );
    return (
      <Outro
        moldura={moldura}
        titulo={h1(passo.recado)}
        falhas={passo.porOutro && aoAbrir.podeAbrirNc ? falhas : []}
        fotos={atual.fotos}
        observacoes={atual.respostas}
        equipamentoId={equipamento.id}
        aoSeguir={() =>
          terminar(undefined, `/rondas/${passo.ronda}?ir=proximo`)
        }
        verInspecao={
          // Pela inspeção: se o mês virou, ela não é desta ronda.
          passo.feita ? `/rondas/inspecoes/${passo.feita}` : undefined
        }
      />
    );
  }

  const falhas = atual.itens.filter(
    (i) => atual.respostas[i.id]?.resposta === "nao_conforme",
  );
  const outros = atual.itens.filter((i) => !falhas.includes(i));
  const indo = fotos.fotos.filter((f) => f.situacao === "enviando").length;
  const perdidas = fotos.fotos.filter((f) => f.situacao === "falhou");
  const conformes = atual.itens.filter(
    (i) => atual.respostas[i.id]?.resposta === "conforme",
  ).length;
  const voltarA = (item: ItemDaTela) => {
    conferindo.current = true;
    setPasso({ o: "item", i: atual.itens.indexOf(item) });
  };
  const linha = (item: ItemDaTela) => {
    const dada = atual.respostas[item.id];
    if (!dada) return null;
    const { icone: Icone, rotulo } = NA_TELA[dada.resposta];
    const falhou = dada.resposta === "nao_conforme";
    const primeira = fotos.fotos.find((f) => f.grupo === item.id);
    return (
      <li key={item.id} className="border-b border-borda">
        <button
          type="button"
          onClick={() => voltarA(item)}
          className="flex min-h-14 w-full items-start gap-3 py-3 text-left"
        >
          <Icone
            className={`mt-0.5 size-5 shrink-0 ${falhou ? "text-critico" : dada.resposta === "conforme" ? "text-ok" : "text-apoio"}`}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="block text-leitura">{item.pergunta}</span>
            <span className="block text-leitura text-apoio">
              {rotulo}
              {falhou &&
                (item.critico || dada.abrirNc
                  ? " · Vai abrir não-conformidade"
                  : " · Fica registrado para o chefe")}
            </span>
          </span>
          {falhou && primeira && (
            <ImagemDaFoto url={primeira.url} descricao="" miniatura />
          )}
        </button>
        {falhou && !item.critico && aoAbrir.podeAbrirNc && (
          <Caixa
            rotulo="Abrir não-conformidade para este também"
            marcada={Boolean(dada.abrirNc)}
            aoMudar={(abrirNc) => mudarDada(item.id, { abrirNc })}
          />
        )}
      </li>
    );
  };

  return moldura({
    barra: total,
    pe: (
      <>
        <div ref={aviso} tabIndex={-1} className="empty:hidden">
          <AvisoDeErro mensagem={falha?.mensagem} resposta={falha?.vez} />
          {mudou && (
            <output className="block rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
              As perguntas mudaram. Confira e salve de novo.
            </output>
          )}
          {mesNovo && (
            <output className="block text-leitura font-medium">
              A ronda deste mês fechou. Salvar na de {nomeDoMes(mesNovo.mes)}?
            </output>
          )}
        </div>
        {perdidas.length > 0 ? (
          <>
            <AvisoDeErro
              mensagem={`${conta(perdidas.length, "foto não foi enviada", "fotos não foram enviadas")}.`}
            />
            <Botao
              tamanho="grande"
              onClick={() => {
                for (const f of perdidas) fotos.tentar(f.chave);
              }}
            >
              Tentar de novo
            </Botao>
          </>
        ) : (
          <Botao
            tamanho="ronda"
            carregando={salvando}
            disabled={indo > 0 || fotos.preparandoAlguma}
            onClick={() => salvar(mesNovo?.id)}
          >
            {indo > 0
              ? `Enviando ${conta(indo, "foto", "fotos")}…`
              : mesNovo
                ? `Salvar em ${nomeDoMes(mesNovo.mes)}`
                : "Salvar inspeção"}
          </Botao>
        )}
        {anterior(total - 1)}
      </>
    ),
    children: (
      <fieldset disabled={salvando} className="grid min-w-0 grid-cols-1 gap-4">
        {h1("Confira e salve")}
        <p className="text-leitura">
          {[
            conta(conformes, "conforme", "conformes"),
            conta(falhas.length, "não conforme", "não conformes"),
          ].join(", ")}
          .
        </p>
        <ul className="border-t border-borda">
          {falhas.map(linha)}
          {outros.map(linha)}
        </ul>
        <AreaDeTexto
          rotulo="Observação geral (opcional)"
          rows={3}
          maxLength={500}
          value={atual.observacao}
          onChange={(e) =>
            setRascunho((r) => (r ? { ...r, observacao: e.target.value } : r))
          }
        />
      </fieldset>
    ),
  });
}

/** Outra pessoa salvou antes: o que se achou ainda pode ser registrado. */
function Outro({
  moldura,
  titulo,
  falhas,
  fotos,
  observacoes,
  equipamentoId,
  aoSeguir,
  verInspecao,
}: {
  moldura: (p: { pe: ReactNode; children: ReactNode }) => ReactNode;
  titulo: ReactNode;
  falhas: ItemDaTela[];
  fotos: Rascunho["fotos"];
  observacoes: Rascunho["respostas"];
  equipamentoId: string;
  aoSeguir: () => void;
  verInspecao?: string;
}) {
  const [abertas, setAbertas] = useState<Record<string, number>>({});
  const [indo, setIndo] = useState<string>();
  const [falha, setFalha] = useState<string>();

  const abrir = async (item: ItemDaTela) => {
    setIndo(item.id);
    setFalha(undefined);
    const r = await semCair(() =>
      abrirNaoConformidade({
        equipamentoId,
        titulo: item.problema,
        observacao: observacoes[item.id]?.observacao,
        gravidade: item.critico ? "alta" : "media",
        fotoIds: fotos.filter((f) => f.itemId === item.id).map((f) => f.id),
      }),
    );
    setIndo(undefined);
    const numero = "feito" in r ? r.feito?.numero : undefined;
    if (numero === undefined) {
      setFalha(r.erro ?? Object.values(r.campos ?? {})[0]);
      return;
    }
    setAbertas((a) => ({ ...a, [item.id]: numero }));
  };

  return moldura({
    pe: (
      <>
        <Botao tamanho="grande" onClick={aoSeguir}>
          Ir para o próximo
        </Botao>
        {verInspecao && (
          <Link
            href={verInspecao}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Ver a inspeção
          </Link>
        )}
      </>
    ),
    children: (
      <div className="grid grid-cols-1 gap-4">
        {titulo}
        <p className="text-leitura">Suas respostas não foram gravadas.</p>
        {falhas.map((item) =>
          abertas[item.id] !== undefined ? (
            <output key={item.id} className="block text-leitura">
              {item.problema}: não-conformidade nº {abertas[item.id]} aberta.
            </output>
          ) : (
            <Botao
              key={item.id}
              variante="secundario"
              tamanho="grande"
              carregando={indo === item.id}
              onClick={() => abrir(item)}
              className="whitespace-normal! wrap-anywhere"
            >
              Abrir não-conformidade: {item.problema}
            </Botao>
          ),
        )}
        <AvisoDeErro mensagem={falha} />
      </div>
    ),
  });
}
