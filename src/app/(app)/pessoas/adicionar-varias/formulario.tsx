"use client";

import { Check, Printer, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { mascararCpf, pareceEmail } from "@/modulos/identidade/cpf";
import { adicionarVarias } from "@/modulos/organizacoes/acoes";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import type { ResultadoDaLinha } from "@/modulos/organizacoes/pessoas";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { useRecado } from "@/ui/recado";
import { useSegurarSaida } from "@/ui/segurar-saida";
import { Selecao } from "@/ui/selecao";
import { semCair } from "../../../(acesso)/sem-rede";
import {
  camposDoLugar,
  ESCOLHA_ONDE,
  lugarEfetivo,
  podeEmAlgum,
} from "../lugar";
import { OndeVale } from "../onde-vale";
import type { CargoDaTela } from "../tipos";
import { FolhaDeSenhas } from "./folha-de-senhas";
import {
  chaveDe,
  escreverLista,
  type LinhaLida,
  lerLista,
  problemas,
  separar,
} from "./ler-lista";

type Item = LinhaLida & {
  id: number;
  /** Recusa do servidor, até a linha ser mudada. */
  recusa?: string;
};

type Entrou = { id: number; nome: string; cpf: boolean; senha?: string };

const PAINEL =
  "rounded-cartao border border-linha bg-painel p-cartao shadow-cartao";

const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

export function FormularioDeVarias({
  porEmail,
  porCpf,
  master,
  cargos,
  lugares,
  emails,
  limite,
}: {
  porEmail: boolean;
  porCpf: boolean;
  /** Só o Master recebe as senhas provisórias. */
  master: boolean;
  cargos: CargoDaTela[];
  lugares: LugaresParaCargo;
  emails: string[];
  limite: number;
}) {
  const router = useRouter();
  const recado = useRecado();
  const [etapa, setEtapa] = useState<"colar" | "conferir" | "resultado">(
    "colar",
  );
  const [texto, setTexto] = useState("");
  const [cargoId, setCargoId] = useState("");
  const [escolhido, setEscolhido] = useState("");
  const cargo = cargos.find((c) => c.id === cargoId);
  const lugar = lugarEfetivo(cargo, lugares, escolhido);
  const [itens, setItens] = useState<Item[]>([]);
  /** Quais entraram na conferência com problema: não mudam de lugar. */
  const [comProblema, setComProblema] = useState(new Set<number>());
  const [erros, setErros] = useState<{
    lista?: string;
    cargo?: string;
    onde?: string;
  }>({});
  const [falha, setFalha] = useState<string>();
  const [entraram, setEntraram] = useState<Entrou[]>([]);
  const [naoEntraram, setNaoEntraram] = useState<Item[]>([]);
  const [guardou, setGuardou] = useState(false);
  const [enviando, iniciar] = useTransition();
  const aCaminhoDaLista = useRef(false);
  const ocupado = useRef(false);

  const lista = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!erros.lista && !erros.cargo && !erros.onde) return;
    lista.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [erros]);

  const contexto = { porEmail, porCpf, naEmpresa: new Set(emails) };
  const achados = problemas(itens, contexto);
  const erroDe = (i: number) => itens[i].recusa ?? achados[i];
  const prontos = itens.filter((_, i) => !erroDe(i));
  const senhas = entraram.flatMap((e) =>
    e.senha ? [{ nome: e.nome, senha: e.senha }] : [],
  );
  const naTela = senhas.length > 0 && !guardou;
  // Enquanto envia, as senhas já podem estar sendo criadas no servidor.
  const segurando =
    naTela ||
    (master && enviando && prontos.some((i) => !pareceEmail(i.contato)));

  // No resultado, só há o que perder se alguém ficou de fora.
  const preenchido =
    etapa === "resultado"
      ? naoEntraram.length > 0
      : etapa === "colar"
        ? texto.trim() !== ""
        : itens.length > 0;
  const sair = usePerguntaAoSair(!segurando && preenchido);

  // Com as senhas em jogo, a peça segura só os links: o "voltar" e o fechar
  // da aba ficam com o efeito logo abaixo, que vale em todo navegador e em
  // todo "voltar" seguido (a peça depende de uma API que nem todos têm e
  // que só deixa segurar um "voltar" por toque na página).
  useSegurarSaida(
    segurando,
    (ir) => {
      if (window.confirm("As senhas só aparecem agora. Sair sem imprimir?")) {
        ir();
      }
    },
    { soLinks: true },
  );

  // Sair agora perderia as senhas: o navegador pergunta antes.
  useEffect(() => {
    if (!segurando) return;
    aCaminhoDaLista.current = false;
    const aoSair = (e: BeforeUnloadEvent) => e.preventDefault();
    // O Voltar do navegador não dispara beforeunload: uma entrada a mais no
    // histórico, no mesmo endereço, segura a pessoa na tela para perguntar.
    // Anotado aqui, e não em history.state, que o Next reescreve.
    let temEntrada = false;
    const tela = window.location.pathname;
    const segurar = () => {
      window.history.pushState(null, "", window.location.href);
      temEntrada = true;
    };
    const aoVoltar = () => {
      if (window.confirm("As senhas só aparecem agora. Sair sem imprimir?")) {
        window.removeEventListener("popstate", aoVoltar);
        temEntrada = false;
        window.history.back();
        return;
      }
      segurar();
    };
    segurar();
    window.addEventListener("popstate", aoVoltar);
    window.addEventListener("beforeunload", aoSair);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      window.removeEventListener("beforeunload", aoSair);
      // Já não há o que segurar: a entrada a mais sai, senão o primeiro Voltar
      // não faz nada. Se a pessoa já foi a outra página, ela não está no topo.
      // Na ida para a lista, o replace já toma o lugar dela.
      if (
        temEntrada &&
        !aCaminhoDaLista.current &&
        window.location.pathname === tela
      ) {
        window.history.back();
      }
    };
  }, [segurando]);

  function revisar(novos: Item[]) {
    const ruins = problemas(novos, contexto);
    setItens(novos);
    setComProblema(
      new Set(novos.filter((n, i) => n.recusa ?? ruins[i]).map((n) => n.id)),
    );
    setFalha(undefined);
    setEtapa("conferir");
  }

  function conferir() {
    const lidas = lerLista(texto);
    const novos = {
      lista:
        lidas.length === 0
          ? "Cole ou escreva pelo menos uma pessoa."
          : lidas.length > limite
            ? `Envie até ${limite} pessoas por vez.`
            : undefined,
      cargo: cargos.length > 0 && !cargoId ? "Escolha um cargo." : undefined,
      onde: cargo && !lugar.chave ? ESCOLHA_ONDE : undefined,
    };
    setErros(novos);
    if (novos.lista || novos.cargo || novos.onde) return;
    revisar(lidas.map((l, id) => ({ ...l, id })));
  }

  function mudar(id: number, mudanca: Partial<Item>) {
    setItens((antes) =>
      antes.map((i) =>
        i.id === id ? { ...i, ...mudanca, recusa: undefined } : i,
      ),
    );
  }

  function enviar() {
    // Um segundo envio traria "já está na lista" e apagaria as senhas geradas.
    // Sem lugar, o servidor daria o cargo na empresa inteira.
    if (ocupado.current || (cargo && !lugar.chave)) return;
    ocupado.current = true;
    const lote = prontos;
    iniciar(async () => {
      const resposta = await semCair<{
        erro?: string;
        resultados?: ResultadoDaLinha[];
      }>(() =>
        adicionarVarias({
          cargoId,
          ...(cargo && camposDoLugar(lugar.chave)),
          linhas: lote.map((i) =>
            pareceEmail(i.contato)
              ? { nome: i.nome, email: chaveDe(i.contato) }
              : { nome: i.nome, cpf: chaveDe(i.contato) },
          ),
        }),
      );
      ocupado.current = false;
      iniciar(() => {
        const { resultados } = resposta;
        if (!resultados) {
          setFalha(resposta.erro);
          return;
        }
        setEntraram(
          resultados
            .filter((r) => r.ok)
            .map((r) => ({
              id: lote[r.linha].id,
              nome: lote[r.linha].nome,
              cpf: !pareceEmail(lote[r.linha].contato),
              senha: r.senha,
            })),
        );
        // Só o que não entrou volta: reenviar nunca repete quem já entrou.
        const fora = new Map(
          resultados.filter((r) => !r.ok).map((r) => [lote[r.linha].id, r]),
        );
        setNaoEntraram(
          itens
            .filter((i) => fora.has(i.id))
            .map((i) => ({ ...i, recusa: fora.get(i.id)?.erro })),
        );
        setGuardou(false);
        setEtapa("resultado");
      });
    });
  }

  function concluir() {
    setGuardou(true);
    if (naoEntraram.length > 0) {
      setEntraram([]);
      revisar(naoEntraram);
      return;
    }
    recado(plural(entraram.length, "pessoa adicionada", "pessoas adicionadas"));
    aCaminhoDaLista.current = true;
    router.replace("/pessoas");
  }

  if (etapa === "resultado") {
    const total = plural(
      entraram.length,
      "pessoa adicionada",
      "pessoas adicionadas",
    );
    const acessos = entraram.filter((e) => e.cpf);
    const convites = entraram.length - acessos.length;
    const semSenha = acessos.filter((e) => !e.senha);
    return (
      <>
        <CabecalhoDaPagina
          semSaida
          titulo={
            naoEntraram.length > 0
              ? `${total}, ${plural(naoEntraram.length, "não entrou", "não entraram")}`
              : total
          }
        />
        <div className="mt-6 grid grid-cols-1 gap-6">
          <motion.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.25 }}
            className="flex size-12 items-center justify-center rounded-full bg-ok-suave text-ok"
          >
            <Check className="size-6" aria-hidden="true" />
          </motion.span>
          <p className="text-corpo text-texto-suave wrap-anywhere">
            {`${plural(convites, "convite criado", "convites criados")} e ${plural(acessos.length, "acesso", "acessos")} com CPF.`}
          </p>
          {semSenha.length > 0 && (
            <div className="grid grid-cols-1 gap-2 text-corpo wrap-anywhere">
              <p>
                Falta a senha. Peça ao Master para gerar a senha provisória e
                entregar. Até lá, não conseguem entrar:
              </p>
              <ul className="grid grid-cols-1 gap-1">
                {semSenha.map((e) => (
                  <li key={e.id} className="font-semibold">
                    {e.nome}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {senhas.length > 0 && (
            <>
              <p className="flex items-start gap-2 text-corpo text-atencao">
                <TriangleAlert
                  className="mt-0.5 size-5 shrink-0"
                  aria-hidden="true"
                />
                As senhas só aparecem agora. Imprima antes de sair.
              </p>
              <div className={PAINEL}>
                <table className="w-full table-fixed text-left text-corpo">
                  <thead>
                    <tr className="border-b border-linha">
                      <th className="py-2 pr-4 font-medium">Nome</th>
                      <th className="py-2 font-medium">Senha provisória</th>
                    </tr>
                  </thead>
                  <tbody>
                    {senhas.map((s) => (
                      <tr
                        key={s.senha}
                        className="border-b border-linha last:border-b-0"
                      >
                        <td className="py-3 pr-4 wrap-anywhere">{s.nome}</td>
                        <td
                          data-senha
                          className="select-all py-3 font-mono wrap-anywhere"
                        >
                          {s.senha}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <FolhaDeSenhas senhas={senhas} />
            </>
          )}
          {naoEntraram.length > 0 && (
            <ul className="grid grid-cols-1 gap-1 text-corpo wrap-anywhere">
              {naoEntraram.map((i) => (
                <li key={i.id}>
                  <span className="font-semibold">{i.nome}:</span> {i.recusa}
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-1 gap-3 md:flex">
            {senhas.length > 0 && (
              <Botao tamanho="grande" onClick={() => window.print()}>
                <Printer className="size-5 shrink-0" aria-hidden="true" />
                Imprimir senhas
              </Botao>
            )}
            <Botao
              variante={senhas.length > 0 ? "secundario" : "primario"}
              tamanho="grande"
              onClick={concluir}
            >
              {senhas.length > 0
                ? "Já guardei as senhas"
                : naoEntraram.length > 0
                  ? "Corrigir quem não entrou"
                  : "Ver pessoas"}
            </Botao>
          </div>
        </div>
        {sair.pergunta}
      </>
    );
  }

  const { ruins, boas } = separar(
    itens,
    itens.map((_, i) => erroDe(i)),
    comProblema,
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <CabecalhoDaPagina
        titulo="Adicionar várias pessoas"
        caminho={[{ href: "/pessoas", rotulo: "Pessoas" }]}
      />
      {etapa !== "colar" && (
        <p className="text-corpo text-texto-suave">
          {`${plural(prontos.length, "pronta", "prontas")}, ${itens.length - prontos.length} com problema.`}
        </p>
      )}

      {etapa === "colar" ? (
        <form
          ref={lista}
          noValidate
          className="@container/varias grid grid-cols-1 gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            conferir();
          }}
        >
          {/* Largura toda: com espaço, a lista à esquerda e o que vale para
              todas à direita. */}
          <div
            className={
              cargos.length > 0
                ? "grid grid-cols-1 items-start gap-5 @3xl/varias:grid-cols-[2fr_1fr] @3xl/varias:gap-6"
                : "grid grid-cols-1 gap-5"
            }
          >
            <AreaDeTexto
              rotulo="Lista de pessoas"
              ajuda="Uma pessoa por linha: nome e, depois, CPF ou e-mail. Exemplo: Carlos Nogueira; carlos@exemplo.com"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              erro={erros.lista}
              spellCheck={false}
            />
            {cargos.length > 0 && (
              <div className="grid grid-cols-1 content-start gap-5">
                <Selecao
                  rotulo="Cargo de todas"
                  value={cargoId}
                  onChange={(e) => setCargoId(e.target.value)}
                  erro={erros.cargo}
                >
                  <option value="" disabled>
                    Escolha um cargo
                  </option>
                  {cargos.map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={!podeEmAlgum(c.ondePosso)}
                    >
                      {c.nome}
                      {!podeEmAlgum(c.ondePosso) &&
                        " (tem permissões que você não tem)"}
                    </option>
                  ))}
                </Selecao>
                {cargo && lugar.mostra && (
                  <OndeVale
                    cargo={cargo}
                    lugares={lugares}
                    valor={lugar.chave}
                    aoMudar={setEscolhido}
                    erro={lugar.chave ? undefined : erros.onde}
                  />
                )}
              </div>
            )}
          </div>
          <BarraDeAcoes>
            <Link
              href="/pessoas"
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Cancelar
            </Link>
            <Botao type="submit" tamanho="grande">
              Conferir lista
            </Botao>
          </BarraDeAcoes>
        </form>
      ) : (
        <>
          {ruins.length > 0 && (
            <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-grade">
              {ruins.map((item) => {
                const erro = erroDe(itens.indexOf(item));
                return (
                  <li
                    key={item.id}
                    className={`${PAINEL} grid grid-cols-1 content-start gap-4`}
                  >
                    <Campo
                      rotulo="Nome"
                      name="nome"
                      autoComplete="off"
                      value={item.nome}
                      onChange={(e) => mudar(item.id, { nome: e.target.value })}
                    />
                    <Campo
                      rotulo="CPF ou e-mail"
                      name="contato"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={item.contato}
                      onChange={(e) =>
                        mudar(item.id, {
                          contato: e.target.value,
                          semCpf: false,
                        })
                      }
                    />
                    <p
                      className={`text-corpo ${erro ? "text-critico" : "text-ok"}`}
                    >
                      {erro ?? "Pronta."}
                    </p>
                    <Botao
                      variante="secundario"
                      className="justify-self-start"
                      onClick={() =>
                        setItens((antes) =>
                          antes.filter((i) => i.id !== item.id),
                        )
                      }
                    >
                      Tirar da lista
                    </Botao>
                  </li>
                );
              })}
            </ul>
          )}
          {boas.length > 0 && (
            <div className="@container rounded-cartao border border-linha bg-painel shadow-cartao">
              <table className="w-full table-fixed text-left text-corpo @max-2xl:block">
                <thead className="@max-2xl:sr-only">
                  <tr className="border-b border-linha">
                    <th className="px-4 py-3 font-medium">Nome</th>
                    <th className="px-4 py-3 font-medium">CPF ou e-mail</th>
                    <th className="px-4 py-3 font-medium">Como entra</th>
                  </tr>
                </thead>
                <tbody className="@max-2xl:block">
                  {boas.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-linha last:border-b-0 @max-2xl:block @max-2xl:p-cartao"
                    >
                      <td className="font-semibold wrap-anywhere @max-2xl:block @2xl:px-4 @2xl:py-3">
                        {item.nome}
                      </td>
                      <td className="tabular-nums wrap-anywhere @max-2xl:block @2xl:px-4 @2xl:py-3">
                        {pareceEmail(item.contato)
                          ? item.contato
                          : mascararCpf(item.contato)}
                      </td>
                      <td className="text-texto-suave @max-2xl:block @2xl:px-4 @2xl:py-3">
                        {pareceEmail(item.contato)
                          ? "Vai receber convite"
                          : master
                            ? "Vai ter senha provisória"
                            : "O Master gera a senha depois"}
                        {item.semCpf && ". O CPF não será guardado."}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <BarraDeAcoes aviso={<AvisoDeErro mensagem={falha} />}>
            <Link
              href="/pessoas"
              className={classesDoBotao({
                variante: "secundario",
                tamanho: "grande",
              })}
            >
              Cancelar
            </Link>
            <Botao
              variante="secundario"
              tamanho="grande"
              disabled={enviando}
              onClick={() => {
                // Reler o texto original perderia as correções e traria de
                // volta quem já entrou.
                setTexto(escreverLista(itens));
                setEtapa("colar");
              }}
            >
              Voltar
            </Botao>
            {prontos.length > 0 && (
              <Botao tamanho="grande" carregando={enviando} onClick={enviar}>
                Adicionar {plural(prontos.length, "pessoa", "pessoas")}
              </Botao>
            )}
          </BarraDeAcoes>
        </>
      )}
      {sair.pergunta}
    </div>
  );
}
