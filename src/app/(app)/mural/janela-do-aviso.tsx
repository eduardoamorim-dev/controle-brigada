"use client";

// O aviso numa janela, por cima do mural.
//
// QUEM LÊ O AVISO É ESTA JANELA, depois de montada no navegador, pela ação
// `abrirAviso`. A página de /mural nunca lê o aviso a partir do endereço: a
// busca antecipada e a pré-renderização do Next passam pela página sem
// ninguém ver. E marcar como lido é um segundo passo, só com a aba do
// navegador à vista, uma vez por versão do aviso.
//
// O aviso mora só no estado desta janela: fechou, some.

import { Archive, Pencil } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  abrirAviso,
  arquivarAviso,
  marcarComoLido,
} from "@/modulos/mural/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { MaisAcoes } from "@/ui/mais-acoes";
import { useAcao } from "../treinamentos/comum";
import { FormularioDeAviso } from "./formulario";
import {
  EtiquetaDaSituacao,
  EtiquetaImportante,
  leram,
  periodo,
} from "./textos";

/** O que `abrirAviso` devolve quando a pessoa alcança o aviso. */
type AvisoAberto = NonNullable<Awaited<ReturnType<typeof abrirAviso>>>;

type Pedido =
  | { estado: "esperando" }
  /** `null`: não existe, ou a pessoa não o alcança. */
  | { estado: "chegou"; resposta: AvisoAberto | null }
  /** Erro de rede ou do servidor: dá para tentar de novo. */
  | { estado: "falhou" };

type Leitor = { nome: string; lidoEm: Date };

// O pedido que está a caminho. A janela pode ser montada duas vezes seguidas
// para o mesmo aviso (ao abrir pelo link, o `LimparAoSair` da página refaz a
// tela, e em desenvolvimento o React repete os efeitos): as duas usam o mesmo
// pedido. Não guarda aviso nenhum: some assim que a resposta chega.
let aCaminho: {
  chave: string;
  pedido: Promise<AvisoAberto | null>;
} | null = null;

function pedirAviso(id: string, tentativa: number) {
  const chave = `${id}/${tentativa}`;
  if (aCaminho?.chave === chave) return aCaminho.pedido;
  const pedido = abrirAviso(id).finally(() => {
    if (aCaminho?.pedido === pedido) aCaminho = null;
  });
  aCaminho = { chave, pedido };
  return pedido;
}

const NAO_ENCONTRADO =
  "Este aviso não existe mais ou você não tem acesso a ele.";

const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d));

function Leituras({
  titulo,
  quantos,
  pessoas,
}: {
  titulo: string;
  quantos: number;
  pessoas: Leitor[] | null;
}) {
  const semNome = pessoas ? quantos - pessoas.length : 0;
  return (
    <div className="grid grid-cols-1 gap-2">
      <h4 className="font-medium">
        {titulo}: {leram(quantos)}
      </h4>
      {pessoas && pessoas.length > 0 && (
        <ul className="border-t border-borda">
          {pessoas.map((p) => (
            <li
              key={`${p.nome}${String(p.lidoEm)}`}
              className="border-b border-borda py-2 wrap-anywhere"
            >
              {p.nome}
              <span className="text-apoio">, {quando(p.lidoEm)}</span>
            </li>
          ))}
        </ul>
      )}
      {semNome > 0 && (
        <p className="text-apoio">
          {pessoas && pessoas.length > 0 ? "E mais " : ""}
          {semNome} sem nome: você não vê quem são.
        </p>
      )}
    </div>
  );
}

function Esperando() {
  return (
    <div aria-busy="true" className="grid animate-pulse grid-cols-1 gap-3">
      <span className="sr-only">Carregando o aviso</span>
      <div className="h-5 w-40 rounded bg-borda" />
      <div className="h-32 rounded-cartao bg-recuado" />
      <div className="h-5 w-56 rounded bg-borda" />
    </div>
  );
}

