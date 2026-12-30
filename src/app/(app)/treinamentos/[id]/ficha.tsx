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
  const marcar = (valor: "presente" | "ausente" | null) =>
    presenca.mandar(
      {
        id: ficha.id,
        membroIds: escolhidas.map((p) => p.membroId),
        presenca: valor,
      },
      ficha.id,
    );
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
        setMarcadas((antes) => {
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
        <section className="grid min-w-0 grid-cols-1 gap-3">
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
            // Com gente marcada, as ações entram na mesma linha, que prende
            // abaixo da barra de cima.
            <div
              ref={todas}
              data-ferramentas
              className={cn(
                "flex flex-wrap items-center gap-3 bg-tela",
                escolhidas.length > 0 &&
                  "[@media(height>=34rem)_and_(width>=20rem)]:sticky [@media(height>=34rem)_and_(width>=20rem)]:top-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] [@media(height>=34rem)_and_(width>=20rem)]:z-10 [@media(height>=34rem)_and_(width>=20rem)]:py-2 [@media(height>=34rem)_and_(width>=20rem)]:-my-2",
              )}
            >
              <Botao
                variante="secundario"
                disabled={presenca.enviando}
                onClick={() =>
                  setMarcadas(
                    escolhidas.length === lista.length
                      ? new Set()
                      : new Set(lista.map((p) => p.membroId)),
                  )
                }
              >
                {escolhidas.length === lista.length
                  ? "Desmarcar todos"
                  : `Marcar todos (${lista.length})`}
              </Botao>
              {escolhidas.length > 0 && (
                <>
                  <p className="font-medium">
                    {escolhidas.length}{" "}
                    {escolhidas.length === 1 ? "marcado" : "marcados"}
                  </p>
                  <Botao
                    variante="secundario"
                    disabled={presenca.enviando}
                    onClick={() => marcar("presente")}
                  >
                    Presente
                  </Botao>
                  <Botao
                    variante="secundario"
                    disabled={presenca.enviando}
                    onClick={() => marcar("ausente")}
                  >
                    Ausente
                  </Botao>
                  <Botao
                    variante="discreto"
                    disabled={presenca.enviando}
                    onClick={() => marcar(null)}
                  >
                    Tirar marcação
                  </Botao>
                </>
              )}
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
