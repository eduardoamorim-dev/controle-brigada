"use client";

import { useState } from "react";
import {
  definirCargos,
  mudarCargoDoConvite,
} from "@/modulos/organizacoes/acoes";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import type { CargoDaPessoa, Pessoa } from "@/modulos/organizacoes/pessoas";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { BotaoQueFecha, BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio } from "../use-envio";
import {
  avisosDoLugar,
  type Chave,
  camposDoLugar,
  chaveDe,
  EMPRESA,
  ESCOLHA_ONDE,
  escondeLugar,
  lugarEfetivo,
  lugaresPerdidos,
  noPedido,
  type Opcao,
  opcoesDe,
  podeEmAlgum,
} from "./lugar";
import { OndeVale } from "./onde-vale";
import type { CargoDaTela } from "./tipos";

type Props = {
  pessoa: Pessoa;
  cargos: CargoDaTela[];
  /** Onde quem está na tela dá e tira cargos. */
  lugares: LugaresParaCargo;
  /** O Master não sai desta pessoa: não sobraria outro que entre com e-mail. */
  ultimoMaster: boolean;
  aoFechar: () => void;
  devolverFocoA: HTMLElement | null;
};

const SEM_PERMISSAO = "Tem permissões que você não tem.";

function Aviso({ children }: { children: string }) {
  return <p className="text-corpo text-atencao">{children}</p>;
}

/** "Sede", "Sede e Galpão 2" ou "3 lugares". */
const juntar = (nomes: string[]) =>
  nomes.length > 2 ? `${nomes.length} lugares` : nomes.join(" e ");

const alcanceDe = ({ unidades }: LugaresParaCargo) =>
  unidades.flatMap((u) =>
    u.posso ? [u.nome] : u.edificacoes.map((e) => e.nome),
  );

/** Cargo por cargo, os lugares em que a pessoa o tem (ou passará a ter). */
type Escolhas = Map<string, Set<Chave>>;

function escolhasDe(cargos: CargoDaPessoa[]): Escolhas {
  const mapa: Escolhas = new Map();
  for (const c of cargos) {
    mapa.set(c.id, (mapa.get(c.id) ?? new Set()).add(chaveDe(c)));
  }
  return mapa;
}

/** O que um cargo tem de cada lugar já gravado. */
const gravado = (pessoa: Pessoa, cargoId: string, chave: Chave) =>
  pessoa.cargos.find((c) => c.id === cargoId && chaveDe(c) === chave);

const presasDe = (pessoa: Pessoa, cargoId: string) =>
  pessoa.cargos.filter((c) => c.id === cargoId && !c.podeTirar);