export function JanelaDoAviso({
  id,
  titulo,
  editando,
  aoEditar,
  aoFechar,
  aoArquivar,
  devolverFocoA,
}: {
  /** O id do aviso: vem do endereço ou do clique na linha. */
  id: string;
  /** O título que a linha já mostra, para a janela enquanto espera. */
  titulo?: string;
  /** O passo Editar, que mora no endereço. */
  editando: boolean;
  aoEditar: (sim: boolean) => void;
  aoFechar: () => void;
  /** Depois de arquivar: a janela fecha e a lista é a de quem cuida. */
  aoArquivar: () => void;
  devolverFocoA?: HTMLElement | null;
}) {
  const [pedido, setPedido] = useState<Pedido>({ estado: "esperando" });
  const [tentativa, setTentativa] = useState(0);
  // O que já foi pedido: segura o segundo pedido quando a lista de trás é
  // relida e redesenha esta janela.
  const pedida = useRef<string | null>(null);
  useEffect(() => {
    const chave = `${id}/${tentativa}`;
    if (pedida.current === chave) return;
    pedida.current = chave;
    // Na primeira vez mostra o esqueleto; ao reler, o aviso fica à vista.
    if (tentativa === 0) setPedido({ estado: "esperando" });
    const vale = () => pedida.current === chave;
    pedirAviso(id, tentativa).then(
      (resposta) => vale() && setPedido({ estado: "chegou", resposta }),
      () => vale() && setPedido({ estado: "falhou" }),
    );
  }, [id, tentativa]);
  const reler = () => setTentativa((t) => t + 1);

  const aberto = pedido.estado === "chegou" ? pedido.resposta : null;
  const sumiu = pedido.estado === "chegou" && pedido.resposta === null;

  if (!aberto) {
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura={sumiu ? "confirmacao" : "detalhe"}
        titulo={sumiu ? "Aviso não encontrado" : (titulo ?? "Aviso")}
        texto={sumiu ? NAO_ENCONTRADO : undefined}
        devolverFocoA={devolverFocoA}
        rodape={
          sumiu ? (
            <Botao variante="secundario" onClick={aoFechar}>
              Fechar
            </Botao>
          ) : undefined
        }
      >
        {pedido.estado === "esperando" && <Esperando />}
        {pedido.estado === "falhou" && (
          <div className="grid grid-cols-1 justify-items-start gap-2">
            <AvisoDeErro mensagem="O aviso não carregou. Confira a conexão e tente de novo." />
            <Botao variante="secundario" onClick={reler}>
              Tentar de novo
            </Botao>
          </div>
        )}
      </Dialogo>
    );
  }
  return (
    <Aberto
      aberto={aberto}
      editando={editando}
      aoEditar={aoEditar}
      aoFechar={aoFechar}
      aoArquivar={aoArquivar}
      reler={reler}
      devolverFocoA={devolverFocoA}
    />
  );
}

