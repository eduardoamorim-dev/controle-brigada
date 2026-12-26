"use client";

import {
  Ban,
  CircleAlert,
  CircleCheck,
  Clock,
  Ellipsis,
  KeyRound,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  cancelarConvite,
  gerarNovaSenha,
  reativarPessoa,
  reenviarConvite,
  suspenderPessoa,
} from "@/modulos/organizacoes/acoes";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import type { Pessoa } from "@/modulos/organizacoes/pessoas";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useItemNovo } from "@/ui/item-novo";
import {
  Celula,
  type Coluna,
  type Forma,
  type Grupo,
  ItemDaLista,
  LinhaDaTabela,
  Lista,
  NomeDaLinha,
  useOrdem,
} from "@/ui/lista";
import { ItemDoMenu, Menu, SeparadorDoMenu } from "@/ui/menu";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { TextoCortado } from "@/ui/texto-cortado";
import { useEnvio, useRecusa } from "../use-envio";
import { resumoDosCargos } from "./lugar";
import { MudarCargoDoConvite, MudarCargos } from "./mudar-cargo";
import { SenhaProvisoria } from "./senha-provisoria";
import type { CargoDaTela, Poderes } from "./tipos";

type Aberto = {
  o: "pessoa" | "cargo" | "senha" | "cancelar" | "suspender" | "reativar";
  pessoa: Pessoa;
  foco: HTMLElement | null;
  /** O lugar da linha na tela, para quando a pessoa sair da lista. */
  lugar?: number;
};

const semCargo = (p: Pessoa) => p.cargos.length === 0;
// Situações que pedem alguma coisa de quem cuida da equipe.
const PENDENTES: Pessoa["situacao"][] = [
  "convite-vencido",
  "convite-nao-enviado",
  "senha-vencida",
  "aguardando-senha",
];
const precisa = (p: Pessoa) => semCargo(p) || PENDENTES.includes(p.situacao);

const semAcento = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function Adicionar({ poderes }: { poderes: Poderes }) {
  if (!poderes.cadastrar && !poderes.convidar) return null;
  return (
    <>
      <Link
        href="/pessoas/adicionar"
        className={classesDoBotao({ tamanho: "grande" })}
      >
        <Plus className="size-5 shrink-0" aria-hidden="true" />
        Adicionar pessoa
      </Link>
      <Link
        href="/pessoas/adicionar-varias"
        className={classesDoBotao({
          variante: "secundario",
          tamanho: "grande",
        })}
      >
        Adicionar várias
      </Link>
    </>
  );
}

const contatoDe = (p: Pessoa) => p.email ?? (p.cpf && `CPF ${p.cpf}`);

// Dois prédios com o mesmo nome levam a unidade na frente.
type Cargo = Pessoa["cargos"][number];
const nomeDoLugar = ({ lugar }: Cargo) =>
  lugar.tipo === "empresa"
    ? null
    : `${lugar.unidadeNome ? `${lugar.unidadeNome} › ` : ""}${lugar.nome}${lugar.arquivado ? " (arquivado)" : ""}`;

/** `Auditor, Brigadista · Sede`, com o lugar pelo nome. */
const cargosDe = (p: Pessoa, repetidos: Set<string>) =>
  resumoDosCargos(
    p.cargos.map((c) => ({
      nome: c.nome,
      lugar:
        c.lugar.tipo === "edificacao" && !repetidos.has(c.lugar.nome ?? "")
          ? `${c.lugar.nome}${c.lugar.arquivado ? " (arquivado)" : ""}`
          : nomeDoLugar(c),
    })),
  );

/** Nomes de prédio que existem em mais de uma unidade. */
function prediosRepetidos(pessoas: Pessoa[]): Set<string> {
  const unidades = new Map<string, Set<string>>();
  for (const { lugar } of pessoas.flatMap((p) => p.cargos)) {
    if (lugar.tipo !== "edificacao" || !lugar.nome) continue;
    const dela = unidades.get(lugar.nome) ?? new Set();
    unidades.set(lugar.nome, dela.add(lugar.unidadeNome ?? ""));
  }
  return new Set([...unidades].filter(([, u]) => u.size > 1).map(([n]) => n));
}

