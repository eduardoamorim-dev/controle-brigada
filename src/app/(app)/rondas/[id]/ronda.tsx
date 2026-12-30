"use client";

import { ChevronRight, CircleCheck, UsersRound } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  DO_PRAZO,
  DO_TIPO,
  type Prazo,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import {
  deixarPavimento,
  pegarPavimento,
  progressoDaRonda,
  telaDeInspecao,
} from "@/modulos/rondas/acoes";
import type {
  esperandoVoce,
  telaDaRonda,
  telaDeDistribuicao,
} from "@/modulos/rondas/consulta";
import { type EstadoDaRonda, enderecoDaRonda } from "@/modulos/rondas/endereco";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { TABELA, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao, PRINCIPAL_NO_CABECALHO } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { MarcaDesenhada } from "@/ui/marca-desenhada";
import { useRecado } from "@/ui/recado";
import { useEstreito } from "@/ui/use-estreito";
import { BotaoLerQr } from "../../../_ler-qr/botao-ler-qr";
import { semCair } from "../../../(acesso)/sem-rede";
import { FiltrosNoEndereco } from "../filtros";
import { quandoFoiFeita } from "../hora-da-inspecao";
import { useJanelaNoEndereco } from "../janela-no-endereco";
import {
  aoSumiremRascunhos,
  apagarRascunho,
  chaveDoRascunho,
  type Metade,
  pelaMetade,
} from "../rascunho";
import { SemSinalNoPavimento, usePacotes } from "../sem-sinal/no-pavimento";
import { RegistrarSemSinal } from "../sem-sinal/registrar";
import { useFila } from "../sem-sinal/use-guardado";
import { diaEMes, mesPorExtenso, nomeDoMes } from "../textos";
import { Distribuir } from "./distribuir";
import { EsperamVoce } from "./esperam";
import { JanelaDaInspecao, type Salva } from "./janela-da-inspecao";

type Tela = NonNullable<Awaited<ReturnType<typeof telaDaRonda>>>;
type Aberta = Extract<Tela, { grupos: unknown }>;
type Grupo = Aberta["grupos"][number];
type Item = Aberta["itens"][number];
type Espera = Awaited<ReturnType<typeof esperandoVoce>>;
type Distribuicao = NonNullable<Awaited<ReturnType<typeof telaDeDistribuicao>>>;

// NO COMPUTADOR (de 768 de tela para cima) a ronda é uma tabela agrupada por
// pavimento, com o filtro "Mostrar" em abas. NO CELULAR é a tela de sempre:
// linhas, os dois filtros em seleção e a barra do pé. As duas formas estão
// na página e o CSS mostra uma só (`md:hidden`, `max-md:hidden`): nada pula
// quando a página acorda no aparelho.

// As células quebram a linha em vez de cortar: local e descrição são o que a
// pessoa escreveu. Não partem do `TD` do molde, que fixa a altura e proíbe a
// quebra.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

// Local e Avisos só são colunas com espaço (lista de 1024 para cima; o menu
// lateral toma um pedaço da tela). Sem as colunas, o local desce para baixo
// da descrição e os avisos para baixo da situação: a tabela nunca rola de
// lado.
const DE_1024 = "hidden @5xl/pavimento:table-cell";
const ATE_1024 = "@5xl/pavimento:hidden";

const RESULTADO_DO_MES_FECHADO = {
  conforme: "Conforme",
  nao_conforme: "Com problema",
  sem_acesso: "Sem acesso",
  pendente: "Sem inspeção",
};

const MOSTRAR = {
  falta: "O que falta",
  feitos: "Feitos",
  sem_acesso: "Sem acesso",
  com_problema: "Com problema",
  manutencao: "Em manutenção",
};

const INTERVALO = 10_000;

const deQuem = (g: Grupo) =>
  g.meu
    ? "Seu"
    : g.livre
      ? "Livre"
      : g.pessoas.filter(Boolean).join(", ") || "De outra pessoa";

const chaveDoAviso = (rondaId: string, pavimentoId: string) =>
  `brigada:aviso-pavimento:${rondaId}:${pavimentoId}`;
/** Entre duas atualizações sozinhas, e quanto cada tela atrasa a sua. */
const MINIMO = 30_000;
const ESPALHAR = 8_000;

const chaveDoUltimo = (rondaId: string) => `brigada:pavimento:${rondaId}`;

// O sessionStorage pode estar bloqueado: a ronda segue sem as lembranças.
const lembrar = (chave: string, valor: string) => {
  try {
    sessionStorage.setItem(chave, valor);
  } catch {}
};
const lembrado = (chave: string) => {
  try {
    return sessionStorage.getItem(chave);
  } catch {
    return null;
  }
};

