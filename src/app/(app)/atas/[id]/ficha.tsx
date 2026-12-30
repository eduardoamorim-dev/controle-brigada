"use client";

import {
  Ban,
  Check,
  FilePen,
  FileSignature,
  Pencil,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  assinarAta,
  cancelarAta,
  concluirDeliberacao,
  excluirAta,
  mudarParticipantes,
  publicarAta,
  retificarAta,
} from "@/modulos/atas/acoes";
import type { fichaDaAta } from "@/modulos/atas/consulta";
import { enderecoDaAta } from "@/modulos/atas/endereco";
import { TEXTO_MAXIMO, TITULO_MAXIMO } from "@/modulos/atas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Bloco } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import {
  type AcaoDoCabecalho,
  CabecalhoDaPagina,
} from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EscolherPessoas, type PessoaDaLista } from "@/ui/escolher-pessoas";
import { useFocoSalvo } from "@/ui/foco-salvo";
import { dataPorExtenso } from "../../equipamentos/textos";
import { useAcao } from "../../treinamentos/comum";
import { diaEHora, EtiquetaDaAta, quantas } from "../textos";

type DaFicha = NonNullable<Awaited<ReturnType<typeof fichaDaAta>>>;
type Participante = DaFicha["participantes"][number];
type Deliberacao = DaFicha["deliberacoes"][number];
type Janela = {
  qual:
    | "assinar"
    | "publicar"
    | "retificar"
    | "participantes"
    | "cancelar"
    | "excluir";
  foco: HTMLElement | null;
};
/** Um texto que a retificação substituiu, aberto por "?versao=". */
type Anterior = {
  versao: number;
  titulo: string;
  texto: string;
  em: Date | string;
};

