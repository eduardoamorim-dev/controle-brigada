"use client";

import { useActionState } from "react";
import {
  criarEmpresa,
  type EstadoDoFormulario,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(criarEmpresa, "empresa", "unidade");

export function FormularioDaEmpresa() {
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