const SITUACOES = {
  "sem-cargo": ["Sem cargo", CircleAlert, "text-atencao"],
  ativo: ["Ativa", null, "text-texto-suave"],
  "primeiro-acesso": ["Falta o primeiro acesso", Clock, "text-texto-suave"],
  "convite-enviado": ["Convite enviado", Mail, "text-texto-suave"],
  "convite-vencido": ["Convite vencido", Clock, "text-atencao"],
  "convite-nao-enviado": ["O convite não saiu", CircleAlert, "text-atencao"],
  "senha-vencida": ["A senha provisória venceu", Clock, "text-atencao"],
  "aguardando-senha": ["Aguardando senha", Clock, "text-atencao"],
  suspenso: ["Suspensa", Ban, "text-texto-suave"],
} as const;

// "Sem cargo" vence "Ativa" e "Convite enviado"; perde para as outras.
const situacaoDe = (p: Pessoa) =>
  semCargo(p) && (p.situacao === "ativo" || p.situacao === "convite-enviado")
    ? "sem-cargo"
    : p.situacao;

/** `inteira`: no item há altura para quebrar, e a situação não se corta. */
function Situacao({
  pessoa,
  inteira = false,
}: {
  pessoa: Pessoa;
  inteira?: boolean;
}) {
  const [texto, Icone, tom] = SITUACOES[situacaoDe(pessoa)];
  return (
    <span className={cn("flex min-w-0 items-center gap-2", tom)}>
      {Icone && <Icone className="size-4.5 shrink-0" aria-hidden="true" />}
      {inteira ? <span>{texto}</span> : <TextoCortado>{texto}</TextoCortado>}
    </span>
  );
}

const grupoDe = (p: Pessoa) =>
  p.situacao === "suspenso"
    ? "suspensas"
    : precisa(p)
      ? "atencao"
      : p.situacao === "ativo"
        ? "ativas"
        : "esperam";

