"use client";

import Link from "next/link";
import { useActionState } from "react";
import { type EstadoDoFormulario, entrar } from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";

const inicial: EstadoDoFormulario = {};

export function FormularioDeEntrada() {
  const [estado, acao] = useActionState(entrar, inicial);

  return (
    <form action={acao} className="grid gap-5" noValidate>
      <AvisoDeErro mensagem={estado.erro} />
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
      <BotaoEnviar tamanho="grande" className="mt-1 w-full">
        Entrar
      </BotaoEnviar>
      <p className="text-center text-sm text-texto-suave">
        Sua empresa ainda não usa?{" "}
        <Link
          href="/criar-conta"
          className="font-medium text-acao hover:underline"
        >
          Criar conta
        </Link>
      </p>
    </form>
  );
}
