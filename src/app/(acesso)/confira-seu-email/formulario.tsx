"use client";

import { useActionState } from "react";
import {
  type EstadoDoFormulario,
  reenviarConfirmacao,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro, AvisoDeSucesso } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { LinkIsolado } from "@/ui/link-isolado";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(reenviarConfirmacao, "email");

export function FormularioDeReenvio() {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario, aviso } = useFocoNoRetorno(estado);

  return (
    <form
      action={acao}
      ref={formulario}
      className="grid grid-cols-1 gap-5"
      noValidate
    >
      <h2 className="text-subtitulo">Não chegou?</h2>
      <AvisoDeErro mensagem={enviando ? undefined : estado.erro} />
      <AvisoDeSucesso
        ref={aviso}
        mensagem={enviando ? undefined : estado.aviso}
      />
      <Campo
        rotulo="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={estado.valores?.email}
        erro={estado.campos?.email}
        required
      />
      <BotaoEnviar tamanho="grande" className="w-full">
        Enviar novo link
      </BotaoEnviar>
      <div className="grid grid-cols-1">
        <LinkIsolado href="/esqueci-a-senha">Esqueci minha senha</LinkIsolado>
        <LinkIsolado href="/entrar">Voltar para entrar</LinkIsolado>
      </div>
    </form>
  );
}