const GRUPOS = [
  {
    id: "atencao",
    nome: "Precisam de atenção",
    icone: CircleAlert,
    tom: "text-atencao",
  },
  {
    id: "esperam",
    nome: "Ainda não entraram",
    icone: Clock,
    tom: "text-texto-suave",
  },
  { id: "ativas", nome: "Ativas", icone: CircleCheck, tom: "text-ok" },
  { id: "suspensas", nome: "Suspensas", icone: Ban, tom: "text-texto-suave" },
];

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
  forma,
  abrir,
  aoFalhar,
  voltar,
  repetidos,
}: {
  repetidos: Set<string>;
  pessoa: Pessoa;
  poderes: Poderes;
  forma: Forma;
  abrir: (aberto: Aberto) => void;
  aoFalhar: (erro?: string) => void;
  /** Leva o foco de volta à pessoa. */
  voltar: () => void;
}) {
  const recado = useRecado();
  const mais = useRef<HTMLButtonElement>(null);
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
  // Sem coluna para o botão, a pendência vira o primeiro item do "⋯".
  const botao = !forma.item && forma.tem("pendencia") ? pendencia : null;

  const reenviar = (origem: HTMLElement | null) => {
    antesDeReenviar(origem, mais.current);
    const dados = new FormData();
    dados.set("conviteId", pessoa.id);
    reenvio.enviar(dados);
  };
  // A recusa aparece acima da lista: o recado só confirma.
  const antesDeReenviar = useRecusa(reenvio, aoFalhar);

  const itemCargo = mudaCargo && (
    <ItemDoMenu
      key="cargo"
      onSelect={() => abrir({ o: "cargo", pessoa, foco: mais.current })}
    >
      <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
      {semCargo(pessoa) ? "Dar cargo" : "Mudar cargo"}
    </ItemDoMenu>
  );
  const itemReenviar = reenvia && botao !== "reenviar" && (
    <ItemDoMenu key="reenviar" onSelect={() => reenviar(mais.current)}>
      <Mail className="size-5 shrink-0" aria-hidden="true" />
      Reenviar convite
    </ItemDoMenu>
  );
  const itemSenha = geraSenha && botao !== "senha" && (
    <ItemDoMenu
      key="senha"
      onSelect={() => abrir({ o: "senha", pessoa, foco: mais.current })}
    >
      <KeyRound className="size-5 shrink-0" aria-hidden="true" />
      {pessoa.situacao === "aguardando-senha"
        ? "Gerar senha provisória"
        : "Gerar nova senha provisória"}
    </ItemDoMenu>
  );
  // A pendência que ficou sem botão vem primeiro.
  const primeiro = botao
    ? null
    : pendencia === "reenviar"
      ? itemReenviar
      : pendencia === "senha"
        ? itemSenha
        : null;
  const comuns = [primeiro, itemCargo, itemReenviar, itemSenha].filter(
    (i, n, todos) => i && (n === 0 || i !== todos[0]),
  );
  const reativar = pessoa.podeReativar && (
    <ItemDoMenu
      onSelect={() => abrir({ o: "reativar", pessoa, foco: mais.current })}
    >
      <UserCheck className="size-5 shrink-0" aria-hidden="true" />
      Reativar acesso
    </ItemDoMenu>
  );
  const perigosos = pessoa.podeSuspender || reenvia;
  const menu = (comuns.length > 0 || pessoa.podeReativar || perigosos) && (
    <Menu
      gatilho={
        <BotaoIcone
          ref={mais}
          aria-label={`Mais ações de ${pessoa.nome}`}
          // Na tabela a linha tem 44 px; no item há espaço para o dedo.
          className={cn("relative scroll-mt-9", !forma.item && "size-10!")}
        >
          <Ellipsis className="size-4.5" aria-hidden="true" />
        </BotaoIcone>
      }
    >
      {comuns}
      {reativar}
      {perigosos && (comuns.length > 0 || pessoa.podeReativar) && (
        <SeparadorDoMenu />
      )}
      {pessoa.podeSuspender && (
        <ItemDoMenu
          className="text-critico"
          onSelect={() => abrir({ o: "suspender", pessoa, foco: mais.current })}
        >
          <Ban className="size-5 shrink-0" aria-hidden="true" />
          Suspender acesso
        </ItemDoMenu>
      )}
      {reenvia && (
        <ItemDoMenu
          className="text-critico"
          onSelect={() => abrir({ o: "cancelar", pessoa, foco: mais.current })}
        >
          <Trash2 className="size-5 shrink-0" aria-hidden="true" />
          Cancelar convite
        </ItemDoMenu>
      )}
    </Menu>
  );

  const nome = (
    <NomeDaLinha
      onClick={(e) => abrir({ o: "pessoa", pessoa, foco: e.currentTarget })}
    >
      <TextoCortado>{pessoa.nome}</TextoCortado>
    </NomeDaLinha>
  );

  if (forma.item) {
    const segunda = semCargo(pessoa)
      ? contatoDe(pessoa)
      : cargosDe(pessoa, repetidos);
    return (
      <ItemDaLista
        data-linha={pessoa.id}
        className={novo ? "animate-acender" : ""}
      >
        <div className="min-w-0 flex-1">
          {nome}
          {segunda && (
            <TextoCortado className="text-texto-suave">{segunda}</TextoCortado>
          )}
          {situacaoDe(pessoa) !== "ativo" && (
            <Situacao pessoa={pessoa} inteira />
          )}
        </div>
        {menu}
      </ItemDaLista>
    );
  }

  const vazio = (quer: string) => (
    <span className="text-texto-suave">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{quer}</span>
    </span>
  );
  return (
    <LinhaDaTabela
      data-linha={pessoa.id}
      className={novo ? "animate-acender" : ""}
    >
      <Celula>{nome}</Celula>
      {forma.tem("contato") && (
        <Celula className="text-texto-suave tabular-nums">
          {contatoDe(pessoa) ? (
            <TextoCortado>{contatoDe(pessoa) as string}</TextoCortado>
          ) : (
            // O CPF só vem para o Master: a conta por CPF tem um, e não se diz
            // que ela não tem.
            vazio(
              pessoa.acesso === "cpf" ? "entra com CPF" : "sem e-mail nem CPF",
            )
          )}
        </Celula>
      )}
      <Celula>
        {semCargo(pessoa) ? (
          vazio("sem cargo")
        ) : (
          <TextoCortado>{cargosDe(pessoa, repetidos)}</TextoCortado>
        )}
      </Celula>
      <Celula>
        <Situacao pessoa={pessoa} />
      </Celula>
      {forma.tem("pendencia") && (
        <Celula>
          {botao && (
            <Botao
              variante="secundario"
              tamanho="pequeno"
              className="relative min-h-9! w-full scroll-mt-9 px-2! whitespace-nowrap"
              noLugar
              carregando={botao === "reenviar" && reenvio.enviando}
              aria-label={
                botao === "reenviar"
                  ? `Reenviar convite para ${pessoa.nome}`
                  : pessoa.situacao === "aguardando-senha"
                    ? `Gerar senha para ${pessoa.nome}`
                    : `Gerar nova senha para ${pessoa.nome}`
              }
              onClick={(e) =>
                botao === "reenviar"
                  ? reenviar(e.currentTarget)
                  : abrir({ o: "senha", pessoa, foco: e.currentTarget })
              }
            >
              {botao === "reenviar"
                ? "Reenviar"
                : pessoa.situacao === "aguardando-senha"
                  ? "Gerar senha"
                  : "Nova senha"}
            </Botao>
          )}
        </Celula>
      )}
      {forma.tem("acoes") && <Celula>{alguma && menu}</Celula>}
    </LinhaDaTabela>
  );
}