function Aberto({
  aberto,
  editando,
  aoEditar,
  aoFechar,
  aoArquivar,
  reler,
  devolverFocoA,
}: {
  aberto: AvisoAberto;
  editando: boolean;
  aoEditar: (sim: boolean) => void;
  aoFechar: () => void;
  aoArquivar: () => void;
  reler: () => void;
  devolverFocoA?: HTMLElement | null;
}) {
  const { aviso, edicao } = aberto;
  // O que valia ao abrir: depois de marcar, a pessoa já leu.
  const [mudouDesdeALeitura] = useState(aviso.mudouDepoisDeLido);
  const [relido, setRelido] = useState(false);
  // A versão que esta janela marcou como lida.
  const [lida, setLida] = useState<number | null>(null);
  const versaoMandada = useRef(0);
  const ler = useAcao(marcarComoLido, () => {
    setLida(versaoMandada.current);
    // Quem cuida vê quantos leram, e acabou de entrar na conta: relê para o
    // número e o nome aparecerem. A versão é a mesma, então não marca de novo.
    if (aviso.leituras !== null) reler();
  });
  const faltaLer = aviso.pode.marcarComoLido && lida !== aviso.versao;

  // MARCAR COMO LIDO. Uma vez por versão mostrada. Recusado porque o aviso
  // mudou, a janela relê e a versão nova marca; a mesma versão não é tentada
  // de novo.
  const tentada = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por versão
  useEffect(() => {
    if (!aviso.pode.marcarComoLido || tentada.current === aviso.versao) return;
    let depois: ReturnType<typeof setTimeout> | undefined;
    const naFrente = () => document.visibilityState === "visible";
    const tentar = () => {
      clearTimeout(depois);
      // Aba do navegador em segundo plano: a pessoa ainda não viu o aviso.
      // Fica esperando ela chegar.
      if (!naFrente()) return;
      // Um instante depois: a janela que é montada e logo trocada
      // (LimparAoSair em desenvolvimento) cancela o envio, e sai um só.
      depois = setTimeout(() => {
        if (!naFrente()) return;
        document.removeEventListener("visibilitychange", tentar);
        tentada.current = aviso.versao;
        versaoMandada.current = aviso.versao;
        ler.mandar({ id: aviso.id, versao: aviso.versao }, aviso.id);
      }, 150);
    };
    tentar();
    document.addEventListener("visibilitychange", tentar);
    return () => {
      clearTimeout(depois);
      document.removeEventListener("visibilitychange", tentar);
    };
  }, [aviso.versao]);
  // A recusa ao marcar quase sempre é "o aviso mudou": relê uma vez.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda por resposta
  useEffect(() => {
    if (!ler.estado.erro) return;
    setRelido(true);
    reler();
  }, [ler.estado]);

  const [alerta, setAlerta] = useState<HTMLElement | null>();
  // O diálogo base não devolve o foco quando ainda há outra janela aberta, e
  // aqui sempre há: a do aviso. Quem fecha o alerta sem arquivar volta ao
  // "⋯" que o abriu, depois de o alerta sumir (160 ms).
  const fecharAlerta = () => {
    const volta = alerta;
    setAlerta(undefined);
    setTimeout(() => {
      if (volta?.isConnected) volta.focus();
    }, 250);
  };
  const arquivar = useAcao(arquivarAviso, () => {
    setAlerta(undefined);
    aoArquivar();
  });

  const idDaEdicao = useId();
  const [salvando, setSalvando] = useState(false);
  const cuido = aviso.leituras !== null;
  // Recusou e a releitura resolveu: o recado explica por que o texto mudou.
  const resolveu = relido && !ler.enviando && !faltaLer;

  // O PASSO EDITAR: o corpo da janela vira o formulário.
  if (editando && aviso.pode.editar && edicao) {
    return (
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura="detalhe"
        titulo="Editar aviso"
        perguntaAoFechar="edicao"
        devolverFocoA={devolverFocoA}
        // Os botões ficam no rodapé da janela, fora do que rola: continuam à
        // vista no celular. O de enviar acha o formulário pelo id.
        rodape={
          <>
            <BotaoQueFecha
              variante="secundario"
              disabled={salvando}
              data-fechar
              onClick={() => aoEditar(false)}
            >
              Cancelar
            </BotaoQueFecha>
            <Botao type="submit" form={idDaEdicao} carregando={salvando}>
              Salvar
            </Botao>
          </>
        }
      >
        <FormularioDeAviso
          id={idDaEdicao}
          aoEnviando={setSalvando}
          opcoes={edicao.opcoes}
          hoje={edicao.hoje}
          editado={{
            id: aviso.id,
            versao: aviso.versao,
            titulo: aviso.titulo,
            texto: aviso.texto,
            prioridade: aviso.prioridade,
            valeDe: aviso.valeDe,
            valeAte: aviso.valeAte,
            // O lugar em id só vem para quem edita.
            unidadeId: aviso.unidadeId ?? null,
            edificacaoId: aviso.edificacaoId ?? null,
            lugar: aviso.lugar,
          }}
          aoDarCerto={() => {
            // O texto salvo vem do servidor, não do formulário.
            reler();
            aoEditar(false);
          }}
        />
      </Dialogo>
    );
  }

  return (
    <>
      <Dialogo
        aberto
        aoFechar={aoFechar}
        largura="detalhe"
        titulo={aviso.titulo}
        apoio={
          aviso.pode.arquivar ? (
            <MaisAcoes
              rotulo="Mais ações do aviso"
              acoes={[
                {
                  rotulo: "Arquivar",
                  icone: Archive,
                  perigo: true,
                  fazer: (foco) => setAlerta(foco),
                },
              ]}
            />
          ) : undefined
        }
        devolverFocoA={devolverFocoA}
        rodape={
          aviso.pode.editar ? (
            <Botao onClick={() => aoEditar(true)}>
              <Pencil className="size-5 shrink-0" aria-hidden="true" />
              Editar
            </Botao>
          ) : undefined
        }
      >
        <div data-aviso={aviso.id} className="flex flex-col gap-4">
          {!resolveu && (
            <AvisoDeErro mensagem={ler.recusa} resposta={ler.estado} />
          )}
          {resolveu && (
            <output className="text-atencao">
              O aviso mudou enquanto você abria. Abaixo está o texto atual.
            </output>
          )}
          {mudouDesdeALeitura && (
            <p className="text-atencao">Este aviso mudou desde que você leu.</p>
          )}
          {(aviso.prioridade === "importante" || cuido) && (
            <div className="flex flex-wrap items-center gap-2">
              {aviso.prioridade === "importante" && <EtiquetaImportante />}
              {cuido && <EtiquetaDaSituacao situacao={aviso.situacao} />}
            </div>
          )}
          {/* Texto comum do React: o que se escreve nunca vira HTML nem
              link. */}
          <p className="whitespace-pre-line wrap-anywhere">{aviso.texto}</p>
          <p className="text-apoio wrap-anywhere">
            {aviso.lugar ?? "Empresa inteira"} · {periodo(aviso)}
            {aviso.publicadoPor && ` · Publicado por ${aviso.publicadoPor}`}
          </p>
          {cuido && (
            <section
              aria-labelledby="aviso-leituras"
              className="grid grid-cols-1 gap-4 border-t border-borda pt-4"
            >
              <h3 id="aviso-leituras" className="font-semibold">
                Quem leu
              </h3>
              <Leituras
                titulo="Como está escrito"
                quantos={aviso.leituras ?? 0}
                pessoas={aviso.quemLeu}
              />
              {(aviso.leiturasAntesDaEdicao ?? 0) > 0 && (
                <Leituras
                  titulo="Só antes da edição"
                  quantos={aviso.leiturasAntesDaEdicao ?? 0}
                  pessoas={aviso.quemLeuAntesDaEdicao}
                />
              )}
            </section>
          )}
        </div>
      </Dialogo>
      <Dialogo
        travaNoEnvio
        alerta
        aberto={alerta !== undefined}
        aoFechar={fecharAlerta}
        devolverFocoA={alerta}
        titulo="Arquivar este aviso?"
        texto="Ele sai do mural de todos. Não tem volta."
      >
        <AvisoDeErro mensagem={arquivar.recusa} resposta={arquivar.estado} />
        <BotoesDoDialogo>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={arquivar.enviando}
            onClick={() => arquivar.mandar({ id: aviso.id }, aviso.id)}
          >
            Arquivar
          </Botao>
          <BotaoQueFecha
            variante="secundario"
            tamanho="grande"
            disabled={arquivar.enviando}
            onClick={fecharAlerta}
          >
            Voltar
          </BotaoQueFecha>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
