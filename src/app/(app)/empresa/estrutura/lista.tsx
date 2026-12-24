"use client";

import {
  Archive,
  ArrowRightLeft,
  ArrowUpDown,
  Building2,
  Pencil,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  arquivarEdificacao,
  arquivarUnidade,
  criarUnidade,
  moverEdificacao,
  reativarEdificacao,
  reativarUnidade,
  renomearEdificacao,
  renomearUnidade,
  reordenarEdificacoes,
  reordenarUnidades,
} from "@/modulos/estrutura/acoes";
import type { NoEdificacao, NoUnidade } from "@/modulos/estrutura/consulta";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EstadoVazio } from "@/ui/estado-vazio";
import { useItemNovo } from "@/ui/item-novo";
import { Selecao } from "@/ui/selecao";
import { listaDeNomes, quantidades } from "./afetados";
import { Arquivados } from "./arquivados";
import { plural, resumo } from "./arvore";
import {
  DialogoArquivar,
  DialogoDeFormulario,
  DialogoDeOrdem,
} from "./dialogos";
import { useFocoSalvo } from "./foco";
import { type Acao, MaisAcoes } from "./mais-acoes";
import { avisoDeSoAqui } from "./pessoas-so-aqui";

type Aberto = { foco: HTMLElement | null } & (
  | { o: "nova-unidade" }
  | {
      o: "renomear" | "ordem" | "arquivar" | "mover";
      unidade: NoUnidade;
      /** Sem ela, a ação é sobre a unidade. */
      edificacao?: NoEdificacao;
    }
);

const NOVA = "/empresa/estrutura/nova";

const locaisDe = ({ totais }: NoEdificacao) =>
  totais.pavimentos + totais.setoresEAreas;

function Cartao({ e, acoes }: { e: NoEdificacao; acoes: Acao[] }) {
  const novo = useItemNovo(e.id);
  return (
    <li
      className={`flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere ${novo ? "animate-acender" : ""}`}
    >
      <div>
        <h3 className="text-subtitulo">{e.nome}</h3>
        <p className="mt-1 text-corpo text-texto-suave">{resumo(e.totais)}</p>
      </div>
      <div className="mt-auto flex items-center gap-2">
        <Link
          href={`/empresa/estrutura/${e.id}`}
          aria-label={`Ver locais de ${e.nome}`}
          className={classesDoBotao({
            variante: "secundario",
            className: "flex-1",
          })}
        >
          Ver locais
        </Link>
        <MaisAcoes de={e.nome} acoes={acoes} />
      </div>
    </li>
  );
}

