"use client";

import { ChevronRight, CircleCheck, UsersRound } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import {
  DO_PRAZO,
  DO_TIPO,
  type Prazo,
  type Tipo,
} from "@/modulos/equipamentos/regras";
import {
  deixarPavimento,
  pegarPavimento,
  progressoDaRonda,
  telaDeInspecao,
} from "@/modulos/rondas/acoes";
import type { esperandoVoce, telaDaRonda } from "@/modulos/rondas/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { BarraDeProgresso } from "@/ui/barra-de-progresso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { EstadoVazio } from "@/ui/estado-vazio";
import { MarcaDesenhada } from "@/ui/marca-desenhada";
import { useRecado } from "@/ui/recado";
import { BotaoLerQr } from "../../../_ler-qr/botao-ler-qr";
import { semCair } from "../../../(acesso)/sem-rede";
import { FiltrosNoEndereco } from "../filtros";
import { quandoFoiFeita } from "../hora-da-inspecao";
import {
  apagarRascunho,
  chaveDoRascunho,
  type Metade,
  pelaMetade,
} from "../rascunho";
import { SemSinalNoPavimento, usePacotes } from "../sem-sinal/no-pavimento";
import { RegistrarSemSinal } from "../sem-sinal/registrar";
import { useFila } from "../sem-sinal/use-guardado";
import { diaEMes, mesPorExtenso, nomeDoMes } from "../textos";
import { EsperamVoce } from "./esperam";

type Tela = NonNullable<Awaited<ReturnType<typeof telaDaRonda>>>;
type Aberta = Extract<Tela, { grupos: unknown }>;
type Grupo = Aberta["grupos"][number];
type Item = Aberta["itens"][number];
type Espera = Awaited<ReturnType<typeof esperandoVoce>>;

const MOSTRAR = {
  falta: "O que falta",
  feitos: "Feitos",
  sem_acesso: "Sem acesso",
  com_problema: "Com problema",
  manutencao: "Em manutenção",
};

const INTERVALO = 10_000;

const deQuem = (g: Grupo) =>
  g.meu
    ? "Seu"
    : g.livre
      ? "Livre"
      : g.pessoas.filter(Boolean).join(", ") || "De outra pessoa";

const chaveDoAviso = (rondaId: string, pavimentoId: string) =>
  `brigada:aviso-pavimento:${rondaId}:${pavimentoId}`;
/** Entre duas atualizações sozinhas, e quanto cada tela atrasa a sua. */
const MINIMO = 30_000;
const ESPALHAR = 8_000;

const chaveDoUltimo = (rondaId: string) => `brigada:pavimento:${rondaId}`;

// O sessionStorage pode estar bloqueado: a ronda segue sem as lembranças.
const lembrar = (chave: string, valor: string) => {
  try {
    sessionStorage.setItem(chave, valor);
  } catch {}
};
const lembrado = (chave: string) => {
  try {
    return sessionStorage.getItem(chave);
  } catch {
    return null;
  }
};