/** Onde se lê inteiro o que a lista cortou. */
function JanelaDaPessoa({
  aberto,
  podeMudar,
  aoMudarCargo,
  aoFechar,
}: {
  aberto: Aberto;
  podeMudar: boolean;
  aoMudarCargo: () => void;
  aoFechar: () => void;
}) {
  const { pessoa, foco } = aberto;
  const propriedades = [
    pessoa.email && ["E-mail", pessoa.email],
    pessoa.cpf && ["CPF", pessoa.cpf],
    ["Situação", SITUACOES[situacaoDe(pessoa)][0]],
  ].filter(Boolean) as [string, string][];
  const porCargo = [...new Set(pessoa.cargos.map((c) => c.nome))].map(
    (nome) => {
      const dele = pessoa.cargos.filter((c) => c.nome === nome);
      return {
        nome,
        lugares: dele.some((c) => c.lugar.tipo === "empresa")
          ? ["Empresa inteira"]
          : dele.map((c) => nomeDoLugar(c) ?? ""),
      };
    },
  );

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={foco}
      titulo={pessoa.nome}
    >
      <dl className="grid grid-cols-1 gap-3 text-corpo">
        <div>
          <dt className="text-legenda text-texto-suave">Cargo</dt>
          {porCargo.length === 0 && <dd>Sem cargo</dd>}
          {porCargo.map((c) => (
            <dd key={c.nome} className="wrap-anywhere">
              {c.nome}
              <span className="block text-texto-suave">
                {c.lugares.join(", ")}
              </span>
            </dd>
          ))}
        </div>
        {propriedades.map(([nome, valor]) => (
          <div key={nome}>
            <dt className="text-legenda text-texto-suave">{nome}</dt>
            <dd className="wrap-anywhere">{valor}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap justify-end gap-3">
        <Botao variante="discreto" onClick={aoFechar}>
          Fechar
        </Botao>
        {/* Só quando o servidor diz que a ficha abre para quem olha: sem
            isso o link levaria a "não encontrada". Sem pré-carga: abrir a
            ficha de outra pessoa fica na auditoria. */}
        {pessoa.temFicha && (
          <Link
            href={`/brigada/pessoas/${pessoa.id}`}
            prefetch={false}
            className={classesDoBotao({ variante: "secundario" })}
          >
            Ver ficha
          </Link>
        )}
        {podeMudar && (
          <Botao variante="secundario" onClick={aoMudarCargo}>
            {semCargo(pessoa) ? "Dar cargo" : "Mudar cargo"}
          </Botao>
        )}
      </div>
    </Dialogo>
  );
}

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

  return (
    <Dialogo
      alerta
      aberto
      // Com a senha na tela, só o botão fecha: Esc a perderia sem querer.
      aoFechar={() => !estado.senha && aoFechar()}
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
            <Botao tamanho="grande" onClick={aoFechar}>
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
                enviar(dados);
              }}
            >
              Gerar senha
            </Botao>
            <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
              Cancelar
            </Botao>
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
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Cancelar
        </Botao>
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
        <Botao variante="secundario" tamanho="grande" onClick={aoFechar}>
          Voltar
        </Botao>
      </BotoesDoDialogo>
    </Dialogo>
  );
}

