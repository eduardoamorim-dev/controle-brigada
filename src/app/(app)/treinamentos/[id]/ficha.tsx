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
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Caixa } from "@/ui/caixa";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useFocoSalvo } from "../../empresa/estrutura/foco";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useRecusa } from "../../use-envio";
import { useAcao } from "../comum";
import { FocoAoChegar } from "../foco";
import { SO_A_SI } from "../formulario";
import { EscolherPessoas, type PessoaDaLista } from "../participantes";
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
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Voltar
        </Botao>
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
      titulo="Participantes"
      texto={
        ficha.situacao === "fechado"
          ? "O treinamento está fechado: quem sair perde a validade que ele deu."
          : undefined
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      {semVerBrigada && <p className="text-corpo text-atencao">{SO_A_SI}</p>}
      <fieldset disabled={enviando} className="min-w-0">
        <EscolherPessoas
          pessoas={todas}
          marcadas={marcadas}
          aoMudar={setMarcadas}
        />
      </fieldset>
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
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
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Cancelar
        </Botao>
      </BotoesDoDialogo>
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
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        {/* No celular o primário do cabeçalho não aparece. */}
        {primario && (
          <Botao
            tamanho="grande"
            className="md:hidden"
            disabled={ficha.pode.confirmar && confirmar.enviando}
            onClick={(e) => primario.fazer(e.currentTarget)}
          >
            {primario.rotulo}
          </Botao>
        )}
        <AvisoDeErro mensagem={confirmar.recusa} resposta={confirmar.estado} />
        <div>
          <EtiquetaDoTreinamento situacao={ficha.situacao} />
        </div>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-4">
          {dados.map(([nome, valor]) => (
            <div key={nome}>
              <dt className="text-texto-suave">{nome}</dt>
              <dd className="wrap-anywhere">{valor}</dd>
            </div>
          ))}
        </dl>
        <section className="grid grid-cols-1 gap-3">
          <h2 className="text-subtitulo">Lista de presença</h2>
          {ficha.situacao === "aberto" && ficha.data > hoje && (
            <p className="text-texto-suave">
              A presença pode ser marcada a partir de{" "}
              {dataPorExtenso(ficha.data)}.
            </p>
          )}
          {lista.length === 0 ? (
            <p className="text-texto-suave">
              {ficha.pode.mudarParticipantes
                ? "Ninguém na lista ainda."
                : "Ninguém na lista que você possa ver."}
            </p>
          ) : (
            // Quem só participa vê só a própria linha: contar enganaria.
            lista.some((p) => !p.euMesmo) && (
              <p className="text-texto-suave">{resumo}</p>
            )
          )}
          {ficha.outros > 0 && (
            <p className="text-texto-suave">
              Mais {ficha.outros} {ficha.outros === 1 ? "pessoa" : "pessoas"}{" "}
              que você não vê.
            </p>
          )}
          {ficha.pode.marcar && lista.length > 0 && (
            <div ref={todas} className="grid grid-cols-1 gap-3">
              <div>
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
              </div>
            </div>
          )}
          <ul className="-mx-pagina border-t border-linha">
            {lista.map((p) => (
              <li key={p.membroId} className="border-b border-linha px-pagina">
                {ficha.pode.marcar ? (
                  <Caixa
                    rotulo={p.euMesmo ? `${p.nome} (você)` : p.nome}
                    ajuda={presencaDe(p)}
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
                ) : (
                  <div className="py-3 wrap-anywhere">
                    <p>{p.euMesmo ? `${p.nome} (você)` : p.nome}</p>
                    <p className="text-texto-suave">{presencaDe(p)}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <AvisoDeErro mensagem={presenca.recusa} resposta={presenca.estado} />
          {escolhidas.length > 0 && ficha.pode.marcar && (
            <div className="sticky bottom-0 -mx-pagina flex flex-wrap items-center gap-3 border-t border-linha bg-fundo px-pagina py-3">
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
            </div>
          )}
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
