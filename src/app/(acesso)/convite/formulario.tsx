"use client";

import { useActionState } from "react";
import {
  aceitarConvite,
  type EstadoDoFormulario,
  entrarEAceitarConvite,
} from "@/modulos/identidade/acoes";
import { TAMANHO_MINIMO_DA_SENHA } from "@/modulos/identidade/regra-da-senha";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao, BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { LinkIsolado } from "@/ui/link-isolado";
import { AvisoFocado } from "../aviso-focado";
import { Cabecalho } from "../cabecalho";
import { useCampoAVista } from "../campo-a-vista";
import { semCair, useFocoNoRetorno } from "../sem-rede";
import { useSair } from "../use-sair";
import type { DadosDoConvite } from "./convite";

const inicial: EstadoDoFormulario = {};

type Modo = Exclude<DadosDoConvite["modo"], "outra-empresa">;

const TELAS: Record<Modo, { texto: string; botao: string }> = {
  "criar-conta": {
    texto: "Crie a sua senha para entrar na equipe.",
    botao: "Criar conta e aceitar",
  },
  entrar: {
    texto: "Este e-mail já tem conta. Entre com a sua senha para aceitar.",
    botao: "Entrar e aceitar",
  },
  aceitar: {
    texto: "Falta só um toque para entrar na equipe.",
    botao: "Aceitar convite",
  },
  "outra-conta": {
    texto: "Este convite é para outro e-mail.",
    botao: "Sair e continuar",
  },
};

const MUDOU = "Sua situação mudou. Confira e continue.";

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-apoio">{rotulo}</dt>
      <dd className="font-semibold wrap-anywhere">{valor}</dd>
    </div>
  );
}

export function Formulario({
  token,
  dados,
  recado,
  falha,
  trocou,
  aoPerguntar,
  aoInvalidar,
  aoRecusar,
}: {
  token: string;
  dados: DadosDoConvite;
  recado?: string;
  falha?: string;
  /** Não é a primeira tela deste link: o foco vai para o que mudou. */
  trocou: boolean;
  aoPerguntar: (recado?: string) => Promise<void>;
  aoInvalidar: () => void;
  aoRecusar: () => void;
}) {
  const modo = dados.modo as Modo;
  const tela = TELAS[modo];
  // "Sair e continuar" sai como o Sair de Começar: tira do aparelho o que a
  // conta de agora guardou para usar sem sinal, pergunta se o aparelho não
  // deixar, e avisa as outras abas. Com a sessão encerrada, a tela pergunta
  // de novo ao servidor o que mostrar. Se essa pergunta falhar, a tela
  // continua aqui e o botão volta.
  const {
    sair: sairEContinuar,
    saindo,
    falha: falhaAoSair,
    pergunta,
  } = useSair(() => aoPerguntar());

  const [estado, acao, enviando] = useActionState(
    async (anterior: EstadoDoFormulario, formulario: FormData) => {
      // O token entra só na hora do envio, e nunca passa pelo HTML.
      formulario.set("token", token);
      const nome = String(formulario.get("nome") ?? "");
      const enviar = modo === "entrar" ? entrarEAceitarConvite : aceitarConvite;
      const r = await semCair(() => enviar(anterior, formulario), { nome });
      // O que muda a tela inteira é decidido pelo motivo, nunca pela frase.
      switch (r.motivo) {
        case "link-invalido":
          aoInvalidar();
          break;
        case "outra-empresa":
          aoRecusar();
          break;
        case "entrou":
          await aoPerguntar("Você já entrou. Falta aceitar o convite.");
          break;
        case "entrar":
        case "outra-conta":
        case "sem-senha":
          await aoPerguntar(MUDOU);
          break;
      }
      return r;
    },
    inicial,
  );
  const { formulario } = useFocoNoRetorno(estado);
  // Com a letra grande no celular, o campo que nasce com o foco fica à vista
  // sem esconder o título; na recusa, o aviso e o campo aparecem.
  useCampoAVista(formulario, estado);

  const cabecalho = <Cabecalho titulo="Aceitar convite" texto={tela.texto} />;
  const erro = enviando ? undefined : (estado.erro ?? falhaAoSair ?? falha);

  return (
    <>
      {trocou && !recado ? <AvisoFocado>{cabecalho}</AvisoFocado> : cabecalho}
      <div className="grid grid-cols-1 gap-5">
        {recado && !estado.erro && (
          <AvisoFocado>
            <AvisoDeErro mensagem={recado} />
          </AvisoFocado>
        )}
        <AvisoDeErro mensagem={erro} />

        <dl className="grid grid-cols-1 gap-3 rounded-cartao border border-borda bg-recuado p-4 text-corpo">
          <Dado rotulo="Empresa" valor={dados.empresa} />
          <Dado rotulo="E-mail convidado" valor={dados.email} />
          {modo === "outra-conta" && (
            <Dado
              rotulo="Você está usando"
              valor={dados.contaEmUso ?? "uma conta com CPF"}
            />
          )}
        </dl>

        {modo === "outra-conta" ? (
          <div className="grid grid-cols-1 gap-3">
            <Botao
              tamanho="grande"
              carregando={saindo}
              onClick={sairEContinuar}
            >
              {tela.botao}
            </Botao>
            <LinkIsolado href="/painel">Voltar ao painel</LinkIsolado>
            {pergunta}
          </div>
        ) : (
          <form
            action={acao}
            ref={formulario}
            className="grid grid-cols-1 gap-5"
            noValidate
          >
            {modo !== "aceitar" && (
              // O gerenciador de senhas precisa saber de quem é a senha.
              <input
                type="email"
                autoComplete="username"
                value={dados.email}
                readOnly
                hidden
              />
            )}
            {modo === "criar-conta" && (
              <Campo
                rotulo="Seu nome"
                name="nome"
                autoComplete="name"
                defaultValue={estado.valores?.nome ?? dados.nome}
                erro={estado.campos?.nome}
                readOnly={enviando}
                autoFocus={!dados.nome}
                required
              />
            )}
            {modo !== "aceitar" && (
              <Campo
                rotulo="Senha"
                name="senha"
                type="password"
                autoComplete={
                  modo === "entrar" ? "current-password" : "new-password"
                }
                ajuda={
                  modo === "criar-conta"
                    ? `Pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres. Uma frase curta funciona bem.`
                    : undefined
                }
                erro={estado.campos?.senha}
                readOnly={enviando}
                autoFocus={
                  !trocou && (modo === "entrar" || Boolean(dados.nome))
                }
                required
              />
            )}
            <BotaoEnviar tamanho="grande" className="w-full">
              {tela.botao}
            </BotaoEnviar>
            {modo === "entrar" && (
              <div className="grid grid-cols-1 justify-items-center gap-1 text-center">
                <LinkIsolado href="/esqueci-a-senha">
                  Esqueci minha senha
                </LinkIsolado>
                <p className="text-corpo text-apoio">
                  Depois de criar a senha nova, abra o link do convite outra
                  vez.
                </p>
              </div>
            )}
          </form>
        )}

        {modo !== "outra-conta" && (
          <p className="text-pretty text-corpo text-apoio">
            Não esperava este convite? Feche esta página. Nada acontece até você
            aceitar.
          </p>
        )}
      </div>
    </>
  );
}