export function ListaDaEstrutura({
  unidades,
  soAqui,
  daEmpresa,
  veEquipamentos,
}: {
  unidades: NoUnidade[];
  soAqui: Record<string, number>;
  daEmpresa: boolean;
  /** Ids das unidades e edificações. */
  veEquipamentos: string[];
}) {
  const router = useRouter();
  const verArquivados = useSearchParams().get("arquivados") === "1";
  const [aberto, setAberto] = useState<Aberto>();
  const fechar = () => setAberto(undefined);
  useFocoSalvo(unidades);

  const ativas = unidades.filter((u) => !u.arquivado);
  const edificacoesDe = (u: NoUnidade) =>
    u.edificacoes.filter((e) => !e.arquivado);
  const edita = ativas.some((u) => u.podeEditar);
  const semNenhuma = ativas.every((u) => edificacoesDe(u).length === 0);

  const daUnidade = (u: NoUnidade): Acao[] => {
    const acoes: (Acao | false)[] = [
      u.podeEditar && {
        rotulo: "Adicionar edificação",
        icone: Plus,
        fazer: () => router.push(`${NOVA}?unidade=${u.id}`),
      },
      u.podeEditar && {
        rotulo: "Renomear",
        icone: Pencil,
        fazer: (foco) => setAberto({ o: "renomear", unidade: u, foco }),
      },
      daEmpresa &&
        ativas.length > 1 && {
          rotulo: "Mudar a ordem",
          icone: ArrowUpDown,
          fazer: (foco) => setAberto({ o: "ordem", unidade: u, foco }),
        },
      daEmpresa &&
        ativas.length > 1 && {
          rotulo: "Arquivar",
          icone: Archive,
          perigo: true,
          fazer: (foco) => setAberto({ o: "arquivar", unidade: u, foco }),
        },
    ];
    return acoes.filter((a) => a !== false);
  };

  const daEdificacao = (u: NoUnidade, e: NoEdificacao): Acao[] => {
    if (!e.podeEditar) return [];
    const em = { unidade: u, edificacao: e };
    const acoes: (Acao | false)[] = [
      {
        rotulo: "Renomear",
        icone: Pencil,
        fazer: (foco) => setAberto({ o: "renomear", ...em, foco }),
      },
      u.podeEditar &&
        edificacoesDe(u).length > 1 && {
          rotulo: "Mudar a ordem",
          icone: ArrowUpDown,
          fazer: (foco) => setAberto({ o: "ordem", ...em, foco }),
        },
      ativas.filter((x) => x.podeEditar).length > 1 &&
        u.podeEditar && {
          rotulo: "Mudar de unidade",
          icone: ArrowRightLeft,
          fazer: (foco) => setAberto({ o: "mover", ...em, foco }),
        },
      {
        rotulo: "Arquivar",
        icone: Archive,
        perigo: true,
        fazer: (foco) => setAberto({ o: "arquivar", ...em, foco }),
      },
    ];
    return acoes.filter((a) => a !== false);
  };

  const arquivados = [
    ...unidades
      .filter((u) => u.arquivado && daEmpresa)
      .map((u) => ({
        id: u.id,
        nome: u.nome,
        onde: "Unidade",
        dentro: u.edificacoes.length
          ? `com ${plural(u.edificacoes.length, "edificação", "edificações")} dentro`
          : "",
        acao: reativarUnidade,
      })),
    ...ativas.flatMap((u) =>
      u.edificacoes
        .filter((e) => e.arquivado && e.podeEditar)
        .map((e) => ({
          id: e.id,
          nome: e.nome,
          onde: u.nome,
          dentro: locaisDe(e)
            ? `com ${plural(locaisDe(e), "local", "locais")} dentro`
            : "",
          acao: reativarEdificacao,
        })),
    ),
  ];

  const botoes = (
    <>
      {!semNenhuma && edita && (
        <Link href={NOVA} className={classesDoBotao({ tamanho: "grande" })}>
          <Plus className="size-5 shrink-0" aria-hidden="true" />
          Adicionar edificação
        </Link>
      )}
      {daEmpresa && (
        <Botao
          variante="secundario"
          tamanho="grande"
          onClick={(e) =>
            setAberto({ o: "nova-unidade", foco: e.currentTarget })
          }
        >
          Adicionar unidade
        </Botao>
      )}
    </>
  );

  return (
    <>
      <CabecalhoDaPagina
        titulo="Estrutura"
        texto="Unidades, edificações e os locais onde ficam os equipamentos."
        acoes={edita || daEmpresa ? botoes : undefined}
      />

      <div className="mt-secao grid grid-cols-1 gap-secao">
        {ativas.map((u) => (
          <section key={u.id} aria-label={u.nome} className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 text-secao wrap-anywhere">{u.nome}</h2>
              <MaisAcoes de={u.nome} acoes={daUnidade(u)} />
            </div>
            {edificacoesDe(u).length > 0 ? (
              <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-grade">
                {edificacoesDe(u).map((e) => (
                  <Cartao key={e.id} e={e} acoes={daEdificacao(u, e)} />
                ))}
              </ul>
            ) : (
              !semNenhuma && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-cartao border border-linha bg-fundo-recuo p-cartao">
                  <p className="min-w-48 flex-1 text-corpo">
                    Nenhuma edificação nesta unidade.
                  </p>
                  {u.podeEditar && (
                    <Link
                      href={`${NOVA}?unidade=${u.id}`}
                      className={classesDoBotao({ variante: "secundario" })}
                    >
                      Adicionar edificação
                    </Link>
                  )}
                </div>
              )
            )}
          </section>
        ))}

        {semNenhuma && (
          <EstadoVazio
            icone={Building2}
            titulo={
              edita ? "Comece pelo primeiro prédio" : "Ainda não há edificações"
            }
            texto={
              edita
                ? "Crie a edificação com todos os andares de uma vez."
                : "Quem administra a empresa cuida desta parte."
            }
          >
            {edita ? (
              <Link
                href={NOVA}
                className={classesDoBotao({ tamanho: "grande" })}
              >
                <Plus className="size-5 shrink-0" aria-hidden="true" />
                Adicionar edificação
              </Link>
            ) : undefined}
          </EstadoVazio>
        )}
      </div>

      <Arquivados itens={arquivados} abertos={verArquivados} />

      {aberto?.o === "nova-unidade" && (
        <NomeDaUnidade foco={aberto.foco} aoFechar={fechar} />
      )}
      {aberto?.o === "renomear" && (
        <Renomear aberto={aberto} aoFechar={fechar} />
      )}
      {aberto?.o === "ordem" &&
        (aberto.edificacao ? (
          <DialogoDeOrdem
            itens={edificacoesDe(aberto.unidade)}
            escolhido={aberto.edificacao.id}
            acao={reordenarEdificacoes}
            campos={{ unidadeId: aberto.unidade.id }}
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ) : (
          <DialogoDeOrdem
            itens={ativas}
            escolhido={aberto.unidade.id}
            acao={reordenarUnidades}
            campos={{}}
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ))}
      {aberto?.o === "arquivar" &&
        (aberto.edificacao ? (
          <DialogoArquivar
            titulo={`Arquivar ${aberto.edificacao.nome}?`}
            texto={`${
              locaisDe(aberto.edificacao)
                ? `${locaisDe(aberto.edificacao) === 1 ? "O local dela também sai" : `Os ${locaisDe(aberto.edificacao)} locais dela também saem`} das listas. Você pode reativar tudo depois.`
                : "Sai das listas. Você pode reativar quando quiser."
            }${avisoDeSoAqui(soAqui[aberto.edificacao.id])}`}
            acao={arquivarEdificacao}
            id={aberto.edificacao.id}
            nome={aberto.edificacao.nome}
            ver={
              veEquipamentos.includes(aberto.edificacao.id)
                ? `/equipamentos?edificacao=${aberto.edificacao.id}`
                : undefined
            }
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ) : (
          <DialogoArquivar
            titulo={`Arquivar ${aberto.unidade.nome}?`}
            texto={`${textoDaUnidade(edificacoesDe(aberto.unidade))}${avisoDeSoAqui(soAqui[aberto.unidade.id])}`}
            acao={arquivarUnidade}
            id={aberto.unidade.id}
            nome={aberto.unidade.nome}
            ver={
              veEquipamentos.includes(aberto.unidade.id)
                ? `/equipamentos?unidade=${aberto.unidade.id}`
                : undefined
            }
            aoFechar={fechar}
            foco={aberto.foco}
          />
        ))}
      {aberto?.o === "mover" && aberto.edificacao && (
        <Mover
          unidade={aberto.unidade}
          edificacao={aberto.edificacao}
          destinos={ativas.filter(
            (u) => u.podeEditar && u.id !== aberto.unidade.id,
          )}
          foco={aberto.foco}
          aoFechar={fechar}
        />
      )}
    </>
  );
}

