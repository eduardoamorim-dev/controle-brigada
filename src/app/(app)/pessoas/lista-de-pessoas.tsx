"use client";

import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  KeyRound,
  ListFilter,
  Mail,
  Network,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  cancelarConvite,
  gerarNovaSenha,
  reativarPessoa,
  reenviarConvite,
  suspenderPessoa,
} from "@/modulos/organizacoes/acoes";
import {
  type EstadoDePessoas,
  enderecoDePessoas,
  lerEstadoDePessoas,
  PESSOAS_SEM_FILTRO,
} from "@/modulos/organizacoes/endereco-de-pessoas";
import type {
  AbaDePessoas,
  listarPessoas,
  PessoaNaLista,
} from "@/modulos/organizacoes/lista-de-pessoas";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import { lerBusca } from "@/modulos/organograma/regras";
import { Aba, Abas, ListaDeAbas } from "@/ui/abas";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeFiltros } from "@/ui/barra-de-filtros";
import { TABELA, TD, TH, TR } from "@/ui/bloco";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useItemNovo } from "@/ui/item-novo";
import { ItemDoMenu, Menu, SeparadorDoMenu } from "@/ui/menu";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useDuasFormas } from "@/ui/use-estreito";
import { useEnvio, useRecusa } from "../use-envio";
import { JanelaDaPessoa } from "./janela-da-pessoa";
import {
  type DadosParaAdicionar,
  JanelaDeAdicionar,
} from "./janela-de-adicionar";
import { MudarCargoDoConvite, MudarCargos } from "./mudar-cargo";
import {
  type ArvoreDaBrigada,
  JanelaPorLugar,
  nomeDoRecorte,
  type RecorteDoLugar,
} from "./por-lugar";
import { SenhaProvisoria } from "./senha-provisoria";
import {
  cargosDe,
  contatoDe,
  dataCurta,
  lugaresDe,
  SituacaoDaPessoa,
  semCargo,
  situacaoDe,
  Traco,
  TreinamentoDaPessoa,
} from "./situacoes";
import type { CargoDaTela, Poderes } from "./tipos";

// A lista de Pessoas no molde novo: abas com contagem, busca e filtros numa
// barra só, tabela na largura toda e a pessoa em janela.
//
// Tudo o que escolhe o que a lista mostra (aba, busca, lugar, cargo, página)
// mora no endereço e é o SERVIDOR que filtra e fatia: a tela recebe uma página
// de cada vez. Por isso não se ordena nem se agrupa aqui: com 50 de 300 na
// mão, a ordem daqui seria só a da página.

type Pessoa = PessoaNaLista;
type Resultado = Awaited<ReturnType<typeof listarPessoas>>;

/** As opções dos filtros da barra, do jeito que o servidor deixa ver. */
type OpcoesDeFiltro = Resultado["opcoes"];

type Aberto = {
  o: "convite" | "cargo" | "senha" | "cancelar" | "suspender" | "reativar";
  pessoa: Pessoa;
  foco: HTMLElement | null;
  /** O lugar da linha na tela, para quando a pessoa sair da lista. */
  lugar?: number;
};

const NOMES_DAS_ABAS: [AbaDePessoas, string][] = [
  ["todas", "Todas"],
  ["brigada", "Brigada"],
  ["treinamento", "Treinamento a renovar"],
  ["convite", "Convite pendente"],
];

// Colunas que só aparecem com espaço: a tabela nunca rola de lado. A largura
// que conta é a da própria lista (o menu lateral toma um pedaço da tela).
const DE_1024 = "hidden @5xl/pessoas:table-cell";
// E-mail ou CPF, Validade e Pendência só entram com 1520 de lista (95 rem), e
// não no corte @7xl (1232): com elas as colunas de largura fixa somam 1296,
// mais do que a lista tem num computador de 1366 com o menu recolhido, e aí
// a coluna Nome sumia e a de ações ficava cortada. Com 1520 o nome tem 220
// ou mais.
const DE_1280 = "hidden @[95rem]/pessoas:table-cell";

// O campo de busca da barra de filtros: como o Campo, sem o rótulo em cima
// (quem não vê lê o `aria-label`). Os seletores ao lado são a `Selecao` com
// `semRotulo`.
const CONTROLE =
  "min-h-comando min-w-0 rounded-controle border border-borda-controle bg-tela px-3 text-leitura text-tinta transition-colors duration-150 placeholder:text-discreto hover:border-apoio";

// A marca das entradas de histórico que esta tela empilha para uma janela
// (pessoa, "Por lugar"). Fica guardada pelo navegador junto com a entrada.
const POR_CIMA = { janelaDePessoas: true };
const estaPorCima = () =>
  (window.history.state as { janelaDePessoas?: boolean } | null)
    ?.janelaDePessoas === true;

/** O estado só da LISTA: o mesmo, sem as janelas por cima. */
const soALista = (e: EstadoDePessoas): EstadoDePessoas => ({
  ...e,
  pessoa: null,
  porLugar: false,
  adicionar: null,
});
/** O endereço da lista, para comparar duas listas. Sempre pelo montador. */
const daLista = (e: EstadoDePessoas) => enderecoDePessoas(soALista(e));

/**
 * O estado que o endereço de agora diz, lido pelo módulo (que tira da busca
 * os algarismos e a pontuação): nada do endereço é lido à mão nesta tela.
 */
const lerOEndereco = () =>
  lerEstadoDePessoas(
    Object.fromEntries(new URL(window.location.href).searchParams),
  );

/** O lugar escolhido no filtro: unidade ("u:id") ou prédio ("p:id"). */
// Com o recorte exato (o de "Por lugar"), o filtro comum fica em "Todos": ele
// diria "a unidade toda", e a lista mostra só quem tem cargo dado na unidade
// em si. Quem diz o que está filtrado é o aviso ao lado.
const lugarDe = (
  e: Pick<EstadoDePessoas, "unidadeId" | "edificacaoId" | "lugar">,
) =>
  e.lugar
    ? ""
    : e.edificacaoId
      ? `p:${e.edificacaoId}`
      : e.unidadeId
        ? `u:${e.unidadeId}`
        : "";
// Escolher no filtro comum desfaz o recorte exato: o montador não adivinha.
const lerLugar = (valor: string) => ({
  unidadeId: valor.startsWith("u:") ? valor.slice(2) : null,
  edificacaoId: valor.startsWith("p:") ? valor.slice(2) : null,
  lugar: null,
});

