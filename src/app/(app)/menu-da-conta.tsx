"use client";

import {
  ALargeSmall,
  ChevronsUpDown,
  LogOut,
  SunMoon,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import {
  createContext,
  type ReactNode,
  useContext,
  useState,
  useTransition,
} from "react";
import { sairSemRedirecionar } from "@/modulos/identidade/acoes";
import { alternarTema } from "@/ui/alternar-tema";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { botaoAVista } from "@/ui/gaveta";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { useMenuDoApp } from "@/ui/menu-do-app";
import { alternarDensidade } from "@/ui/preferencias";
import { aoSairDaTela } from "@/ui/segurar-saida";
import { semCair } from "../(acesso)/sem-rede";
import { apagarTodosOsRascunhos } from "./rondas/rascunho";
import {
  apagarPacotesDe,
  apagarTudoDe,
  contaAtual,
  lerFila,
  temGuarda,
} from "./rondas/sem-sinal/guarda";
import { apagarMarca } from "./rondas/sem-sinal/marca-do-aparelho";
import { avisarQueAContaSaiu } from "./rondas/sem-sinal/saida-da-conta";

/** Quanto o Sair espera o aparelho apagar o que guardou (ms). */
const PRAZO_PARA_APAGAR = 3000;

/**
 * Com prazo: um aparelho que nunca responde não pode deixar o Sair girando
 * para sempre. Passou do prazo, ou falhou, vale como "não apagou".
 */
const noPrazo = (apagar: Promise<void>) =>
  Promise.race([
    apagar.then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((ok) =>
      setTimeout(() => ok(false), PRAZO_PARA_APAGAR),
    ),
  ]);

export type Conta = { nome: string; cargos: string; empresa: string };

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? "") : "";
  return (primeira + ultima).toUpperCase();
}

function Avatar({ nome, className }: { nome: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-borda text-leitura font-medium text-tinta",
        className,
      )}
    >
      {iniciais(nome)}
    </span>
  );
}

type Saida = {
  saindo: boolean;
  /** `fecharGaveta` vem de quem está nela: o aviso não abre por cima. */
  encerrar: (fecharGaveta?: () => void) => void;
};

const ContextoDaSaida = createContext<Saida>({
  saindo: false,
  encerrar: () => {},
});

/**
 * O Sair mora acima do menu: a gaveta desmonta ao fechar, e a recusa de um
 * Sair que falhou não pode sumir junto.
 */
