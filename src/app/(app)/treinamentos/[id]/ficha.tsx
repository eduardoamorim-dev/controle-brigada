"use client";

import { Ban, Check, Lock, Pencil, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  cancelarTreinamento,
  confirmarPresenca,
  fecharTreinamento,
  marcarPresenca,
  mudarParticipantes,
} from "@/modulos/treinamentos/acoes";
import type { fichaDoTreinamento } from "@/modulos/treinamentos/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Caixa } from "@/ui/caixa";
import { cn } from "@/ui/cn";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EscolherPessoas, type PessoaDaLista } from "@/ui/escolher-pessoas";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { useDuasFormas } from "@/ui/use-estreito";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useRecusa } from "../../use-envio";
import { useAcao } from "../comum";
import { FocoAoChegar } from "../foco";
import { SO_A_SI } from "../formulario";
import { EtiquetaDoTreinamento, horas, meses } from "../textos";

type DaFicha = NonNullable<Awaited<ReturnType<typeof fichaDoTreinamento>>>;
type Participante = DaFicha["participantes"][number];
type Janela = {
  qual: "fechar" | "cancelar" | "participantes";
  foco: HTMLElement | null;
};

function presencaDe(p: Participante) {
  if (!p.presenca) return "Sem marcação";
  // Confirmar só marca presente: a falta é sempre de quem conduz, mesmo que a
  // pessoa conduza a própria turma.
  const quem =
    p.marcadaPor === "propria" && p.presenca === "presente"
      ? "confirmou por conta própria"
      : "marcado por quem conduz";
  return `${p.presenca === "presente" ? "Presente" : "Ausente"} (${quem})`;
}

