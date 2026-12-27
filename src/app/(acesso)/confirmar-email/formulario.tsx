"use client";

import { Link2Off } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import {
  confirmarEmail,
  type EstadoDoFormulario,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro, AvisoDeSucesso } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { classesDoBotao } from "@/ui/classes-botao";
import { LinkIsolado } from "@/ui/link-isolado";
import { TelaDeEstado } from "@/ui/tela-de-estado";
import { AvisoFocado } from "../aviso-focado";
import { Cabecalho } from "../cabecalho";
import { Carregando } from "../carregando-link";
import { LinkSemValidade } from "../link-sem-validade";
import { semCair, useFocoNoRetorno } from "../sem-rede";
import { useTokenDoFragmento } from "../token-do-fragmento";

const inicial: EstadoDoFormulario = {};

function SemSaidaPeloLink() {
  return (
    // Largura inteira: dentro da tela de estado os filhos não esticam sozinhos.
    <div className="grid w-full grid-cols-1 gap-3">
      <Link
        href="/confira-seu-email"
        className={classesDoBotao({ tamanho: "grande" })}
      >
        Pedir um novo link
      </Link>
      <LinkIsolado href="/entrar">Já confirmou? Entrar</LinkIsolado>
    </div>
  );
}

/**
 * Só o botão confirma. Se abrir a página bastasse, um filtro de e-mail que
 * executa o link confirmaria a conta sem a pessoa ter feito nada.
 */
function Envio({ token }: { token: string }) {
  const [estado, confirmar, enviando] = useActionState(
    (anterior: EstadoDoFormulario, formulario: FormData) => {
      // O token entra só na hora do envio, e nunca passa pelo HTML.
      formulario.set("token", token);
      return semCair(() => confirmarEmail(anterior, formulario));
    },
    inicial,
  );
  const { formulario } = useFocoNoRetorno(estado);

  // Aviso sem redirecionar: "criar-senha" (mais de um cadastro neste e-mail,
  // nada foi confirmado) ou, sem motivo, logado em outra conta.
  if (estado.aviso) {
    const criarSenha = estado.motivo === "criar-senha";
    return (
      <>
        <Cabecalho
          titulo={criarSenha ? "Veja seu e-mail" : "Confirmar e-mail"}
          texto={criarSenha ? "Falta um passo." : "Tudo certo com o link."}
        />
        <div className="grid grid-cols-1 gap-5">
          <AvisoFocado>
            <AvisoDeSucesso mensagem={estado.aviso} />
          </AvisoFocado>
          <Link
            href={criarSenha ? "/entrar" : "/painel"}
            className={classesDoBotao({ tamanho: "grande" })}
          >
            {criarSenha ? "Ir para a entrada" : "Ir para o painel"}
          </Link>
        </div>
      </>
    );
  }

  if (estado.motivo === "link-invalido") {
    return (
      <LinkSemValidade titulo="Confirmar e-mail" mensagem={estado.erro}>
        <SemSaidaPeloLink />
      </LinkSemValidade>
    );
  }

  return (
    <>
      <Cabecalho
        titulo="Confirmar e-mail"
        texto="Falta um toque para confirmar que este e-mail é seu."
      />
      <form
        action={confirmar}
        ref={formulario}
        className="grid grid-cols-1 gap-5"
      >
        {/* Sem rede ou em "muitas tentativas", o link continua valendo. O aviso
        some durante o envio para ser anunciado de novo se repetir. */}
        <AvisoDeErro mensagem={enviando ? undefined : estado.erro} />
        <BotaoEnviar tamanho="grande" className="w-full">
          Confirmar meu e-mail
        </BotaoEnviar>
      </form>
    </>
  );
}

export function Confirmacao({ logado }: { logado: boolean }) {
  const token = useTokenDoFragmento();
  const router = useRouter();
  // É o caso do "voltar" depois de confirmar: a barra já está sem o link.
  const semNada = token === "" && logado;

  useEffect(() => {
    if (semNada) router.replace("/painel");
  }, [semNada, router]);

  if (token === undefined || semNada) {
    return <Carregando titulo="Confirmar e-mail" texto="Abrindo o link…" />;
  }

  if (!token) {
    return (
      // O foco vai para o aviso, como nos outros estados sem saída (convite,
      // link sem validade): o leitor de tela diz o que aconteceu.
      <AvisoFocado>
        <TelaDeEstado
          icone={Link2Off}
          titulo="Link incompleto"
          texto="Abra de novo o link que enviamos por e-mail, ou peça um novo."
        >
          <SemSaidaPeloLink />
        </TelaDeEstado>
      </AvisoFocado>
    );
  }

  // `key`: um token novo começa do zero.
  return <Envio key={token} token={token} />;
}