export function ListaDePessoas({
  pessoas,
  cargos,
  lugares,
  poderes,
}: {
  pessoas: Pessoa[];
  cargos: CargoDaTela[];
  lugares: LugaresParaCargo;
  poderes: Poderes;
}) {
  const filtro = useSearchParams().get("cargo") ?? "";
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<Aberto>();
  const [falha, setFalha] = useState<string>();
  /** O convite cancelado e o lugar que a linha dele ocupava. */
  const [cancelado, setCancelado] = useState<{ id: string; lugar: number }>();
  const tudo = useRef<HTMLDivElement>(null);
  const { ordem, ordenar } = useOrdem("nome");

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
    // Cancelar convite cuida do próprio foco, e a janela da pessoa não muda
    // nada. Fechar sem mudar não solta o foco: isto não faz nada.
    if (aberto && aberto.o !== "pessoa" && aberto.o !== "cancelar") {
      voltarA(aberto.pessoa.id, aberto.lugar ?? 0);
    }
    setAberto(undefined);
  };

  // A linha cancelada leva junto o botão que tinha o foco. Só depois de ela
  // sair o foco vai para a que subiu no lugar, ou para o título da página.
  useEffect(() => {
    if (!cancelado || pessoas.some((p) => p.id === cancelado.id)) return;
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
  }, [cancelado, pessoas]);

  const soEu = pessoas.length === 1 && pessoas[0].euMesmo;
  const podeAdicionar = poderes.cadastrar || poderes.convidar;
  const repetidos = prediosRepetidos(pessoas);
  const comparar = (a: Pessoa, b: Pessoa) => {
    if (ordem.coluna === "cargo") {
      // Quem não tem cargo fica no fim, nos dois sentidos.
      const vazio = Number(semCargo(a)) - Number(semCargo(b));
      const porCargo = cargosDe(a, repetidos).localeCompare(
        cargosDe(b, repetidos),
        "pt-BR",
      );
      return vazio || porCargo * ordem.sentido;
    }
    return a.nome.localeCompare(b.nome, "pt-BR") * ordem.sentido;
  };
  const visiveis = pessoas
    .filter((p) =>
      filtro === "sem"
        ? semCargo(p)
        : !filtro || p.cargos.some((c) => c.id === filtro),
    )
    .filter((p) => semAcento(p.nome).includes(semAcento(busca.trim())))
    // A ordem vale dentro de cada grupo; o empate fica por nome, como veio.
    .sort(comparar);
  const grupos: Grupo<Pessoa>[] = GRUPOS.map((g) => ({
    ...g,
    itens: visiveis.filter((p) => grupoDe(p) === g.id),
  }));
  /** Na ordem em que aparecem, para o foco saber qual linha subiu. */
  const naTela = grupos.flatMap((g) => g.itens);

  const filtrar = (cargoId: string) =>
    window.history.replaceState(
      null,
      "",
      cargoId ? `/pessoas?cargo=${cargoId}` : "/pessoas",
    );

  const todas = pessoas.map((p) => acoesDe(p, poderes));
  const colunas: Coluna[] = [
    {
      id: "nome",
      titulo: "Pessoa",
      trilha: "minmax(9rem,1.3fr)",
      ordena: true,
    },
    // Sem nenhum contato (o servidor não manda), a coluna não existe.
    ...(pessoas.some(contatoDe)
      ? [
          {
            id: "contato",
            titulo: pessoas.some((p) => p.cpf) ? "E-mail ou CPF" : "E-mail",
            trilha: "minmax(10rem,1.4fr)",
            desde: 60,
          },
        ]
      : []),
    { id: "cargo", titulo: "Cargo", trilha: "minmax(8rem,1fr)", ordena: true },
    { id: "situacao", titulo: "Situação", trilha: "14.5rem" },
    ...(todas.some((a) => a.pendencia)
      ? [
          {
            id: "pendencia",
            titulo: "Pendência",
            trilha: "7rem",
            desde: 48,
            tituloEscondido: true,
          },
        ]
      : []),
    ...(todas.some((a) => a.alguma)
      ? [
          {
            id: "acoes",
            titulo: "Ações",
            trilha: "2.5rem",
            tituloEscondido: true,
          },
        ]
      : []),
  ];
  const masters = cargos.filter((c) => c.master).map((c) => c.id);
  const ehMasterAtivo = (p: Pessoa) =>
    p.situacao === "ativo" &&
    p.cargos.some((c) => !c.unidadeId && masters.includes(c.id));
  // O mesmo critério do servidor: sobra um Master que entre com e-mail (conta
  // de CPF não recupera a senha). Entre os de CPF, basta sobrar algum.
  const ehUltimoMaster = (p: Pessoa) =>
    ehMasterAtivo(p) &&
    !pessoas.some(
      (o) =>
        o.id !== p.id &&
        ehMasterAtivo(o) &&
        (p.acesso === "cpf" || o.acesso === "email"),
    );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Pessoas"
        // Só você na lista: o estado vazio já traz os mesmos botões.
        primario={
          !soEu &&
          (poderes.cadastrar || poderes.convidar) && {
            rotulo: "Adicionar pessoa",
            icone: <Plus aria-hidden="true" />,
            cria: true,
            href: "/pessoas/adicionar",
          }
        }
        mais={
          !soEu && (poderes.cadastrar || poderes.convidar)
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

      <div ref={tudo} className="mt-3 grid grid-cols-1 gap-3">
        {!soEu && (
          // Uma linha também no celular: a lista começa mais acima.
          <div className="flex max-w-formulario items-end gap-3">
            {pessoas.length >= 10 && (
              <div className="min-w-0 flex-1">
                <Campo
                  rotulo="Buscar por nome"
                  name="busca"
                  type="search"
                  autoComplete="off"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <Selecao
                rotulo="Cargo"
                value={filtro}
                onChange={(e) => filtrar(e.target.value)}
              >
                <option value="">Todos os cargos</option>
                <option value="sem">Sem cargo</option>
                {cargos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </div>
          </div>
        )}

        <AvisoDeErro mensagem={falha} />

        {visiveis.length > 0 ? (
          <Lista
            nome="Pessoas"
            colunas={colunas}
            itemAbaixoDe={40}
            grupos={grupos}
            ordem={ordem}
            aoOrdenar={ordenar}
            linha={(p, forma) => (
              <Linha
                key={p.id}
                pessoa={p}
                repetidos={repetidos}
                poderes={poderes}
                forma={forma}
                abrir={(a) =>
                  setAberto({ ...a, lugar: naTela.indexOf(a.pessoa) })
                }
                aoFalhar={setFalha}
                voltar={() => voltarA(p.id, naTela.indexOf(p))}
              />
            )}
          />
        ) : busca.trim() ? (
          <EstadoVazio
            naLista
            icone={Search}
            titulo="Nenhuma pessoa encontrada"
            texto="Confira o nome ou limpe a busca."
          >
            <Botao
              variante="discreto"
              className="-ml-4 max-w-none! whitespace-nowrap"
              onClick={() => setBusca("")}
            >
              Limpar busca
            </Botao>
          </EstadoVazio>
        ) : (
          <EstadoVazio
            naLista
            icone={Users}
            titulo="Ninguém tem este cargo"
            texto="Escolha outro cargo ou veja todo mundo."
          >
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={() => filtrar("")}
            >
              Ver todas as pessoas
            </Botao>
          </EstadoVazio>
        )}

        {soEu && (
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
            {podeAdicionar ? <Adicionar poderes={poderes} /> : undefined}
          </EstadoVazio>
        )}
      </div>

      {aberto?.o === "pessoa" && (
        <JanelaDaPessoa
          aberto={aberto}
          podeMudar={acoesDe(aberto.pessoa, poderes).mudaCargo}
          aoMudarCargo={() => setAberto({ ...aberto, o: "cargo" })}
          aoFechar={fechar}
        />
      )}
      {aberto?.o === "cargo" &&
        (aberto.pessoa.tipo === "membro" ? (
          <MudarCargos
            pessoa={aberto.pessoa}
            cargos={cargos}
            lugares={lugares}
            ultimoMaster={ehUltimoMaster(aberto.pessoa)}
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
              lugar: naTela.findIndex((p) => p.id === aberto.pessoa.id),
            })
          }
        />
      )}
    </>
  );
}
