"use client";

import { Building2, Link2Off, type LucideIcon, MailX } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type EstadoDoFormulario,
  verConvite,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { TelaDeEstado } from "@/ui/tela-de-estado";
import { AvisoFocado } from "../aviso-focado";
import { Cabecalho } from "../cabecalho";
import { Carregando } from "../carregando-link";
import { semCair } from "../sem-rede";
import { useTokenDoFragmento } from "../token-do-fragmento";
import { Formulario } from "./formulario";

const TITULO = "Aceitar convite";

export type DadosDoConvite = Extract<
  Awaited<ReturnType<typeof verConvite>>,
  { modo: string }
>;

type Sessao = { logado: boolean; comEmpresa: boolean };

/**
 * Quando não há o que aceitar: a tela de estado, dentro da coluna de entrada,
 * com um título, a explicação e um caminho. O foco vai para ela.
 */
function SemConvite({
  icone,
  titulo,
  paragrafos,
  logado,
}: {
  icone: LucideIcon;
  titulo: string;
  paragrafos: string[];
  logado: boolean;
}) {
  return (
    <AvisoFocado>
      <TelaDeEstado icone={icone} titulo={titulo} texto={paragrafos[0]}>
        {/* Largura inteira: aqui os filhos não esticam sozinhos. */}
        <div className="grid w-full grid-cols-1 gap-5">
          {paragrafos.slice(1).map((p) => (
            <p key={p} className="text-pretty text-corpo text-apoio">
              {p}
            </p>
          ))}
          <Link
            href={logado ? "/painel" : "/entrar"}
            className={classesDoBotao({ tamanho: "grande" })}
          >
            {logado ? "Ir para o painel" : "Ir para a entrada"}
          </Link>
        </div>
      </TelaDeEstado>
    </AvisoFocado>
  );
}

/** Pergunta o que o link permite antes de mostrar qualquer campo. */
function ComToken({ token, logado }: { token: string; logado: boolean }) {
  const [dados, setDados] = useState<DadosDoConvite>();
  const [falha, setFalha] = useState<string>();
  const [invalido, setInvalido] = useState(false);
  const [recusado, setRecusado] = useState(false);
  /** Recado que acompanha uma troca de modo. */
  const [recado, setRecado] = useState<string>();
  /** Conta as trocas de modo: cada uma monta um formulário novo. */
  const [vez, setVez] = useState(0);
  // A mesma resposta duas vezes não é troca (o efeito pode rodar de novo).
  const ultimo = useRef<string>(undefined);
  const semMovimento = useReducedMotion();

  const perguntar = useCallback(
    async (mensagem?: string) => {
      // A resposta de sucesso não é um EstadoDoFormulario: sai por fora.
      let resposta: Awaited<ReturnType<typeof verConvite>> | undefined;
      const semRede = await semCair<EstadoDoFormulario>(async () => {
        resposta = await verConvite(token);
        return {};
      });
      if (!resposta) {
        setFalha(semRede.erro);
      } else if ("modo" in resposta) {
        setFalha(undefined);
        setRecado(mensagem);
        setDados(resposta);
        if (ultimo.current !== resposta.modo) {
          ultimo.current = resposta.modo;
          setVez((v) => v + 1);
        }
      } else if (resposta.motivo === "link-invalido") {
        setInvalido(true);
      } else {
        setFalha(resposta.erro);
      }
    },
    [token],
  );

  useEffect(() => {
    perguntar();
  }, [perguntar]);

  if (invalido) {
    return (
      <SemConvite
        icone={MailX}
        titulo="Este convite não vale mais"
        paragrafos={[
          "Ele pode ter vencido, sido cancelado ou já ter sido usado. Se recebeu mais de um, abra o mais recente. Senão, peça outro a quem convidou você.",
        ]}
        logado={logado}
      />
    );
  }

  if (recusado || dados?.modo === "outra-empresa") {
    return (
      <SemConvite
        icone={Building2}
        titulo="Você já faz parte de uma empresa"
        paragrafos={[
          "Por enquanto, cada conta participa de uma empresa só. O convite não foi aceito, e nada mudou na sua conta.",
          "Para participar também desta, peça a quem convidou você que envie o convite para outro e-mail seu.",
        ]}
        logado
      />
    );
  }

  if (!dados) {
    if (!falha) {
      return <Carregando titulo={TITULO} texto="Abrindo o convite…" />;
    }
    return (
      <>
        <Cabecalho titulo={TITULO} texto="O convite ainda não foi aberto." />
        <div className="grid grid-cols-1 gap-5">
          <AvisoDeErro mensagem={falha} />
          <Botao
            tamanho="grande"
            onClick={() => {
              setFalha(undefined);
              perguntar();
            }}
          >
            Tentar de novo
          </Botao>
        </div>
      </>
    );
  }

  return (
    <motion.div
      key={vez}
      initial={vez > 1 ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: semMovimento ? 0 : 0.18 }}
    >
      <Formulario
        token={token}
        dados={dados}
        recado={recado}
        falha={falha}
        trocou={vez > 1}
        aoPerguntar={perguntar}
        aoInvalidar={() => setInvalido(true)}
        aoRecusar={() => setRecusado(true)}
      />
    </motion.div>
  );
}

export function Convite({ logado, comEmpresa }: Sessao) {
  const token = useTokenDoFragmento();
  const router = useRouter();

  // "Voltar" depois de aceitar: não há link, e a pessoa já está na equipe.
  const jaEntrou = token === "" && comEmpresa;
  useEffect(() => {
    if (jaEntrou) router.replace("/painel");
  }, [jaEntrou, router]);

  if (token === undefined || jaEntrou) {
    return <Carregando titulo={TITULO} texto="Abrindo o convite…" />;
  }
  if (!token) {
    return (
      <SemConvite
        icone={Link2Off}
        titulo="Link incompleto"
        paragrafos={[
          "Abra de novo o link do convite que chegou no seu e-mail.",
        ]}
        logado={logado}
      />
    );
  }
  return <ComToken key={token} token={token} logado={logado} />;
}