/** Cargos de quem já é da empresa: um ou mais, cada um no seu lugar. */
export function MudarCargos({
  pessoa,
  cargos,
  lugares,
  ultimoMaster,
  aoFechar,
  devolverFocoA,
}: Props) {
  const recado = useRecado();
  const [antes] = useState(() => escolhasDe(pessoa.cargos));
  const [escolhas, setEscolhas] = useState(() => escolhasDe(pessoa.cargos));
  const [confirmando, setConfirmando] = useState<string>();
  const [tentou, setTentou] = useState(false);
  const { estado, recusa, enviando, enviar } = useEnvio(definirCargos, () => {
    recado(`Cargos de ${pessoa.nome.split(/\s+/)[0]} salvos.`);
    aoFechar();
  });

  // Os que a pessoa tem e quem edita não pode dar entram presos.
  const linhas = [
    ...cargos.map((c) => ({ id: c.id, nome: c.nome, cargo: c })),
    ...[...new Map(pessoa.cargos.map((c) => [c.id, c.nome]))]
      .filter(([id]) => !cargos.some((c) => c.id === id))
      .map(([id, nome]) => ({ id, nome, cargo: undefined })),
  ];
  const semEscolha = escondeLugar(lugares, pessoa.cargos);
  const opcoesDoCargo = (c?: CargoDaTela): Opcao[] => {
    if (!c) return [];
    const todas = opcoesDe(lugares, c.ondePosso);
    return c.master || semEscolha
      ? todas.filter((o) => o.chave === EMPRESA)
      : todas;
  };
  const daCargos = (id: string) => cargos.find((c) => c.id === id)?.daCargos;

  const mudar = (id: string, f: (lugaresDoCargo: Set<Chave>) => void) =>
    setEscolhas((atual) => {
      const depois = new Map(atual);
      const conjunto = new Set(depois.get(id));
      f(conjunto);
      depois.set(id, conjunto);
      return depois;
    });

  function marcarCargo(id: string, opcoes: Opcao[], marcar: boolean) {
    const presas = presasDe(pessoa, id).map(chaveDe);
    setEscolhas((atual) => {
      const depois = new Map(atual);
      if (!marcar) {
        if (presas.length > 0) depois.set(id, new Set(presas));
        else depois.delete(id);
        return depois;
      }
      // Já tinha: volta como estava. Novo: a empresa inteira, ou o único lugar.
      const inicial =
        antes.get(id) ??
        new Set(
          opcoes.some((o) => o.chave === EMPRESA)
            ? [EMPRESA]
            : opcoes.length === 1
              ? [opcoes[0].chave]
              : [],
        );
      depois.set(id, new Set(inicial));
      return depois;
    });
  }

  function marcarLugar(id: string, opcao: Opcao, marcar: boolean) {
    const presas = new Set(presasDe(pessoa, id).map(chaveDe));
    mudar(id, (conjunto) => {
      if (!marcar) {
        conjunto.delete(opcao.chave);
        return;
      }
      if (opcao.chave === EMPRESA) {
        for (const c of conjunto) if (!presas.has(c)) conjunto.delete(c);
      } else {
        conjunto.delete(EMPRESA);
        // A unidade toda cobre os prédios dela.
        for (const o of opcoesDoCargo(cargos.find((c) => c.id === id))) {
          if (o.dentroDe === opcao.chave) conjunto.delete(o.chave);
        }
      }
      conjunto.add(opcao.chave);
    });
  }

  const pares = (mapa: Escolhas) =>
    [...mapa].flatMap(([id, lugaresDoCargo]) =>
      [...lugaresDoCargo].map((chave) => noPedido(id, chave)),
    );
  const entram = pares(escolhas).filter((p) => !pares(antes).includes(p));
  const saem = pares(antes).filter((p) => !pares(escolhas).includes(p));
  const semLugar = [...escolhas.values()].some((l) => l.size === 0);
  const deuMaster = cargos.some(
    (c) => c.master && escolhas.has(c.id) && !antes.has(c.id),
  );
  // Só quem vê tudo sabe que a pessoa ficaria sem nenhum.
  const semNenhum = lugares.empresaInteira && escolhas.size === 0;

  /** Onde eu deixaria de dar e tirar cargos; nulo quando não perco nada. */
  function perdas(): string | null {
    if (!pessoa.euMesmo) return null;
    const onde = (mapa: Escolhas) =>
      [...mapa].flatMap(([id, l]) => (daCargos(id) ? [...l] : []));
    const depois = onde(escolhas);
    const perdidos = lugaresPerdidos(onde(antes), depois, pessoa.cargos);
    if (perdidos.length === 0) return null;
    if (perdidos.includes(EMPRESA))
      return depois.length ? " na empresa inteira" : "";
    const nomes = perdidos.map(
      (chave) =>
        pessoa.cargos.find((c) => chaveDe(c) === chave)?.lugar.nome ?? "",
    );
    return ` em ${juntar([...new Set(nomes)])}`;
  }

  function salvar(confirmado = false) {
    setTentou(true);
    if (semLugar) return;
    const perda = perdas();
    if (perda !== null && !confirmado) {
      setConfirmando(perda);
      return;
    }
    setConfirmando(undefined);
    const dados = new FormData();
    dados.set("membroId", pessoa.id);
    // Vai o que mudou, e não o conjunto: não desfaz o que outro fez no meio.
    dados.set("formato", "mudancas");
    for (const p of entram) dados.append("entram", p);
    for (const p of saem) dados.append("saem", p);
    enviar(dados);
  }

  if (confirmando !== undefined) {
    return (
      <Dialogo
        alerta
        aberto
        aoFechar={() => setConfirmando(undefined)}
        devolverFocoA={devolverFocoA}
        titulo="Você vai perder este acesso"
        texto={`Depois de salvar, você não consegue mais dar e tirar cargos${confirmando}. Outra pessoa vai precisar devolver a permissão.`}
      >
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => salvar(true)}>
            Salvar mesmo assim
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setConfirmando(undefined)}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    );
  }

  const nada = linhas.length === 0;
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      titulo={`Cargos de ${pessoa.nome}`}
      perguntaAoFechar="edicao"
      // Voltando do aviso de acesso, a janela é outra: os campos já chegam
      // mudados e não servem de comparação.
      mudou={entram.length > 0 || saem.length > 0}
      texto={
        nada
          ? `Você não tem nenhum cargo para dar em ${juntar(alcanceDe(lugares))}.`
          : lugares.empresaInteira
            ? "Marque um ou mais. A mudança vale na hora."
            : `Você dá e tira cargos em ${juntar(alcanceDe(lugares))}. A mudança vale na hora.`
      }
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            {nada ? "Fechar" : "Cancelar"}
          </BotaoQueFecha>
          {!nada && (
            <Botao
              carregando={enviando}
              disabled={semNenhum}
              onClick={() => salvar()}
            >
              Salvar cargos
            </Botao>
          )}
        </>
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <div className="divide-y divide-linha">
        {linhas.map(({ id, nome, cargo }) => {
          const opcoes = opcoesDoCargo(cargo);
          const doCargo = escolhas.get(id);
          const presas = presasDe(pessoa, id);
          const maior = presas.find((c) => c.lugar.tipo !== "edificacao");
          const fixoMaster = Boolean(cargo?.master && ultimoMaster && doCargo);
          const semOpcao = opcoes.length === 0;
          const coberto = presas.some((c) => c.lugar.tipo === "empresa");
          // Cargo que não posso dar: não marco, e não tiro o que está preso.
          const alheio = semOpcao && (!antes.has(id) || presas.length > 0);
          const travado = enviando || fixoMaster || coberto || alheio;
          // O que a pessoa tem fora das opções: preso, ou arquivado.
          const fora = [...(antes.get(id) ?? [])].filter(
            (chave) => !opcoes.some((o) => o.chave === chave),
          );
          const comCampo = doCargo && !cargo?.master && !semEscolha;
          const unico = !lugares.empresaInteira && opcoes.length === 1;
          return (
            <div key={id} className="pb-1">
              <Caixa
                rotulo={nome}
                marcada={Boolean(doCargo)}
                travada={travado}
                motivo={
                  fixoMaster
                    ? "A empresa precisa de pelo menos um Master que entre com e-mail."
                    : coberto && !lugares.empresaInteira
                      ? "Já vale na empresa inteira. Você não pode mudar."
                      : alheio || coberto
                        ? SEM_PERMISSAO
                        : undefined
                }
                ajuda={
                  cargo?.descricao && (
                    <p className="text-texto-suave">{cargo.descricao}</p>
                  )
                }
                aoMudar={(m) => marcarCargo(id, opcoes, m)}
              />
              {alheio && !coberto && presas.length > 0 && (
                <p className="pb-2 pl-9 text-corpo text-texto-suave">
                  Vale em {presas.map((c) => c.lugar.nome).join(", ")}.
                </p>
              )}
              {comCampo && !coberto && !alheio && (
                // `relative`: o texto só para leitor de tela (sr-only) é
                // absoluto e, sem um pai posicionado aqui, ficava preso à
                // janela: ela ganhava uma rolagem própria além da do miolo.
                <fieldset className="relative min-w-0 pb-2 pl-9">
                  <legend className="text-corpo font-medium">
                    Onde vale
                    <span className="sr-only"> o cargo {nome}</span>
                  </legend>
                  {unico && fora.length === 0 ? (
                    <p className="text-corpo">Vale em {opcoes[0].nome}.</p>
                  ) : (
                    <>
                      {fora.map((chave) => {
                        const c = gravado(pessoa, id, chave);
                        if (!c) return null;
                        const rotulo = c.lugar.nome ?? "Empresa inteira";
                        return (
                          <Caixa
                            key={chave}
                            rotulo={
                              c.lugar.arquivado
                                ? `${rotulo} (arquivado)`
                                : rotulo
                            }
                            marcada={doCargo.has(chave)}
                            travada={enviando || !c.podeTirar}
                            motivo={
                              c.podeTirar
                                ? undefined
                                : c.lugar.tipo === "unidade"
                                  ? "Já vale na unidade toda. Você não pode mudar."
                                  : "Você não pode mudar."
                            }
                            aoMudar={(m) =>
                              mudar(id, (s) =>
                                m ? s.add(chave) : s.delete(chave),
                              )
                            }
                          />
                        );
                      })}
                      {opcoes.map((o) => {
                        const incluso = Boolean(
                          o.dentroDe &&
                            (doCargo.has(o.dentroDe) ||
                              maior?.unidadeId === o.dentroDe.split(":")[1]),
                        );
                        const preso = presas.some(
                          (c) => chaveDe(c) === o.chave,
                        );
                        return (
                          <div
                            key={o.chave}
                            className={o.dentroDe ? "pl-6" : undefined}
                          >
                            <Caixa
                              rotulo={
                                o.dentroDe || o.chave === EMPRESA
                                  ? o.nome
                                  : `${o.nome} (unidade toda)`
                              }
                              marcada={incluso || doCargo.has(o.chave)}
                              travada={enviando || incluso || preso}
                              motivo={
                                incluso
                                  ? "já incluído"
                                  : preso
                                    ? "Você não pode mudar."
                                    : undefined
                              }
                              aoMudar={(m) => marcarLugar(id, o, m)}
                            />
                          </div>
                        );
                      })}
                    </>
                  )}
                  {tentou && doCargo.size === 0 && (
                    <p role="alert" className="text-corpo text-critico">
                      {ESCOLHA_ONDE}
                    </p>
                  )}
                  {cargo &&
                    avisosDoLugar(
                      cargo,
                      doCargo,
                      [...doCargo].filter((c) => c.startsWith("unidade:")),
                      lugares,
                    ).map((aviso) => <Aviso key={aviso}>{aviso}</Aviso>)}
                </fieldset>
              )}
            </div>
          );
        })}
      </div>
      {deuMaster && (
        <Aviso>
          O Master pode tudo na empresa, inclusive tirar o seu acesso.
        </Aviso>
      )}
      {semNenhum && (
        <Aviso>Toda pessoa precisa de pelo menos um cargo. Escolha um.</Aviso>
      )}
      {tentou && semLugar && <Aviso>{ESCOLHA_ONDE}</Aviso>}
    </Dialogo>
  );
}