export function Ronda({
  tela,
  esperam,
  temEtiqueta,
  usuarioId,
  chaveLocal,
  podeDistribuir,
  mostrar,
  pavimento,
  pagina,
}: {
  tela: Tela;
  esperam: Espera;
  temEtiqueta: boolean;
  usuarioId: string;
  /** Separa, neste aparelho, o que é desta conta (ronda sem sinal). */
  chaveLocal: string;
  podeDistribuir: boolean;
  mostrar: keyof typeof MOSTRAR;
  pavimento: string;
  pagina: number;
}) {
  const nome = DO_TIPO[tela.tipo as Tipo].nome;
  const faltam = tela.total - tela.resolvidos;

  return (
    <>
      {/* A página da ronda é onde se guarda o pavimento: é daqui que o
          aparelho passa a abrir a ronda sem rede (só na publicação). */}
      <RegistrarSemSinal />
      <CabecalhoDaPagina
        titulo={nome}
        caminho={[{ href: "/rondas", rotulo: "Rondas" }]}
        secundario={
          podeDistribuir &&
          tela.aberta && {
            rotulo: "Distribuir",
            icone: <UsersRound aria-hidden="true" />,
            href: `/rondas/${tela.id}/distribuir`,
          }
        }
      />
      <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
        {[
          mesPorExtenso(tela.mes),
          `Fazer até ${diaEMes(tela.fazerAte)}`,
          tela.unidade,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-secao">
        <div className="grid grid-cols-1 gap-2 md:max-w-[35rem]">
          <BarraDeProgresso
            feito={tela.resolvidos}
            total={tela.total}
            rotulo="Progresso da ronda"
          />
          <p className="text-corpo">
            {[
              `${tela.resolvidos} de ${tela.total} resolvidos`,
              tela.esperando > 0 && `${tela.esperando} sem acesso`,
              tela.manutencao > 0 && `${tela.manutencao} em manutenção`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {"grupos" in tela ? (
          <RondaAberta
            tela={tela}
            esperam={esperam}
            temEtiqueta={temEtiqueta}
            usuarioId={usuarioId}
            chaveLocal={chaveLocal}
            mostrar={mostrar}
            pavimento={pavimento}
            pagina={pagina}
          />
        ) : (
          <>
            {faltam > 0 && (
              <p className="rounded-controle bg-critico-suave px-3 py-3 text-corpo text-critico">
                O mês fechou com {faltam} sem inspeção.
              </p>
            )}
            <ul className="border-t border-linha">
              {tela.fechada.map((l) => (
                <li
                  key={l.equipamentoId}
                  className="border-b border-linha py-3 wrap-anywhere"
                >
                  <p className="text-corpo font-semibold">{l.codigo}</p>
                  <p className="text-corpo text-texto-suave">
                    {l.caminho.join(" › ")}
                    {l.lugarIncerto ? " (lugar aproximado)" : ""} ·{" "}
                    {l.descricao}
                  </p>
                  <p className="text-corpo">
                    {
                      {
                        conforme: "Conforme",
                        nao_conforme: "Com problema",
                        sem_acesso: "Sem acesso",
                        pendente: "Sem inspeção",
                      }[l.resultado]
                    }
                  </p>
                </li>
              ))}
            </ul>
            <Paginas
              pagina={pagina}
              temMais={tela.temMais}
              mostrar={mostrar}
              pavimento={pavimento}
            />
          </>
        )}
      </div>
    </>
  );
}

function Paginas({
  pagina,
  temMais,
  mostrar,
  pavimento,
}: {
  pagina: number;
  temMais: boolean;
  mostrar: string;
  pavimento: string;
}) {
  if (pagina === 0 && !temMais) return null;
  const ir = (n: number, rotulo: string) => (
    <Link
      // Os filtros continuam valendo na página seguinte.
      href={{ query: { mostrar, pavimento, pagina: String(n) } }}
      className={classesDoBotao({ variante: "secundario", tamanho: "grande" })}
    >
      {rotulo}
    </Link>
  );
  return (
    <nav aria-label="Páginas" className="flex flex-wrap gap-3">
      {pagina > 0 && ir(pagina - 1, "Anteriores")}
      {temMais && ir(pagina + 1, "Próximos")}
    </nav>
  );
}

function RondaAberta({
  tela,
  esperam,
  temEtiqueta,
  usuarioId,
  chaveLocal,
  mostrar,
  pavimento,
  pagina,
}: {
  tela: Aberta;
  esperam: Espera;
  temEtiqueta: boolean;
  usuarioId: string;
  chaveLocal: string;
  mostrar: keyof typeof MOSTRAR;
  pavimento: string;
  pagina: number;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [metade, setMetade] = useState(() => new Map<string, Metade>());
  // Ronda sem sinal: o que este aparelho guarda desta conta.
  const pacotes = usePacotes(chaveLocal, tela.id);
  const { fila } = useFila(chaveLocal);
  const naFila = new Map(
    fila
      .filter((f) => f.rondaId === tela.id)
      .map((f) => [f.equipamentoId, f.estado]),
  );
  const [outro, setOutro] = useState<{ item: Item; grupo: Grupo }>();
  const [pronto, setPronto] = useState<Grupo>();
  const [indo, setIndo] = useState<string>();
  // Trava por pavimento: o 2º clique no mesmo é o mesmo pedido; o de outro
  // pavimento segue.
  const noAr = useRef(new Set<string>());
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();

  // Só fica "pela metade" o que ainda dá para fazer: o que outra pessoa já
  // inspecionou, ou saiu da ronda, deixa de mandar no pé.
  useEffect(() => {
    let vale = true;
    (async () => {
      const achados = pelaMetade(usuarioId, tela.id);
      for (const [equipamentoId, m] of achados) {
        const naTela = tela.itens.find((i) => i.id === equipamentoId);
        // "sem_acesso" é a justificativa aceita: está resolvido.
        const aceito = naTela?.estado === "sem_acesso";
        // Com tudo resolvido, só uma inspeção refeita ainda faz sentido.
        const fechou = tela.total > 0 && tela.resolvidos === tela.total;
        let velho = !m.refazer && (aceito || fechou);
        if (!velho) {
          if (naTela && !naTela.inspecao) continue;
          const agora = await telaDeInspecao(tela.id, equipamentoId).catch(
            () => undefined,
          );
          // Sem resposta, fica: pode ser só a internet.
          if (agora === undefined) continue;
          velho =
            !agora?.naRonda ||
            agora.justificativaAceita ||
            Boolean(agora.jaInspecionado && !m.refazer);
        }
        if (velho) {
          apagarRascunho(
            chaveDoRascunho({ usuarioId, rondaId: tela.id, equipamentoId }),
          );
          achados.delete(equipamentoId);
        }
      }
      if (vale) setMetade(achados);
    })();
    return () => {
      vale = false;
    };
  }, [usuarioId, tela]);

  // Fim de um pavimento: o da última inspeção aberta por aqui.
  useEffect(() => {
    const ultimo = lembrado(chaveDoUltimo(tela.id));
    const grupo = tela.grupos.find((g) => g.pavimentoId === ultimo);
    if (!grupo || grupo.total === 0 || grupo.resolvidos < grupo.total) return;
    setPronto(grupo);
    lembrar(chaveDoUltimo(tela.id), "");
  }, [tela]);

  // O que outra pessoa fez aparece sozinho, com a tela à vista.
  const { id, resolvidos, total, esperando, comProblema } = tela;
  const atualizou = useRef(0);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const relogio = setInterval(async () => {
      if (document.visibilityState !== "visible" || espera) return;
      const agora = await progressoDaRonda(id).catch(() => null);
      if (
        agora &&
        (agora.resolvidos !== resolvidos ||
          agora.total !== total ||
          agora.esperando !== esperando ||
          agora.comProblema !== comProblema)
      ) {
        // Com muita gente olhando, um salvar não pode fazer todos refazerem a
        // ronda no mesmo instante, nem a cada volta do relógio.
        const falta = atualizou.current + MINIMO - Date.now();
        espera = setTimeout(
          () => {
            // Sem isto, uma atualização que falhasse parava o relógio.
            espera = undefined;
            atualizou.current = Date.now();
            router.refresh();
          },
          Math.max(0, falta) + Math.random() * ESPALHAR,
        );
      }
    }, INTERVALO);
    return () => {
      clearInterval(relogio);
      clearTimeout(espera);
    };
  }, [id, resolvidos, total, esperando, comProblema, router]);

  const enderecoDe = (equipamentoId: string) =>
    `/rondas/${tela.id}/inspecionar/${equipamentoId}`;
  const grupoDe = new Map(tela.grupos.map((g) => [g.pavimentoId, g]));

  const abrir = (e: MouseEvent, item: Item) => {
    const grupo = grupoDe.get(item.pavimentoId);
    if (!grupo) return;
    lembrar(chaveDoUltimo(tela.id), grupo.pavimentoId);
    const chave = chaveDoAviso(tela.id, grupo.pavimentoId);
    if (grupo.meu || grupo.livre || lembrado(chave)) return;
    e.preventDefault();
    setOutro({ item, grupo });
  };

  const trocar = async (grupo: Grupo) => {
    if (noAr.current.has(grupo.pavimentoId)) return;
    noAr.current.add(grupo.pavimentoId);
    setIndo(grupo.pavimentoId);
    setFalha(undefined);
    const acao = grupo.meu ? deixarPavimento : pegarPavimento;
    const r = await semCair(() =>
      acao({ rondaId: tela.id, pavimentoId: grupo.pavimentoId }),
    ).finally(() => {
      noAr.current.delete(grupo.pavimentoId);
    });
    setIndo(undefined);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
      router.refresh();
      return;
    }
    recado(
      grupo.meu
        ? `${grupo.pavimento} ficou livre.`
        : `${grupo.pavimento} é seu nesta ronda.`,
    );
  };

  // Nos meus, os livres continuam à vista para quem quiser pegar.
  const grupos = tela.grupos.filter((g) =>
    pavimento === "todos"
      ? true
      : pavimento === "meus"
        ? g.meu || g.livre
        : g.pavimentoId === pavimento,
  );
  const itensDe = (g: Grupo) =>
    tela.itens.filter((i) => i.pavimentoId === g.pavimentoId);
  const variosPredios = new Set(tela.grupos.map((g) => g.edificacao)).size > 1;

  // O que ficou pela metade vem primeiro no pé, mesmo fora do filtro.
  const [comecadoId, comecado] = [...metade][0] ?? [];
  const proximo =
    comecadoId && comecado?.codigo
      ? { id: comecadoId, codigo: comecado.codigo, onde: "" }
      : tela.proximo && {
          id: tela.proximo.id,
          codigo: tela.proximo.codigo,
          onde:
            tela.proximo.referencia ||
            tela.proximo.caminho.slice(1).join(" › "),
        };
  const itemProximo = tela.itens.find((i) => i.id === proximo?.id);
  const posso = tela.possoInspecionar;

  const faltam = tela.total - tela.resolvidos;
  const concluida = tela.total > 0 && faltam === 0;

  return (
    <>
      {concluida && (
        <Conclusao titulo="Ronda concluída">
          <p className="text-corpo">
            {tela.total} {tela.total === 1 ? "equipamento" : "equipamentos"} em{" "}
            {nomeDoMes(tela.mes)}.
          </p>
          <Link
            href="/rondas"
            className={classesDoBotao({ tamanho: "grande" })}
          >
            Ver rondas
          </Link>
        </Conclusao>
      )}
      {faltam > 0 && faltam === tela.esperando && (
        <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
          {faltam === 1
            ? "1 equipamento espera"
            : `${faltam} equipamentos esperam`}{" "}
          {esperam.justificativas.length > 0
            ? "a sua resposta."
            : "a resposta do chefe. Sua parte acabou."}
        </p>
      )}

      <EsperamVoce {...esperam} />

      <FiltrosNoEndereco
        filtros={[
          {
            nome: "mostrar",
            rotulo: "Mostrar",
            valor: mostrar,
            opcoes: Object.entries(MOSTRAR).map(([valor, rotulo]) => ({
              valor,
              rotulo,
            })),
          },
          {
            nome: "pavimento",
            rotulo: "Pavimento",
            valor: pavimento,
            opcoes: [
              ...(tela.grupos.some((g) => g.meu)
                ? [{ valor: "meus", rotulo: "Meus pavimentos" }]
                : []),
              { valor: "todos", rotulo: "Todos" },
              ...tela.grupos.map((g) => ({
                valor: g.pavimentoId,
                rotulo: variosPredios
                  ? `${g.edificacao} · ${g.pavimento}`
                  : g.pavimento,
              })),
            ],
          },
        ]}
      />

      <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />

      {[...metade].map(
        ([equipamentoId, m]) =>
          m.codigo && (
            <p key={equipamentoId} className="text-corpo">
              {m.codigo} ficou pela metade. Suas respostas estão neste aparelho.
            </p>
          ),
      )}

      {grupos.map((g) => (
        <section
          key={g.pavimentoId}
          aria-labelledby={`p-${g.pavimentoId}`}
          className="grid grid-cols-1 gap-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 wrap-anywhere">
              <h2 id={`p-${g.pavimentoId}`} className="text-subtitulo">
                {variosPredios ? `${g.edificacao} · ` : ""}
                {g.pavimento}
              </h2>
              <p className="text-corpo text-texto-suave">
                {deQuem(g)} · {g.resolvidos} de {g.total}
              </p>
            </div>
            {g.possoInspecionar && (g.livre || g.meu) && (
              <Botao
                variante={g.meu ? "discreto" : "secundario"}
                tamanho="grande"
                carregando={indo === g.pavimentoId}
                onClick={() => trocar(g)}
              >
                {g.meu ? "Deixar livre" : "Vou fazer este"}
              </Botao>
            )}
          </div>
          {g.possoInspecionar && (g.livre || g.meu) && (
            <SemSinalNoPavimento
              rondaId={tela.id}
              pavimentoId={g.pavimentoId}
              pavimento={g.pavimento}
              pacote={pacotes.get(g.pavimentoId)}
              fila={fila}
              usuarioId={usuarioId}
            />
          )}
          {itensDe(g).length > 0 && (
            <ul className="border-t border-linha">
              {itensDe(g).map((i) => (
                <motion.li
                  key={i.id}
                  layout="position"
                  className="border-b border-linha"
                >
                  <Linha
                    item={i}
                    href={
                      // O que já foi feito se lê; o resto se inspeciona.
                      i.inspecao
                        ? `/rondas/${tela.id}/inspecoes/${i.inspecao.id}`
                        : // Já feita sem sinal e ainda na fila: não se abre
                          // outra, que nasceria com outro id.
                          naFila.has(i.id)
                          ? undefined
                          : g.possoInspecionar
                            ? enderecoDe(i.id)
                            : undefined
                    }
                    metade={metade.get(i.id)}
                    guardada={i.inspecao ? undefined : naFila.get(i.id)}
                    aoAbrir={(e) => {
                      if (!i.inspecao) abrir(e, i);
                    }}
                  />
                </motion.li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {tela.itens.length === 0 && !concluida && (
        <EstadoVazio
          icone={CircleCheck}
          titulo={
            mostrar === "falta" && pavimento === "meus"
              ? "Seus pavimentos estão prontos"
              : "Nada para mostrar aqui"
          }
          texto={
            faltam > 0
              ? `Ainda ${faltam === 1 ? "falta" : "faltam"} ${faltam} na ronda.`
              : "Tudo resolvido."
          }
        >
          {(pavimento !== "todos" || mostrar !== "falta") && (
            <Link
              href={{ query: { pavimento: "todos" } }}
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Ver o que falta em todos
            </Link>
          )}
        </EstadoVazio>
      )}

      <Paginas
        pagina={pagina}
        temMais={tela.temMais}
        mostrar={mostrar}
        pavimento={pavimento}
      />

      {posso && proximo && (
        <BarraDeAcoes
          empilhada
          largura=""
          aviso={
            proximo.onde && (
              <p className="text-corpo wrap-anywhere md:hidden">
                Próximo: {proximo.onde}
              </p>
            )
          }
        >
          {!(temEtiqueta && !concluida) && (
            <BotaoLerQr rondaId={tela.id} tipoDaRonda={tela.tipo} />
          )}
          {/* O principal vem por último, na tela e no teclado. O que já foi
              feito sem sinal e espera na fila não se oferece de novo. */}
          {!naFila.has(proximo.id) && (
            <Link
              href={enderecoDe(proximo.id)}
              onClick={(e) => itemProximo && abrir(e, itemProximo)}
              className={classesDoBotao({
                // Com a ronda concluída, o vermelho já é "Ver rondas"; com
                // etiqueta colada, é "Ler QR Code".
                tamanho: concluida || temEtiqueta ? "grande" : "ronda",
                variante: concluida || temEtiqueta ? "secundario" : "primario",
              })}
            >
              Inspecionar {proximo.codigo}
            </Link>
          )}
          {temEtiqueta && !concluida && (
            <BotaoLerQr rondaId={tela.id} tipoDaRonda={tela.tipo} primario />
          )}
        </BarraDeAcoes>
      )}

      <Dialogo
        alerta
        aberto={Boolean(outro)}
        aoFechar={() => setOutro(undefined)}
        titulo={`Este pavimento é de ${outro?.grupo.pessoas.filter(Boolean).join(", ") || "outra pessoa"}`}
        texto="Você pode inspecionar mesmo assim. A inspeção fica no seu nome, e o chefe vê isso na ronda."
      >
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            onClick={() => {
              if (!outro) return;
              lembrar(chaveDoAviso(tela.id, outro.grupo.pavimentoId), "1");
              // Sem conexão, navegar derrubaria a página.
              if (!navigator.onLine) {
                setOutro(undefined);
                recado(
                  "Sem conexão: esta página não consegue abrir outra agora. Fique nela até o sinal voltar.",
                );
                return;
              }
              router.push(enderecoDe(outro.item.id));
              setOutro(undefined);
            }}
          >
            Inspecionar mesmo assim
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setOutro(undefined)}
          >
            Voltar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>

      <Dialogo
        aberto={Boolean(pronto)}
        aoFechar={() => setPronto(undefined)}
        titulo={`${pronto?.pavimento ?? ""} pronto`}
        texto={
          pronto
            ? `${pronto.total} ${pronto.total === 1 ? "equipamento" : "equipamentos"}, ${pronto.comProblema === 0 ? "nenhum com problema" : `${pronto.comProblema} com problema`}.`
            : undefined
        }
      >
        <MarcaDesenhada className="justify-self-center self-center" />
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => setPronto(undefined)}>
            Voltar à ronda
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}

function Linha({
  item,
  href,
  metade,
  guardada,
  aoAbrir,
}: {
  item: Item;
  href?: string;
  metade?: { item: number; de: number };
  /** Feita sem sinal, neste aparelho: ainda na fila, ou parada nela. */
  guardada?: "pendente" | "recusada" | "vencida";
  aoAbrir: (e: MouseEvent) => void;
}) {
  const feita = item.inspecao;
  const situacao =
    item.estado === "esperando"
      ? "Sem acesso, esperando o chefe"
      : item.estado === "sem_acesso"
        ? "Sem acesso"
        : item.estado === "conforme"
          ? "Conforme"
          : item.estado === "nao_conforme"
            ? `${feita?.naoConformes ?? 1} não ${feita?.naoConformes === 1 ? "conforme" : "conformes"}`
            : undefined;
  const marcas = [
    guardada &&
      (guardada === "pendente"
        ? "Guardada neste aparelho, ainda não enviada"
        : "Guardada neste aparelho e não aceita: veja o aviso no alto"),
    metade && `Pela metade, item ${metade.item} de ${metade.de}`,
    item.naoFoiInspecionadoEm &&
      `Não foi inspecionado em ${nomeDoMes(item.naoFoiInspecionadoEm)}`,
    ...(item.prazoVencido ?? []).map(
      (p) => `Prazo vencido: ${DO_PRAZO[p as Prazo].nome.toLowerCase()}`,
    ),
    item.naoConformidades &&
      (item.naoConformidades === 1
        ? "1 não-conformidade aberta"
        : `${item.naoConformidades} não-conformidades abertas`),
  ].filter((m): m is string => Boolean(m));
  const conteudo = (
    <>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block text-corpo font-semibold">{item.codigo}</span>
        <span className="block text-corpo text-texto-suave">
          {[item.caminho.at(-1), item.referencia, item.descricao]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {situacao && (
          <span
            className={`block text-corpo ${item.estado === "nao_conforme" ? "text-critico" : ""}`}
          >
            {situacao}
            {feita?.autor ? ` · ${feita.autor}` : ""}
            {/* Feita sem sinal: a hora em que foi feita e a em que chegou. */}
            {feita?.daFila
              ? ` · ${quandoFoiFeita({ recebidaEm: feita.em, daFila: true, feitaEm: feita.feitaEm })}`
              : ""}
          </span>
        )}
        {item.recado && (
          <span className="block text-corpo text-atencao">
            O chefe pediu outra tentativa: {item.recado}
          </span>
        )}
        {marcas.map((m) => (
          <span key={m} className="block text-corpo text-atencao">
            {m}
          </span>
        ))}
      </span>
      {href && (
        <ChevronRight
          className="size-5 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
      )}
    </>
  );
  const classes = "flex min-h-14 items-center gap-3 py-3";
  return href ? (
    <Link href={href} onClick={aoAbrir} className={classes}>
      {conteudo}
    </Link>
  ) : (
    <div className={classes}>{conteudo}</div>
  );
}

/** A marca que se desenha: só em fim de pavimento e de ronda. */
function Conclusao({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 justify-items-center gap-3 rounded-cartao border border-linha bg-painel p-cartao text-center shadow-cartao">
      <MarcaDesenhada className="justify-self-center self-center" />
      <h2 className="text-subtitulo">{titulo}</h2>
      {children}
    </div>
  );
}
