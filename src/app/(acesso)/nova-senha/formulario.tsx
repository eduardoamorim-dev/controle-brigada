"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import {
  definirNovaSenha,
  type EstadoDoFormulario,
  validarLinkDeSenha,
} from "@/modulos/identidade/acoes";
import { TAMANHO_MINIMO_DA_SENHA } from "@/modulos/identidade/regra-da-senha";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao, BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { LinkIsolado } from "@/ui/link-isolado";
import { Cabecalho } from "../cabecalho";
import { Carregando } from "../carregando-link";
import { LinkSemValidade } from "../link-sem-validade";
import { semCair, useFocoNoRetorno } from "../sem-rede";
import { useTokenDoFragmento } from "../token-do-fragmento";

const inicial: EstadoDoFormulario = {};

function LinkInvalido({ mensagem }: { mensagem?: string }) {
  return (
    <LinkSemValidade titulo="Nova senha" mensagem={mensagem}>
      <div className="grid w-full grid-cols-1 gap-3">
        <Link
          href="/esqueci-a-senha"
          className={classesDoBotao({ tamanho: "grande" })}
        >
          Pedir um novo link
        </Link>
        <LinkIsolado href="/entrar">Voltar para entrar</LinkIsolado>
      </div>
    </LinkSemValidade>
  );
}

function Formulario({ token }: { token: string }) {
  const [estado, acao, enviando] = useActionState(
    async (anterior: EstadoDoFormulario, formulario: FormData) => {
      // A conferência das duas senhas é só daqui: o servidor recebe uma.
      if (formulario.get("senha") !== formulario.get("confirmacao")) {
        return { campos: { confirmacao: "As senhas não são iguais." } };
      }
      formulario.delete("confirmacao");
      // O token entra só na hora do envio, e nunca passa pelo HTML.
      formulario.set("token", token);
      return semCair(() => definirNovaSenha(anterior, formulario));
    },
    inicial,
  );
  const { formulario } = useFocoNoRetorno(estado);

  if (estado.motivo === "link-invalido") {
    return <LinkInvalido mensagem={estado.erro} />;
  }

  return (
    <>
      <Cabecalho titulo="Nova senha" texto="Escolha a senha que vai usar." />
      <form
        action={acao}
        ref={formulario}
        className="grid grid-cols-1 gap-5"
        noValidate
      >
        <AvisoDeErro mensagem={enviando ? undefined : estado.erro} />
        <Campo
          rotulo="Nova senha"
          name="senha"
          type="password"
          autoComplete="new-password"
          ajuda={`Pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres. Uma frase curta funciona bem.`}
          erro={estado.campos?.senha}
          autoFocus
          required
        />
        <Campo
          rotulo="Confirmar senha"
          name="confirmacao"
          type="password"
          autoComplete="new-password"
          erro={estado.campos?.confirmacao}
          required
        />
        <BotaoEnviar tamanho="grande" className="w-full">
          Salvar senha
        </BotaoEnviar>
      </form>
    </>
  );
}

/** Pergunta se o link ainda vale antes de pedir a senha. Não o gasta. */
function ComLink({ token }: { token: string }) {
  const [resposta, setResposta] = useState<EstadoDoFormulario>();
  const [tentativa, setTentativa] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` refaz a pergunta.
  useEffect(() => {
    let atual = true;
    setResposta(undefined);
    semCair(() => validarLinkDeSenha(token)).then(
      (r) => atual && setResposta(r),
    );
    return () => {
      atual = false;
    };
  }, [token, tentativa]);

  if (!resposta) {
    return <Carregando titulo="Nova senha" texto="Abrindo o link…" />;
  }
  if (resposta.motivo === "link-invalido") {
    return <LinkInvalido mensagem={resposta.erro} />;
  }
  if (resposta.erro) {
    // Não se sabe se o link vale: perguntar de novo, sem perder o token.
    return (
      <>
        <Cabecalho titulo="Nova senha" texto="O link ainda não foi aberto." />
        <div className="grid grid-cols-1 gap-5">
          <AvisoDeErro mensagem={resposta.erro} resposta={resposta} />
          <Botao tamanho="grande" onClick={() => setTentativa((n) => n + 1)}>
            Tentar de novo
          </Botao>
        </div>
      </>
    );
  }
  return <Formulario token={token} />;
}

export function NovaSenha() {
  const token = useTokenDoFragmento();
  const router = useRouter();

  // Sem token não há o que fazer aqui: vai direto pedir um link.
  useEffect(() => {
    if (token === "") router.replace("/esqueci-a-senha");
  }, [token, router]);

  if (!token) {
    return <Carregando titulo="Nova senha" texto="Abrindo o link…" />;
  }
  return <ComLink key={token} token={token} />;
}