/** Janela de confirmação de uma ação que não leva campos. */
function Confirmacao<P>({
  titulo,
  texto,
  botao,
  perigo,
  acao,
  pedido,
  id,
  foco,
  aoFechar,
  aoDarCerto,
  aoRecusar,
}: {
  titulo: string;
  texto: string;
  botao: string;
  perigo?: boolean;
  acao: Parameters<typeof useAcao<P, unknown>>[0];
  pedido: P;
  id: string;
  foco: HTMLElement | null;
  aoFechar: () => void;
  aoDarCerto?: () => void;
  /** A recusa sai da janela: quem chama fecha e mostra na página. */
  aoRecusar?: (recusa: string) => void;
}) {
  const { estado, recusa, enviando, mandar } = useAcao(acao, () => {
    aoFechar();
    aoDarCerto?.();
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada resposta
  useEffect(() => {
    if (recusa) aoRecusar?.(recusa);
  }, [estado]);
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
          onClick={() => mandar(pedido, id)}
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

function JanelaDeRetificacao({
  ficha,
  foco,
  aoFechar,
}: {
  ficha: DaFicha;
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [titulo, setTitulo] = useState(ficha.titulo);
  const [texto, setTexto] = useState(ficha.texto);
  const { estado, enviando, mandar } = useAcao(retificarAta, aoFechar);
  const erros = estado.campos ?? {};
  // Recusa de um campo que a janela não mostra vai para o aviso do alto.
  const solta =
    estado.erro ??
    Object.entries(erros).find(([c]) => c !== "titulo" && c !== "texto")?.[1];
  const idDoFormulario = useId();
  // Durante o envio os campos ficam travados e o foco cai na janela. A recusa
  // o leva ao campo que ela aponta; sem campo apontado, ao botão de enviar,
  // que fica no rodapé, fora do formulário. O quadro de espera é para os
  // campos já estarem destravados.
  const formulario = useRef<HTMLFormElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada resposta
  useEffect(() => {
    if (!estado.erro && !estado.campos) return;
    const quadro = requestAnimationFrame(() => {
      const f = formulario.current;
      (
        f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
        document.querySelector<HTMLElement>(
          `button[type=submit][form="${idDoFormulario}"]`,
        )
      )?.focus();
    });
    return () => cancelAnimationFrame(quadro);
  }, [estado]);
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      // Janela larga: o texto de uma ata é longo.
      largura="detalhe"
      titulo="Retificar a ata"
      perguntaAoFechar="edicao"
      texto="O texto assinado não é reescrito: nasce uma versão nova, as assinaturas de agora ficam marcadas como da versão anterior e todos assinam de novo."
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      // O de enviar acha o formulário pelo id.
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
          <Botao type="submit" form={idDoFormulario} carregando={enviando}>
            Publicar retificação
          </Botao>
        </>
      }
    >
      <form
        ref={formulario}
        id={idDoFormulario}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          mandar(
            { id: ficha.id, versao: ficha.versao, titulo, texto },
            ficha.id,
          );
        }}
      >
        <AvisoDeErro mensagem={solta} resposta={estado} />
        <fieldset disabled={enviando} className="grid min-w-0 gap-4">
          <Campo
            rotulo="Título"
            name="titulo"
            maxLength={TITULO_MAXIMO}
            value={titulo}
            erro={erros.titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
          <AreaDeTexto
            rotulo="Pauta e texto da ata"
            name="texto"
            rows={10}
            maxLength={TEXTO_MAXIMO}
            value={texto}
            erro={erros.texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </fieldset>
      </form>
    </Dialogo>
  );
}

function JanelaDeParticipantes({
  ficha,
  pessoas,
  foco,
  aoFechar,
}: {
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
  // Quem já está e não se oferece mais (suspenso) continua na lista.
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
      texto="Quem já assinou não sai da ata."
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

function assinaturaDe(p: Participante, cancelada: boolean) {
  if (p.assinou === "atual") {
    return p.assinouEm ? `Assinou em ${diaEHora(p.assinouEm)}` : "Assinou";
  }
  if (p.assinou === "anterior") return "Assinou a versão anterior";
  // Em ata cancelada ninguém mais assina: não "falta" nada.
  return cancelada ? "Não assinou" : "Falta assinar";
}

function LinhaDaDeliberacao({ d, n }: { d: Deliberacao; n: number }) {
  // A trava é o id da deliberação: dois cliques gravam uma vez.
  const { estado, recusa, enviando, mandar } = useAcao(concluirDeliberacao);
  const concluida = d.situacao === "concluida";
  return (
    <li className="grid grid-cols-1 gap-2 border-b border-borda px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
          <p className="whitespace-pre-wrap">
            {n}. {d.texto}
          </p>
          <p className="text-apoio">
            {[
              // Sem nome: alguém que a pessoa não vê em Pessoas, ou cuja conta
              // foi apagada.
              `Responsável: ${d.responsavel ?? (d.responsavelOculto ? "pessoa que você não vê" : "sem responsável")}`,
              `prazo ${dataPorExtenso(d.prazo)}`,
              concluida ? "Concluída" : "Aberta",
            ].join(" · ")}
          </p>
        </div>
        {d.possoConcluir && (
          <Botao
            variante="secundario"
            carregando={enviando}
            aria-label={`${concluida ? "Reabrir" : "Concluir"} a deliberação ${n}`}
            onClick={() => mandar({ id: d.id, concluida: !concluida }, d.id)}
          >
            {!concluida && <Check className="size-5" aria-hidden="true" />}
            {concluida ? "Reabrir" : "Concluir"}
          </Botao>
        )}
      </div>
      <AvisoDeErro mensagem={recusa} resposta={estado} />
    </li>
  );
}

export function Ficha({
  ficha,
  pessoas,
  anterior,
}: {
  ficha: DaFicha;
  pessoas: PessoaDaLista[];
  anterior: Anterior | null;
}) {
  const router = useRouter();
  // Assinar, publicar ou cancelar tira o botão que tinha o foco.
  useFocoSalvo(ficha);
  const [janela, setJanela] = useState<Janela>();
  const fechar = () => setJanela(undefined);
  // A assinatura recusada (o texto mudou no meio) aparece na página, com o
  // texto relido: na janela, a pessoa assinaria de novo sem ler.
  const [naoAssinou, setNaoAssinou] = useState<string>();
  const abrir = (qual: Janela["qual"]) => (foco: HTMLElement | null) =>
    setJanela({ qual, foco });
  const aqui = `/atas/${ficha.id}`;

  // Uma ação principal só. Quem participa assina; em rascunho, quem cuida
  // publica. Lendo uma versão antiga não se assina: assina-se o texto atual.
  const primario: AcaoDoCabecalho | undefined = anterior
    ? undefined
    : ficha.pode.assinar
      ? {
          rotulo: "Assinar ata",
          icone: <FileSignature aria-hidden="true" />,
          fazer: (foco) => {
            setNaoAssinou(undefined);
            abrir("assinar")(foco);
          },
        }
      : ficha.pode.publicar
        ? {
            rotulo: "Publicar ata",
            icone: <Send aria-hidden="true" />,
            fazer: abrir("publicar"),
          }
        : undefined;
  const editar: AcaoDoCabecalho | undefined = ficha.pode.editar
    ? {
        rotulo: "Editar",
        icone: <Pencil aria-hidden="true" />,
        fazer: () => router.push(`${aqui}/editar`),
      }
    : undefined;
  const mais: AcaoDoCabecalho[] = [];
  if (ficha.pode.retificar) {
    mais.push({
      rotulo: "Retificar",
      icone: <FilePen aria-hidden="true" />,
      fazer: abrir("retificar"),
    });
  }
  if (ficha.pode.mudarParticipantes) {
    mais.push({
      rotulo: "Mudar participantes",
      icone: <Users aria-hidden="true" />,
      fazer: abrir("participantes"),
    });
  }
  if (ficha.pode.cancelar) {
    mais.push({
      rotulo: "Cancelar ata",
      icone: <Ban aria-hidden="true" />,
      perigo: true,
      fazer: abrir("cancelar"),
    });
  }
  if (ficha.pode.excluir) {
    mais.push({
      rotulo: "Excluir rascunho",
      icone: <Trash2 aria-hidden="true" />,
      perigo: true,
      fazer: abrir("excluir"),
    });
  }

  const lista = ficha.participantes;
  const totalDeParticipantes = lista.length + ficha.outros;
  const antigas = ficha.versoes.filter((v) => v.versao < ficha.versaoDoTexto);
  const dados = [
    ["Número", ficha.numero === null ? "Sai na publicação" : `${ficha.numero}`],
    ["Data da reunião", dataPorExtenso(ficha.data)],
    ["Onde", ficha.lugar ?? "Empresa inteira"],
    // Rascunho ainda não tem versão: ela nasce na publicação.
    ...(ficha.situacao === "rascunho"
      ? []
      : [
          [
            "Versão do texto",
            ficha.versaoDoTexto > 1
              ? `${ficha.versaoDoTexto} (retificada)`
              : `${ficha.versaoDoTexto}`,
          ],
        ]),
  ];

  return (
    <>
      <CabecalhoDaPagina
        titulo={ficha.titulo}
        caminho={[{ href: "/atas", rotulo: "Atas" }]}
        primario={primario}
        secundario={editar}
        mais={mais}
      />
      <div
        data-ata
        className="@container/ata mt-4 grid grid-cols-1 gap-4 text-leitura"
      >
        <AvisoDeErro mensagem={naoAssinou} />
        <div className="flex flex-wrap items-center gap-3">
          <EtiquetaDaAta situacao={ficha.situacao} />
          {ficha.situacao === "rascunho" && (
            <p className="text-apoio">
              Só quem cuida das atas vê o rascunho. Ninguém assina antes de
              publicar.
              {/* Sem isto o botão de publicar some sem explicação. */}
              {ficha.pode.editar &&
                !ficha.pode.publicar &&
                " Para publicar, a data da reunião precisa ter chegado e a ata precisa de ao menos um participante."}
            </p>
          )}
          {ficha.situacao === "cancelada" && (
            <p className="text-apoio">
              Esta ata foi cancelada. O texto e as assinaturas continuam
              guardados.
            </p>
          )}
        </div>
        {ficha.situacao !== "rascunho" && ficha.minhaAssinatura === "atual" && (
          <p>
            Você assinou esta ata
            {ficha.assineiEm ? ` em ${diaEHora(ficha.assineiEm)}` : ""}.
          </p>
        )}
        {ficha.minhaAssinatura === "anterior" && (
          <p className="font-medium">
            Você assinou a versão anterior. O texto foi retificado
            {ficha.pode.assinar ? ": leia de novo e assine." : "."}
          </p>
        )}
        {/* Duas colunas quando a página tem 1024 de largura (a do conteúdo, e
            não a da tela: o menu toma um pedaço): o texto à esquerda e uma lateral de
            largura fixa. A segunda linha da grade fica com a altura que
            sobra, para os dois blocos da direita não se afastarem. No celular
            é uma coluna, na ordem de sempre: os dados, o texto, as
            deliberações e as pessoas. */}
        <div className="grid grid-cols-1 items-start gap-4 @5xl/ata:grid-cols-[minmax(0,1fr)_340px] @5xl/ata:grid-rows-[auto_1fr]">
          <Bloco
            titulo="Dados"
            className="@5xl/ata:col-start-2 @5xl/ata:row-start-1"
          >
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3 p-4">
              {dados.map(([nome, valor]) => (
                <div key={nome}>
                  <dt className="text-base text-apoio">{nome}</dt>
                  <dd className="wrap-anywhere">{valor}</dd>
                </div>
              ))}
            </dl>
          </Bloco>
          <div className="grid min-w-0 grid-cols-1 gap-4 @5xl/ata:col-start-1 @5xl/ata:row-span-2 @5xl/ata:row-start-1">
            <Bloco
              titulo={
                anterior ? `Texto da versão ${anterior.versao}` : "Texto da ata"
              }
            >
              <div className="grid grid-cols-1 gap-3 p-4">
                {anterior && (
                  <p className="font-medium">
                    Esta versão, de {diaEHora(anterior.em)}, foi substituída por
                    uma retificação.{" "}
                    <Link
                      href={enderecoDaAta(ficha.id)}
                      className="link-sublinhado"
                    >
                      Ler a versão atual
                    </Link>
                  </p>
                )}
                {anterior && <p className="font-medium">{anterior.titulo}</p>}
                {/* Texto de usuário: texto comum, com as quebras de linha dele. */}
                <p className="whitespace-pre-wrap wrap-anywhere">
                  {anterior ? anterior.texto : ficha.texto}
                </p>
                {antigas.length > 0 && (
                  <div>
                    <h3 className="font-medium">Versões anteriores</h3>
                    <ul>
                      {antigas.map((v) => (
                        <li key={v.versao}>
                          <Link
                            href={enderecoDaAta(ficha.id, v.versao)}
                            // O alvo com a altura de um comando: dá para
                            // acertar com o dedo.
                            className="link-sublinhado inline-flex min-h-comando items-center"
                            aria-current={
                              anterior?.versao === v.versao ? "page" : undefined
                            }
                          >
                            Versão {v.versao}, de {diaEHora(v.em)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Bloco>
            <Bloco titulo="Deliberações">
              {ficha.deliberacoes.length === 0 ? (
                <p className="p-4 text-apoio">Nenhuma deliberação nesta ata.</p>
              ) : (
                <ol>
                  {ficha.deliberacoes.map((d, i) => (
                    <LinhaDaDeliberacao key={d.id} d={d} n={i + 1} />
                  ))}
                </ol>
              )}
            </Bloco>
          </div>
          <Bloco
            titulo={
              ficha.situacao === "rascunho" ? "Participantes" : "Assinaturas"
            }
            className="@5xl/ata:col-start-2 @5xl/ata:row-start-2"
          >
            {(ficha.situacao !== "rascunho" && ficha.assinaturas !== null) ||
            lista.length === 0 ||
            ficha.outros > 0 ? (
              <div className="grid grid-cols-1 gap-1 px-4 py-3 text-apoio">
                {ficha.situacao !== "rascunho" &&
                  ficha.assinaturas !== null && (
                    <p>
                      {/* Duas contas separadas, e não "N de M": a primeira
                          inclui quem assinou e já saiu da empresa, que não é
                          participante e cujo nome nem sempre vem para quem
                          cuida. */}
                      Assinaram a versão atual: {ficha.assinaturas}.
                      Participantes hoje: {totalDeParticipantes}.
                    </p>
                  )}
                {lista.length === 0 && (
                  <p>
                    {ficha.pode.editar || ficha.pode.mudarParticipantes
                      ? "Ninguém na lista ainda."
                      : "Ninguém na lista que você possa ver."}
                  </p>
                )}
                {ficha.outros > 0 && (
                  <p>Mais {quantas(ficha.outros, "pessoa")} que você não vê.</p>
                )}
              </div>
            ) : null}
            {(lista.length > 0 || ficha.assinaturasSemConta.length > 0) && (
              <ul className="border-t border-borda first:border-t-0">
                {lista.map((p) => (
                  <li
                    key={p.membroId}
                    className="border-b border-borda px-4 py-2 wrap-anywhere last:border-b-0"
                  >
                    <p>{p.euMesmo ? `${p.nome} (você)` : p.nome}</p>
                    {/* A assinatura dos outros só aparece para quem cuida. */}
                    {ficha.situacao !== "rascunho" &&
                      (p.euMesmo || ficha.pode.verAssinaturas) && (
                        <p className="text-base text-apoio">
                          {assinaturaDe(p, ficha.situacao === "cancelada")}
                        </p>
                      )}
                  </li>
                ))}
                {/* Quem assinou e teve a conta apagada: o nome é o da época. Só
                    chega para quem cuida. */}
                {ficha.assinaturasSemConta.map((s) => (
                  <li
                    key={`${s.nome}-${new Date(s.assinouEm).getTime()}`}
                    className="border-b border-borda px-4 py-2 wrap-anywhere last:border-b-0"
                  >
                    <p>{s.nome} (sem conta na empresa)</p>
                    <p className="text-base text-apoio">
                      {s.assinou === "atual"
                        ? `Assinou em ${diaEHora(s.assinouEm)}`
                        : "Assinou a versão anterior"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>
        </div>
      </div>
      {/* No celular o principal (assinar, publicar) mora na barra do pé. */}
      {janela?.qual === "assinar" && (
        <Confirmacao
          titulo="Assinar a ata?"
          texto="Você declara que leu o texto desta ata e concorda com o registro. A assinatura fica no seu nome, com data e hora, e não dá para desfazer."
          botao="Assinar ata"
          acao={assinarAta}
          // A versão que estava na tela: se retificaram no meio, o servidor
          // recusa e pede para reler.
          pedido={{ id: ficha.id, versaoDoTexto: ficha.versaoDoTexto }}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={fechar}
          aoDarCerto={() => setNaoAssinou(undefined)}
          aoRecusar={(recusa) => {
            setNaoAssinou(recusa);
            fechar();
            router.refresh();
          }}
        />
      )}
      {janela?.qual === "publicar" && (
        <Confirmacao
          titulo="Publicar a ata?"
          texto={`Ela ganha o número e quem participa (${quantas(totalDeParticipantes, "pessoa")}) passa a poder assinar. O texto e as deliberações travam: depois disso, só com retificação.`}
          botao="Publicar ata"
          acao={publicarAta}
          pedido={{ id: ficha.id, versao: ficha.versao }}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={fechar}
        />
      )}
      {janela?.qual === "cancelar" && (
        <Confirmacao
          titulo="Cancelar a ata?"
          texto="Ela continua guardada como cancelada, com o texto e as assinaturas, e ninguém mais assina. Não dá para desfazer."
          botao="Cancelar ata"
          perigo
          acao={cancelarAta}
          pedido={{ id: ficha.id }}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={fechar}
        />
      )}
      {janela?.qual === "excluir" && (
        <Confirmacao
          titulo="Excluir o rascunho?"
          texto="O rascunho some de vez, com os participantes e as deliberações. Não dá para desfazer."
          botao="Excluir rascunho"
          perigo
          acao={excluirAta}
          pedido={{ id: ficha.id }}
          id={ficha.id}
          foco={janela.foco}
          aoFechar={fechar}
          aoDarCerto={() => router.replace("/atas")}
        />
      )}
      {janela?.qual === "retificar" && (
        <JanelaDeRetificacao
          ficha={ficha}
          foco={janela.foco}
          aoFechar={fechar}
        />
      )}
      {janela?.qual === "participantes" && (
        <JanelaDeParticipantes
          ficha={ficha}
          pessoas={pessoas}
          foco={janela.foco}
          aoFechar={fechar}
        />
      )}
    </>
  );
}
