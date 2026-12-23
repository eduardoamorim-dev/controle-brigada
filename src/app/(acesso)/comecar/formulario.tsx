"use client";

import { useActionState } from "react";
import {
  criarEmpresa,
  type EstadoDoFormulario,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";

const inicial: EstadoDoFormulario = {};

export function FormularioDaEmpresa() {
  const [estado, acao] = useActionState(criarEmpresa, inicial);

  return (
    <form action={acao} className="grid gap-5" noValidate>
      <AvisoDeErro mensagem={estado.erro} />
      <Campo
        rotulo="Nome da empresa"
        name="empresa"
        autoComplete="organization"
        defaultValue={estado.valores?.empresa}
        erro={estado.campos?.empresa}
        autoFocus
        required
      />
      <Campo
        rotulo="Primeira unidade"
        name="unidade"
        defaultValue={estado.valores?.unidade ?? "Matriz"}
        ajuda="O local onde a brigada atua. Você cadastra as outras depois."
        erro={estado.campos?.unidade}
        required
      />
      <BotaoEnviar tamanho="grande" className="mt-1 w-full">
        Continuar
      </BotaoEnviar>
    </form>
  );
}