export function Ronda({
  tela,
  esperam,
  temEtiqueta,
  usuarioId,
  chaveLocal,
  podeDistribuir,
  inspecao,
  distribuicao,
  estado,
  mostrar,
  pavimento,
  pagina,
}: {
  tela: Tela;
  esperam: Espera;
  temEtiqueta: boolean;
  usuarioId: string;
  /** Separa, neste aparelho, o que é desta conta (ronda sem sinal). */
  chaveLocal: string;
  podeDistribuir: boolean;
  /** A inspeção da janela, quando o endereço traz `inspecao=<id>`. */
  inspecao: Salva | null;
  /** A janela "Distribuir a ronda", quando o endereço traz `distribuir=1`. */
  distribuicao: Distribuicao | null;
  /** O que está no endereço, para os links guardarem filtro e página. */
  estado: EstadoDaRonda;
  mostrar: keyof typeof MOSTRAR;
  /** O pavimento mostrado: sem escolha no endereço, a página decide. */
  pavimento: string;
  pagina: number;
}) {
  const nome = DO_TIPO[tela.tipo as Tipo].nome;
  // A ronda como está, sem janela por cima.
  const semJanela = enderecoDaRonda(tela.id, {
    ...estado,
    inspecao: null,
    distribuir: false,
  });
  const faltam = tela.total - tela.resolvidos;
  const estreito = useEstreito();

  // A ronda aberta tem ações que dependem do que está no aparelho: é ela que
  // chama a moldura, com o que vai na linha de título.
  const moldura = (acoes: AcoesDaRonda | null, conteudo: ReactNode) => (
    <>
      {/* A página da ronda é onde se guarda o pavimento: é daqui que o
          aparelho passa a abrir a ronda sem rede (só na publicação). */}
      <RegistrarSemSinal />
      <CabecalhoDaPagina
        titulo={nome}
        caminho={[{ href: "/rondas", rotulo: "Rondas" }]}
        primario={acoes?.principal}
        // "Distribuir" fica à vista no computador e no "⋯" no celular.
        secundario={
          <>
            {podeDistribuir && tela.aberta && !estreito && (
              <Link
                href={enderecoDaRonda(tela.id, {
                  ...estado,
                  inspecao: null,
                  distribuir: true,
                })}
                className={classesDoBotao({
                  variante: "secundario",
                  className: "shrink-0 whitespace-nowrap",
                })}
              >
                <UsersRound aria-hidden="true" />
                Distribuir
              </Link>
            )}
            {acoes?.outra}
          </>
        }
        mais={
          estreito && podeDistribuir && tela.aberta
            ? [
                {
                  rotulo: "Distribuir",
                  icone: <UsersRound aria-hidden="true" />,
                  href: enderecoDaRonda(tela.id, {
                    ...estado,
                    inspecao: null,
                    distribuir: true,
                  }),
                },
              ]
            : []
        }
      />
      <p className="mt-6 text-leitura text-apoio wrap-anywhere">
        {[
          mesPorExtenso(tela.mes),
          `Fazer até ${diaEMes(tela.fazerAte)}`,
          tela.unidade,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-secao">
        {/* No computador, numa linha: o texto e a barra até a borda. */}
        <div className="grid grid-cols-1 gap-2 md:flex md:flex-wrap md:items-center md:gap-x-4">
          <div className="md:order-last md:min-w-48 md:flex-1">
            <BarraDeProgresso
              feito={tela.resolvidos}
              total={tela.total}
              rotulo="Progresso da ronda"
            />
          </div>
          <p className="text-leitura">
            {[
              `${tela.resolvidos} de ${tela.total} resolvidos`,
              tela.esperando > 0 && `${tela.esperando} sem acesso`,
              tela.manutencao > 0 && `${tela.manutencao} em manutenção`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {conteudo}
      </div>
      {/* AS DUAS JANELAS. Só existem quando o servidor as leu (o endereço
          pediu e a pessoa pode): fechadas, saem da página. */}
      {inspecao && (
        <JanelaDaInspecao
          key={inspecao.id}
          salva={inspecao}
          fechado={semJanela}
        />
      )}
      {distribuicao && !inspecao && (
        <LimparAoSair>
          <Distribuir tela={distribuicao} fechado={semJanela} />
        </LimparAoSair>
      )}
    </>
  );

  if ("grupos" in tela) {
    return (
      <RondaAberta
        tela={tela}
        esperam={esperam}
        temEtiqueta={temEtiqueta}
        usuarioId={usuarioId}
        chaveLocal={chaveLocal}
        estado={estado}
        mostrar={mostrar}
        pavimento={pavimento}
        pagina={pagina}
        moldura={moldura}
      />
    );
  }
  return moldura(
    null,
    <>
      {faltam > 0 && (
        <p className="rounded-controle bg-critico-suave px-3 py-3 text-leitura text-critico">
          O mês fechou com {faltam} sem inspeção.
        </p>
      )}
      {/* Mês fechado: tabela simples, sem grupos e sem link. */}
      <div className="overflow-hidden rounded-cartao border border-borda bg-tela max-md:hidden">
        <table className={TABELA}>
          <thead>
            <tr>
              <th scope="col" className={`${TH} w-36`}>
                Código
              </th>
              <th scope="col" className={TH}>
                Local
              </th>
              <th scope="col" className={`${TH} w-[32%]`}>
                Descrição
              </th>
              <th scope="col" className={`${TH} w-40`}>
                Resultado
              </th>
            </tr>
          </thead>
          <tbody>
            {tela.fechada.map((l) => (
              <tr key={l.equipamentoId} className="group">
                <td className={`${CELULA} font-semibold`}>{l.codigo}</td>
                <td className={CELULA}>
                  {l.caminho.join(" › ")}
                  {l.lugarIncerto ? " (lugar aproximado)" : ""}
                </td>
                <td className={CELULA}>{l.descricao}</td>
                <td className={CELULA}>
                  {RESULTADO_DO_MES_FECHADO[l.resultado]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="border-t border-borda md:hidden">
        {tela.fechada.map((l) => (
          <li
            key={l.equipamentoId}
            className="border-b border-borda py-3 wrap-anywhere"
          >
            <p className="text-leitura font-semibold">{l.codigo}</p>
            <p className="text-leitura text-apoio">
              {l.caminho.join(" › ")}
              {l.lugarIncerto ? " (lugar aproximado)" : ""} · {l.descricao}
            </p>
            <p className="text-leitura">
              {RESULTADO_DO_MES_FECHADO[l.resultado]}
            </p>
          </li>
        ))}
      </ul>
      <Paginas
        rondaId={tela.id}
        estado={estado}
        pagina={pagina}
        temMais={tela.temMais}
      />
    </>,
  );
}

function Paginas({
  rondaId,
  estado,
  pagina,
  temMais,
}: {
  rondaId: string;
  estado: EstadoDaRonda;
  pagina: number;
  temMais: boolean;
}) {
  if (pagina === 0 && !temMais) return null;
  const ir = (n: number, rotulo: string) => (
    <Link
      // Os filtros continuam valendo na página seguinte.
      href={enderecoDaRonda(rondaId, {
        ...estado,
        pagina: n,
        inspecao: null,
        distribuir: false,
      })}
      className={classesDoBotao({ variante: "secundario", tamanho: "grande" })}
    >
      {rotulo}
    </Link>
  );
  return (
    <nav aria-label="Páginas" className="flex flex-wrap gap-3">
      {pagina > 0 && ir(pagina - 1, "Anteriores")}
      {temMais && ir(pagina + 1, "Próximos")}
    </nav>
  );
}

type AcoesDaRonda = { principal?: ReactNode; outra?: ReactNode };

function RondaAberta({
  tela,
  esperam,
  temEtiqueta,
  usuarioId,
  chaveLocal,
  estado,
  mostrar,
  pavimento,
  pagina,
  moldura,
}: {
  moldura: (acoes: AcoesDaRonda, conteudo: ReactNode) => ReactNode;
  tela: Aberta;
  esperam: Espera;
  temEtiqueta: boolean;
  usuarioId: string;
  chaveLocal: string;
  estado: EstadoDaRonda;
  mostrar: keyof typeof MOSTRAR;
  pavimento: string;
  pagina: number;
}) {
  const router = useRouter();
  const recado = useRecado();
  const janela = useJanelaNoEndereco();
  const [mudandoDeAba, iniciar] = useTransition();
  const [metade, setMetade] = useState(() => new Map<string, Metade>());
  // Ronda sem sinal: o que este aparelho guarda desta conta.
  const pacotes = usePacotes(chaveLocal, tela.id, usuarioId, tela);
  const { fila } = useFila(chaveLocal);
  const naFila = new Map(
    fila
      .filter((f) => f.rondaId === tela.id)
      .map((f) => [f.equipamentoId, f.estado]),
  );
  const [outro, setOutro] = useState<{ item: Item; grupo: Grupo }>();
  const [pronto, setPronto] = useState<Grupo>();
  const [indo, setIndo] = useState<string>();
  // Trava por pavimento: o 2º clique no mesmo é o mesmo pedido; o de outro
  // pavimento segue.
  const noAr = useRef(new Set<string>());
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();

  // Os rascunhos sumiram do aparelho (a conta saiu, nesta aba ou em outra):
  // a página relê, para não seguir dizendo "suas respostas estão neste
  // aparelho" de respostas que já não existem.
  const [sumiram, setSumiram] = useState(0);
  useEffect(() => aoSumiremRascunhos(() => setSumiram((n) => n + 1)), []);

  // Só fica "pela metade" o que ainda dá para fazer: o que outra pessoa já
  // inspecionou, ou saiu da ronda, deixa de mandar no pé.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sumiram` só manda reler.
  useEffect(() => {
    let vale = true;
    (async () => {
      const achados = pelaMetade(usuarioId, tela.id);
      for (const [equipamentoId, m] of achados) {
        const naTela = tela.itens.find((i) => i.id === equipamentoId);
        // "sem_acesso" é a justificativa aceita: está resolvido.
        const aceito = naTela?.estado === "sem_acesso";
        // Com tudo resolvido, só uma inspeção refeita ainda faz sentido.
        const fechou = tela.total > 0 && tela.resolvidos === tela.total;
        let velho = !m.refazer && (aceito || fechou);
        if (!velho) {
          if (naTela && !naTela.inspecao) continue;
          const agora = await telaDeInspecao(tela.id, equipamentoId).catch(
            () => undefined,
          );
          // Sem resposta, fica: pode ser só a internet.
          if (agora === undefined) continue;
          velho =
            !agora?.naRonda ||
            agora.justificativaAceita ||
            Boolean(agora.jaInspecionado && !m.refazer);
        }
        if (velho) {
          apagarRascunho(
            chaveDoRascunho({ usuarioId, rondaId: tela.id, equipamentoId }),
          );
          achados.delete(equipamentoId);
        }
      }
      if (vale) setMetade(achados);
    })();
    return () => {
      vale = false;
    };
  }, [usuarioId, tela, sumiram]);

  // Fim de um pavimento: o da última inspeção aberta por aqui.
  useEffect(() => {
    const ultimo = lembrado(chaveDoUltimo(tela.id));
    const grupo = tela.grupos.find((g) => g.pavimentoId === ultimo);
    if (!grupo || grupo.total === 0 || grupo.resolvidos < grupo.total) return;
    setPronto(grupo);
    lembrar(chaveDoUltimo(tela.id), "");
  }, [tela]);

  // O que outra pessoa fez aparece sozinho, com a tela à vista.
  const { id, resolvidos, total, esperando, comProblema } = tela;
  const atualizou = useRef(0);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const relogio = setInterval(async () => {
      if (document.visibilityState !== "visible" || espera) return;
      const agora = await progressoDaRonda(id).catch(() => null);
      if (
        agora &&
        (agora.resolvidos !== resolvidos ||
          agora.total !== total ||
          agora.esperando !== esperando ||
          agora.comProblema !== comProblema)
      ) {
        // Com muita gente olhando, um salvar não pode fazer todos refazerem a
        // ronda no mesmo instante, nem a cada volta do relógio.
        const falta = atualizou.current + MINIMO - Date.now();
        espera = setTimeout(
          () => {
            // Sem isto, uma atualização que falhasse parava o relógio.
            espera = undefined;
            atualizou.current = Date.now();
            router.refresh();
          },
          Math.max(0, falta) + Math.random() * ESPALHAR,
        );
      }
    }, INTERVALO);
    return () => {
      clearInterval(relogio);
      clearTimeout(espera);
    };
  }, [id, resolvidos, total, esperando, comProblema, router]);

  const enderecoDe = (equipamentoId: string) =>
    `/rondas/${tela.id}/inspecionar/${equipamentoId}`;
  /** A inspeção feita abre em janela, sobre a ronda como está. */
  const enderecoDaFeita = (inspecaoId: string) =>
    enderecoDaRonda(tela.id, {
      ...estado,
      distribuir: false,
      inspecao: inspecaoId,
    });
  /** O link de cada item: o que já foi feito se lê; o resto se inspeciona. */
  const linkDe = (i: Item, g: Grupo) =>
    i.inspecao
      ? enderecoDaFeita(i.inspecao.id)
      : // Já feita sem sinal e ainda na fila: não se abre outra, que nasceria
        // com outro id.
        naFila.has(i.id)
        ? undefined
        : g.possoInspecionar
          ? enderecoDe(i.id)
          : undefined;
  const aoAbrirDe = (i: Item) => (e: MouseEvent) => {
    // A janela anota o endereço que abre, para fechar voltando a esta tela.
    if (i.inspecao) janela.anotar(enderecoDaFeita(i.inspecao.id));
    else abrir(e, i);
  };
  const grupoDe = new Map(tela.grupos.map((g) => [g.pavimentoId, g]));

  const abrir = (e: MouseEvent, item: Item) => {
    const grupo = grupoDe.get(item.pavimentoId);
    if (!grupo) return;
    lembrar(chaveDoUltimo(tela.id), grupo.pavimentoId);
    const chave = chaveDoAviso(tela.id, grupo.pavimentoId);
    if (grupo.meu || grupo.livre || lembrado(chave)) return;
    e.preventDefault();
    setOutro({ item, grupo });
  };

  const trocar = async (grupo: Grupo) => {
    if (noAr.current.has(grupo.pavimentoId)) return;
    noAr.current.add(grupo.pavimentoId);
    setIndo(grupo.pavimentoId);
    setFalha(undefined);
    const acao = grupo.meu ? deixarPavimento : pegarPavimento;
    const r = await semCair(() =>
      acao({ rondaId: tela.id, pavimentoId: grupo.pavimentoId }),
    ).finally(() => {
      noAr.current.delete(grupo.pavimentoId);
    });
    setIndo(undefined);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
      router.refresh();
      return;
    }
    recado(
      grupo.meu
        ? `${grupo.pavimento} ficou livre.`
        : `${grupo.pavimento} é seu nesta ronda.`,
    );
  };

  // Nos meus, os livres continuam à vista para quem quiser pegar.
  const grupos = tela.grupos.filter((g) =>
    pavimento === "todos"
      ? true
      : pavimento === "meus"
        ? g.meu || g.livre
        : g.pavimentoId === pavimento,
  );
  const itensDe = (g: Grupo) =>
    tela.itens.filter((i) => i.pavimentoId === g.pavimentoId);
  const variosPredios = new Set(tela.grupos.map((g) => g.edificacao)).size > 1;

  // O que ficou pela metade vem primeiro no pé, mesmo fora do filtro.
  const [comecadoId, comecado] = [...metade][0] ?? [];
  const proximo =
    comecadoId && comecado?.codigo
      ? { id: comecadoId, codigo: comecado.codigo, onde: "" }
      : tela.proximo && {
          id: tela.proximo.id,
          codigo: tela.proximo.codigo,
          onde:
            tela.proximo.referencia ||
            tela.proximo.caminho.slice(1).join(" › "),
        };
  const itemProximo = tela.itens.find((i) => i.id === proximo?.id);
  const posso = tela.possoInspecionar;

  const filtroDeMostrar = {
    nome: "mostrar",
    rotulo: "Mostrar",
    valor: mostrar,
    opcoes: Object.entries(MOSTRAR).map(([valor, rotulo]) => ({
      valor,
      rotulo,
    })),
  };
  const filtroDePavimento = {
    nome: "pavimento",
    rotulo: "Pavimento",
    valor: pavimento,
    opcoes: [
      ...(tela.grupos.some((g) => g.meu)
        ? [{ valor: "meus", rotulo: "Meus pavimentos" }]
        : []),
      { valor: "todos", rotulo: "Todos" },
      ...tela.grupos.map((g) => ({
        valor: g.pavimentoId,
        rotulo: variosPredios
          ? `${g.edificacao} · ${g.pavimento}`
          : g.pavimento,
      })),
    ],
  };

  const faltam = tela.total - tela.resolvidos;
  const concluida = tela.total > 0 && faltam === 0;

  // Com etiqueta colada, o principal é ler o QR; sem ela, inspecionar o
  // próximo. O que já foi feito sem sinal e espera na fila não se oferece de
  // novo.
  const leitorEPrincipal = temEtiqueta && !concluida;
  const leitor = posso && proximo && (
    <BotaoLerQr
      noCabecalho
      primario={leitorEPrincipal}
      rondaId={tela.id}
      tipoDaRonda={tela.tipo}
    />
  );
  // Com a ronda concluída, o vermelho já é "Ver rondas".
  const inspecionarEPrincipal = !concluida && !temEtiqueta;
  const inspecionar = posso && proximo && !naFila.has(proximo.id) && (
    <Link
      href={enderecoDe(proximo.id)}
      onClick={(e) => itemProximo && abrir(e, itemProximo)}
      className={classesDoBotao({
        variante: inspecionarEPrincipal ? "primario" : "secundario",
        className: cn(
          "max-w-full min-w-0",
          inspecionarEPrincipal
            ? PRINCIPAL_NO_CABECALHO
            : "shrink-0 whitespace-nowrap max-md:order-2 max-md:min-h-12 max-md:w-full",
        ),
      })}
    >
      {/* Código longo termina em reticências; o nome inteiro fica na dica e
          para o leitor de tela. */}
      <span className="min-w-0 truncate" title={proximo.codigo}>
        Inspecionar {proximo.codigo}
      </span>
    </Link>
  );
  const acoes: AcoesDaRonda = leitorEPrincipal
    ? { principal: leitor, outra: inspecionar }
    : { principal: inspecionar, outra: leitor };

  return moldura(
    acoes,
    <>
      {posso && proximo?.onde && (
        <p className="text-leitura wrap-anywhere md:hidden">
          Próximo: {proximo.onde}
        </p>
      )}
      {concluida && (
        <Conclusao titulo="Ronda concluída">
          <p className="text-leitura">
            {tela.total} {tela.total === 1 ? "equipamento" : "equipamentos"} em{" "}
            {nomeDoMes(tela.mes)}.
          </p>
          <Link
            href="/rondas"
            className={classesDoBotao({ tamanho: "grande" })}
          >
            Ver rondas
          </Link>
        </Conclusao>
      )}
      {faltam > 0 && faltam === tela.esperando && (
        <p className="rounded-controle bg-atencao-suave px-3 py-3 text-leitura text-atencao">
          {faltam === 1
            ? "1 equipamento espera"
            : `${faltam} equipamentos esperam`}{" "}
          {esperam.justificativas.length > 0
            ? "a sua resposta."
            : "a resposta do chefe. Sua parte acabou."}
        </p>
      )}

      <EsperamVoce {...esperam} />

      {/* Celular: os dois filtros em seleção, como sempre. */}
      <div className="md:hidden">
        <FiltrosNoEndereco filtros={[filtroDeMostrar, filtroDePavimento]} />
      </div>
      {/* Computador: "Mostrar" em abas (sem contagem: a consulta não conta
          por aba) e o pavimento ao lado. A aba continua no endereço com o
          nome de sempre (`mostrar=`), que os links guardados usam. */}
      <div
        aria-busy={mudandoDeAba || undefined}
        className="flex flex-wrap items-end justify-between gap-3 max-md:hidden"
      >
        <Abas
          valor={mostrar}
          aoMudar={(valor) => {
            // Sem conexão, trocar de endereço derruba a página.
            if (!navigator.onLine) {
              recado("Sem conexão: a aba muda quando o sinal voltar.");
              return;
            }
            iniciar(() =>
              router.replace(
                enderecoDaRonda(tela.id, {
                  mostrar: valor as keyof typeof MOSTRAR,
                  pavimento: estado.pavimento,
                }),
                { scroll: false },
              ),
            );
          }}
        >
          <ListaDeAbas rotulo="O que mostrar">
            {Object.entries(MOSTRAR).map(([valor, rotulo]) => (
              <Aba key={valor} valor={valor}>
                {rotulo}
              </Aba>
            ))}
          </ListaDeAbas>
        </Abas>
        <FiltrosNoEndereco largura="w-64" filtros={[filtroDePavimento]} />
      </div>

      <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />

      {[...metade].map(
        ([equipamentoId, m]) =>
          m.codigo && (
            <p key={equipamentoId} className="text-leitura">
              {m.codigo} ficou pela metade. Suas respostas estão neste aparelho.
            </p>
          ),
      )}

      {grupos.map((g) => (
        <section
          key={g.pavimentoId}
          aria-labelledby={`p-${g.pavimentoId}`}
          // No computador o pavimento é uma moldura: cabeçalho do grupo em
          // cima, a tabela dos equipamentos dele embaixo.
          className="@container/pavimento grid grid-cols-1 gap-2 md:gap-0 md:overflow-hidden md:rounded-cartao md:border md:border-borda md:bg-tela"
        >
          <div className="grid grid-cols-1 gap-2 md:px-4 md:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 wrap-anywhere">
                <h2
                  id={`p-${g.pavimentoId}`}
                  className="text-subtitulo md:text-base md:font-semibold"
                >
                  {variosPredios ? `${g.edificacao} · ` : ""}
                  {g.pavimento}
                </h2>
                <p className="text-leitura text-apoio">
                  {deQuem(g)} · {g.resolvidos} de {g.total}
                </p>
              </div>
              {g.possoInspecionar && (g.livre || g.meu) && (
                <Botao
                  variante={g.meu ? "discreto" : "secundario"}
                  tamanho="grande"
                  carregando={indo === g.pavimentoId}
                  onClick={() => trocar(g)}
                >
                  {g.meu ? "Deixar livre" : "Vou fazer este"}
                </Botao>
              )}
            </div>
            {g.possoInspecionar && (g.livre || g.meu) && (
              <SemSinalNoPavimento
                rondaId={tela.id}
                pavimentoId={g.pavimentoId}
                pavimento={g.pavimento}
                pacote={pacotes.get(g.pavimentoId)}
                fila={fila}
                usuarioId={usuarioId}
                chaveLocal={chaveLocal}
              />
            )}
          </div>
          {itensDe(g).length > 0 && (
            <ul className="border-t border-borda md:hidden">
              {itensDe(g).map((i) => (
                <motion.li
                  key={i.id}
                  layout="position"
                  className="border-b border-borda"
                >
                  <Linha
                    item={i}
                    href={linkDe(i, g)}
                    naJanela={Boolean(i.inspecao)}
                    metade={metade.get(i.id)}
                    guardada={i.inspecao ? undefined : naFila.get(i.id)}
                    aoAbrir={aoAbrirDe(i)}
                  />
                </motion.li>
              ))}
            </ul>
          )}
          {itensDe(g).length > 0 && (
            <table className={`${TABELA} border-t border-borda max-md:hidden`}>
              <thead>
                <tr>
                  <th scope="col" className={`${TH} w-36`}>
                    Código
                  </th>
                  <th scope="col" className={`${TH} ${DE_1024} w-48`}>
                    Local
                  </th>
                  <th scope="col" className={TH}>
                    Descrição
                  </th>
                  <th scope="col" className={`${TH} w-52`}>
                    Situação
                  </th>
                  <th scope="col" className={`${TH} ${DE_1024} w-56`}>
                    Avisos
                  </th>
                  <th scope="col" className={`${TH} w-12`}>
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {itensDe(g).map((i) => (
                  <LinhaDaTabela
                    key={i.id}
                    item={i}
                    href={linkDe(i, g)}
                    naJanela={Boolean(i.inspecao)}
                    metade={metade.get(i.id)}
                    guardada={i.inspecao ? undefined : naFila.get(i.id)}
                    aoAbrir={aoAbrirDe(i)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}

      {tela.itens.length === 0 && !concluida && (
        <EstadoVazio
          icone={CircleCheck}
          titulo={
            mostrar === "falta" && pavimento === "meus"
              ? "Seus pavimentos estão prontos"
              : "Nada para mostrar aqui"
          }
          texto={
            faltam > 0
              ? `Ainda ${faltam === 1 ? "falta" : "faltam"} ${faltam} na ronda.`
              : "Tudo resolvido."
          }
        >
          {(pavimento !== "todos" || mostrar !== "falta") && (
            <Link
              href={enderecoDaRonda(tela.id, { pavimento: "todos" })}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Ver o que falta em todos
            </Link>
          )}
        </EstadoVazio>
      )}

      <Paginas
        rondaId={tela.id}
        estado={estado}
        pagina={pagina}
        temMais={tela.temMais}
      />

      <Dialogo
        alerta
        aberto={Boolean(outro)}
        aoFechar={() => setOutro(undefined)}
        titulo={`Este pavimento é de ${outro?.grupo.pessoas.filter(Boolean).join(", ") || "outra pessoa"}`}
        texto="Você pode inspecionar mesmo assim. A inspeção fica no seu nome, e o chefe vê isso na ronda."
      >
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            onClick={() => {
              if (!outro) return;
              lembrar(chaveDoAviso(tela.id, outro.grupo.pavimentoId), "1");
              // Sem conexão, navegar derrubaria a página.
              if (!navigator.onLine) {
                setOutro(undefined);
                recado(
                  "Sem conexão: esta página não consegue abrir outra agora. Fique nela até o sinal voltar.",
                );
                return;
              }
              router.push(enderecoDe(outro.item.id));
              setOutro(undefined);
            }}
          >
            Inspecionar mesmo assim
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setOutro(undefined)}
          >
            Voltar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>

      <Dialogo
        aberto={Boolean(pronto)}
        aoFechar={() => setPronto(undefined)}
        titulo={`${pronto?.pavimento ?? ""} pronto`}
        texto={
          pronto
            ? `${pronto.total} ${pronto.total === 1 ? "equipamento" : "equipamentos"}, ${pronto.comProblema === 0 ? "nenhum com problema" : `${pronto.comProblema} com problema`}.`
            : undefined
        }
      >
        <MarcaDesenhada className="justify-self-center self-center" />
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => setPronto(undefined)}>
            Voltar à ronda
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>,
  );
}

type DaLinha = {
  item: Item;
  href?: string;
  /** O link abre a janela da inspeção: a página não rola para o alto. */
  naJanela: boolean;
  metade?: { item: number; de: number };
  /** Feita sem sinal, neste aparelho: ainda na fila, ou parada nela. */
  guardada?: "pendente" | "recusada" | "vencida";
  aoAbrir: (e: MouseEvent) => void;
};

/** O que a linha diz, igual na lista do celular e na tabela. */
function textosDaLinha({ item, metade, guardada }: DaLinha) {
  const feita = item.inspecao;
  const situacao =
    item.estado === "esperando"
      ? "Sem acesso, esperando o chefe"
      : item.estado === "sem_acesso"
        ? "Sem acesso"
        : item.estado === "conforme"
          ? "Conforme"
          : item.estado === "nao_conforme"
            ? `${feita?.naoConformes ?? 1} não ${feita?.naoConformes === 1 ? "conforme" : "conformes"}`
            : undefined;
  // Feita sem sinal: a hora em que foi feita e a em que chegou.
  const quem = [
    feita?.autor,
    feita?.daFila &&
      quandoFoiFeita({
        recebidaEm: feita.em,
        daFila: true,
        feitaEm: feita.feitaEm,
      }),
  ].filter((t): t is string => Boolean(t));
  const marcas = [
    guardada &&
      (guardada === "pendente"
        ? "Guardada neste aparelho, ainda não enviada"
        : "Guardada neste aparelho e não aceita: veja o aviso no alto"),
    metade && `Pela metade, item ${metade.item} de ${metade.de}`,
    item.naoFoiInspecionadoEm &&
      `Não foi inspecionado em ${nomeDoMes(item.naoFoiInspecionadoEm)}`,
    ...(item.prazoVencido ?? []).map(
      (p) => `Prazo vencido: ${DO_PRAZO[p as Prazo].nome.toLowerCase()}`,
    ),
    item.naoConformidades &&
      (item.naoConformidades === 1
        ? "1 não-conformidade aberta"
        : `${item.naoConformidades} não-conformidades abertas`),
  ].filter((m): m is string => Boolean(m));
  return { situacao, quem, marcas };
}

function Linha(props: DaLinha) {
  const { item, href, naJanela, aoAbrir } = props;
  const { situacao, quem, marcas } = textosDaLinha(props);
  const conteudo = (
    <>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block text-leitura font-semibold">{item.codigo}</span>
        <span className="block text-leitura text-apoio">
          {[item.caminho.at(-1), item.referencia, item.descricao]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {situacao && (
          <span
            className={`block text-leitura ${item.estado === "nao_conforme" ? "text-critico" : ""}`}
          >
            {[situacao, ...quem].join(" · ")}
          </span>
        )}
        {item.recado && (
          <span className="block text-leitura text-atencao">
            O chefe pediu outra tentativa: {item.recado}
          </span>
        )}
        {marcas.map((m) => (
          <span key={m} className="block text-leitura text-atencao">
            {m}
          </span>
        ))}
      </span>
      {href && (
        <ChevronRight
          className="size-5 shrink-0 text-apoio"
          aria-hidden="true"
        />
      )}
    </>
  );
  const classes = "flex min-h-14 items-center gap-3 py-3";
  return href ? (
    <Link
      href={href}
      scroll={naJanela ? false : undefined}
      onClick={aoAbrir}
      className={classes}
    >
      {conteudo}
    </Link>
  ) : (
    <div className={classes}>{conteudo}</div>
  );
}

/**
 * A linha do equipamento na tabela do computador. A linha inteira abre o que
 * o código abre (a janela da inspeção, ou a página de inspecionar): o clique
 * fora do link é repassado a ele, para valer a mesma pergunta do pavimento
 * de outra pessoa.
 */
function LinhaDaTabela(props: DaLinha) {
  const { item, href, naJanela, aoAbrir } = props;
  const { situacao, quem, marcas } = textosDaLinha(props);
  const local = [item.caminho.at(-1), item.referencia]
    .filter(Boolean)
    .join(" · ");
  const avisos = (
    <>
      {item.recado && (
        <span className="block">
          O chefe pediu outra tentativa: {item.recado}
        </span>
      )}
      {marcas.map((m) => (
        <span key={m} className="block">
          {m}
        </span>
      ))}
    </>
  );
  return (
    <tr
      className={href ? `${TR} cursor-pointer` : "group"}
      onClick={
        href
          ? (e) => {
              if ((e.target as HTMLElement).closest("a")) return;
              e.currentTarget.querySelector("a")?.click();
            }
          : undefined
      }
    >
      <td className={`${CELULA} font-semibold`}>
        {href ? (
          <Link
            href={href}
            scroll={naJanela ? false : undefined}
            onClick={aoAbrir}
            aria-label={
              naJanela
                ? `Ver a inspeção de ${item.codigo}`
                : `Inspecionar ${item.codigo}`
            }
          >
            {item.codigo}
          </Link>
        ) : (
          item.codigo
        )}
      </td>
      <td className={`${CELULA} ${DE_1024}`}>{local}</td>
      <td className={CELULA}>
        <span className="block">{item.descricao}</span>
        {local && (
          <span className={`block text-apoio ${ATE_1024}`}>{local}</span>
        )}
      </td>
      <td className={CELULA}>
        {situacao && (
          <span
            className={`block ${item.estado === "nao_conforme" ? "text-critico" : ""}`}
          >
            {situacao}
          </span>
        )}
        {quem.length > 0 && (
          <span className="block text-apoio">{quem.join(" · ")}</span>
        )}
        <span className={`block text-atencao ${ATE_1024}`}>{avisos}</span>
      </td>
      <td className={`${CELULA} ${DE_1024} text-atencao`}>{avisos}</td>
      <td className={`${CELULA} px-2`}>
        {href && (
          <ChevronRight
            className="mx-auto size-5 text-apoio"
            aria-hidden="true"
          />
        )}
      </td>
    </tr>
  );
}

/** A marca que se desenha: só em fim de pavimento e de ronda. */
function Conclusao({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-3 rounded-cartao border border-borda bg-tela p-cartao text-center shadow-cartao">
      <MarcaDesenhada className="justify-self-center self-center" />
      <h2 className="text-subtitulo">{titulo}</h2>
      {children}
    </div>
  );
}
