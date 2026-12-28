"use client";

import { Card, Flex, Grid, Heading, Text } from "@radix-ui/themes";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { criarAta, editarAta } from "@/modulos/atas/acoes";
import {
  DELIBERACAO_MAXIMA,
  DELIBERACOES_POR_ATA,
  TEXTO_MAXIMO,
  TITULO_MAXIMO,
} from "@/modulos/atas/regras";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EscolherPessoas, type PessoaDaLista } from "@/ui/escolher-pessoas";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "../treinamentos/comum";
import { type Lugares, lerLugar, opcoesDeLugar } from "../treinamentos/lugares";

// A receita de formulário do sistema (a mesma do treinamento): blocos lado a
// lado enquanto cada um tem pelo menos 28 rem, um embaixo do outro quando não
// cabem; dentro do bloco, campos em colunas de pelo menos 13 rem. Quem decide
// é a largura que existe, não o tamanho da janela.
const BLOCOS = "repeat(auto-fit, minmax(min(100%, 28rem), 1fr))";
const CAMPOS = "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))";
// Uma deliberação: responsável largo, prazo e o botão de tirar na mesma linha
// quando cabem.
const DELIBERACAO = "repeat(auto-fit, minmax(min(100%, 14rem), 1fr))";

export type Opcoes = Lugares & {
  pessoas: PessoaDaLista[];
  empresaInteira: boolean;
};

export type AtaEditada = {
  id: string;
  versao: number;
  data: string;
  titulo: string;
  texto: string;
  unidadeId: string | null;
  edificacaoId: string | null;
  lugar: string | null;
  participantes: { membroId: string; nome: string }[];
  deliberacoes: {
    id: string;
    texto: string;
    /** Null: a conta do responsável foi apagada. O servidor pede outro. */
    responsavelId: string | null;
    responsavel: string | null;
    /** Há responsável, mas quem edita não o vê em Pessoas. */
    responsavelOculto: boolean;
    prazo: string;
  }[];
};

// `n` só serve de chave ao React: a ordem da lista é a que vai ao servidor.
type Deliberacao = {
  n: number;
  /** Só as que a ata já tinha: com ele o servidor sabe quem era o responsável. */
  id?: string;
  /** O responsável existe e não aparece na lista: vazio quer dizer "fica". */
  oculto: boolean;
  texto: string;
  responsavelId: string;
  prazo: string;
};