function OpcoesDeLugar({ unidades }: { unidades: OpcoesDeFiltro["unidades"] }) {
  return (
    <>
      <option value="">Todos os lugares</option>
      {unidades.map((u) => (
        <optgroup key={u.id} label={u.nome}>
          <option value={`u:${u.id}`}>
            {u.nome}
            {u.arquivado ? " (arquivada)" : ""}: a unidade toda
          </option>
          {u.edificacoes.map((e) => (
            <option key={e.id} value={`p:${e.id}`}>
              {e.nome}
              {e.arquivado ? " (arquivado)" : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

/** O id da pessoa aberta, como veio do endereço: só passa id de verdade. */
const lerPessoa = (valor: string | null) =>
  lerEstadoDePessoas({ pessoa: valor ?? undefined }).pessoa;

// Os grupos da lista antiga viraram este filtro. "Aguardando senha" é o que o
// Master procura: quem foi cadastrado por CPF e ainda espera a senha (T-128).
const SITUACOES_DO_FILTRO: [
  NonNullable<EstadoDePessoas["situacao"]>,
  string,
][] = [
  ["atencao", "Precisam de atenção"],
  ["aguardando-senha", "Aguardando senha"],
  ["esperam", "Ainda não entraram"],
  ["ativas", "Ativas"],
  ["suspensas", "Suspensas"],
];

function OpcoesDeSituacao() {
  return (
    <>
      <option value="">Todas as situações</option>
      {SITUACOES_DO_FILTRO.map(([valor, nome]) => (
        <option key={valor} value={valor}>
          {nome}
        </option>
      ))}
    </>
  );
}
const lerSituacao = (valor: string) =>
  SITUACOES_DO_FILTRO.find(([v]) => v === valor)?.[0] ?? null;

function OpcoesDeCargo({ cargos }: { cargos: OpcoesDeFiltro["cargos"] }) {
  return (
    <>
      <option value="">Todos os cargos</option>
      {cargos.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
        </option>
      ))}
    </>
  );
}

/**
 * Depois de uma ação a pessoa muda de grupo e a linha é refeita, com outro
 * "⋯": o foco cai no corpo. Enquanto ficar solto, vai para `alvo`, até a
 * pessoa mexer em algo. A lista pode chegar antes ou depois da resposta.
 */
function segurarFoco(alvo: () => HTMLElement | null | undefined) {
  const devolver = () => {
    const com = document.activeElement;
    if (com && com !== document.body && com.getClientRects().length) return;
    alvo()?.focus();
  };
  const olho = new MutationObserver(devolver);
  const parar = () => {
    olho.disconnect();
    clearTimeout(prazo);
    removeEventListener("pointerdown", parar, true);
    removeEventListener("keydown", parar, true);
  };
  const prazo = setTimeout(parar, 8000);
  addEventListener("pointerdown", parar, true);
  addEventListener("keydown", parar, true);
  olho.observe(document.body, { childList: true, subtree: true });
  devolver();
}

/**
 * QUEM ABRIU A JANELA, NA FORMA DE AGORA. A lista tem duas formas (cartões no
 * celular, tabela no computador) e só uma fica montada: girar o aparelho com
 * a janela aberta tira da página o botão que a abriu, e o foco devolvido a
 * ele caía no corpo. A `Dialogo` procura um par pelo NOME, e aqui não acha:
 * o botão do cartão se chama pelo nome, cargo e etiqueta, e o da tabela só
 * pelo nome. A tela sabe mais: a linha traz o id da pessoa (`data-linha`).
 * Devolve o mesmo botão (o do nome ou o "⋯") da MESMA pessoa na forma que
 * está à vista. Pelo id, e nunca pelo nome: com duas pessoas de nome igual o
 * foco não vai para a outra. Sem a linha à vista, devolve o que recebeu.
 */
function naFormaDeAgora(foco: HTMLElement | null): HTMLElement | null {
  if (!foco || (foco.isConnected && foco.getClientRects().length > 0)) {
    return foco;
  }
  // O botão saiu da página junto com a linha: ela ainda diz de quem era.
  const id = foco.closest<HTMLElement>("[data-linha]")?.dataset.linha;
  const qual = foco.matches("[data-abre]")
    ? "[data-abre]"
    : foco.matches("[aria-haspopup=menu]")
      ? "[aria-haspopup=menu]"
      : null;
  if (!id || !qual) return foco;
  const naTela = [
    ...document.querySelectorAll<HTMLElement>(
      `[data-moldura-da-lista] [data-linha="${CSS.escape(id)}"] ${qual}`,
    ),
  ].find((e) => e.getClientRects().length > 0);
  return naTela ?? foco;
}

/** O que se pode fazer com a pessoa, e o que dela está pendente. */
function acoesDe(pessoa: Pessoa, poderes: Poderes) {
  const ehConvite = pessoa.tipo === "convite";
  const reenvia = ehConvite && poderes.convidar;
  // Só o Master, e o servidor já diz para quem (T-128).
  const geraSenha = pessoa.podeGerarSenha;
  const pendencia =
    reenvia &&
    (pessoa.situacao === "convite-vencido" ||
      pessoa.situacao === "convite-nao-enviado")
      ? ("reenviar" as const)
      : geraSenha &&
          (pessoa.situacao === "senha-vencida" ||
            pessoa.situacao === "aguardando-senha")
        ? ("senha" as const)
        : null;
  // O cargo de um convite só muda quem atribui na empresa inteira.
  const mudaCargo = ehConvite ? poderes.atribuirNaEmpresa : poderes.atribuir;
  const alguma =
    mudaCargo ||
    reenvia ||
    geraSenha ||
    pessoa.podeSuspender ||
    pessoa.podeReativar;
  return { reenvia, geraSenha, mudaCargo, pendencia, alguma };
}

function Linha({
  pessoa,
  poderes,
  item,
  colunas,
  abrir,
  abrirPessoa,
  aoFalhar,
  voltar,
}: {
  pessoa: Pessoa;
  poderes: Poderes;
  /** No celular: item de duas linhas no lugar da linha de tabela. */
  item: boolean;
  colunas: { contato: boolean; pendencia: boolean; acoes: boolean };
  abrir: (aberto: Aberto) => void;
  abrirPessoa: (pessoa: Pessoa, foco: HTMLElement | null) => void;
  aoFalhar: (erro?: string) => void;
  /** Leva o foco de volta à pessoa. */
  voltar: () => void;
}) {
  const recado = useRecado();
  const mais = useRef<HTMLButtonElement>(null);
  const nome = useRef<HTMLButtonElement>(null);
  const reenvio = useEnvio(reenviarConvite, () => {
    aoFalhar(undefined);
    recado(`Convite reenviado para ${pessoa.nome}.`);
    voltar();
  });
  const novo = useItemNovo(pessoa.id);
  const { reenvia, geraSenha, mudaCargo, pendencia, alguma } = acoesDe(
    pessoa,
    poderes,
  );

  // A recusa aparece acima da lista: o recado só confirma.
  const antesDeReenviar = useRecusa(reenvio, aoFalhar);
  const reenviar = (origem: HTMLElement | null) => {
    antesDeReenviar(origem, mais.current);
    const dados = new FormData();
    dados.set("conviteId", pessoa.id);
    reenvio.enviar(dados);
  };

  const itemCargo = mudaCargo && (
    <ItemDoMenu
      key="cargo"
      onSelect={() => abrir({ o: "cargo", pessoa, foco: mais.current })}
    >
      <ShieldCheck aria-hidden="true" />
      {semCargo(pessoa) ? "Dar cargo" : "Mudar cargo"}
    </ItemDoMenu>
  );
  const itemReenviar = reenvia && (
    <ItemDoMenu key="reenviar" onSelect={() => reenviar(mais.current)}>
      <Mail aria-hidden="true" />
      Reenviar convite
    </ItemDoMenu>
  );
  const itemSenha = geraSenha && (
    <ItemDoMenu
      key="senha"
      onSelect={() => abrir({ o: "senha", pessoa, foco: mais.current })}
    >
      <KeyRound aria-hidden="true" />
      {pessoa.situacao === "aguardando-senha"
        ? "Gerar senha provisória"
        : "Gerar nova senha provisória"}
    </ItemDoMenu>
  );
  // A pendência vem primeiro no "⋯": em tela estreita a coluna do botão dela
  // não aparece, e é por aqui que se resolve.
  const comuns = (
    pendencia === "reenviar"
      ? [itemReenviar, itemCargo, itemSenha]
      : pendencia === "senha"
        ? [itemSenha, itemCargo, itemReenviar]
        : [itemCargo, itemReenviar, itemSenha]
  ).filter(Boolean);
  const perigosos = pessoa.podeSuspender || reenvia;
  const menu = alguma && (
    <Menu
      gatilho={
        <BotaoIcone
          ref={mais}
          aria-label={`Mais ações de ${pessoa.nome}`}
          // Na tabela o botão tem a altura do pequeno, para caber na linha.
          className={cn("scroll-mt-12", !item && "size-pequeno")}
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </BotaoIcone>
      }
    >
      {comuns}
      {pessoa.podeReativar && (
        <ItemDoMenu
          onSelect={() => abrir({ o: "reativar", pessoa, foco: mais.current })}
        >
          <UserCheck aria-hidden="true" />
          Reativar acesso
        </ItemDoMenu>
      )}
      {perigosos && (comuns.length > 0 || pessoa.podeReativar) && (
        <SeparadorDoMenu />
      )}
      {pessoa.podeSuspender && (
        <ItemDoMenu
          className="text-vencido"
          onSelect={() => abrir({ o: "suspender", pessoa, foco: mais.current })}
        >
          <Ban aria-hidden="true" />
          Suspender acesso
        </ItemDoMenu>
      )}
      {reenvia && (
        <ItemDoMenu
          className="text-vencido"
          onSelect={() => abrir({ o: "cancelar", pessoa, foco: mais.current })}
        >
          <Trash2 aria-hidden="true" />
          Cancelar convite
        </ItemDoMenu>
      )}
    </Menu>
  );

  if (item) {
    // Uma etiqueta só: a situação que pede atenção; sem ela, o treinamento.
    const etiqueta =
      situacaoDe(pessoa) !== "ativo" ? (
        <SituacaoDaPessoa pessoa={pessoa} />
      ) : pessoa.treinamento?.situacao ? (
        <TreinamentoDaPessoa treinamento={pessoa.treinamento} />
      ) : null;
    const segunda = semCargo(pessoa)
      ? (contatoDe(pessoa) ?? "Sem cargo")
      : `${cargosDe(pessoa)} · ${lugaresDe(pessoa)}`;
    return (
      <li
        data-linha={pessoa.id}
        className={cn(
          "flex items-center border-b border-borda last:border-b-0",
          novo && "animate-acender",
        )}
      >
        <button
          ref={nome}
          type="button"
          data-abre
          onClick={() => abrirPessoa(pessoa, nome.current)}
          className="grid min-h-16 min-w-0 flex-1 grid-cols-1 content-center px-4 py-2 text-left hover:bg-recuado"
        >
          {/* Cada coisa na sua linha: o nome, o cargo com o alcance, e a
              etiqueta embaixo. Ao lado da etiqueta, no celular, sobrava só
              "Brigadista · …" do cargo. */}
          <span className="truncate font-medium">{pessoa.nome}</span>
          <span className="truncate text-leitura text-apoio">{segunda}</span>
          {etiqueta && (
            <span className="mt-1 justify-self-start">{etiqueta}</span>
          )}
        </button>
        {menu && <span className="shrink-0 pr-1">{menu}</span>}
      </li>
    );
  }

  const rotuloDaPendencia =
    pendencia === "reenviar"
      ? "Reenviar"
      : pessoa.situacao === "aguardando-senha"
        ? "Gerar senha"
        : "Nova senha";
  return (
    <tr
      data-linha={pessoa.id}
      className={cn(TR, "cursor-pointer", novo && "animate-acender")}
      // A linha inteira abre a pessoa; os botões de dentro fazem o que é deles.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, a, [role=menu]")) return;
        nome.current?.focus();
        abrirPessoa(pessoa, nome.current);
      }}
    >
      <td className={cn(TD, "truncate")}>
        <button
          ref={nome}
          type="button"
          data-abre
          onClick={() => abrirPessoa(pessoa, nome.current)}
          className="max-w-full truncate rounded-md text-left align-middle font-medium"
        >
          {pessoa.nome}
        </button>
      </td>
      {colunas.contato && (
        <td className={cn(TD, DE_1280, "truncate text-apoio tabular-nums")}>
          {contatoDe(pessoa) ?? (
            // O CPF só vem para o Master: a conta por CPF tem um, e não se diz
            // que ela não tem.
            <Traco
              quer={
                pessoa.acesso === "cpf" ? "entra com CPF" : "sem e-mail nem CPF"
              }
            />
          )}
        </td>
      )}
      <td className={cn(TD, DE_1024, "truncate")} title={cargosDe(pessoa)}>
        {semCargo(pessoa) ? <Traco quer="sem cargo" /> : cargosDe(pessoa)}
      </td>
      <td className={cn(TD, "truncate")} title={lugaresDe(pessoa)}>
        {semCargo(pessoa) ? <Traco quer="sem lugar" /> : lugaresDe(pessoa)}
      </td>
      <td className={TD}>
        <TreinamentoDaPessoa treinamento={pessoa.treinamento} />
      </td>
      <td className={cn(TD, DE_1280, "text-right tabular-nums")}>
        {pessoa.treinamento?.venceEm ? (
          dataCurta(pessoa.treinamento.venceEm)
        ) : (
          <Traco quer="sem validade" />
        )}
      </td>
      <td className={TD}>
        <SituacaoDaPessoa pessoa={pessoa} />
      </td>
      {colunas.pendencia && (
        <td className={cn(TD, DE_1280)}>
          {pendencia && (
            <Botao
              variante="secundario"
              tamanho="pequeno"
              // Com menos folga em cima e embaixo a letra de leitura cabe nos
              // 32 do botão pequeno: fica da altura do "⋯" ao lado (era 34).
              // O "!" é porque a folga do tamanho vem depois na folha.
              className="w-full py-0.5! whitespace-nowrap"
              noLugar
              carregando={pendencia === "reenviar" && reenvio.enviando}
              aria-label={
                pendencia === "reenviar"
                  ? `Reenviar convite para ${pessoa.nome}`
                  : pessoa.situacao === "aguardando-senha"
                    ? `Gerar senha para ${pessoa.nome}`
                    : `Gerar nova senha para ${pessoa.nome}`
              }
              onClick={(e) =>
                pendencia === "reenviar"
                  ? reenviar(e.currentTarget)
                  : abrir({ o: "senha", pessoa, foco: e.currentTarget })
              }
            >
              {rotuloDaPendencia}
            </Botao>
          )}
        </td>
      )}
      {colunas.acoes && <td className={cn(TD, "px-1 text-center")}>{menu}</td>}
    </tr>
  );
}

// Marca, no histórico, a entrada que a janela da senha empilhou.
const ENTRADA_DA_SENHA = "janelaDaSenha";

function NovaSenha({
  aberto,
  aoFechar,
}: {
  aberto: Aberto;
  aoFechar: () => void;
}) {
  const { pessoa, foco } = aberto;
  const { estado, recusa, enviando, enviar } = useEnvio(gerarNovaSenha);
  const primeiro = pessoa.nome.split(/\s+/)[0];
  // Quem nunca teve senha entregue não tem "senha atual" nem aparelho.
  const semNenhuma = pessoa.situacao === "aguardando-senha";

  // A senha só aparece uma vez, e o "voltar" do navegador sairia da tela com
  // ela. Ao gerar, a janela ganha uma entrada no histórico: o "voltar" cai na
  // mesma página e é desfeito. Sem envio nem senha, ele fecha a janela.
  const empilhou = useRef(false);
  const vivo = useRef({ presa: false, aoFechar });
  vivo.current = { presa: enviando || Boolean(estado.senha), aoFechar };
  useEffect(() => {
    const aoAndar = () => {
      if (!empilhou.current || window.history.state?.[ENTRADA_DA_SENHA]) return;
      if (vivo.current.presa) {
        window.history.forward();
        return;
      }
      empilhou.current = false;
      vivo.current.aoFechar();
    };
    window.addEventListener("popstate", aoAndar);
    return () => window.removeEventListener("popstate", aoAndar);
  }, []);
  const fechar = () => {
    if (empilhou.current) {
      empilhou.current = false;
      window.history.back();
    }
    aoFechar();
  };

  return (
    <Dialogo
      travaNoEnvio
      // Recarregar ou fechar a aba também perderia a senha.
      seguraAba={enviando || Boolean(estado.senha)}
      avisoDeDemora="Ainda estamos gerando a senha. Se fechar, ela não aparece: gere outra na lista de pessoas."
      alerta
      aberto
      // Com a senha na tela, só o botão fecha: Esc a perderia sem querer.
      aoFechar={() => !estado.senha && fechar()}
      devolverFocoA={foco}
      titulo={
        estado.senha
          ? `A senha ${semNenhuma ? "" : "nova "}de ${primeiro} está pronta`
          : `Gerar ${semNenhuma ? "a senha de" : "nova senha para"} ${primeiro}?`
      }
      texto={
        estado.senha
          ? "Entregue esta senha à própria pessoa, em particular."
          : semNenhuma
            ? "Sem a senha a pessoa não consegue entrar."
            : "A senha atual para de funcionar e a pessoa sai de todos os aparelhos."
      }
    >
      {estado.senha ? (
        <>
          <SenhaProvisoria senha={estado.senha} />
          <BotoesDoDialogo>
            <Botao tamanho="grande" onClick={fechar}>
              Já anotei a senha
            </Botao>
          </BotoesDoDialogo>
        </>
      ) : (
        <>
          <AvisoDeErro mensagem={recusa} resposta={estado} />
          <BotoesDoDialogo>
            <Botao
              tamanho="grande"
              carregando={enviando}
              onClick={() => {
                const dados = new FormData();
                dados.set("membroId", pessoa.id);
                if (!empilhou.current) {
                  empilhou.current = true;
                  window.history.pushState(
                    { [ENTRADA_DA_SENHA]: true },
                    "",
                    window.location.href,
                  );
                }
                enviar(dados);
              }}
            >
              Gerar senha
            </Botao>
            <BotaoQueFecha
              variante="secundario"
              tamanho="grande"
              disabled={enviando}
              onClick={fechar}
            >
              Cancelar
            </BotaoQueFecha>
          </BotoesDoDialogo>
        </>
      )}
    </Dialogo>
  );
}

/** Suspender tira a pessoa desta empresa na hora; reativar devolve. */
function Acesso({
  aberto,
  aoFechar,
}: {
  aberto: Aberto;
  aoFechar: () => void;
}) {
  const { pessoa, foco } = aberto;
  const suspende = aberto.o === "suspender";
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio(
    suspende ? suspenderPessoa : reativarPessoa,
    (r) => {
      recado(r.aviso ?? (suspende ? "Acesso suspenso." : "Acesso reativado."));
      aoFechar();
    },
  );
  const primeiro = pessoa.nome.split(/\s+/)[0];

  return (
    <Dialogo
      travaNoEnvio
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={
        suspende
          ? `Suspender o acesso de ${primeiro}?`
          : `Reativar o acesso de ${primeiro}?`
      }
      texto={
        suspende
          ? "A pessoa sai de todos os aparelhos e não entra mais nesta empresa até ser reativada. O histórico dela continua. Os convites que ela enviou e ainda não foram aceitos deixam de valer."
          : "A pessoa volta a entrar nesta empresa com a mesma senha e os mesmos cargos."
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        <Botao
          tamanho="grande"
          variante={suspende ? "perigo" : "primario"}
          carregando={enviando}
          onClick={() => {
            const dados = new FormData();
            dados.set("membroId", pessoa.id);
            enviar(dados);
          }}
        >
          {suspende ? "Suspender acesso" : "Reativar acesso"}
        </Botao>
        <BotaoQueFecha
          variante="secundario"
          tamanho="grande"
          disabled={enviando}
          onClick={aoFechar}
        >
          Cancelar
        </BotaoQueFecha>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

function CancelarConvite({
  aberto,
  aoFechar,
  aoCancelar,
}: {
  aberto: Aberto;
  aoFechar: () => void;
  aoCancelar: () => void;
}) {
  const { pessoa, foco } = aberto;
  const recado = useRecado();
  const { estado, recusa, enviando, enviar } = useEnvio(
    cancelarConvite,
    (r) => {
      recado(r.aviso ?? "Convite cancelado.");
      aoCancelar();
      aoFechar();
    },
  );

  return (
    <Dialogo
      travaNoEnvio
      alerta
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={`Cancelar o convite de ${pessoa.nome.split(/\s+/)[0]}?`}
      texto="O link enviado deixa de funcionar e a pessoa sai da lista."
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <BotoesDoDialogo>
        <Botao
          variante="perigo"
          tamanho="grande"
          carregando={enviando}
          onClick={() => {
            const dados = new FormData();
            dados.set("conviteId", pessoa.id);
            enviar(dados);
          }}
        >
          <Trash2 className="size-5 shrink-0" aria-hidden="true" />
          Cancelar convite
        </Botao>
        <BotaoQueFecha
          variante="secundario"
          tamanho="grande"
          disabled={enviando}
          onClick={aoFechar}
        >
          Voltar
        </BotaoQueFecha>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

export function ListaDePessoas({
  resultado,
  estado,
  porPagina,
  cargos,
  lugares,
  poderes,
  adicionar,
  arvore,
}: {
  resultado: Resultado;
  /** O que o servidor leu do endereço para montar esta página. */
  estado: EstadoDePessoas;
  porPagina: number;
  /** Os cargos que quem pede pode dar: para as janelas de cargo. */
  cargos: CargoDaTela[];
  lugares: LugaresParaCargo;
  poderes: Poderes;
  /**
   * O que a janela de adicionar precisa. Só vem quando o endereço pede a
   * janela (`?adicionar=uma`) e quem pede pode adicionar.
   */
  adicionar: DadosParaAdicionar | null;
  /** A brigada por lugar, com as contagens. Só vem na aba Brigada. */
  arvore: ArvoreDaBrigada | null;
}) {
  const { itens, total, abas, opcoes } = resultado;
  const router = useRouter();
  const { celular, mesa, naoSabe, soNoCelular, soNaMesa } = useDuasFormas();
  const [indo, transicao] = useTransition();
  // A aba troca na hora do clique; a lista chega logo depois.
  const [aba, verAba] = useOptimistic(resultado.aba);
  const [aberto, setAberto] = useState<Aberto>();
  const [falha, setFalha] = useState<string>();
  const [filtrando, setFiltrando] = useState(false);
  /** O convite cancelado e o lugar que a linha dele ocupava. */
  const [cancelado, setCancelado] = useState<{ id: string; lugar: number }>();
  const tudo = useRef<HTMLDivElement>(null);

  // O estado mais novo, para o que roda depois (a espera da busca).
  const atual = useRef(estado);
  atual.current = estado;

  // A LISTA A CAMINHO: o estado que a última ida ao servidor pediu e que
  // ainda não chegou. Quem abre ou fecha a ficha nesse meio-tempo precisa
  // saber para onde a lista estava indo (ver `abrirPessoa`).
  const destino = useRef<EstadoDePessoas | null>(null);
  useEffect(() => {
    // A ida terminou (chegou, ou foi trocada por outra que já terminou).
    if (!indo) destino.current = null;
  }, [indo]);

  /** Muda a lista: vai ao servidor. Aba, busca ou filtro voltam à página 1. */
  const ir = (
    muda: Partial<EstadoDePessoas>,
    como: "push" | "replace" = "push",
  ) => {
    const para: EstadoDePessoas = {
      ...atual.current,
      pagina: 0,
      ...muda,
      pessoa: null,
      porLugar: false,
    };
    destino.current = para;
    transicao(() => {
      if (muda.aba) verAba(muda.aba);
      router[como](enderecoDePessoas(para), { scroll: false });
    });
  };

  // A busca espera a pessoa parar de digitar. Só letras vão para o endereço:
  // um CPF digitado aqui não pode parar no histórico do navegador (o servidor
  // também recusa, isto é só para nem sair daqui).
  const [texto, setTexto] = useState(estado.busca);
  const enviada = useRef(estado.busca);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // Só quando a busca mudou por fora (o "Limpar", o voltar do navegador).
    if (estado.busca === enviada.current) return;
    // A lista que chegou é a de uma entrada velha do histórico e a certa já
    // está a caminho (ver `acertarALista`): o campo espera por ela.
    if (destino.current && daLista(destino.current) !== daLista(atual.current))
      return;
    enviada.current = estado.busca;
    setTexto(estado.busca);
  }, [estado.busca]);
  useEffect(() => () => clearTimeout(espera.current), []);
  const buscar = (valor: string) => {
    setTexto(valor);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => {
      const limpa = lerBusca(valor.replace(/\d/g, ""));
      if (limpa === atual.current.busca) return;
      enviada.current = limpa;
      ir({ busca: limpa }, "replace");
    }, 350);
  };
  const limpar = () => {
    clearTimeout(espera.current);
    enviada.current = "";
    setTexto("");
    ir({ ...PESSOAS_SEM_FILTRO, aba: atual.current.aba });
  };

  // A PESSOA NA JANELA. O id fica no endereço (a janela tem link), mas trocar
  // só ele não vai ao servidor: `pushState` muda o endereço sem reler a lista.
  // A página nunca lê a ficha por esse id; quem pede é a janela, depois de
  // montada (ver janela-da-pessoa.tsx).
  const parametros = useSearchParams();
  const doEndereco = lerPessoa(parametros.get("pessoa"));
  // Quem está aberto mora no estado da tela; o endereço acompanha. Só ler o
  // endereço não basta: depois de a lista ser relida com a janela aberta
  // (salvar um cargo faz isso), o roteador deixa de avisar o `pushState`
  // seguinte, e a janela não abriria.
  const [naJanela, setNaJanela] = useState(doEndereco);
  // O endereço mudou por fora (link, redirecionamento): a tela segue.
  useEffect(() => setNaJanela(doEndereco), [doEndereco]);
  // "Voltar" e "avançar" do navegador: vale o que o endereço diz agora.
  // A entrada de agora do histórico é a de uma ficha que esta tela pôs por
  // cima da lista? Quem anota é quem mexe no histórico (abrir, "voltar",
  // "avançar"), e não o desenho da tela: no "voltar" o roteador redesenha
  // antes de este ouvinte rodar, e o estado já diria que não há ficha.
  const fichaPorCima = useRef(false);
  // E a lista que a tela mostra (ou está buscando) por baixo dessa ficha.
  const sobAFicha = useRef<EstadoDePessoas | null>(null);
  useEffect(() => {
    // Ao chegar (recarregou com a ficha aberta): o navegador guardou a marca,
    // e o endereço da ficha traz a lista dela.
    const aqui = lerOEndereco();
    fichaPorCima.current = estaPorCima() && !!aqui.pessoa;
    sobAFicha.current = aqui.pessoa ? aqui : null;
  }, []);
  /** A ficha foi fechada pelo botão: o "voltar" que vem é o dela. */
  const fechando = useRef(false);
  const acertarALista = useRef(() => {});
  useEffect(() => {
    const aoAndar = () => {
      const agora = lerPessoa(
        new URL(window.location.href).searchParams.get("pessoa"),
      );
      // Saiu de uma entrada que esta tela pôs por cima da lista?
      const fechouAFicha = !agora && (fechando.current || fichaPorCima.current);
      fechando.current = false;
      fichaPorCima.current = !!agora && estaPorCima();
      // "Avançar" para a ficha: a lista dela é a do endereço dela.
      if (agora) sobAFicha.current = lerOEndereco();
      setNaJanela(agora);
      if (fechouAFicha) acertarALista.current();
    };
    window.addEventListener("popstate", aoAndar);
    return () => window.removeEventListener("popstate", aoAndar);
  }, []);
  const origem = useRef<HTMLElement | null>(null);
  // A pessoa cuja janela ESTA tela abriu, com uma entrada nova no histórico.
  // Fechar desfaz essa entrada, em vez de deixar para trás um "voltar" que
  // não muda nada. Quem chegou pelo link não tem entrada a desfazer.
  // A entrada leva também uma marca (`POR_CIMA`), que o navegador guarda com
  // ela: depois de recarregar a página ou de "avançar", a memória desta tela
  // se foi, mas a marca continua dizendo que por baixo está a lista.
  const empurrada = useRef<string | null>(null);
  useEffect(() => {
    // O "voltar" do navegador fechou a janela: a entrada já se foi.
    if (!naJanela) empurrada.current = null;
  }, [naJanela]);
  // A lista trocou de forma (cruzou o corte de largura) com uma janela
  // aberta: quem a abriu passa a ser o botão da mesma pessoa na forma nova.
  // Aqui, depois de a forma nova estar na página e antes de a janela fechar.
  const [, redesenhar] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada troca de forma, que é o que `celular` e `mesa` dizem.
  useLayoutEffect(() => {
    const novo = naFormaDeAgora(origem.current);
    if (novo !== origem.current) {
      origem.current = novo;
      // A janela lê quem abriu ao ser desenhada: desenha de novo.
      redesenhar((n) => n + 1);
    }
    setAberto((a) => {
      if (!a) return a;
      const foco = naFormaDeAgora(a.foco);
      return foco === a.foco ? a : { ...a, foco };
    });
  }, [celular, mesa]);
  // A FICHA ABERTA COM A LISTA AINDA A CAMINHO (busca, aba, filtro, página).
  // A ficha entra no histórico com `pushState`, e isso faz o roteador largar
  // a ida ao servidor que estava em curso: a lista pedida nunca chegava, e o
  // campo de busca seguia mostrando o que a lista não filtrava.
  //
  // A regra: a ficha SEMPRE ganha a entrada dela na hora, para um "voltar"
  // sempre a fechar e a pessoa continuar em Pessoas. A ida largada é refeita
  // em seguida, por cima da entrada da ficha: quando chega, o endereço traz
  // o filtro e a ficha. A entrada de BAIXO ficou com a lista de antes; quem
  // a acerta é `acertarALista`, quando a ficha fecha.
  const abrirPessoa = (pessoa: Pessoa, foco: HTMLElement | null) => {
    origem.current = foco;
    // Convite não é pessoa da empresa e não tem ficha: abre sem endereço.
    if (pessoa.tipo === "convite") {
      setAberto({ o: "convite", pessoa, foco });
      return;
    }
    // Para onde a lista estava indo: a ida em curso, mais o que foi digitado
    // e ainda esperava a pessoa parar. A busca é lida como o endereço a lê
    // (sem algarismos nem pontuação): "Carla." e "Carla" são a mesma busca.
    let para = destino.current ?? atual.current;
    const digitada = lerEstadoDePessoas({ busca: texto }).busca;
    if (digitada !== para.busca) para = { ...para, busca: digitada, pagina: 0 };
    // A busca na espera não parte mais sozinha: levaria o endereço da ficha.
    clearTimeout(espera.current);
    empurrada.current = pessoa.id;
    setNaJanela(pessoa.id);
    window.history.pushState(
      { ...POR_CIMA },
      "",
      enderecoDePessoas({ ...atual.current, pessoa: pessoa.id }),
    );
    fichaPorCima.current = true;
    sobAFicha.current = para;
    if (daLista(para) === daLista(atual.current)) return;
    const alvo = para;
    enviada.current = alvo.busca;
    destino.current = alvo;
    transicao(() => {
      if (alvo.aba !== atual.current.aba) verAba(alvo.aba);
      router.replace(
        enderecoDePessoas({ ...alvo, pessoa: pessoa.id, porLugar: false }),
        { scroll: false },
      );
    });
  };
  // A ida refeita trocou a entrada da ficha pela dela, e a marca se foi:
  // volta, para a tela saber, até depois de recarregar, que por baixo há
  // uma lista.
  useEffect(() => {
    if (!naJanela || empurrada.current !== naJanela || estaPorCima()) return;
    // Só na entrada da própria ficha: logo depois de um "voltar" a tela ainda
    // pode se desenhar uma vez com a ficha, já sobre a entrada da lista.
    const aqui = lerOEndereco();
    if (aqui.pessoa !== naJanela) return;
    // O endereço é o mesmo, dito de novo pelo montador: só a marca muda.
    window.history.replaceState(
      { ...window.history.state, ...POR_CIMA },
      "",
      enderecoDePessoas(aqui),
    );
  });
  // A FICHA FECHOU E A ENTRADA DE BAIXO É A LISTA DE ANTES. Se a lista mudou
  // (ou estava mudando) com a ficha aberta, a de baixo não é a que a tela
  // mostrava: troca-se por ela. Com isso, campo e lista concordam, e nada
  // sobra no histórico. Na maior parte das vezes as duas são iguais e nada
  // acontece.
  acertarALista.current = () => {
    const quero = sobAFicha.current;
    sobAFicha.current = null;
    const aqui = lerOEndereco();
    if (!quero || daLista(aqui) === daLista(quero)) return;
    enviada.current = quero.busca;
    destino.current = quero;
    // Depois de o roteador terminar o "voltar" dele.
    setTimeout(() =>
      transicao(() => {
        if (quero.aba !== aqui.aba) verAba(quero.aba);
        router.replace(enderecoDePessoas(soALista(quero)), { scroll: false });
      }),
    );
  };
  // A PESSOA DA FICHA SAIU DA LISTA (a busca que chegou não a acha): não há
  // linha para o foco voltar, e ele caía no corpo da página. Vai para o
  // campo de busca, que é o que explica por que ela não está mais ali.
  const fichaDeAntes = useRef(naJanela);
  useEffect(() => {
    const id = fichaDeAntes.current;
    fichaDeAntes.current = naJanela;
    if (!id || naJanela) return;
    segurarFoco(() =>
      tudo.current?.querySelector(`[data-linha="${CSS.escape(id)}"]`)
        ? null
        : tudo.current?.querySelector<HTMLElement>("input[name=busca]"),
    );
  }, [naJanela]);
  const fecharJanela = () => {
    setNaJanela(null);
    if ((naJanela && empurrada.current === naJanela) || estaPorCima()) {
      empurrada.current = null;
      fechando.current = true;
      window.history.back();
      return;
    }
    window.history.replaceState(
      null,
      "",
      enderecoDePessoas({ ...atual.current, pessoa: null }),
    );
  };

  // A JANELA "POR LUGAR" (só na aba Brigada). A árvore já veio com a página:
  // abrir e fechar não vão ao servidor, só mexem no endereço, como a janela
  // da pessoa. Escolher um lugar filtra a lista, e aí sim vai.
  const [porLugar, setPorLugar] = useState(estado.porLugar);
  useEffect(() => setPorLugar(estado.porLugar), [estado.porLugar]);
  useEffect(() => {
    const aoAndar = () =>
      setPorLugar(
        new URL(window.location.href).searchParams.get("por-lugar") === "1",
      );
    window.addEventListener("popstate", aoAndar);
    return () => window.removeEventListener("popstate", aoAndar);
  }, []);
  const abriuPorLugar = useRef(false);
  const focoDePorLugar = useRef<HTMLElement | null>(null);
  const abrirPorLugar = (foco: HTMLElement | null) => {
    focoDePorLugar.current = foco;
    abriuPorLugar.current = true;
    setPorLugar(true);
    window.history.pushState(
      { ...POR_CIMA },
      "",
      enderecoDePessoas({ ...atual.current, pessoa: null, porLugar: true }),
    );
  };
  const fecharPorLugar = () => {
    setPorLugar(false);
    if (abriuPorLugar.current || estaPorCima()) {
      abriuPorLugar.current = false;
      window.history.back();
      return;
    }
    window.history.replaceState(
      null,
      "",
      enderecoDePessoas({ ...atual.current, porLugar: false }),
    );
  };
  /** Tocou num lugar (ou num cargo dele): a lista abre só com aquele recorte. */
  const escolherLugar = (recorte: RecorteDoLugar) => {
    abriuPorLugar.current = false;
    setPorLugar(false);
    // Busca e situação saem: o número do lugar é o total da lista que abre.
    enviada.current = "";
    setTexto("");
    ir({ ...PESSOAS_SEM_FILTRO, ...recorte });
  };
  const recorte = nomeDoRecorte(arvore?.nos ?? [], estado);

  // A JANELA DE ADICIONAR. Abre pelo endereço (`?adicionar=uma`), e essa troca
  // vai ao servidor: é quando a página busca os lugares do formulário.
  // Os dados da janela só vêm do servidor com ela aberta. Guardados aqui, a
  // janela continua montada depois de fechar: se o "voltar" do navegador a
  // fechou com um rascunho, o que foi digitado ainda está lá para perguntar.
  const [paraAdicionar, guardarParaAdicionar] = useState(adicionar);
  if (adicionar && adicionar !== paraAdicionar) guardarParaAdicionar(adicionar);
  const abriuAdicionar = useRef(false);
  const focoDeAdicionar = useRef<HTMLElement | null>(null);
  const [abrindo, esperarAdicionar] = useTransition();
  const abrirAdicionar = (foco: HTMLElement | null) => {
    focoDeAdicionar.current = foco;
    abriuAdicionar.current = true;
    esperarAdicionar(() => {
      router.push(
        enderecoDePessoas({ ...atual.current, pessoa: null, adicionar: "uma" }),
        { scroll: false },
      );
    });
  };
  const fecharAdicionar = (mudou: boolean) => {
    // Esta tela abriu: desfaz a entrada do histórico. A ação que adicionou já
    // avisou o servidor; o `refresh` garante a lista nova depois de voltar.
    if (abriuAdicionar.current) {
      abriuAdicionar.current = false;
      if (mudou) {
        window.addEventListener("popstate", () => router.refresh(), {
          once: true,
        });
      }
      window.history.back();
      return;
    }
    // Chegou pelo link: troca o endereço no lugar, sem empilhar nada.
    router.replace(enderecoDePessoas({ ...atual.current, adicionar: null }), {
      scroll: false,
    });
  };
  // A linha da pessoa aberta: a da página ou, para quem chegou pelo link com
  // a pessoa em outra página, a que o servidor mandou à parte (`aberta`).
  const daJanela = naJanela
    ? (itens.find((p) => p.tipo === "membro" && p.id === naJanela) ??
      (resultado.aberta?.id === naJanela ? resultado.aberta : undefined))
    : undefined;

  const titulo = () => {
    const h1 = tudo.current?.parentElement?.querySelector<HTMLElement>("h1");
    h1?.setAttribute("tabindex", "-1");
    return h1;
  };
  /** O "⋯" da pessoa; se ela saiu da lista, o de quem ficou no lugar. */
  const voltarA = (id: string, lugar: number) =>
    segurarFoco(() => {
      const linhas = [
        ...(tudo.current?.querySelectorAll<HTMLElement>("[data-linha]") ?? []),
      ];
      const linha =
        linhas.find((l) => l.dataset.linha === id) ??
        linhas[Math.min(lugar, linhas.length - 1)];
      return (
        linha?.querySelector<HTMLElement>("[aria-haspopup=menu]") ??
        linha?.querySelector<HTMLElement>("button") ??
        titulo()
      );
    });
  const fechar = () => {
    // Cancelar convite cuida do próprio foco, e a janela do convite não muda
    // nada. Fechar sem mudar não solta o foco: isto não faz nada.
    if (aberto && aberto.o !== "convite" && aberto.o !== "cancelar") {
      voltarA(aberto.pessoa.id, aberto.lugar ?? 0);
    }
    setAberto(undefined);
  };

  // A linha cancelada leva junto o botão que tinha o foco. Só depois de ela
  // sair o foco vai para a que subiu no lugar, ou para o título da página.
  useEffect(() => {
    if (!cancelado || itens.some((p) => p.id === cancelado.id)) return;
    const restantes =
      tudo.current?.querySelectorAll<HTMLElement>("[data-linha]");
    const linha = restantes?.[Math.min(cancelado.lugar, restantes.length - 1)];
    // O "⋯", que só abre o menu: no primeiro botão poderia estar "Reenviar
    // convite", e um Enter a mais mandaria o convite de outra pessoa.
    let alvo = linha?.querySelector<HTMLElement>("[aria-haspopup=menu]");
    if (!alvo) {
      alvo = tudo.current?.parentElement?.querySelector<HTMLElement>("h1");
      alvo?.setAttribute("tabindex", "-1");
    }
    alvo?.focus();
    setCancelado(undefined);
  }, [cancelado, itens]);

  const comFiltro =
    estado.busca !== "" ||
    estado.unidadeId !== null ||
    estado.edificacaoId !== null ||
    estado.cargoId !== null ||
    estado.situacao !== null ||
    estado.lugar !== null;
  const ligados =
    (estado.lugar || estado.unidadeId || estado.edificacaoId ? 1 : 0) +
    (estado.cargoId ? 1 : 0) +
    (estado.situacao ? 1 : 0);
  // Só você na empresa: a conta é a da aba "Todas" sem filtro nenhum.
  const soEu = !comFiltro && abas.todas === 1 && itens[0]?.euMesmo === true;
  const podeAdicionar = poderes.cadastrar || poderes.convidar;

  const acoes = itens.map((p) => acoesDe(p, poderes));
  const colunas = {
    // Quem decide se há contato é o servidor: se alguma linha trouxe, a
    // coluna existe, como na lista antiga. O poder entra para a coluna não
    // piscar entre as páginas de quem cadastra, convida ou dá cargo.
    contato:
      poderes.cadastrar ||
      poderes.convidar ||
      poderes.atribuir ||
      itens.some(contatoDe),
    pendencia: acoes.some((a) => a.pendencia),
    acoes: acoes.some((a) => a.alguma),
  };
  const quantasColunas =
    6 +
    Number(colunas.contato) +
    Number(colunas.pendencia) +
    Number(colunas.acoes);

  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const primeira = estado.pagina * porPagina + 1;

  const linha = (item: boolean) => (p: Pessoa, lugar: number) => (
    <Linha
      key={p.id}
      pessoa={p}
      poderes={poderes}
      item={item}
      colunas={colunas}
      abrir={(a) => setAberto({ ...a, lugar })}
      abrirPessoa={abrirPessoa}
      aoFalhar={setFalha}
      voltar={() => voltarA(p.id, lugar)}
    />
  );
  const vazio = (
    <>
      {comFiltro
        ? "Nenhuma pessoa com esses filtros."
        : "Ninguém nesta aba por enquanto."}{" "}
      {comFiltro && (
        <button
          type="button"
          onClick={limpar}
          className="rounded-md font-medium text-elo underline"
        >
          Limpar filtros
        </button>
      )}
    </>
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Pessoas"
        // Só você na lista: o estado vazio já traz os mesmos botões.
        primario={
          !soEu &&
          podeAdicionar && {
            rotulo: "Adicionar pessoa",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            fazer: abrirAdicionar,
          }
        }
        mais={
          !soEu && podeAdicionar
            ? [
                {
                  rotulo: "Adicionar várias",
                  icone: <UsersRound aria-hidden="true" />,
                  href: "/pessoas/adicionar-varias",
                },
              ]
            : []
        }
      />

      <div
        ref={tudo}
        data-pessoas
        className="@container/pessoas mt-4 grid grid-cols-1 gap-4"
      >
        {soEu ? (
          <EstadoVazio
            naLista
            icone={Users}
            titulo={
              podeAdicionar
                ? "Sua brigada começa aqui"
                : "Ainda não há outras pessoas"
            }
            texto={
              podeAdicionar
                ? "Convide por e-mail ou crie o acesso com CPF."
                : "Quem administra a empresa pode adicionar."
            }
          >
            {podeAdicionar ? (
              <>
                <Botao
                  carregando={abrindo}
                  onClick={(e) => abrirAdicionar(e.currentTarget)}
                >
                  <Plus aria-hidden="true" />
                  Adicionar pessoa
                </Botao>
                <Link
                  href="/pessoas/adicionar-varias"
                  className={classesDoBotao({ variante: "secundario" })}
                >
                  Adicionar várias
                </Link>
              </>
            ) : undefined}
          </EstadoVazio>
        ) : (
          <>
            <Abas valor={aba} aoMudar={(a) => ir({ aba: a as AbaDePessoas })}>
              <ListaDeAbas rotulo="Grupo de pessoas">
                {NOMES_DAS_ABAS.map(([valor, nome]) => (
                  <Aba key={valor} valor={valor} conta={abas[valor]}>
                    {nome}
                  </Aba>
                ))}
              </ListaDeAbas>
            </Abas>

            {/* A barra de filtros de toda lista: a busca fica com as casas que sobram, cada filtro com
                uma casa igual, e a linha fecha na borda. */}
            <BarraDeFiltros
              soBuscaNoCelular={naoSabe}
              data-filtros
              busca={
                // Só no celular a linha quebra (a busca em cima, os botões
                // dividindo a de baixo). Fora dele o botão nunca cai para
                // baixo do campo: é o campo que encolhe.
                <div className="flex gap-2 max-sm:flex-wrap">
                  <input
                    type="search"
                    name="busca"
                    aria-label="Buscar por nome"
                    placeholder="Buscar nome"
                    autoComplete="off"
                    value={texto}
                    onChange={(e) => buscar(e.target.value)}
                    className={cn(
                      CONTROLE,
                      "w-0 min-w-0 flex-1",
                      // No celular, com "Por lugar" e "Filtros" ao lado, a busca
                      // encolhia demais: fica com a linha inteira.
                      arvore && "max-sm:basis-full",
                    )}
                  />
                  {arvore && celular && (
                    <Botao
                      variante="secundario"
                      className={cn("shrink-0 max-sm:flex-1", soNoCelular)}
                      onClick={(e) => abrirPorLugar(e.currentTarget)}
                    >
                      <Network aria-hidden="true" />
                      Por lugar
                    </Botao>
                  )}
                  {celular && (
                    // No celular os filtros vão para uma folha, atrás deste botão.
                    <Botao
                      variante="secundario"
                      className={cn(
                        "shrink-0",
                        arvore && "max-sm:flex-1",
                        soNoCelular,
                      )}
                      onClick={() => setFiltrando(true)}
                    >
                      <ListFilter aria-hidden="true" />
                      Filtros{ligados > 0 ? ` (${ligados})` : ""}
                    </Botao>
                  )}
                </div>
              }
            >
              {mesa && (
                <>
                  {/* Fora do celular "Por lugar" tem a casa dele, do
                      tamanho das dos filtros: colado na busca, espremia o
                      campo quando a barra enchia. */}
                  {arvore && (
                    <Botao
                      variante="secundario"
                      className="w-full"
                      onClick={(e) => abrirPorLugar(e.currentTarget)}
                    >
                      <Network aria-hidden="true" />
                      Por lugar
                    </Botao>
                  )}
                  {opcoes.unidades.length > 0 && (
                    <Selecao
                      semRotulo
                      rotulo="Lugar"
                      value={lugarDe(estado)}
                      onChange={(e) => ir(lerLugar(e.target.value))}
                    >
                      <OpcoesDeLugar unidades={opcoes.unidades} />
                    </Selecao>
                  )}
                  <Selecao
                    semRotulo
                    rotulo="Cargo"
                    value={estado.cargoId ?? ""}
                    onChange={(e) => ir({ cargoId: e.target.value || null })}
                  >
                    <OpcoesDeCargo cargos={opcoes.cargos} />
                    <option value="sem">Sem cargo</option>
                  </Selecao>
                  <Selecao
                    semRotulo
                    rotulo="Situação"
                    value={estado.situacao ?? ""}
                    onChange={(e) =>
                      ir({ situacao: lerSituacao(e.target.value) })
                    }
                  >
                    <OpcoesDeSituacao />
                  </Selecao>
                  {comFiltro && (
                    <Botao
                      variante="secundario"
                      className="w-full"
                      onClick={limpar}
                    >
                      Limpar
                    </Botao>
                  )}
                </>
              )}
            </BarraDeFiltros>

            {/* O recorte de "Por lugar": só quem tem cargo dado no lugar em
                si. Fica à vista porque o filtro comum de lugar não o mostra. */}
            {recorte && (
              <p
                data-recorte
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-apoio"
              >
                <span>
                  Só quem tem cargo dado em{" "}
                  <strong className="font-medium text-tinta">{recorte}</strong>.
                </span>
                <Botao
                  variante="discreto"
                  onClick={() =>
                    ir({ lugar: null, unidadeId: null, edificacaoId: null })
                  }
                >
                  Ver a brigada toda
                </Botao>
              </p>
            )}

            <AvisoDeErro mensagem={falha} />

            <div
              data-moldura-da-lista
              aria-busy={indo || undefined}
              className={cn(
                "overflow-hidden rounded-cartao border border-borda bg-tela transition-opacity",
                indo && "opacity-60",
              )}
            >
              {celular &&
                (itens.length === 0 ? (
                  <p
                    className={cn(
                      "flex min-h-24 items-center justify-center px-4 text-center text-apoio",
                      soNoCelular,
                    )}
                  >
                    <span>{vazio}</span>
                  </p>
                ) : (
                  <ul aria-label="Pessoas" className={soNoCelular}>
                    {itens.map(linha(true))}
                  </ul>
                ))}
              {mesa && (
                <table className={cn(TABELA, soNaMesa)}>
                  <caption className="sr-only">Pessoas</caption>
                  <thead>
                    <tr>
                      <th className={TH}>Nome</th>
                      {colunas.contato && (
                        <th className={cn(TH, DE_1280, "w-64")}>
                          {itens.some((p) => p.cpf)
                            ? "E-mail ou CPF"
                            : "E-mail"}
                        </th>
                      )}
                      <th className={cn(TH, DE_1024, "w-48")}>Cargo</th>
                      <th className={cn(TH, "w-44")}>Lugar</th>
                      <th className={cn(TH, "w-40")}>Treinamento</th>
                      <th className={cn(TH, DE_1280, "w-28 text-right")}>
                        Validade
                      </th>
                      <th className={cn(TH, "w-52")}>Situação</th>
                      {colunas.pendencia && (
                        <th className={cn(TH, DE_1280, "w-36")}>
                          <span className="sr-only">Pendência</span>
                        </th>
                      )}
                      {colunas.acoes && (
                        <th className={cn(TH, "w-12 px-1")}>
                          <span className="sr-only">Ações</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {itens.length === 0 ? (
                      <tr>
                        <td
                          colSpan={quantasColunas}
                          className="h-24 px-4 text-center text-apoio"
                        >
                          {vazio}
                        </td>
                      </tr>
                    ) : (
                      itens.map(linha(false))
                    )}
                  </tbody>
                </table>
              )}
              <div
                data-rodape-da-lista
                className="flex items-center justify-between gap-4 border-t border-borda px-4 py-2 text-leitura"
              >
                <span className="text-apoio tabular-nums">
                  {total === 0
                    ? "0 de 0"
                    : `${primeira}–${primeira + itens.length - 1} de ${total}`}
                </span>
                <div className="flex items-center gap-2">
                  <BotaoIcone
                    aria-label="Página anterior"
                    className="size-pequeno"
                    disabled={estado.pagina === 0}
                    onClick={() => ir({ pagina: estado.pagina - 1 })}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                  </BotaoIcone>
                  <span className="w-28 text-center tabular-nums">
                    Página {Math.min(estado.pagina + 1, paginas)} de {paginas}
                  </span>
                  <BotaoIcone
                    aria-label="Próxima página"
                    className="size-pequeno"
                    disabled={!resultado.temMais}
                    onClick={() => ir({ pagina: estado.pagina + 1 })}
                  >
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </BotaoIcone>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Os mesmos filtros da barra, numa folha de baixo, para o celular. */}
      <Dialogo
        aberto={filtrando}
        aoFechar={() => setFiltrando(false)}
        largura="formulario"
        titulo="Filtros"
        rodape={
          <>
            <Botao variante="secundario" onClick={limpar}>
              Limpar filtros
            </Botao>
            <Botao onClick={() => setFiltrando(false)}>
              {total === 1 ? "Ver 1 resultado" : `Ver ${total} resultados`}
            </Botao>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4">
          {opcoes.unidades.length > 0 && (
            <Selecao
              rotulo="Lugar"
              value={lugarDe(estado)}
              onChange={(e) => ir(lerLugar(e.target.value))}
            >
              <OpcoesDeLugar unidades={opcoes.unidades} />
            </Selecao>
          )}
          <Selecao
            rotulo="Cargo"
            value={estado.cargoId ?? ""}
            onChange={(e) => ir({ cargoId: e.target.value || null })}
          >
            <OpcoesDeCargo cargos={opcoes.cargos} />
            <option value="sem">Sem cargo</option>
          </Selecao>
          <Selecao
            rotulo="Situação"
            value={estado.situacao ?? ""}
            onChange={(e) => ir({ situacao: lerSituacao(e.target.value) })}
          >
            <OpcoesDeSituacao />
          </Selecao>
        </div>
      </Dialogo>

      {naJanela && (
        <JanelaDaPessoa
          // Outra pessoa, outra janela: nada da ficha anterior fica na tela.
          key={naJanela}
          id={naJanela}
          pessoa={daJanela}
          aoFechar={fecharJanela}
          devolverFocoA={origem.current}
          acoes={
            daJanela &&
            acoesDe(daJanela, poderes).mudaCargo && (
              <Botao
                onClick={() => {
                  fecharJanela();
                  setAberto({
                    o: "cargo",
                    pessoa: daJanela,
                    foco: origem.current,
                    lugar: itens.indexOf(daJanela),
                  });
                }}
              >
                {semCargo(daJanela) ? "Dar cargo" : "Mudar cargo"}
              </Botao>
            )
          }
        />
      )}
      {arvore && (
        <JanelaPorLugar
          aberta={porLugar}
          aoFechar={fecharPorLugar}
          arvore={arvore}
          aoEscolher={escolherLugar}
          devolverFocoA={focoDePorLugar.current}
        />
      )}
      {paraAdicionar && (
        <JanelaDeAdicionar
          {...paraAdicionar}
          aberta={estado.adicionar === "uma"}
          aoFechar={fecharAdicionar}
          devolverFocoA={focoDeAdicionar.current}
        />
      )}
      {aberto?.o === "convite" && (
        <JanelaDaPessoa
          id={aberto.pessoa.id}
          pessoa={aberto.pessoa}
          aoFechar={fechar}
          devolverFocoA={aberto.foco}
          acoes={
            acoesDe(aberto.pessoa, poderes).mudaCargo && (
              <Botao onClick={() => setAberto({ ...aberto, o: "cargo" })}>
                {semCargo(aberto.pessoa) ? "Dar cargo" : "Mudar cargo"}
              </Botao>
            )
          }
        />
      )}
      {aberto?.o === "cargo" &&
        (aberto.pessoa.tipo === "membro" ? (
          <MudarCargos
            pessoa={aberto.pessoa}
            cargos={cargos}
            lugares={lugares}
            // Calculado no servidor, com a empresa inteira: a página só tem 50.
            ultimoMaster={aberto.pessoa.ultimoMaster}
            aoFechar={fechar}
            devolverFocoA={aberto.foco}
          />
        ) : (
          <MudarCargoDoConvite
            pessoa={aberto.pessoa}
            cargos={cargos}
            lugares={lugares}
            aoFechar={fechar}
            devolverFocoA={aberto.foco}
          />
        ))}
      {aberto?.o === "senha" && <NovaSenha aberto={aberto} aoFechar={fechar} />}
      {(aberto?.o === "suspender" || aberto?.o === "reativar") && (
        <Acesso aberto={aberto} aoFechar={fechar} />
      )}
      {aberto?.o === "cancelar" && (
        <CancelarConvite
          aberto={aberto}
          aoFechar={fechar}
          aoCancelar={() =>
            setCancelado({
              id: aberto.pessoa.id,
              lugar: itens.findIndex((p) => p.id === aberto.pessoa.id),
            })
          }
        />
      )}
    </>
  );
}
