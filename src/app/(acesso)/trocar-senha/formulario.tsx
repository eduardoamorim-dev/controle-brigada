"use client";

import { useActionState } from "react";
import {
  type EstadoDoFormulario,
  trocarSenha,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";

const inicial: EstadoDoFormulario = {};

export function FormularioDeTroca() {
  const [estado, acao] = useActionState(trocarSenha, inicial);

  return (
    <form action={acao} className="grid gap-5" noValidate>
      <AvisoDeErro mensagem={estado.erro} />
      <Campo
        rotulo="Senha provisória"
        name="atual"
        type="password"
        autoComplete="current-password"
        erro={estado.campos?.atual}
        autoFocus
        required
      />
      <Campo
        rotulo="Nova senha"
        name="nova"
        type="password"
        autoComplete="new-password"
        ajuda="Pelo menos 10 caracteres. Uma frase curta funciona bem."
        erro={estado.campos?.nova}
        required
      />
      <BotaoEnviar tamanho="grande" className="mt-1 w-full">
        Salvar e entrar
      </BotaoEnviar>
    </form>
  );
}