export function FormularioDeAta({
  opcoes,
  hoje,
  editada,
}: {
  opcoes: Opcoes;
  hoje: string;
  editada?: AtaEditada;
}) {
  const router = useRouter();
  const [chave, renovarChave] = useChave();
  const lugarAtual = editada?.edificacaoId
    ? `e:${editada.edificacaoId}`
    : editada?.unidadeId
      ? `u:${editada.unidadeId}`
      : "";

  // O que já está gravado continua escolhível, mesmo arquivado ou suspenso.
  const lugares = opcoesDeLugar(opcoes);
  if (lugarAtual && !lugares.some((l) => l.valor === lugarAtual)) {
    lugares.push({ valor: lugarAtual, rotulo: editada?.lugar ?? "Atual" });
  }
  const [pessoas] = useState(() => {
    const todas = [...opcoes.pessoas];
    const falta = (id: string) => !todas.some((p) => p.id === id);
    for (const p of editada?.participantes ?? []) {
      if (falta(p.membroId)) todas.push({ id: p.membroId, nome: p.nome });
    }
    for (const d of editada?.deliberacoes ?? []) {
      if (d.responsavelId && falta(d.responsavelId)) {
        todas.push({
          id: d.responsavelId,
          nome: d.responsavel ?? "Responsável atual",
        });
      }
    }
    return todas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  });

  const [titulo, setTitulo] = useState(editada?.titulo ?? "");
  const [data, setData] = useState(editada?.data ?? hoje);
  const [lugar, setLugar] = useState(lugarAtual);
  const [texto, setTexto] = useState(editada?.texto ?? "");
  const [marcadas, setMarcadas] = useState(
    () => new Set(editada?.participantes.map((p) => p.membroId)),
  );
  const proximo = useRef(editada?.deliberacoes.length ?? 0);
  const [deliberacoes, setDeliberacoes] = useState<Deliberacao[]>(() =>
    (editada?.deliberacoes ?? []).map((d, n) => ({
      n,
      id: d.id,
      oculto: d.responsavelOculto,
      texto: d.texto,
      responsavelId: d.responsavelId ?? "",
      prazo: d.prazo,
    })),
  );
  const [faltaLugar, setFaltaLugar] = useState(false);

  // Algo diferente de como a tela abriu: sair pergunta antes.
  const digitado = JSON.stringify([
    titulo,
    data,
    lugar,
    texto,
    [...marcadas].sort(),
    deliberacoes,
  ]);
  const [aoAbrir] = useState(digitado);
  const sair = usePerguntaAoSair(
    digitado !== aoAbrir,
    editada ? "edicao" : "novo",
  );

  const irParaAta = (id: string) => router.push(`/atas/${id}`);
  const criar = useAcao(criarAta, (r) => {
    if (r.feito) irParaAta(r.feito.id);
  });
  const editar = useAcao(editarAta, () => {
    if (editada) irParaAta(editada.id);
  });
  const { estado, enviando } = editada ? editar : criar;
  const erros = estado.campos ?? {};
  // O número da deliberação que o servidor recusou, quando ele diz qual.
  const comErro = Number(
    /^Deliberação (\d+):/.exec(erros.deliberacoes ?? "")?.[1] ?? 0,
  );

  const formulario = useRef<HTMLFormElement>(null);
  const focarErro = () =>
    requestAnimationFrame(() => {
      const f = formulario.current;
      (
        f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
        f?.querySelector<HTMLElement>("[type=submit]")
      )?.focus();
    });
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada resposta
  useEffect(() => {
    if (estado.jaGravado) renovarChave();
    if (estado.erro || estado.campos) focarErro();
  }, [estado]);

  const mudarDeliberacao = (n: number, parte: Partial<Deliberacao>) =>
    setDeliberacoes((antes) =>
      antes.map((d) => (d.n === n ? { ...d, ...parte } : d)),
    );
  // Tirar uma deliberação some com o botão que tinha o foco.
  const adicionar = useRef<HTMLButtonElement>(null);

  function enviar() {
    // Sem a empresa inteira, o servidor responderia só "sem permissão".
    if (!opcoes.empresaInteira && !lugar) {
      setFaltaLugar(true);
      focarErro();
      return;
    }
    const campos = {
      titulo,
      data,
      texto,
      ...lerLugar(lugar),
      participantes: [...marcadas],
      // A que já existia vai com o id: sem responsável escolhido, o servidor
      // mantém quem era (é o caso de quem a pessoa não vê).
      deliberacoes: deliberacoes.map((d) => ({
        ...(d.id ? { id: d.id } : {}),
        texto: d.texto,
        responsavelId: d.responsavelId || null,
        prazo: d.prazo,
      })),
    };
    if (editada) {
      editar.mandar(
        { ...campos, id: editada.id, versao: editada.versao },
        editada.id,
      );
    } else {
      criar.mandar({ ...campos, chave });
    }
  }

  return (
    <Flex asChild direction="column" gap="5" mt="5">
      <form
        ref={formulario}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          enviar();
        }}
      >
        <AvisoDeErro mensagem={estado.erro} resposta={estado} />
        <Text as="p" size="3" color="gray">
          A ata fica como rascunho, só para quem cuida das atas, até ser
          publicada. Depois de publicada, o texto e as deliberações travam e os
          participantes assinam.
        </Text>
        <Travavel travado={enviando}>
          <Flex direction="column" gap="5">
            {/* A ata e as pessoas lado a lado; as deliberações embaixo, na
                largura toda. No celular, um bloco embaixo do outro. */}
            <Grid columns={BLOCOS} gap="5" align="start">
              <Card size="3">
                <Flex direction="column" gap="4">
                  <Heading as="h2" size="4">
                    Dados da ata
                  </Heading>
                  <Campo
                    rotulo="Título"
                    name="titulo"
                    maxLength={TITULO_MAXIMO}
                    value={titulo}
                    erro={erros.titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                  />
                  <Grid columns={CAMPOS} gap="4" align="start">
                    <Campo
                      rotulo="Data da reunião"
                      name="data"
                      type="date"
                      value={data}
                      erro={erros.data}
                      onChange={(e) => setData(e.target.value)}
                    />
                    <Selecao
                      rotulo="Onde"
                      value={lugar}
                      erro={
                        faltaLugar && !lugar
                          ? "Escolha o lugar."
                          : erros.edificacaoId
                      }
                      onChange={(e) => setLugar(e.target.value)}
                    >
                      <option value="">
                        {opcoes.empresaInteira ? "Empresa inteira" : "Escolha…"}
                      </option>
                      {lugares.map((l) => (
                        <option key={l.valor} value={l.valor}>
                          {l.rotulo}
                        </option>
                      ))}
                    </Selecao>
                  </Grid>
                  <AreaDeTexto
                    rotulo="Pauta e texto da ata"
                    name="texto"
                    rows={12}
                    maxLength={TEXTO_MAXIMO}
                    value={texto}
                    erro={erros.texto}
                    onChange={(e) => setTexto(e.target.value)}
                  />
                </Flex>
              </Card>
              <EscolherPessoas
                pessoas={pessoas}
                marcadas={marcadas}
                aoMudar={setMarcadas}
                erro={erros.participantes}
              />
            </Grid>

            <Card asChild size="3">
              <fieldset
                aria-labelledby="titulo-das-deliberacoes"
                aria-invalid={erros.deliberacoes ? true : undefined}
                // O erro é dito junto com o nome do bloco, por quem não vê.
                aria-describedby={
                  erros.deliberacoes ? "erro-das-deliberacoes" : undefined
                }
                tabIndex={-1}
                className="min-w-0"
              >
                <Flex direction="column" gap="4">
                  <Flex direction="column" gap="1">
                    {/* O título e o botão dividem a linha: o botão não fica
                        sozinho numa linha só dele. */}
                    <Flex justify="between" align="center" gap="3" wrap="wrap">
                      <Heading as="h2" size="4" id="titulo-das-deliberacoes">
                        Deliberações: {deliberacoes.length}
                      </Heading>
                      <Botao
                        ref={adicionar}
                        variante="secundario"
                        // No celular vai de borda a borda, na linha de baixo.
                        className="max-sm:w-full"
                        disabled={deliberacoes.length >= DELIBERACOES_POR_ATA}
                        onClick={() => {
                          proximo.current += 1;
                          setDeliberacoes((antes) => [
                            ...antes,
                            {
                              n: proximo.current,
                              oculto: false,
                              texto: "",
                              responsavelId: "",
                              prazo: "",
                            },
                          ]);
                        }}
                      >
                        <Plus className="size-5" aria-hidden="true" />
                        Adicionar deliberação
                      </Botao>
                    </Flex>
                    {erros.deliberacoes && (
                      <Text
                        as="p"
                        size="3"
                        color="red"
                        id="erro-das-deliberacoes"
                      >
                        {erros.deliberacoes}
                      </Text>
                    )}
                    {deliberacoes.length === 0 && (
                      <Text as="p" size="3" color="gray">
                        Nenhuma. Cada deliberação tem um responsável e um prazo.
                      </Text>
                    )}
                  </Flex>
                  {deliberacoes.length > 0 && (
                    <Flex asChild direction="column" gap="4">
                      <ol>
                        {deliberacoes.map((d, i) => (
                          <Card asChild key={d.n} size="2" variant="surface">
                            <li className="bg-recuado">
                              <Flex direction="column" gap="3">
                                <AreaDeTexto
                                  rotulo={`Deliberação ${i + 1}`}
                                  name={`deliberacao-${d.n}`}
                                  rows={3}
                                  maxLength={DELIBERACAO_MAXIMA}
                                  // O servidor diz qual deliberação recusou
                                  // ("Deliberação 2: …"): o campo dela lê o
                                  // erro em voz alta ao receber o foco.
                                  aria-invalid={
                                    comErro === i + 1 ? true : undefined
                                  }
                                  aria-describedby={
                                    comErro === i + 1
                                      ? "erro-das-deliberacoes"
                                      : undefined
                                  }
                                  value={d.texto}
                                  onChange={(e) =>
                                    mudarDeliberacao(d.n, {
                                      texto: e.target.value,
                                    })
                                  }
                                />
                                {/* Alinhados pela base: o botão fica na
                                    linha dos campos, não na dos rótulos. */}
                                <Grid columns={DELIBERACAO} gap="3" align="end">
                                  <Selecao
                                    rotulo="Responsável"
                                    value={d.responsavelId}
                                    onChange={(e) =>
                                      mudarDeliberacao(d.n, {
                                        responsavelId: e.target.value,
                                      })
                                    }
                                  >
                                    <option value="">
                                      {d.oculto
                                        ? "Responsável que você não vê"
                                        : "Escolha…"}
                                    </option>
                                    {pessoas.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.nome}
                                      </option>
                                    ))}
                                  </Selecao>
                                  <Campo
                                    rotulo="Prazo"
                                    name={`prazo-${d.n}`}
                                    type="date"
                                    value={d.prazo}
                                    onChange={(e) =>
                                      mudarDeliberacao(d.n, {
                                        prazo: e.target.value,
                                      })
                                    }
                                  />
                                  <Botao
                                    variante="secundario"
                                    tamanho="campo"
                                    aria-label={`Tirar a deliberação ${i + 1}`}
                                    onClick={() => {
                                      setDeliberacoes((antes) =>
                                        antes.filter((o) => o.n !== d.n),
                                      );
                                      adicionar.current?.focus();
                                    }}
                                  >
                                    <Trash2
                                      className="size-5"
                                      aria-hidden="true"
                                    />
                                    Tirar
                                  </Botao>
                                </Grid>
                              </Flex>
                            </li>
                          </Card>
                        ))}
                      </ol>
                    </Flex>
                  )}
                </Flex>
              </fieldset>
            </Card>
          </Flex>
        </Travavel>

        {/* No fim, no fluxo, à direita. No celular, um embaixo do outro com a
            largura toda e o principal em cima (por isso a coluna invertida). */}
        <Flex
          direction={{ initial: "column-reverse", sm: "row" }}
          justify="end"
          gap="2"
        >
          <Link
            href={editada ? `/atas/${editada.id}` : "/atas"}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Cancelar
          </Link>
          <Botao type="submit" tamanho="grande" carregando={enviando}>
            {editada ? "Salvar rascunho" : "Criar rascunho"}
          </Botao>
        </Flex>
        {sair.pergunta}
      </form>
    </Flex>
  );
}
