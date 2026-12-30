"use client";

import { useActionState } from "react";
import {
  type EstadoDoFormulario,
  trocarSenha,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { useCampoAVista } from "../campo-a-vista";
import { acaoSemCair, useFocoNoRetorno } from "../sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(trocarSenha);

export function FormularioDeTroca() {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario } = useFocoNoRetorno(estado);
  // Com a letra grande no celular, o campo que nasce com o foco fica à vista
  // sem esconder o título; na recusa, o aviso e o campo aparecem.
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
