"use client";

import {
  Ban,
  CircleAlert,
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
import { Fragment, useEffect, useRef, useState } from "react";
import {
  cancelarConvite,
  gerarNovaSenha,
  reativarPessoa,
  reenviarConvite,
  suspenderPessoa,
} from "@/modulos/organizacoes/acoes";
import type { Pessoa } from "@/modulos/organizacoes/pessoas";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { BotaoIcone } from "@/ui/botao-icone";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { Etiqueta } from "@/ui/etiqueta";
import { useItemNovo } from "@/ui/item-novo";
import { ItemDoMenu, Menu } from "@/ui/menu";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio, useRecusa } from "../use-envio";
import { MudarCargoDoConvite, MudarCargos } from "./mudar-cargo";
import { SenhaProvisoria } from "./senha-provisoria";
import type { CargoDaTela, Poderes } from "./tipos";

type Aberto = {
  o: "cargo" | "senha" | "cancelar" | "suspender" | "reativar";
  pessoa: Pessoa;
  foco: HTMLElement | null;
};

const semCargo = (p: Pessoa) => p.cargos.length === 0;
// Situações que pedem alguma coisa de quem cuida da equipe.
const PENDENTES: Pessoa["situacao"][] = [
  "convite-vencido",
  "convite-nao-enviado",
  "senha-vencida",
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

function Situacao({ pessoa }: { pessoa: Pessoa }) {
  switch (pessoa.situacao) {
    case "ativo":
      return <span className="text-texto-suave">Ativo</span>;
    case "primeiro-acesso":
      return (
        <Etiqueta tom="atencao" icone={Clock}>
          Falta o primeiro acesso
        </Etiqueta>
      );
    case "convite-enviado":
      return (
        <Etiqueta tom="neutra" icone={Mail}>
          Convite enviado
        </Etiqueta>
      );
    case "convite-vencido":
      return (
        <Etiqueta tom="atencao" icone={Clock}>
          Convite vencido
        </Etiqueta>
      );
    case "convite-nao-enviado":
      return (
        <Etiqueta tom="atencao" icone={CircleAlert}>
          O convite não saiu
        </Etiqueta>
      );
    case "senha-vencida":
      return (
        <Etiqueta tom="atencao" icone={Clock}>
          A senha provisória venceu
        </Etiqueta>
      );
    case "suspenso":
      return (
        <Etiqueta tom="neutra" icone={CircleAlert}>
          Suspenso
        </Etiqueta>
      );
  }
}

function Linha({
  pessoa,
  poderes,
  comAcoes,
  abrir,
  aoFalhar,
}: {
  pessoa: Pessoa;
  poderes: Poderes;
  comAcoes: boolean;
  abrir: (aberto: Aberto) => void;
  aoFalhar: (erro?: string) => void;
}) {
  const recado = useRecado();
  const mais = useRef<HTMLButtonElement>(null);
  const reenvio = useEnvio(reenviarConvite, () => {
    aoFalhar(undefined);
    recado(`Convite reenviado para ${pessoa.nome}.`);
  });
  const novo = useItemNovo(pessoa.id);
  const ehConvite = pessoa.tipo === "convite";
  const mudaCargo = poderes.atribuir;
  const reenvia = ehConvite && poderes.convidar;
  const geraSenha =
    !ehConvite &&
    poderes.cadastrar &&
    pessoa.acesso === "cpf" &&
    !pessoa.euMesmo &&
    pessoa.situacao !== "suspenso";

  // O botão da linha é o que a situação pede; o resto vai para o "⋯".
  const botao =
    reenvia &&
    (pessoa.situacao === "convite-vencido" ||
      pessoa.situacao === "convite-nao-enviado")
      ? "reenviar"
      : geraSenha && pessoa.situacao === "senha-vencida"
        ? "senha"
        : mudaCargo
          ? "cargo"
          : null;
  // Quem reenvia também cancela, por isso `reenvia` basta.
  const temMais =
    (mudaCargo && botao !== "cargo") ||
    (geraSenha && botao !== "senha") ||
    pessoa.podeSuspender ||
    pessoa.podeReativar ||
    reenvia;

  const reenviar = (origem: HTMLElement | null) => {
    antesDeReenviar(origem, mais.current);
    const dados = new FormData();
    dados.set("conviteId", pessoa.id);
    reenvio.enviar(dados);
  };
  // A recusa aparece acima da lista: o recado só confirma.
  const antesDeReenviar = useRecusa(reenvio, aoFalhar);
  const abrirCargo = () => abrir({ o: "cargo", pessoa, foco: mais.current });

  return (
    <tr
      className={`border-b border-linha last:border-b-0 @max-4xl:flex @max-4xl:flex-col @max-4xl:gap-2 @max-4xl:p-cartao ${novo ? "animate-acender" : ""}`}
    >
      <td className="min-w-0 wrap-anywhere @4xl:px-4 @4xl:py-3">
        <span className="block font-semibold">{pessoa.nome}</span>
        {(pessoa.email || pessoa.cpf) && (
          <span className="block text-texto-suave tabular-nums">
            {/* O e-mail quebra antes do @, e só em último caso no meio. */}
            {pessoa.email ? (
              <>
                {/* Também depois de cada ponto, para o nome comprido. */}
                {pessoa.email
                  .split("@")[0]
                  .split(/(?<=\.)/)
                  .map((parte, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos de um texto
                    <Fragment key={i}>
                      {parte}
                      <wbr />
                    </Fragment>
                  ))}
                @{pessoa.email.split("@")[1]}
              </>
            ) : (
              `CPF ${pessoa.cpf}`
            )}
          </span>
        )}
      </td>
      <td className="min-w-0 wrap-anywhere @4xl:px-4 @4xl:py-3">
        {semCargo(pessoa) ? (
          <Etiqueta tom="atencao" icone={CircleAlert}>
            Sem cargo
          </Etiqueta>
        ) : (
          pessoa.cargos
            .map((c) => (c.unidadeId ? `${c.nome} (em uma unidade)` : c.nome))
            .join(", ")
        )}
      </td>
      <td
        className={`min-w-0 @4xl:px-4 @4xl:py-3 ${pessoa.situacao === "ativo" ? "@max-4xl:hidden" : ""}`}
      >
        <Situacao pessoa={pessoa} />
      </td>
      <td className={`@4xl:px-4 @4xl:py-3 ${comAcoes ? "" : "hidden"}`}>
        <div className="flex items-center gap-2 empty:hidden @4xl:justify-end">
          {botao === "reenviar" && (
            <Botao
              variante="secundario"
              className="@max-4xl:flex-1"
              carregando={reenvio.enviando}
              onClick={(e) => reenviar(e.currentTarget)}
            >
              Reenviar convite
            </Botao>
          )}
          {botao === "senha" && (
            <Botao
              variante="secundario"
              className="@max-4xl:flex-1"
              onClick={(e) =>
                abrir({ o: "senha", pessoa, foco: e.currentTarget })
              }
            >
              Gerar nova senha
            </Botao>
          )}
          {botao === "cargo" && (
            <Botao
              variante="secundario"
              className="@max-4xl:flex-1"
              onClick={(e) =>
                abrir({ o: "cargo", pessoa, foco: e.currentTarget })
              }
            >
              {semCargo(pessoa) ? "Dar cargo" : "Mudar cargo"}
            </Botao>
          )}
          {temMais && (
            <Menu
              gatilho={
                <BotaoIcone
                  ref={mais}
                  forte
                  aria-label={`Mais ações de ${pessoa.nome}`}
                  className="ml-auto @4xl:ml-0"
                >
                  <Ellipsis className="size-5" aria-hidden="true" />
                </BotaoIcone>
              }
            >
              {mudaCargo && botao !== "cargo" && (
                <ItemDoMenu onSelect={abrirCargo}>
                  <ShieldCheck className="size-5 shrink-0" aria-hidden="true" />
                  {semCargo(pessoa) ? "Dar cargo" : "Mudar cargo"}
                </ItemDoMenu>
              )}
              {geraSenha && botao !== "senha" && (
                <ItemDoMenu
                  onSelect={() =>
                    abrir({ o: "senha", pessoa, foco: mais.current })
                  }
                >
                  <KeyRound className="size-5 shrink-0" aria-hidden="true" />
                  Gerar nova senha provisória
                </ItemDoMenu>
              )}
              {pessoa.podeReativar && (
                <ItemDoMenu
                  onSelect={() =>
                    abrir({ o: "reativar", pessoa, foco: mais.current })
                  }
                >
                  <UserCheck className="size-5 shrink-0" aria-hidden="true" />
                  Reativar acesso
                </ItemDoMenu>
              )}
              {pessoa.podeSuspender && (
                <ItemDoMenu
                  className="text-critico"
                  onSelect={() =>
                    abrir({ o: "suspender", pessoa, foco: mais.current })
                  }
                >
                  <Ban className="size-5 shrink-0" aria-hidden="true" />
                  Suspender acesso
                </ItemDoMenu>
              )}
              {reenvia && botao !== "reenviar" && (
                <ItemDoMenu onSelect={() => reenviar(mais.current)}>
                  <Mail className="size-5 shrink-0" aria-hidden="true" />
                  Reenviar convite
                </ItemDoMenu>
              )}
              {reenvia && (
                <ItemDoMenu
                  className="text-critico"
                  onSelect={() =>
                    abrir({ o: "cancelar", pessoa, foco: mais.current })
                  }
                >
                  <Trash2 className="size-5 shrink-0" aria-hidden="true" />
                  Cancelar convite
                </ItemDoMenu>
              )}
            </Menu>
          )}
        </div>
      </td>
    </tr>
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

  return (
    <Dialogo
      alerta
      aberto
      // Com a senha na tela, só o botão fecha: Esc a perderia sem querer.
      aoFechar={() => !estado.senha && aoFechar()}
      devolverFocoA={foco}
      titulo={
        estado.senha
          ? `A senha nova de ${primeiro} está pronta`
          : `Gerar nova senha para ${primeiro}?`
      }
      texto={
        estado.senha
          ? "Entregue esta senha à própria pessoa, em particular."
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
  poderes,
}: {
  pessoas: Pessoa[];
  cargos: CargoDaTela[];
  poderes: Poderes;
}) {
  const filtro = useSearchParams().get("cargo") ?? "";
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<Aberto>();
  const [falha, setFalha] = useState<string>();
  const fechar = () => setAberto(undefined);
  /** O convite cancelado e o lugar que a linha dele ocupava. */
  const [cancelado, setCancelado] = useState<{ id: string; lugar: number }>();
  const tudo = useRef<HTMLDivElement>(null);
  const linhas = useRef<HTMLTableSectionElement>(null);

  // A linha cancelada leva junto o botão que tinha o foco. Só depois de ela
  // sair o foco vai para a que subiu no lugar, ou para o título da página.
  useEffect(() => {
    if (!cancelado || pessoas.some((p) => p.id === cancelado.id)) return;
    const restantes = linhas.current?.rows;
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
  const visiveis = pessoas
    .filter((p) =>
      filtro === "sem"
        ? semCargo(p)
        : !filtro || p.cargos.some((c) => c.id === filtro),
    )
    .filter((p) => semAcento(p.nome).includes(semAcento(busca.trim())))
    // A consulta já vem por nome; quem precisa de algo sobe.
    .sort((a, b) => Number(precisa(b)) - Number(precisa(a)));

  const filtrar = (cargoId: string) =>
    window.history.replaceState(
      null,
      "",
      cargoId ? `/pessoas?cargo=${cargoId}` : "/pessoas",
    );

  // Para quem só vê, a coluna de ações nem existe.
  const comAcoes =
    Object.values(poderes).some(Boolean) ||
    pessoas.some((p) => p.podeSuspender || p.podeReativar);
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

      <div ref={tudo} className="mt-secao grid grid-cols-1 gap-4">
        {!soEu && (
          <div className="grid grid-cols-1 gap-4 max-w-formulario md:grid-cols-2">
            {pessoas.length >= 10 && (
              <Campo
                rotulo="Buscar por nome"
                name="busca"
                type="search"
                autoComplete="off"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            )}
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
        )}

        <AvisoDeErro mensagem={falha} />

        {visiveis.length > 0 ? (
          <div className="@container rounded-cartao border border-linha bg-painel shadow-cartao">
            <table className="w-full table-fixed text-left text-corpo @max-4xl:block">
              <thead className="@max-4xl:sr-only">
                <tr className="border-b border-linha">
                  <th className="px-4 py-3 font-medium">Pessoa</th>
                  <th className="w-[22%] px-4 py-3 font-medium">Cargo</th>
                  <th className="w-[24%] px-4 py-3 font-medium">Situação</th>
                  {comAcoes && (
                    <th className="w-64 px-4 py-3 text-right font-medium">
                      Ações
                    </th>
                  )}
                </tr>
              </thead>
              <tbody ref={linhas} className="@max-4xl:block">
                {visiveis.map((p) => (
                  <Linha
                    key={p.id}
                    pessoa={p}
                    poderes={poderes}
                    comAcoes={comAcoes}
                    abrir={setAberto}
                    aoFalhar={setFalha}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : busca.trim() ? (
          <EstadoVazio
            icone={Search}
            titulo="Nenhuma pessoa encontrada"
            texto="Confira o nome ou limpe a busca."
          >
            <Botao variante="discreto" onClick={() => setBusca("")}>
              Limpar busca
            </Botao>
          </EstadoVazio>
        ) : (
          <EstadoVazio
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

      {aberto?.o === "cargo" &&
        (aberto.pessoa.tipo === "membro" ? (
          <MudarCargos
            pessoa={aberto.pessoa}
            cargos={cargos}
            ultimoMaster={ehUltimoMaster(aberto.pessoa)}
            aoFechar={fechar}
            devolverFocoA={aberto.foco}
          />
        ) : (
          <MudarCargoDoConvite
            pessoa={aberto.pessoa}
            cargos={cargos}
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
              lugar: visiveis.findIndex((p) => p.id === aberto.pessoa.id),
            })
          }
        />
      )}
    </>
  );
}
