"use client";

import { type ReactNode, useState } from "react";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoQueFecha, Dialogo } from "@/ui/dialogo";
import { EscolherFoto, ListaDeFotos } from "@/ui/foto";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../(acesso)/sem-rede";
import { useFotos } from "../rondas/use-fotos";

export type Recusa = { campos?: Record<string, string>; erro?: string };

/**
 * A janela de uma ação na não-conformidade: os campos vêm de quem chama; o
 * envio, a recusa e as fotos ficam aqui.
 */
export function Janela({
  titulo,
  texto,
  botao,
  equipamentoId,
  fotos: comFotos,
  descricaoDaFoto = "Foto",
  enviar,
  aoDarCerto,
  aoFechar,
  devolverFocoA,
  children,
}: {
  titulo: string;
  texto?: string;
  botao: string;
  equipamentoId: string;
  fotos?: boolean;
  descricaoDaFoto?: string;
  enviar: (fotoIds: string[]) => Promise<Recusa>;
  aoDarCerto: () => void;
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  children: (campos: Record<string, string>) => ReactNode;
}) {
  const [recusa, setRecusa] = useState<Recusa & { vez: number }>({ vez: 0 });
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const fotos = useFotos(equipamentoId);
  const subindo = fotos.fotos.some((f) => f.situacao === "enviando");
  // Sem o campo de foto ("aberta por engano"), a que falhou não importa.
  const perdidas = comFotos
    ? fotos.fotos.filter((f) => f.situacao === "falhou")
    : [];

  const mandar = umPorVez(async () => {
    setEnviando(true);
    const r = await semCair(() =>
      enviar(fotos.fotos.flatMap((f) => (f.id ? [f.id] : []))),
    );
    setEnviando(false);
    if (r.erro || r.campos) {
      setRecusa((a) => ({ erro: r.erro, campos: r.campos, vez: a.vez + 1 }));
    } else aoDarCerto();
  });
  const campos = recusa.campos ?? {};

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      titulo={titulo}
      perguntaAoFechar="edicao"
      // Foto não é campo: com alguma na janela há o que perder. Sem foto,
      // valem os campos.
      mudou={fotos.fotos.length > 0 || Boolean(fotos.preparando) || undefined}
      texto={texto}
      devolverFocoA={devolverFocoA}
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
          {perdidas.length > 0 ? (
            // Seguir sem ela seria perder a foto sem a pessoa saber.
            <Botao
              onClick={() => {
                for (const f of perdidas) fotos.tentar(f.chave);
              }}
            >
              Enviar a foto de novo
            </Botao>
          ) : (
            <Botao carregando={enviando} disabled={subindo} onClick={mandar}>
              {subindo ? "Enviando a foto…" : botao}
            </Botao>
          )}
        </>
      }
    >
      {children(campos)}
      {comFotos && (
        <div className="grid grid-cols-1 gap-3">
          <ListaDeFotos
            fotos={fotos.fotos}
            descricao={descricaoDaFoto}
            aoRemover={fotos.remover}
            aoTentar={fotos.tentar}
          />
          {fotos.fotos.length < 3 && (
            <>
              <EscolherFoto
                rotulo="Tirar foto"
                variante="secundario"
                ocupado={Boolean(fotos.preparando)}
                aoEscolher={(a, g) => fotos.adicionar("foto", a, g)}
              />
              <EscolherFoto
                rotulo="Escolher uma foto"
                daGaleria
                aoEscolher={(a, g) => fotos.adicionar("foto", a, g)}
              />
            </>
          )}
          <AvisoDeErro
            mensagem={fotos.recusa?.mensagem ?? campos.fotos}
            resposta={recusa.vez}
          />
        </div>
      )}
      <AvisoDeErro
        mensagem={
          recusa.erro ??
          // Os que aparecem junto do próprio campo não se repetem aqui.
          Object.entries(campos).find(
            ([c]) => !["fotos", "titulo", "prazo"].includes(c),
          )?.[1]
        }
        resposta={recusa.vez}
      />
      <AvisoDeErro
        mensagem={
          perdidas.length > 0
            ? "A foto não foi enviada. Envie de novo ou remova."
            : undefined
        }
      />
    </Dialogo>
  );
}