function textoDaUnidade(edificacoes: NoEdificacao[]) {
  if (edificacoes.length === 0) {
    return "Sai das listas. Você pode reativar quando quiser.";
  }
  const locais = edificacoes.reduce((n, e) => n + locaisDe(e), 0);
  const quantos = plural(locais, "local", "locais");
  const quem =
    edificacoes.length === 1
      ? `A edificação dela, com ${quantos}, também sai`
      : `As ${edificacoes.length} edificações dela, com ${quantos}, também saem`;
  return `${quem} das listas. Você pode reativar tudo depois.`;
}

function NomeDaUnidade({
  foco,
  aoFechar,
}: {
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [nome, setNome] = useState("");
  return (
    <DialogoDeFormulario
      titulo="Adicionar unidade"
      botao="Adicionar unidade"
      acao={criarUnidade}
      campos={() => ({ nome })}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <Campo
          rotulo="Nome da unidade"
          name="nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={120}
          autoComplete="off"
          ajuda="Exemplo: Matriz, Filial Contagem."
          erro={estado.campos?.nome}
        />
      )}
    </DialogoDeFormulario>
  );
}

function Renomear({
  aberto,
  aoFechar,
}: {
  aberto: Extract<Aberto, { unidade: NoUnidade }>;
  aoFechar: () => void;
}) {
  const predio = aberto.edificacao;
  const no = predio ?? aberto.unidade;
  const [nome, setNome] = useState(no.nome);
  return (
    <DialogoDeFormulario
      titulo={`Renomear ${no.nome}`}
      botao="Salvar nome"
      acao={predio ? renomearEdificacao : renomearUnidade}
      campos={() => ({ id: no.id, versao: no.versao, nome })}
      foco={aberto.foco}
      aoFechar={aoFechar}
    >
      {(estado) => (
        <Campo
          rotulo="Nome"
          name="nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onFocus={(e) => e.target.select()}
          maxLength={120}
          autoComplete="off"
          erro={estado.campos?.nome}
        />
      )}
    </DialogoDeFormulario>
  );
}