export function ProvedorDaSaida({ children }: { children: ReactNode }) {
  const [saindo, iniciar] = useTransition();
  const [falha, setFalha] = useState<string>();
  // O aparelho não deixou apagar o que estava guardado para usar sem sinal.
  const [ficou, setFicou] = useState(false);
  /** Para onde o foco vai ao fechar o aviso, quando a gaveta já não existe. */
  const [volta, setVolta] = useState<HTMLElement | null>(null);
  // Recarrega a página inteira: navegando por dentro, o Next guardaria
  // escondidas as telas da empresa, com nomes e contatos, depois do logout.
  /** Inspeções feitas sem sinal que sair apagaria, à espera do "sim". */
  const [pendentes, setPendentes] = useState<{
    quantas: number;
    fecharGaveta?: () => void;
  }>();
  const sair = (fecharGaveta?: () => void, mesmoSemApagar = false) =>
    iniciar(async () => {
      // O pacote e a fila desta conta saem do aparelho ANTES de a sessão
      // acabar: quando ela acaba, o sistema leva a página para a entrada na
      // hora, e um aviso de "não deu para apagar" não chegaria a aparecer.
      const conta = contaAtual();
      const temOQueApagar = Boolean(conta && temGuarda());
      // A marca do aparelho sai primeiro, e sempre: depois de pedir para
      // sair, a página sem sessão não abre mais nada em nome desta conta.
      apagarMarca();
      // Sem conexão a sessão não encerra no servidor, mas o aparelho fica
      // limpo: saem a marca e os pacotes. A fila fica guardada, porque a
      // conta continua aberta e as inspeções por enviar não podem se perder.
      if (!navigator.onLine && conta && temOQueApagar) {
        const apagou = await noPrazo(apagarPacotesDe(conta));
        const botao = fecharGaveta && botaoAVista();
        if (botao) {
          setVolta(botao);
          fecharGaveta();
        }
        setFalha(
          apagou
            ? "Sem conexão: a sua conta continua aberta neste aparelho e no servidor até vencer. O que estava guardado para usar sem sinal foi apagado daqui; as inspeções ainda não enviadas continuam guardadas. Saia de novo quando tiver sinal."
            : "Sem conexão: a sua conta continua aberta neste aparelho e no servidor até vencer, e este aparelho não deixou apagar o que estava guardado para usar sem sinal. Saia de novo quando tiver sinal.",
        );
        return;
      }
      if (conta && temOQueApagar && !mesmoSemApagar) {
        // Com prazo: um aparelho que nunca responde não pode deixar o Sair
        // girando para sempre. Passou do prazo, vale como "não apagou".
        const apagou = await noPrazo(apagarTudoDe(conta));
        if (!apagou) {
          const botao = fecharGaveta && botaoAVista();
          if (botao) {
            setVolta(botao);
            fecharGaveta();
          }
          setFicou(true);
          return;
        }
      }
      // Sem resposta, a sessão pode continuar aberta: a pessoa precisa saber.
      const { erro } = await semCair<{ erro?: string }>(async () => {
        await sairSemRedirecionar();
        return {};
      });
      if (erro) {
        // Só há ☰ à vista abaixo de 1024, onde o Sair está na gaveta.
        const botao = fecharGaveta && botaoAVista();
        if (botao) {
          setVolta(botao);
          fecharGaveta();
        }
        setFalha(erro);
      } else {
        // As outras abas param de guardar em nome de quem saiu (a janela sem
        // sinal não fala com o servidor e não descobriria sozinha).
        avisarQueAContaSaiu();
        apagarTodosOsRascunhos();
        window.location.assign("/entrar");
      }
    });
  // Com inspeção guardada e não enviada, sair pergunta antes: ela se perderia.
  const encerrar = (fecharGaveta?: () => void) => {
    const conta = contaAtual();
    // Sem conexão não se pergunta da fila: ela não é apagada nesse caminho.
    if (!conta || !temGuarda() || !navigator.onLine) return sair(fecharGaveta);
    void lerFila(conta)
      .then((fila) => fila.filter((i) => i.pedido).length)
      // Sem conseguir ler, não se sabe: pergunta, em vez de apagar calado.
      .catch(() => -1)
      .then((quantas) => {
        if (quantas === 0) return sair(fecharGaveta);
        const botao = fecharGaveta && botaoAVista();
        if (botao) {
          setVolta(botao);
          fecharGaveta();
        }
        setPendentes({ quantas });
      });
  };

  return (
    <ContextoDaSaida.Provider value={{ saindo, encerrar }}>
      {children}
      <Dialogo
        alerta
        aberto={falha !== undefined}
        aoFechar={() => setFalha(undefined)}
        devolverFocoA={volta}
        titulo="Você ainda não saiu"
        texto="A sua conta pode continuar aberta neste aparelho. Tente sair de novo antes de deixá-lo."
      >
        <AvisoDeErro mensagem={falha} />
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            carregando={saindo}
            onClick={() => encerrar()}
          >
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
      <Dialogo
        alerta
        aberto={ficou}
        aoFechar={() => setFicou(false)}
        devolverFocoA={volta}
        titulo="Este aparelho não deixou apagar as inspeções guardadas"
        texto="Você ainda não saiu. O que foi guardado para usar sem sinal continua neste aparelho. Se sair mesmo assim, limpe os dados deste site nas configurações do navegador antes de deixar o aparelho com outra pessoa."
      >
        <BotoesDoDialogo>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setFicou(false)}
          >
            Continuar no sistema
          </Botao>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={saindo}
            onClick={() => {
              setFicou(false);
              sair(undefined, true);
            }}
          >
            Sair mesmo assim
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
      <Dialogo
        alerta
        aberto={pendentes !== undefined}
        aoFechar={() => setPendentes(undefined)}
        devolverFocoA={volta}
        titulo={
          (pendentes?.quantas ?? 0) < 0
            ? "Pode haver inspeções não enviadas neste aparelho"
            : pendentes?.quantas === 1
              ? "Há 1 inspeção não enviada neste aparelho"
              : `Há ${pendentes?.quantas ?? 0} inspeções não enviadas neste aparelho`
        }
        texto="Elas foram feitas sem sinal e ainda não foram salvas no sistema. Sair agora apaga todas deste aparelho, e não dá para recuperar."
      >
        <BotoesDoDialogo>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setPendentes(undefined)}
          >
            Ficar e enviar antes
          </Botao>
          <Botao
            variante="perigo"
            tamanho="grande"
            carregando={saindo}
            onClick={() => {
              setPendentes(undefined);
              sair();
            }}
          >
            Sair e apagar as inspeções
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </ContextoDaSaida.Provider>
  );
}

