"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  type EstadoDoFormulario,
  trocarSenhaNoPerfil,
} from "@/modulos/identidade/acoes";
import { AvisoDeErro, AvisoDeSucesso } from "@/ui/aviso";
import { BotaoEnviar } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { acaoSemCair, useFocoNoRetorno } from "../../(acesso)/sem-rede";

const inicial: EstadoDoFormulario = {};
const enviar = acaoSemCair(trocarSenhaNoPerfil);

/**
 * Marca de que este navegador enviou uma troca. O aviso de sucesso só aparece
 * com ela: o endereço `?aviso=senha-alterada`, sozinho, qualquer um digita.
 * Guarda só a hora do envio, nunca a senha.
 */
const MARCA = "perfil:troca-enviada";
// Curta: a volta do servidor vem logo depois do envio. Uma marca que sobrou
// (aba fechada no meio, sessão que caiu) não vale para um endereço digitado.
const VALE_POR = 30 * 1000;

const marcaRecente = () => {
  const quando = Number(sessionStorage.getItem(MARCA));
  return quando > 0 && Date.now() - quando < VALE_POR;
};

export function TrocarSenha({ voltouComAviso }: { voltouComAviso: boolean }) {
  const [trocou, setTrocou] = useState(false);
  // A cada troca os campos e as recusas antigas recomeçam do zero.
  const [vez, setVez] = useState(0);
  const aviso = useRef<HTMLOutputElement>(null);

  // O servidor responde a troca mandando de volta a esta página. Se ela foi
  // montada de novo, o sucesso se reconhece aqui.
  useEffect(() => {
    if (!voltouComAviso || !marcaRecente()) {
      sessionStorage.removeItem(MARCA);
      return;
    }
    setTrocou(true);
    setVez((v) => v + 1);
    // Fora do endereço, para não ficar no histórico nem no favorito.
    window.history.replaceState(null, "", "/perfil");
    // Com atraso: em desenvolvimento o React monta duas vezes.
    const depois = setTimeout(() => sessionStorage.removeItem(MARCA), 1000);
    return () => clearTimeout(depois);
  }, [voltouComAviso]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a cada troca, mesmo repetida
  useEffect(() => {
    if (trocou) aviso.current?.focus();
  }, [trocou, vez]);

  return (
    <div className="grid grid-cols-1 gap-4">
      <AvisoDeSucesso
        ref={aviso}
        mensagem={
          trocou
            ? "Senha alterada. A sua conta saiu dos outros aparelhos."
            : undefined
        }
      />
      <Formulario
        key={vez}
        aoEnviar={() => setTrocou(false)}
        aoTrocar={() => {
          sessionStorage.removeItem(MARCA);
          window.history.replaceState(null, "", "/perfil");
          setTrocou(true);
          setVez((v) => v + 1);
        }}
      />
    </div>
  );
}

/** Sem guardar nada: a senha só existe nos campos, até o envio. */
function Formulario({
  aoEnviar,
  aoTrocar,
}: {
  aoEnviar: () => void;
  aoTrocar: () => void;
}) {
  const [estado, acao, enviando] = useActionState(enviar, inicial);
  const { formulario } = useFocoNoRetorno(estado);
  /** O estado na hora do envio; nulo sem envio no ar. */
  const enviado = useRef<EstadoDoFormulario | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `aoTrocar` muda a cada desenho
  useEffect(() => {
    if (enviando || enviado.current === null) return;
    const antes = enviado.current;
    enviado.current = null;
    // Recusa sempre traz um estado novo. O envio que termina sem estado novo
    // foi o que o servidor mandou de volta ao perfil: a senha trocou.
    if (antes === estado && marcaRecente()) aoTrocar();
    else sessionStorage.removeItem(MARCA);
  }, [enviando, estado]);

  return (
    <form
      action={acao}
      ref={formulario}
      className="grid grid-cols-1 gap-4"
      noValidate
      onSubmit={() => {
        enviado.current = estado;
        sessionStorage.setItem(MARCA, String(Date.now()));
        aoEnviar();
      }}
    >
      <AvisoDeErro mensagem={enviando ? undefined : estado.erro} />
      {/* As duas senhas lado a lado quando o BLOCO tem largura (32rem);
          cada uma com no máximo 24rem: senha não precisa de campo comprido. */}
      <div className="grid grid-cols-1 gap-4 @lg/bloco:grid-cols-[repeat(2,minmax(0,24rem))]">
        <Campo
          rotulo="Senha atual"
          name="atual"
          type="password"
          autoComplete="current-password"
          erro={estado.campos?.atual}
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
      </div>
      {/* Antes do botão: a pessoa sabe o que acontece ao confirmar. */}
      <p className="text-corpo">
        Ao trocar, a sua conta sai de todos os outros aparelhos e navegadores.
        Só este continua aberto.
      </p>
      {/* No fim, à direita; no celular, na largura toda. */}
      <div className="flex justify-end max-md:*:w-full">
        <BotaoEnviar tamanho="grande">Trocar senha</BotaoEnviar>
      </div>
    </form>
  );
}
