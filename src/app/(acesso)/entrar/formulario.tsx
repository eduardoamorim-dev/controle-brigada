"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EstadoDoFormulario, entrar } from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { LinkIsolado } from "@/ui/link-isolado";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(entrar, "identificador");

export function FormularioDeEntrada() {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario } = useFocoNoRetorno(estado);

  return (
    <form
      action={acao}
      ref={formulario}
      className="grid grid-cols-1 gap-5"
      noValidate
    >
      <AvisoDeErro mensagem={enviando ? undefined : estado.erro} />
      <Campo
        rotulo="E-mail ou CPF"
        name="identificador"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={estado.valores?.identificador}
        autoFocus
        required
      />
      <Campo
        rotulo="Senha"
        name="senha"
        type="password"
        autoComplete="current-password"
        required
      />
      {/* Depois do campo, para o Tab ir do e-mail direto à senha. */}
      <LinkIsolado href="/esqueci-a-senha" className="-mt-4 justify-self-end">
        Esqueci minha senha
      </LinkIsolado>
      <BotaoEnviar tamanho="grande" className="mt-1 w-full">
        Entrar
      </BotaoEnviar>
      <p className="text-center text-corpo text-texto-suave">
        Sua empresa ainda não usa?{" "}
        <Link
          href="/criar-conta"
          // Recuo em linha aumenta o alvo do dedo sem mexer na frase.
          className="py-3 font-medium text-texto link-sublinhado"
        >
          Criar conta
        </Link>
      </p>
    </form>
  );
}
