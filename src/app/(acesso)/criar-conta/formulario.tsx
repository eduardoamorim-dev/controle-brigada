"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  criarConta,
  type EstadoDoFormulario,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { useCampoAVista } from "../campo-a-vista";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(criarConta, "nome", "email");

export function FormularioDeCadastro() {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario } = useFocoNoRetorno(estado);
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
      <Campo
        rotulo="Seu nome"
        name="nome"
        autoComplete="name"
        defaultValue={estado.valores?.nome}
        erro={estado.campos?.nome}
        autoFocus
        required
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
      <Campo
        rotulo="Senha"
        name="senha"
        type="password"
        autoComplete="new-password"
        ajuda="Pelo menos 10 caracteres. Uma frase curta funciona bem."
        erro={estado.campos?.senha}
        required
      />
      <BotaoEnviar tamanho="grande" className="mt-1 w-full">
        Criar conta
      </BotaoEnviar>
      <p className="text-center text-corpo text-apoio">
        Já tem conta?{" "}
        <Link
          href="/entrar" // Recuo em linha aumenta o alvo do dedo sem mexer na frase.
          className="py-3 font-medium text-texto link-sublinhado"
        >
          Entrar
        </Link>
      </p>
    </form>
  );
}
