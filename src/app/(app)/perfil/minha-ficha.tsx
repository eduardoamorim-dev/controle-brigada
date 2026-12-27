"use client";

import { useRef, useState } from "react";
import { abrirMinhaFicha } from "@/modulos/organograma/acoes";
import { Botao } from "@/ui/botao";
import { JanelaDaPessoa } from "../pessoas/janela-da-pessoa";

/**
 * A própria ficha, a um toque no Perfil: cargos, certificados, treinamentos,
 * atas, inspeções e avisos por ler, como a ficha antiga mostrava a cada um.
 *
 * A ficha é pedida só quando a pessoa abre a janela, por uma ação que não
 * recebe id: o servidor sabe quem está logado. Nada fica guardado depois de
 * fechar; abrir de novo pede de novo.
 */
export function MinhaFicha() {
  const [aberta, setAberta] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Botao
        ref={botao}
        variante="secundario"
        className="justify-self-start"
        onClick={() => setAberta(true)}
      >
        Abrir minha ficha
      </Botao>
      {aberta && (
        <JanelaDaPessoa
          // Não há id no navegador: "eu" só dá nome ao pedido desta janela.
          id="eu"
          pedir={abrirMinhaFicha}
          // Quem está no Perfil pode não abrir a lista de Pessoas.
          cargosSemLink
          aoFechar={() => setAberta(false)}
          devolverFocoA={botao.current}
        />
      )}
    </>
  );
}
