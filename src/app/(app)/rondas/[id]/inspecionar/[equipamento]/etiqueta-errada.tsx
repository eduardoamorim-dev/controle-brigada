"use client";

// "Não é este equipamento" (qr-code.md, seção 6).

import { useRouter } from "next/navigation";
import { useState } from "react";
import { avisarEtiquetaErrada } from "@/modulos/rondas/acoes";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EscolherFoto, ListaDeFotos } from "@/ui/foto";
import { Travavel } from "@/ui/travavel";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../../../(acesso)/sem-rede";
import { useFotos } from "../../../use-fotos";

const GRUPO = "etiqueta-errada";

type Props = {
  foco: HTMLElement;
  aoFechar: () => void;
  equipamentoId: string;
  codigo: string;
  podeAbrirNc: boolean;
  /** A ronda, onde se procura o equipamento certo. */
  lista: string;
  aoComecar: () => void;
  aoLerOutro: (foco: HTMLElement) => void;
};

type Passo = "opcoes" | "foto" | "mudou" | "avisado" | "avise";

const TITULOS: Record<Passo, string> = {
  opcoes: "O que está errado?",
  foto: "Etiqueta em outro equipamento",
  mudou: "O lugar mudou",
  avisado: "Aviso registrado",
  avise: "Avise o chefe de brigada",
};

export function EtiquetaErrada(p: Props) {
  const router = useRouter();
  const [passo, setPasso] = useState<Passo>("opcoes");
  const [observacao, setObservacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();
  const fotos = useFotos(p.equipamentoId);
  const subindo = fotos.fotos.some((f) => f.situacao === "enviando");
  const enviadas = fotos.fotos.flatMap((f) => (f.id ? [f.id] : []));
  const perdida = fotos.fotos.find((f) => f.situacao === "falhou");

  const recusar = (texto: string) =>
    setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));

  const enviar = umPorVez(async () => {
    if (enviadas.length === 0) {
      recusar("Tire uma foto do equipamento com a etiqueta.");
      return;
    }
    setEnviando(true);
    setFalha(undefined);
    const r = await semCair(() =>
      avisarEtiquetaErrada({
        equipamentoId: p.equipamentoId,
        fotoIds: enviadas,
        observacao,
      }),
    );
    setEnviando(false);
    if ("feito" in r && r.feito) setPasso("avisado");
    else recusar(r.erro ?? Object.values(r.campos ?? {})[0] ?? "");
  });

  const verLista = (
    <Botao tamanho="grande" onClick={() => router.push(p.lista)}>
      Ver a lista
    </Botao>
  );
  const voltar = (
    <BotaoQueFecha
      variante="secundario"
      tamanho="grande"
      onClick={() => setPasso("opcoes")}
    >
      Voltar
    </BotaoQueFecha>
  );
  // Os botões do passo com formulário ficam no rodapé, fora do que rola.
  const botoesDaFoto = (
    <>
      {/* Voltar um passo no meio do envio tiraria o botão que espera, e a
          janela deixaria de estar travada. Passado o tempo, o botão reacende e
          o toque nele SAI da janela: o nome muda junto. Durante o envio o
          texto segue o próprio botão (apagado: "Voltar"; aceso: "Fechar"). */}
      <BotaoQueFecha
        variante="secundario"
        disabled={enviando}
        onClick={() => setPasso("opcoes")}
      >
        {enviando ? (
          <>
            <span className="hidden [button:disabled>&]:inline">Voltar</span>
            <span className="[button:disabled>&]:hidden">Fechar</span>
          </>
        ) : (
          "Voltar"
        )}
      </BotaoQueFecha>
      <Botao
        carregando={enviando}
        disabled={subindo}
        onClick={perdida ? () => fotos.tentar(perdida.chave) : enviar}
      >
        {perdida
          ? "Enviar a foto de novo"
          : subindo
            ? "Enviando a foto…"
            : "Enviar o aviso"}
      </Botao>
    </>
  );

  return (
    <Dialogo
      // O aviso grava: com ele a caminho, a janela não fecha.
      travaNoEnvio
      aberto
      aoFechar={p.aoFechar}
      devolverFocoA={p.foco}
      titulo={TITULOS[passo]}
      rodape={passo === "foto" ? botoesDaFoto : undefined}
    >
      {passo === "opcoes" && (
        <BotoesDoDialogo>
          <Botao
            variante="secundario"
            tamanho="grande"
            className="whitespace-normal!"
            onClick={() => setPasso(p.podeAbrirNc ? "foto" : "avise")}
          >
            A etiqueta está em outro equipamento
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            className="whitespace-normal!"
            onClick={() => setPasso("mudou")}
          >
            O lugar mudou, mas é este
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => p.aoLerOutro(p.foco)}
          >
            Li a etiqueta errada
          </Botao>
        </BotoesDoDialogo>
      )}

      {passo === "foto" && (
        <>
          <p className="text-leitura">
            Fotografe o equipamento com a etiqueta {p.codigo}.
          </p>
          {/* Com o aviso a caminho, a foto e o texto já foram: nada muda. */}
          <Travavel travado={enviando} className="grid grid-cols-1 gap-4">
            <ListaDeFotos
              fotos={fotos.fotos}
              descricao={`Foto do equipamento com a etiqueta ${p.codigo}`}
              aoRemover={fotos.remover}
              aoTentar={fotos.tentar}
            />
            {fotos.fotos.length === 0 && (
              <div className="grid grid-cols-1 gap-3">
                <EscolherFoto
                  rotulo="Tirar foto"
                  variante="secundario"
                  ocupado={fotos.preparando === GRUPO}
                  aoEscolher={(a, g) => fotos.adicionar(GRUPO, a, g)}
                />
                <EscolherFoto
                  rotulo="Escolher uma foto"
                  daGaleria
                  aoEscolher={(a, g) => fotos.adicionar(GRUPO, a, g)}
                />
              </div>
            )}
            <AreaDeTexto
              rotulo="Observação (opcional)"
              rows={3}
              maxLength={500}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
            />
          </Travavel>
          <AvisoDeErro
            mensagem={fotos.recusa?.mensagem ?? falha?.texto}
            resposta={falha?.vez}
          />
        </>
      )}

      {passo === "mudou" && (
        <>
          <p className="text-leitura">
            Comece a inspeção. Quem cuida do cadastro precisa corrigir o lugar.
          </p>
          <BotoesDoDialogo>
            <Botao tamanho="grande" onClick={p.aoComecar}>
              Começar
            </Botao>
            {voltar}
          </BotoesDoDialogo>
        </>
      )}

      {passo === "avisado" && (
        <>
          <output className="block text-leitura">
            O aviso está em Não-conformidades, para o chefe de brigada. Agora
            procure o equipamento certo na lista.
          </output>
          <BotoesDoDialogo>
            {verLista}
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={() => p.aoLerOutro(p.foco)}
            >
              Ler outro
            </Botao>
          </BotoesDoDialogo>
        </>
      )}

      {passo === "avise" && (
        <>
          <p className="text-leitura">
            Avise o chefe de brigada: a etiqueta {p.codigo} está em outro
            equipamento.
          </p>
          <BotoesDoDialogo>
            {verLista}
            {voltar}
          </BotoesDoDialogo>
        </>
      )}
    </Dialogo>
  );
}