/** Quem ainda não aceitou o convite leva um cargo só, num lugar só. */
export function MudarCargoDoConvite({
  pessoa,
  cargos,
  lugares,
  aoFechar,
  devolverFocoA,
}: Omit<Props, "ultimoMaster">) {
  const recado = useRecado();
  const convidado = pessoa.cargos[0];
  const atual = convidado?.id ?? "";
  const lugarAtual = convidado ? chaveDe(convidado) : EMPRESA;
  const [cargoId, setCargoId] = useState(atual);
  const [escolhido, setEscolhido] = useState(lugarAtual);
  const [tentou, setTentou] = useState(false);
  const { estado, recusa, enviando, enviar } = useEnvio(
    mudarCargoDoConvite,
    (r) => {
      recado(r.aviso ?? "Cargo do convite salvo.");
      aoFechar();
    },
  );
  const cargo = cargos.find((c) => c.id === cargoId);
  const preso = cargos.some((c) => c.id === atual && !podeEmAlgum(c.ondePosso));
  // Convite num lugar: o campo aparece sempre, e o que não couber no cargo
  // novo não vira empresa inteira sozinho.
  const lugar = lugarEfetivo(cargo, lugares, escolhido, {
    inicial: lugarAtual,
    semprePergunta: lugarAtual !== EMPRESA,
  });

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      titulo={`Cargo de ${pessoa.nome}`}
      perguntaAoFechar="edicao"
      texto="É com este cargo que a pessoa entra quando aceitar o convite."
      // Os botões ficam no rodapé da janela, fora do que rola: continuam à
      // vista com o miolo comprido, no celular e com a letra grande.
      rodape={
        <>
          <BotaoQueFecha
            variante="secundario"
            disabled={enviando}
            data-fechar
            onClick={aoFechar}
          >
            Cancelar
          </BotaoQueFecha>
          {!preso && (
            <Botao
              carregando={enviando}
              disabled={!cargoId}
              onClick={() => {
                setTentou(true);
                if (!lugar.chave) return;
                const dados = new FormData();
                dados.set("conviteId", pessoa.id);
                dados.set("cargoId", cargoId);
                // Sempre os dois: sem eles, o convite ficaria onde está.
                const campos = camposDoLugar(lugar.chave);
                dados.set("unidadeId", campos.unidadeId);
                dados.set("edificacaoId", campos.edificacaoId);
                enviar(dados);
              }}
            >
              Salvar cargo
            </Botao>
          )}
        </>
      }
    >
      <AvisoDeErro mensagem={recusa} resposta={estado} />
      <Selecao
        rotulo="Cargo"
        value={cargoId}
        disabled={preso || enviando}
        onChange={(e) => setCargoId(e.target.value)}
      >
        <option value="" disabled>
          Escolha um cargo
        </option>
        {cargos.map((c) => (
          <option key={c.id} value={c.id} disabled={!podeEmAlgum(c.ondePosso)}>
            {c.nome}
            {!podeEmAlgum(c.ondePosso) && " (tem permissões que você não tem)"}
          </option>
        ))}
      </Selecao>
      {cargo && lugar.mostra && (
        <OndeVale
          cargo={cargo}
          lugares={lugares}
          valor={lugar.chave}
          aoMudar={setEscolhido}
          disabled={preso || enviando}
          erro={tentou && !lugar.chave ? ESCOLHA_ONDE : undefined}
        />
      )}
      {preso && <p className="text-corpo text-texto-suave">{SEM_PERMISSAO}</p>}
    </Dialogo>
  );
}
