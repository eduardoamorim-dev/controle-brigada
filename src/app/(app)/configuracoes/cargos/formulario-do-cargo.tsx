"use client";

import { Card, Flex, Heading, Text } from "@radix-ui/themes";
import { ChevronDown, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { criarCargo, editarCargo } from "@/modulos/organizacoes/acoes";
import { enderecoDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { CATALOGO, type Permissao } from "@/modulos/organizacoes/permissoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { useSegurarSaida } from "@/ui/segurar-saida";
import { TEXTOS_DE_SAIDA } from "@/ui/textos-de-saida";
import { useEnvio } from "../../use-envio";
import { type CargoAExcluir, ExcluirCargo } from "./excluir-cargo";

/** Permissões que decidem coisa grande levam um aviso sempre à vista. */
const AVISOS: Partial<Record<Permissao, string>> = {
  "equipamentos.excluir":
    "Quem tem esta permissão pode retirar equipamentos de uso.",
  "empresa.atribuir":
    "Quem tem esta permissão decide o acesso das outras pessoas, dentro do que ela mesma pode fazer.",
  "empresa.remover":
    "Quem tem esta permissão pode tirar o acesso de outras pessoas a esta empresa.",
  "empresa.dados":
    "Quem tem esta permissão pode mudar o nome e os dados da empresa.",
};

const areas = Object.entries(CATALOGO).map(([id, area]) => {
  const itens = Object.entries(area.permissoes) as [Permissao, string][];
  return {
    id,
    titulo: area.titulo,
    itens,
    ver: itens.find(([c]) => c.endsWith(".ver"))?.[0],
  };
});

const LISTA = enderecoDeConfiguracoes({ aba: "cargos" });
const SUMIU = "Este cargo não existe mais.";

export type DadosDoFormulario = {
  titulo: string;
  texto?: string;
  /** Presente só ao editar. */
  cargo?: { id: string; versao: string };
  nome: string;
  descricao: string;
  marcadas: Permissao[];
  /** O que quem está editando pode dar ou tirar. */
  minhas: Permissao[];
  /** Tirar "Criar e editar cargos" daqui tira o acesso de quem edita. */
  perderiaAcesso?: boolean;
  excluir?: CargoAExcluir;
  /** O Master: só para ver. */
  travado?: boolean;
};

export function FormularioDoCargo(props: DadosDoFormulario) {
  const { cargo, travado = false } = props;
  const router = useRouter();
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState(props.nome);
  const [descricao, setDescricao] = useState(props.descricao);
  // Quem cadastra ou retira equipamento também os vê: cargo antigo sem o "Ver"
  // abre com ele marcado.
  const [iniciais] = useState(() => {
    const marcadas = new Set(props.marcadas);
    if (
      marcadas.has("equipamentos.editar") ||
      marcadas.has("equipamentos.excluir")
    ) {
      marcadas.add("equipamentos.ver");
    }
    return marcadas;
  });
  const [marcadas, setMarcadas] = useState(() => new Set(iniciais));
  const [abertos, setAbertos] = useState(() => new Set([areas[0].id]));
  const [dialogo, setDialogo] = useState<"perder" | "sair" | "excluir">();
  const [erroDeNome, setErroDeNome] = useState<string>();
  const [tentativa, setTentativa] = useState(0);
  const minhas = new Set(props.minhas);

  const { estado, enviando, enviar } = useEnvio(
    cargo ? editarCargo : criarCargo,
    (r) => {
      // Só a criação devolve id: é o cargo que acende na lista.
      if ("id" in r) marcarNovo(String(r.id));
      recado(r.aviso ?? "Cargo salvo.");
      router.push(LISTA);
    },
  );

  // Com erro, o foco vai ao primeiro campo com problema, ou ao aviso.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a mesma recusa de novo leva o foco de volta
  useEffect(() => {
    if (!estado.erro && !estado.campos && !erroDeNome) return;
    const alvo =
      formulario.current?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      formulario.current?.querySelector<HTMLElement>("[data-aviso]");
    alvo?.focus();
  }, [estado, erroDeNome, tentativa]);

  const textosDeSaida = TEXTOS_DE_SAIDA[props.cargo ? "edicao" : "novo"];
  const mudou =
    nome !== props.nome ||
    descricao !== props.descricao ||
    marcadas.size !== iniciais.size ||
    [...iniciais].some((p) => !marcadas.has(p));

  function mudar(codigos: Permissao[], marcar: boolean) {
    setMarcadas((antes) => {
      const depois = new Set(antes);
      for (const c of codigos) {
        if (!minhas.has(c)) continue;
        if (marcar) depois.add(c);
        else depois.delete(c);
      }
      // Quem faz algo em uma área precisa ver a área.
      for (const { itens, ver } of areas) {
        if (ver && minhas.has(ver) && itens.some(([c]) => depois.has(c))) {
          depois.add(ver);
        }
      }
      return depois;
    });
  }

  function salvar(confirmado = false) {
    if (nome.trim().length < 2) {
      setErroDeNome("Informe o nome do cargo.");
      // A mesma recusa de novo não muda o texto, e o foco tem de voltar.
      setTentativa((v) => v + 1);
      return;
    }
    setErroDeNome(undefined);
    if (
      !confirmado &&
      props.perderiaAcesso &&
      !marcadas.has("empresa.cargos")
    ) {
      setDialogo("perder");
      return;
    }
    setDialogo(undefined);
    if (formulario.current) enviar(new FormData(formulario.current));
  }

  const ir = useRef(() => {});
  useSegurarSaida(mudou && !travado, (destino) => {
    ir.current = destino;
    setDialogo("sair");
  });

  return (
    <>
      <CabecalhoDaPagina
        titulo={props.titulo}
        caminho={[
          {
            href: LISTA,
            rotulo: "Cargos e permissões",
          },
        ]}
      />
      {props.texto && (
        <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
          {props.texto}
        </p>
      )}

      <form
        ref={formulario}
        noValidate
        className="mt-secao"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {cargo && <input type="hidden" name="id" value={cargo.id} />}
        {cargo && <input type="hidden" name="versao" value={cargo.versao} />}
        {[...marcadas].map((p) => (
          <input key={p} type="hidden" name="permissoes" value={p} />
        ))}

        {(estado.erro || estado.campos?.permissoes) && (
          <div data-aviso tabIndex={-1} className="mb-6">
            <AvisoDeErro
              mensagem={estado.erro ?? estado.campos?.permissoes}
              resposta={estado}
            />
            {estado.erro === SUMIU && (
              <Link
                href={LISTA}
                className={classesDoBotao({
                  variante: "secundario",
                  className: "mt-3",
                })}
              >
                Voltar aos cargos
              </Link>
            )}
          </div>
        )}

        {/* O nome (até 60 letras) com um terço da linha e a descrição (até
            200) com dois: ela nunca fica mais estreita. Lado a lado pela
            largura do BLOCO (42rem), e não da tela: com o menu aberto ou a
            letra grande, um embaixo do outro. */}
        <Card size="3" className="@container">
          <fieldset disabled={travado || enviando} className="min-w-0">
            <Flex direction="column" gap="4">
              <Heading as="h2" size="4">
                Dados do cargo
              </Heading>
              <div className="grid min-w-0 grid-cols-1 items-start gap-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Campo
                  rotulo="Nome do cargo"
                  name="nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  maxLength={60}
                  erro={erroDeNome ?? estado.campos?.nome}
                  autoComplete="off"
                  className="scroll-mb-24"
                />
                <Campo
                  rotulo="Descrição (opcional)"
                  name="descricao"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  maxLength={200}
                  ajuda="Aparece na lista de cargos."
                  erro={estado.campos?.descricao}
                  autoComplete="off"
                  className="scroll-mb-24"
                />
              </div>
            </Flex>
          </fieldset>
        </Card>

        <h2 className="mt-secao text-secao">O que este cargo pode fazer</h2>
        {/* As áreas em fileiras que preenchem a largura: cada bloco pede 21rem
            e cresce para dividir a linha com os vizinhos; o que sobra sozinho
            na última linha ocupa a linha toda. Nada de vazio à direita. Os
            blocos de uma fileira ficam com a mesma altura. */}
        <div className="mt-5 flex flex-wrap gap-grade">
          {areas.map((area) => {
            const aberto = abertos.has(area.id);
            const contagem = `${area.itens.filter(([c]) => marcadas.has(c)).length} de ${area.itens.length}`;
            const possiveis = area.itens
              .map(([c]) => c)
              .filter((c) => minhas.has(c));
            const tudo = possiveis.every((c) => marcadas.has(c));
            const titulo = (
              <>
                <span className="min-w-0 flex-1 text-left text-base font-semibold wrap-anywhere">
                  {area.titulo}
                </span>
                <span className="whitespace-nowrap text-leitura tabular-nums text-apoio">
                  {contagem}
                </span>
              </>
            );

            return (
              <section
                key={area.id}
                className="min-w-0 flex-1 basis-full overflow-hidden rounded-cartao border border-borda bg-tela md:basis-[21rem]"
              >
                <h3>
                  <button
                    type="button"
                    aria-expanded={aberto}
                    onClick={() =>
                      setAbertos((antes) => {
                        const depois = new Set(antes);
                        if (!depois.delete(area.id)) depois.add(area.id);
                        return depois;
                      })
                    }
                    className="flex min-h-12 w-full items-center gap-3 px-4 py-2 md:hidden"
                  >
                    {titulo}
                    <ChevronDown
                      className={cn(
                        "size-5 shrink-0 transition-transform duration-200",
                        aberto && "rotate-180",
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  <span className="flex min-h-12 items-center gap-3 border-b border-borda px-4 py-2 max-md:hidden">
                    {titulo}
                  </span>
                </h3>
                {/* Só o CSS fecha: servidor e navegador desenham igual. */}
                <div
                  className={cn(
                    "grid grid-cols-1 motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-200",
                    !aberto &&
                      "max-md:invisible max-md:grid-rows-[0fr] max-md:opacity-0",
                  )}
                >
                  <fieldset
                    disabled={travado || enviando}
                    // relative: os inputs escondidos do Checkbox são absolutos e, sem
                    // isto, escapam do bloco fechado e esticam a página.
                    className="relative min-h-0 min-w-0 overflow-hidden"
                  >
                    <legend className="sr-only">{area.titulo}</legend>
                    <div className="px-4 pb-3 max-md:border-t max-md:border-borda md:pt-1">
                      {area.itens.map(([codigo, rotulo]) => {
                        const sem = !minhas.has(codigo);
                        const presa =
                          codigo === area.ver &&
                          area.itens.some(
                            ([c]) => c !== codigo && marcadas.has(c),
                          ) &&
                          marcadas.has(codigo);
                        return (
                          <Caixa
                            key={codigo}
                            rotulo={rotulo}
                            marcada={marcadas.has(codigo)}
                            aoMudar={(m) => mudar([codigo], m)}
                            travada={travado || sem || presa}
                            motivo={
                              travado
                                ? undefined
                                : sem
                                  ? "Você não tem esta permissão, por isso não pode mudar aqui."
                                  : presa
                                    ? "Necessária para as outras desta área."
                                    : undefined
                            }
                            ajuda={
                              AVISOS[codigo] && (
                                <p className="flex items-start gap-2 text-atencao">
                                  <TriangleAlert
                                    className="mt-0.5 size-5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {AVISOS[codigo]}
                                    {codigo === "empresa.remover" &&
                                      !travado &&
                                      marcadas.has(codigo) &&
                                      " Só alcança quem não tem permissão além das de quem suspende."}
                                  </span>
                                </p>
                              )
                            }
                          />
                        );
                      })}
                      {!travado && possiveis.length >= 3 && (
                        <Botao
                          type="button"
                          variante="discreto"
                          // O recuo do botão é 12: puxado 12, o texto começa junto das caixas.
                          className="-ml-3 self-start"
                          onClick={() => mudar(possiveis, !tudo)}
                        >
                          {tudo ? "Desmarcar tudo" : "Marcar tudo"}
                        </Botao>
                      )}
                    </div>
                  </fieldset>
                </div>
              </section>
            );
          })}
        </div>

        {/* Os botões no fim, no fluxo, à direita: excluir, cancelar e, por
            último, o principal; a contagem fica à esquerda, na mesma linha.
            No celular, um embaixo do outro com a largura toda e o principal
            em cima (por isso a coluna invertida). */}
        {(props.excluir || !travado) && (
          <Flex
            direction={{ initial: "column-reverse", sm: "row" }}
            justify="end"
            align={{ sm: "center" }}
            gap="2"
            mt="5"
            wrap="wrap"
          >
            {!travado && (
              <Text
                as="p"
                size="3"
                color="gray"
                className="tabular-nums sm:mr-auto"
              >
                {marcadas.size === 1
                  ? "1 permissão marcada"
                  : `${marcadas.size} permissões marcadas`}
              </Text>
            )}
            {props.excluir && (
              <Botao
                type="button"
                variante="perigo"
                tamanho="grande"
                onClick={() => setDialogo("excluir")}
              >
                <Trash2 className="size-5 shrink-0" aria-hidden="true" />
                Excluir cargo
              </Botao>
            )}
            {!travado && (
              <>
                <Link
                  href={LISTA}
                  className={classesDoBotao({
                    variante: "secundario",
                    tamanho: "grande",
                  })}
                >
                  Cancelar
                </Link>
                <Botao type="submit" tamanho="grande" carregando={enviando}>
                  {cargo ? "Salvar cargo" : "Criar cargo"}
                </Botao>
              </>
            )}
          </Flex>
        )}
      </form>

      <Dialogo
        alerta
        aberto={dialogo === "perder"}
        aoFechar={() => setDialogo(undefined)}
        titulo="Você vai perder este acesso"
        texto="Depois de salvar, você não consegue mais abrir esta tela. Outra pessoa vai precisar devolver a permissão."
      >
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={() => salvar(true)}>
            Salvar mesmo assim
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setDialogo(undefined)}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>

      <Dialogo
        alerta
        // A pergunta de sair, montada aqui: quem responde pelo voltar é a
        // guarda desta tela, e não a pergunta fechando a si mesma.
        perguntaDeSaida
        aberto={dialogo === "sair"}
        aoFechar={() => setDialogo(undefined)}
        titulo={textosDeSaida.titulo}
        texto={textosDeSaida.texto}
      >
        <BotoesDoDialogo>
          <Botao
            tamanho="grande"
            onClick={() => {
              setDialogo(undefined);
              ir.current();
            }}
          >
            {textosDeSaida.sair}
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setDialogo(undefined)}
          >
            Continuar aqui
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>

      {props.excluir && (
        <ExcluirCargo
          {...props.excluir}
          aberto={dialogo === "excluir"}
          aoFechar={() => setDialogo(undefined)}
          aoExcluir={() => router.push(LISTA)}
        />
      )}
    </>
  );
}