function Mover({
  unidade,
  edificacao,
  destinos,
  foco,
  aoFechar,
}: {
  unidade: NoUnidade;
  edificacao: NoEdificacao;
  destinos: NoUnidade[];
  foco: HTMLElement | null;
  aoFechar: () => void;
}) {
  const [destino, setDestino] = useState(destinos[0]?.id ?? "");
  const [confirmacao, setConfirmacao] = useState("");
  return (
    <DialogoDeFormulario
      titulo={`Mudar ${edificacao.nome} de unidade`}
      texto={`Hoje está em: ${unidade.nome}. Os locais vão junto.`}
      botao="Mudar de unidade"
      acao={async (anterior, dados) => {
        const resposta = await moverEdificacao(anterior, dados);
        setConfirmacao(resposta.confirmar?.confirmacao ?? "");
        return resposta;
      }}
      campos={() => ({
        id: edificacao.id,
        versao: edificacao.versao,
        unidadeId: destino,
        confirmacao,
      })}
      confirmacao={{
        titulo: `Isto muda quem cuida de ${edificacao.nome}`,
        aoVoltar: () => setConfirmacao(""),
      }}
      foco={foco}
      aoFechar={aoFechar}
    >
      {(estado, limpar) => {
        const afetados = estado.confirmar;
        if (!afetados) {
          return (
            <Selecao
              rotulo="Nova unidade"
              value={destino}
              onChange={(e) => {
                setDestino(e.target.value);
                setConfirmacao("");
                limpar();
              }}
              erro={estado.campos?.unidadeId}
            >
              {destinos.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </Selecao>
          );
        }
        const { perdem, ganham, quantosPerdem, quantosGanham } = afetados;
        // Os nomes só chegam a quem já vê a equipe nas duas unidades.
        const semNomes = perdem.length + ganham.length === 0;
        return (
          <div className="grid gap-2 text-corpo wrap-anywhere">
            {semNomes && <p>{quantidades(quantosPerdem, quantosGanham)}</p>}
            {perdem.length > 0 && <p>Perdem acesso: {listaDeNomes(perdem)}.</p>}
            {ganham.length > 0 && <p>Ganham acesso: {listaDeNomes(ganham)}.</p>}
          </div>
        );
      }}
    </DialogoDeFormulario>
  );
}