/** Janela de confirmação de uma ação que não leva campos. */
function Confirmacao({
  titulo,
  texto,
  botao,
  perigo,
  acao,
  id,
  foco,
  aoFechar,
}: {
  titulo: string;
  texto: string;
  botao: string;
  perigo?: boolean;
  acao: typeof fecharTreinamento;
  id: string;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const { estado, recusa, enviando, mandar } = useAcao(acao, aoFechar);
  return (
    <Dialogo
      travaNoEnvio
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={titulo}
      texto={texto}
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        <Botao
          variante={perigo ? "perigo" : "primario"}
          tamanho="grande"
          carregando={enviando}
          onClick={() => mandar({ id }, id)}
        >
          {botao}
        </Botao>
        <BotaoQueFecha
          variante="secundario"
          tamanho="grande"
          disabled={enviando}
          onClick={aoFechar}
        >
          Voltar
        </BotaoQueFecha>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

function JanelaDeParticipantes({
  ficha,
  pessoas,
  semVerBrigada,
  foco,
  aoFechar,
}: {
  semVerBrigada: boolean;
  ficha: DaFicha;
  pessoas: PessoaDaLista[];
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  // A lista como estava ao abrir: é contra ela que se calcula quem entra e sai.
  const [antes] = useState(
    () => new Set(ficha.participantes.map((p) => p.membroId)),
  );
  const [marcadas, setMarcadas] = useState(antes);
  // Quem já está e não se oferece mais (suspenso) continua podendo sair.
  const [todas] = useState(() =>
    [
      ...pessoas,
      ...ficha.participantes
        .filter((p) => !pessoas.some((o) => o.id === p.membroId))
        .map((p) => ({ id: p.membroId, nome: p.nome })),
    ].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  );
  const { estado, recusa, enviando, mandar } = useAcao(
    mudarParticipantes,
    aoFechar,
  );
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      largura="detalhe"
      titulo="Participantes"
      perguntaAoFechar="edicao"
      mudou={
        marcadas.size !== antes.size ||
        [...marcadas].some((id) => !antes.has(id))
      }
      texto={
        ficha.situacao === "fechado"
          ? "O treinamento está fechado: quem sair perde a validade que ele deu."
          : undefined
      }
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            Cancelar
          </BotaoQueFecha>
          <Botao
            carregando={enviando}
            onClick={() =>
              mandar(
                {
                  id: ficha.id,
                  entram: [...marcadas].filter((id) => !antes.has(id)),
                  saem: [...antes].filter((id) => !marcadas.has(id)),
                },
                ficha.id,
              )
            }
          >
            Salvar lista
          </Botao>
        </>
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      {semVerBrigada && <p className="text-corpo text-atencao">{SO_A_SI}</p>}
      <fieldset disabled={enviando} className="min-w-0">
        <EscolherPessoas
          emJanela
          pessoas={todas}
          marcadas={marcadas}
          aoMudar={setMarcadas}
        />
      </fieldset>
    </Dialogo>
  );
}

// Um toque numa ação que grava não vale se cair no mesmo ponto (até 24 px)
// em que a pessoa acabou de marcar alguém, até 1 segundo depois: é o segundo
// toque de um toque duplo. Toque em outro ponto vale sempre, por mais rápido.
const MESMO_PONTO = { raio: 24, espera: 1000 };

export function Ficha({
  ficha,
  pessoas,
  hoje,
  semVerBrigada,
}: {
  semVerBrigada: boolean;
  ficha: DaFicha;
  pessoas: PessoaDaLista[];
  hoje: string;
}) {
  const router = useRouter();
  // A lista de presença tem duas formas: linhas no celular, tabela no
  // computador. O servidor não sabe a largura; vêm as duas, o CSS esconde uma,
  // e depois de a página responder sobra só uma. Com uma só, o celular
  // recebia a tabela e ela virava linhas depois.
  const { celular, mesa, soNoCelular, soNaMesa } = useDuasFormas();
  // Fechar, cancelar ou confirmar tira o botão que tinha o foco.
  useFocoSalvo(ficha);
  const [janela, setJanela] = useState<Janela>();
  const [marcadas, setMarcadas] = useState(() => new Set<string>());
  const lista = ficha.participantes;
  const escolhidas = lista.filter((p) => marcadas.has(p.membroId));
  const presenca = useAcao(marcarPresenca, () => setMarcadas(new Set()));
  const confirmar = useAcao(confirmarPresenca);
  // Recusado, o foco volta a quem pediu: o botão desabilita no envio.
  const devolver = useRecusa(confirmar);
  // Onde e quando a marcação mudou pela última vez. As três ações gravam na
  // hora, sem perguntar, e um segundo toque dado no mesmo ponto logo depois
  // de marcar alguém pode cair numa delas: a página rola sozinha quando a
  // caixa tocada estava só em parte à vista (o navegador a centraliza ao dar
  // o foco), a barra surge presa no computador, a tela muda de tamanho. Por
  // isso a ação não vale se o toque cair onde a pessoa acabou de marcar. Só o
  // tempo não serve de régua: quem marca todos e vai direto a "Presente" é
  // rápido e toca em outro ponto, e esse toque tem de valer.
  // `dedo` é o ponto do último toque ou clique na lista; fica vazio quando a
  // pessoa usa o teclado, que não tem ponto.
  const dedo = useRef<{ x: number; y: number } | null>(null);
  const mexeu = useRef<{ x: number; y: number; em: number } | null>(null);
  const mudarMarcadas: typeof setMarcadas = (como) => {
    mexeu.current = dedo.current && { ...dedo.current, em: performance.now() };
    setMarcadas(como);
  };
  // Se a própria pessoa rolou a página depois de marcar, o ponto guardado não
  // vale mais: com a barra solta (tela baixa ou deitada) ela marca, rola até
  // a barra e a ação pode parar justo onde estava a pessoa. Esse toque é de
  // propósito e tem de gravar. Rolar com o dedo cancela o ponteiro
  // (`pointercancel`); com o mouse, é a roda, uma tecla (Page Up, Home) ou
  // a barra de rolagem da página. A rolagem que o navegador faz sozinho, que
  // é o perigo, não manda nenhum deles. Escuta-se na janela porque o dedo
  // pode começar a arrastar fora da lista.
  useEffect(() => {
    const esquecer = () => {
      mexeu.current = null;
    };
    window.addEventListener("pointercancel", esquecer);
    window.addEventListener("wheel", esquecer, { passive: true });
    // Shift, Ctrl, Alt e a tecla do sistema não rolam nada, e seguradas se
    // repetem sozinhas: num clique duplo por engano apagariam o ponto.
    const naTecla = (e: KeyboardEvent) => {
      if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) esquecer();
    };
    window.addEventListener("keydown", naTecla);
    // O clique na barra de rolagem da página chega com a raiz como alvo. Só
    // ele conta: o segundo toque de um toque duplo também é um
    // `pointerdown`, cai num elemento da página e não pode apagar o ponto.
    const naBarra = (e: PointerEvent) => {
      if (e.target === document.documentElement) esquecer();
    };
    window.addEventListener("pointerdown", naBarra);
    return () => {
      window.removeEventListener("pointercancel", esquecer);
      window.removeEventListener("wheel", esquecer);
      window.removeEventListener("keydown", naTecla);
      window.removeEventListener("pointerdown", naBarra);
    };
  }, []);
  const marcar = (
    valor: "presente" | "ausente" | null,
    e: { detail: number; clientX: number; clientY: number },
  ) => {
    const onde = mexeu.current;
    // `detail` 0 é teclado ou leitor de tela: não tem ponto, vale sempre.
    if (
      onde &&
      e.detail > 0 &&
      performance.now() - onde.em < MESMO_PONTO.espera &&
      Math.hypot(e.clientX - onde.x, e.clientY - onde.y) < MESMO_PONTO.raio
    )
      return;
    presenca.mandar(
      {
        id: ficha.id,
        membroIds: escolhidas.map((p) => p.membroId),
        presenca: valor,
      },
      ficha.id,
    );
  };
  // Os botões desabilitam no envio: o foco volta para "Marcar todos".
  const todas = useRef<HTMLDivElement>(null);
  const marcando = useRef(false);
  useEffect(() => {
    if (presenca.enviando) marcando.current = true;
    else if (marcando.current) {
      marcando.current = false;
      if (document.activeElement === document.body) {
        todas.current?.querySelector("button")?.focus();
      }
    }
  }, [presenca.enviando]);

  const conta = (valor: Participante["presenca"]) =>
    lista.filter((p) => p.presenca === valor).length;
  const quantos = (n: number, um: string) => `${n} ${n === 1 ? um : `${um}s`}`;
  const resumo = `${quantos(conta("presente"), "presente")}, ${quantos(conta("ausente"), "ausente")} e ${conta(null)} sem marcação.`;
  const abrir = (qual: Janela["qual"]) => (foco: HTMLElement | null) =>
    setJanela({ qual, foco });
  const fechar = ficha.pode.fechar
    ? {
        rotulo: "Fechar treinamento",
        icone: <Lock aria-hidden="true" />,
        fazer: abrir("fechar"),
      }
    : undefined;
  // Uma ação principal só: quem ainda não confirmou, confirma primeiro.
  const primario = ficha.pode.confirmar
    ? {
        rotulo: "Confirmar presença",
        icone: <Check aria-hidden="true" />,
        desabilitada: confirmar.enviando,
        fazer: (foco: HTMLElement | null) => {
          devolver(foco);
          confirmar.mandar({ id: ficha.id }, ficha.id);
        },
      }
    : fechar;

  const nomeDe = (p: Participante) => (p.euMesmo ? `${p.nome} (você)` : p.nome);
  const marcaDe = (p: Participante, ajuda?: string) => (
    <Caixa
      rotulo={nomeDe(p)}
      ajuda={ajuda}
      travada={presenca.enviando}
      marcada={marcadas.has(p.membroId)}
      aoMudar={(m) =>
        mudarMarcadas((antes) => {
          const depois = new Set(antes);
          if (m) depois.add(p.membroId);
          else depois.delete(p.membroId);
          return depois;
        })
      }
    />
  );

  const dados = [
    ["Data", dataPorExtenso(ficha.data)],
    ["Carga horária", horas(ficha.cargaHoraria)],
    ["Instrutor", ficha.instrutor ?? "Não informado"],
    ["Onde", ficha.lugar ?? "Empresa inteira"],
    [
      "Validade",
      ficha.validadeMeses === null
        ? meses(null)
        : `${meses(ficha.validadeMeses)}, até ${dataPorExtenso(ficha.venceEm ?? "")}`,
    ],
  ];

  return (
    <>
      <FocoAoChegar onde="titulo" />
      <CabecalhoDaPagina
        titulo={ficha.tipo}
        caminho={[{ href: "/treinamentos", rotulo: "Treinamentos" }]}
        primario={primario}
        secundario={ficha.pode.confirmar ? fechar : undefined}
        mais={[
          ...(ficha.pode.editar
            ? [
                {
                  rotulo: "Editar",
                  icone: <Pencil aria-hidden="true" />,
                  fazer: () => router.push(`/treinamentos/${ficha.id}/editar`),
                },
              ]
            : []),
          ...(ficha.pode.mudarParticipantes
            ? [
                {
                  rotulo: "Mudar participantes",
                  icone: <Users aria-hidden="true" />,
                  fazer: abrir("participantes"),
                },
              ]
            : []),
          ...(ficha.pode.cancelar
            ? [
                {
                  rotulo: "Cancelar treinamento",
                  icone: <Ban aria-hidden="true" />,
                  perigo: true,
                  fazer: abrir("cancelar"),
                },
              ]
            : []),
        ]}
      />
      <div className="mt-4 grid grid-cols-1 gap-4 text-leitura md:gap-6">
        <AvisoDeErro mensagem={confirmar.recusa} resposta={confirmar.estado} />
        <div className="grid grid-cols-1 gap-4 rounded-cartao border border-borda bg-tela p-4">
          <div>
            <EtiquetaDoTreinamento situacao={ficha.situacao} />
          </div>
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-4">
            {dados.map(([nome, valor]) => (
              <div key={nome} className="min-w-0">
                <dt className="text-leitura text-apoio">{nome}</dt>
                <dd className="wrap-anywhere">{valor}</dd>
              </div>
            ))}
          </dl>
        </div>
        {/* `min-w-0`: a tabela não pode alargar a página. */}
        <section
          className="grid min-w-0 grid-cols-1 gap-3"
          // Guarda o ponto de cada toque ou clique, para saber onde a pessoa
          // marcou alguém; tecla apaga o ponto (ver `mudarMarcadas`).
          onPointerDownCapture={(e) => {
            dedo.current = { x: e.clientX, y: e.clientY };
          }}
          onKeyDownCapture={() => {
            dedo.current = null;
          }}
        >
          <h2 className="text-subtitulo">Lista de presença</h2>
          {ficha.situacao === "aberto" && ficha.data > hoje && (
            <p className="text-apoio">
              A presença pode ser marcada a partir de{" "}
              {dataPorExtenso(ficha.data)}.
            </p>
          )}
          {lista.length === 0 ? (
            <p className="text-apoio">
              {ficha.pode.mudarParticipantes
                ? "Ninguém na lista ainda."
                : "Ninguém na lista que você possa ver."}
            </p>
          ) : (
            // Quem só participa vê só a própria linha: contar enganaria.
            lista.some((p) => !p.euMesmo) && (
              <p className="text-apoio">{resumo}</p>
            )
          )}
          {ficha.outros > 0 && (
            <p className="text-apoio">
              Mais {ficha.outros} {ficha.outros === 1 ? "pessoa" : "pessoas"}{" "}
              que você não vê.
            </p>
          )}
          {ficha.pode.marcar && lista.length > 0 && (
            // No celular a barra nasce inteira e não muda de lugar: a
            // contagem começa em 0 e as três ações já estão lá, desligadas.
            // Se elas surgissem ao marcar a primeira pessoa, a lista descia
            // e "Presente" parava debaixo do dedo: um segundo toque gravava.
            // Pelo mesmo motivo ela fica presa abaixo da barra de cima desde
            // o início, e não só com gente marcada: se só prendesse ao
            // marcar, com a página rolada ela surgia no alto, por cima da
            // pessoa tocada. Tela baixa ou estreita demais não prende nunca
            // (a barra taparia a lista), marcando ou não.
            // No computador as ações só aparecem com gente marcada, na mesma
            // linha, e é aí que a barra prende.
            <div
              ref={todas}
              data-ferramentas
              className={cn(
                "flex flex-wrap items-center gap-3 bg-tela",
                // Celular (abaixo de 48rem): presa sempre.
                "[@media(height>=34rem)_and_(20rem<=width<48rem)]:sticky [@media(height>=34rem)_and_(20rem<=width<48rem)]:top-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] [@media(height>=34rem)_and_(20rem<=width<48rem)]:z-10 [@media(height>=34rem)_and_(20rem<=width<48rem)]:py-2 [@media(height>=34rem)_and_(20rem<=width<48rem)]:-my-2",
                // Computador: presa só com gente marcada, como sempre foi.
                escolhidas.length > 0 &&
                  "[@media(height>=34rem)_and_(width>=48rem)]:sticky [@media(height>=34rem)_and_(width>=48rem)]:top-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] [@media(height>=34rem)_and_(width>=48rem)]:z-10 [@media(height>=34rem)_and_(width>=48rem)]:py-2 [@media(height>=34rem)_and_(width>=48rem)]:-my-2",
              )}
            >
              <Botao
                variante="secundario"
                // No celular ele enche a primeira linha (nada curto e
                // sozinho) e só a divide com a contagem. Não encolhe para dar
                // lugar às ações: depois do toque ele continua debaixo do
                // dedo, e um segundo toque desmarca em vez de gravar. Com
                // `flex-auto` a contagem desce antes de o texto dele quebrar.
                className="max-md:flex-auto"
                disabled={presenca.enviando}
                onClick={() =>
                  mudarMarcadas(
                    escolhidas.length === lista.length
                      ? new Set()
                      : new Set(lista.map((p) => p.membroId)),
                  )
                }
              >
                {/* O botão guarda, no celular, a largura do seu texto mais
                    largo (o fantasma tem altura zero e ninguém o lê): se ele
                    mudasse de largura ao trocar de texto, a contagem podia
                    subir ou descer de linha e a lista andava. */}
                <span className="flex flex-col items-center">
                  {escolhidas.length === lista.length
                    ? "Desmarcar todos"
                    : `Marcar todos (${lista.length})`}
                  <span
                    aria-hidden="true"
                    className="invisible h-0 overflow-hidden md:hidden"
                  >
                    {escolhidas.length === lista.length
                      ? `Marcar todos (${lista.length})`
                      : "Desmarcar todos"}
                  </span>
                </span>
              </Botao>
              {/* A contagem guarda, no celular, a largura do maior número que
                  pode mostrar: "0 marcados", "1 marcado" e "27 marcados"
                  ocupam o mesmo lugar, e a linha quebra sempre igual. Os
                  algarismos têm todos a mesma largura (`tabular-nums`): sem
                  isso "100 marcados" saía mais largo que "127 marcados", que
                  é o texto que guarda o lugar. */}
              <p
                className={cn(
                  "font-medium max-md:flex max-md:flex-col max-md:tabular-nums",
                  escolhidas.length === 0 && "md:hidden",
                )}
              >
                {escolhidas.length}{" "}
                {escolhidas.length === 1 ? "marcado" : "marcados"}
                <span
                  aria-hidden="true"
                  className="invisible h-0 overflow-hidden md:hidden"
                >
                  {lista.length} marcados
                </span>
              </p>
              {/* As três ações gravam na hora, sem perguntar. No celular
                  ficam sempre na linha de baixo, num grupo de largura toda,
                  desligadas enquanto não há ninguém marcado: desligado, o
                  botão sai do Tab e o leitor de tela o diz indisponível. No
                  computador o grupo some (`contents`) e elas seguem na mesma
                  linha; sem ninguém marcado, nem aparecem.
                  "Presente" e "Ausente" desligados ficam com a opacidade
                  cheia: o estilo do botão já os clareia, e a transparência
                  por cima apagava o texto demais para quem os vê o tempo
                  todo. "Tirar marcação" não: sem ela pareceria ligado. */}
              <div
                className={cn(
                  "flex flex-wrap items-center gap-3 max-md:w-full",
                  escolhidas.length === 0 ? "md:hidden" : "md:contents",
                )}
              >
                <Botao
                  variante="secundario"
                  className="disabled:opacity-100!"
                  disabled={presenca.enviando || escolhidas.length === 0}
                  onClick={(e) => marcar("presente", e)}
                >
                  Presente
                </Botao>
                <Botao
                  variante="secundario"
                  className="disabled:opacity-100!"
                  disabled={presenca.enviando || escolhidas.length === 0}
                  onClick={(e) => marcar("ausente", e)}
                >
                  Ausente
                </Botao>
                <Botao
                  variante="discreto"
                  disabled={presenca.enviando || escolhidas.length === 0}
                  onClick={(e) => marcar(null, e)}
                >
                  Tirar marcação
                </Botao>
              </div>
            </div>
          )}
          {lista.length > 0 && (
            <div className="overflow-hidden rounded-cartao border border-borda bg-tela">
              {/* Cada forma no seu próprio lugar: a que fica não é refeita
                  quando a outra sai (ver `useDuasFormas`). */}
              {celular && (
                <ul aria-label="Lista de presença" className={soNoCelular}>
                  {lista.map((p) => (
                    <li
                      key={p.membroId}
                      className="border-b border-borda px-4 last:border-b-0"
                    >
                      {ficha.pode.marcar ? (
                        marcaDe(p, presencaDe(p))
                      ) : (
                        <div className="py-3 wrap-anywhere">
                          <p>{nomeDe(p)}</p>
                          <p className="text-apoio">{presencaDe(p)}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {mesa && (
                <table className={cn(TABELA, soNaMesa)}>
                  <caption className="sr-only">Lista de presença</caption>
                  <thead>
                    <tr>
                      <th className={TH}>Nome</th>
                      <th className={cn(TH, "w-1/2")}>Marcação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((p) => (
                      <tr key={p.membroId} className={TR}>
                        <td className={cn(TD, !ficha.pode.marcar && "py-2")}>
                          <div className="whitespace-normal wrap-anywhere">
                            {ficha.pode.marcar ? marcaDe(p) : nomeDe(p)}
                          </div>
                        </td>
                        <td className={cn(TD, "py-2 text-apoio")}>
                          <span className="block whitespace-normal">
                            {presencaDe(p)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <AvisoDeErro mensagem={presenca.recusa} resposta={presenca.estado} />
        </section>
      </div>
      {janela?.qual === "fechar" && (
        <Confirmacao
          titulo="Fechar o treinamento?"
          texto={`${resumo} Só quem está como presente recebe a validade${ficha.venceEm ? `, até ${dataPorExtenso(ficha.venceEm)}` : ""}.`}
          botao="Fechar treinamento"
          acao={fecharTreinamento}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={() => setJanela(undefined)}
        />
      )}
      {janela?.qual === "cancelar" && (
        <Confirmacao
          titulo="Cancelar o treinamento?"
          texto={
            ficha.situacao === "fechado"
              ? "A validade que ele deu aos presentes deixa de valer. Não dá para desfazer."
              : "Ele não vai dar validade a ninguém. Não dá para desfazer."
          }
          botao="Cancelar treinamento"
          perigo
          acao={cancelarTreinamento}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={() => setJanela(undefined)}
        />
      )}
      {janela?.qual === "participantes" && (
        <JanelaDeParticipantes
          ficha={ficha}
          pessoas={pessoas}
          semVerBrigada={semVerBrigada}
          foco={janela.foco}
          aoFechar={() => setJanela(undefined)}
        />
      )}
    </>
  );
}
