"use client";

import { ChevronsUpDown, LogOut, SunMoon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState, useTransition } from "react";
import { sairSemRedirecionar } from "@/modulos/identidade/acoes";
import { alternarTema } from "@/ui/alternar-tema";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { semCair } from "../(acesso)/sem-rede";
import { apagarTodosOsRascunhos } from "./rondas/rascunho";

export type Conta = { nome: string; cargos: string; empresa: string };

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? "") : "";
  return (primeira + ultima).toUpperCase();
}

function Avatar({ nome }: { nome: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-acao-suave text-legenda font-semibold text-acao-texto"
    >
      {iniciais(nome)}
    </span>
  );
}

/**
 * Menu da conta: os nomes inteiros, o tema e o Sair. `compacto` é o botão da
 * barra do topo, só com as iniciais; sem ele, é o pé do menu lateral.
 */
export function MenuDaConta({
  nome,
  cargos,
  empresa,
  compacto = false,
}: Conta & { compacto?: boolean }) {
  const [saindo, iniciar] = useTransition();
  const [falha, setFalha] = useState<string>();
  // Recarrega a página inteira: navegando por dentro, o Next guardaria
  // escondidas as telas da empresa, com nomes e contatos, depois do logout.
  const encerrar = () =>
    iniciar(async () => {
      // Sem resposta, a sessão pode continuar aberta: a pessoa precisa saber.
      const { erro } = await semCair<{ erro?: string }>(async () => {
        await sairSemRedirecionar();
        return {};
      });
      if (erro) setFalha(erro);
      else {
        apagarTodosOsRascunhos();
        window.location.assign("/entrar");
      }
    });

  const gatilho = compacto ? (
    <button
      type="button"
      aria-label="Sua conta"
      className="inline-flex size-toque shrink-0 items-center justify-center rounded-full"
    >
      <Avatar nome={nome} />
    </button>
  ) : (
    <button
      type="button"
      className="flex min-h-controle w-full items-center gap-2 rounded-controle p-2 text-left transition-colors duration-150 hover:bg-linha/50"
    >
      <span className="sr-only">Sua conta:</span>
      <Avatar nome={nome} />
      <span className="min-w-0 flex-1">
        <span
          title={nome}
          className="line-clamp-3 text-corpo font-medium wrap-anywhere"
        >
          {nome}
        </span>
        <span
          title={cargos}
          className="line-clamp-2 text-corpo text-texto-suave wrap-anywhere"
        >
          {cargos}
        </span>
      </span>
      <ChevronsUpDown
        className="size-5 shrink-0 text-texto-suave"
        aria-hidden="true"
      />
    </button>
  );

  const menu = (
    <Menu gatilho={gatilho}>
      <DropdownMenu.Label className="px-3 py-2 wrap-anywhere">
        <p className="text-corpo font-semibold">{nome}</p>
        <p className="text-corpo text-texto-suave">{cargos}</p>
        <p className="mt-2 text-corpo text-texto-suave">{empresa}</p>
      </DropdownMenu.Label>
      <DropdownMenu.Separator className="my-1 h-px bg-linha" />
      <ItemDoMenu onSelect={alternarTema}>
        <SunMoon className="size-5 shrink-0" aria-hidden="true" />
        Alternar tema
      </ItemDoMenu>
      {/* Sem <form>: o menu fecha ao escolher e levaria o envio junto. */}
      <ItemDoMenu disabled={saindo} onSelect={encerrar}>
        <LogOut className="size-5 shrink-0" aria-hidden="true" />
        Sair
      </ItemDoMenu>
    </Menu>
  );

  return (
    <>
      {menu}
      <Dialogo
        alerta
        aberto={falha !== undefined}
        aoFechar={() => setFalha(undefined)}
        titulo="Você ainda não saiu"
        texto="A sua conta pode continuar aberta neste aparelho. Tente sair de novo antes de deixá-lo."
      >
        <AvisoDeErro mensagem={falha} />
        <BotoesDoDialogo>
          <Botao tamanho="grande" carregando={saindo} onClick={encerrar}>
            Tentar sair de novo
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setFalha(undefined)}
          >
            Continuar no sistema
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