/**
 * A conta. No computador, no pé do menu lateral: iniciais, nome e cargo, e o
 * menu abre para cima. Abaixo de 1024, na barra: só as iniciais, e o menu
 * abre para baixo. Dentro dele, os cargos, a empresa, o tema e o Sair.
 */
export function MenuDaConta({
  nome,
  cargos,
  empresa,
  naBarra = false,
}: Conta & { naBarra?: boolean }) {
  const { saindo, encerrar } = useContext(ContextoDaSaida);
  const menu = useMenuDoApp();

  return (
    <Menu
      lado={naBarra ? undefined : "top"}
      gatilho={
        naBarra ? (
          <button
            type="button"
            aria-label={`Sua conta: ${nome}`}
            className="flex size-toque shrink-0 items-center justify-center rounded-controle hover:bg-tinta/5 data-[state=open]:bg-tinta/5"
          >
            <Avatar nome={nome} />
          </button>
        ) : (
          <button
            type="button"
            // Recolhido, sobram as iniciais, no meio dos 40.
            className="flex min-h-12 w-full items-center gap-3 rounded-controle px-2 py-1 text-left transition-colors duration-150 hover:bg-tinta/5 data-[state=open]:bg-tinta/5 recolhido:justify-center recolhido:px-0"
          >
            <span className="sr-only">Sua conta:</span>
            <Avatar
              nome={nome}
              className="size-10 recolhido:size-8 [@media(height<54rem)]:size-8"
            />
            <span className="flex min-w-0 flex-1 flex-col recolhido:sr-only">
              <span title={nome} className="truncate text-leitura font-medium">
                {nome}
              </span>
              <span
                title={cargos}
                className="truncate text-leitura text-discreto [@media(height<54rem)]:sr-only"
              >
                {cargos}
              </span>
            </span>
            <ChevronsUpDown
              className="size-4 shrink-0 text-discreto recolhido:hidden"
              aria-hidden="true"
            />
          </button>
        )
      }
    >
      <DropdownMenu.Label className="px-3 py-2 wrap-anywhere">
        <p className="text-leitura font-semibold">{nome}</p>
        <p className="text-leitura text-apoio">{cargos}</p>
        <p className="mt-2 text-leitura text-apoio">{empresa}</p>
      </DropdownMenu.Label>
      <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-borda" />
      <ItemDoMenu asChild>
        {/* Na gaveta do celular, escolher fecha a gaveta também. */}
        <Link href="/perfil" onClick={menu?.escolher}>
          <UserRound className="size-5 shrink-0" aria-hidden="true" />
          Meu perfil
        </Link>
      </ItemDoMenu>
      <ItemDoMenu onSelect={alternarTema}>
        <SunMoon className="size-5 shrink-0" aria-hidden="true" />
        Alternar tema
      </ItemDoMenu>
      {/* No celular não existe letra compacta (globals.css): o item some.
          Os dois textos ficam no HTML e o CSS mostra o que vale agora, como
          os ícones do tema: o servidor não precisa saber a escolha. */}
      <ItemDoMenu className="max-sm:hidden" onSelect={alternarDensidade}>
        <ALargeSmall className="size-5 shrink-0" aria-hidden="true" />
        <span className="compacta:hidden">Usar letra compacta</span>
        <span className="hidden compacta:inline">Usar letra confortável</span>
      </ItemDoMenu>
      {/* Sem <form>: o menu fecha ao escolher e levaria o envio junto. */}
      <ItemDoMenu
        disabled={saindo}
        onSelect={() => aoSairDaTela(() => encerrar(menu?.fechar))}
      >
        <LogOut className="size-5 shrink-0" aria-hidden="true" />
        Sair
      </ItemDoMenu>
    </Menu>
  );
}
