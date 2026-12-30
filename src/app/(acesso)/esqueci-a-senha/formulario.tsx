"use client";

import { useActionState } from "react";
import {
  type EstadoDoFormulario,
  pedirNovaSenha,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro, AvisoDeSucesso } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { LinkIsolado } from "@/ui/link-isolado";
import { useCampoAVista } from "../campo-a-vista";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(pedirNovaSenha, "email");

export function FormularioDoPedido() {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario, aviso } = useFocoNoRetorno(estado);
  // Ao abrir, o primeiro campo fica à vista sem esconder o título; na
  // recusa, o campo que recebe o foco não fica abaixo do pé da tela.
  useCampoAVista(formulario, estado);

  return (
    <form
      action={acao}
      ref={formulario}
      className="grid grid-cols-1 gap-5"
      noValidate
    >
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
        autoFocus
        required
      />
      <BotaoEnviar tamanho="grande" className="w-full">
        Enviar link
      </BotaoEnviar>
      <LinkIsolado href="/entrar">Voltar para entrar</LinkIsolado>
    </form>
  );
}
