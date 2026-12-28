"use client";

import { Callout, Card, Flex, Grid, Heading } from "@radix-ui/themes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  criarTreinamento,
  editarTreinamento,
} from "@/modulos/treinamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { EscolherPessoas, type PessoaDaLista } from "@/ui/escolher-pessoas";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "./comum";
import { pedirFoco } from "./foco";
import { type Lugares, lerLugar, opcoesDeLugar } from "./lugares";

const DE_FORA = "fora";

export const SO_A_SI =
  "Só você aparece na lista. Para incluir outras pessoas, o seu cargo precisa da permissão Ver as pessoas da brigada.";

export type Opcoes = Lugares & {
  tipos: { id: string; nome: string }[];
  pessoas: PessoaDaLista[];
  empresaInteira: boolean;
};

export type TreinamentoEditado = {
  id: string;
  versao: number;
  tipoId: string;
  tipo: string;
  data: string;
  cargaHoraria: number;
  instrutorId: string | null;
  instrutor: string | null;
  unidadeId: string | null;
  edificacaoId: string | null;
  lugar: string | null;
};

// Colunas que se ajustam pela largura que há, e não pela da tela: os blocos
// ficam lado a lado quando cabem dois de 28 rem, e os campos, dentro do bloco,
// quando cabem de 13 rem. Com `1fr`, a última coluna vai sempre até a borda.
const BLOCOS = "repeat(auto-fit, minmax(min(100%, 28rem), 1fr))";
const CAMPOS = "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))";

/**
 * O MODELO de formulário do sistema, pela receita de desenho do Radix Themes:
 * largura toda; seções em blocos (`Card`) lado a lado; campos alinhados por
 * construção (`Grid` e `Flex`, sem margem escrita à mão; rótulo em cima, erro
 * embaixo, `align="start"` para o erro de um não descer o vizinho); botões no
 * fim, no fluxo, à direita, Cancelar e depois o principal (no celular,
 * empilhados, com o principal em cima).
 */
export function FormularioDeTreinamento({
  opcoes,
  hoje,
  editado,
  semVerBrigada,
}: {
  semVerBrigada?: boolean;
  opcoes: Opcoes;
  hoje: string;
  editado?: TreinamentoEditado;
}) {
  const router = useRouter();
  const [chave, renovarChave] = useChave();
  const lugarAtual = editado?.edificacaoId
    ? `e:${editado.edificacaoId}`
    : editado?.unidadeId
      ? `u:${editado.unidadeId}`
      : "";

  // O que já está gravado continua escolhível, mesmo arquivado ou suspenso.
  const tipos = [...opcoes.tipos];
  if (editado && !tipos.some((t) => t.id === editado.tipoId)) {
    tipos.push({ id: editado.tipoId, nome: `${editado.tipo} (arquivado)` });
  }
  const instrutores = [...opcoes.pessoas];
  if (
    editado?.instrutorId &&
    !instrutores.some((p) => p.id === editado.instrutorId)
  ) {
    instrutores.push({
      id: editado.instrutorId,
      nome: editado.instrutor ?? "Instrutor atual",
    });
  }
  const lugares = opcoesDeLugar(opcoes);
  if (lugarAtual && !lugares.some((l) => l.valor === lugarAtual)) {
    lugares.push({ valor: lugarAtual, rotulo: editado?.lugar ?? "Atual" });
  }

  const [tipoId, setTipoId] = useState(editado?.tipoId ?? "");
  const [data, setData] = useState(editado?.data ?? hoje);
  const [carga, setCarga] = useState(String(editado?.cargaHoraria ?? ""));
  const [instrutor, setInstrutor] = useState(
    editado ? (editado.instrutorId ?? DE_FORA) : "",
  );
  const [nomeDeFora, setNomeDeFora] = useState(
    editado && !editado.instrutorId ? (editado.instrutor ?? "") : "",
  );
  const [lugar, setLugar] = useState(lugarAtual);
  const [marcadas, setMarcadas] = useState(() => new Set<string>());
  const [faltaLugar, setFaltaLugar] = useState(false);

  // Algo diferente de como a tela abriu: sair pergunta antes.
  const digitado = JSON.stringify([
    tipoId,
    data,
    carga,
    instrutor,
    nomeDeFora,
    lugar,
    [...marcadas].sort(),
  ]);
  const [aoAbrir] = useState(digitado);
  const sair = usePerguntaAoSair(
    digitado !== aoAbrir,
    editado ? "edicao" : "novo",
  );

  const irParaFicha = (id: string) => {
    pedirFoco("titulo");
    router.push(`/treinamentos/${id}`);
  };
  const criar = useAcao(criarTreinamento, (r) => {
    if (r.feito) irParaFicha(r.feito.id);
  });
  const editar = useAcao(editarTreinamento, () => {
    if (editado) irParaFicha(editado.id);
  });
  const { estado, enviando } = editado ? editar : criar;
  const erros = estado.campos ?? {};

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

  function enviar() {
    // Sem a empresa inteira, o servidor responderia só "sem permissão".
    if (!opcoes.empresaInteira && !lugar) {
      setFaltaLugar(true);
      focarErro();
      return;
    }
    const campos = {
      tipoId,
      data,
      cargaHoraria: Number(carga),
      instrutorId: instrutor && instrutor !== DE_FORA ? instrutor : null,
      instrutorNome: instrutor === DE_FORA ? nomeDeFora : null,
      ...lerLugar(lugar),
    };
    if (editado) {
      editar.mandar(
        { ...campos, id: editado.id, versao: editado.versao },
        editado.id,
      );
    } else {
      criar.mandar({ ...campos, chave, participantes: [...marcadas] });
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
        <Travavel travado={enviando}>
          <Grid columns={BLOCOS} gap="5" align="start">
            <Card size="3">
              <Flex direction="column" gap="4">
                <Heading as="h2" size="4">
                  Dados do treinamento
                </Heading>
                <Grid columns={CAMPOS} gap="4" align="start">
                  <Selecao
                    rotulo="Tipo"
                    value={tipoId}
                    erro={erros.tipoId}
                    onChange={(e) => setTipoId(e.target.value)}
                  >
                    <option value="">Escolha…</option>
                    {tipos.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </Selecao>
                  <Campo
                    rotulo="Data"
                    name="data"
                    type="date"
                    value={data}
                    erro={erros.data}
                    onChange={(e) => setData(e.target.value)}
                  />
                  <Campo
                    rotulo="Carga horária (horas)"
                    name="cargaHoraria"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    value={carga}
                    erro={erros.cargaHoraria}
                    onChange={(e) => setCarga(e.target.value)}
                  />
                  <Selecao
                    rotulo="Onde"
                    value={lugar}
                    erro={
                      faltaLugar && !lugar
                        ? "Escolha onde vale."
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
                  <Selecao
                    rotulo="Instrutor"
                    value={instrutor}
                    erro={
                      erros.instrutorId ??
                      (instrutor === DE_FORA ? undefined : erros.instrutorNome)
                    }
                    onChange={(e) => setInstrutor(e.target.value)}
                  >
                    <option value="">Escolha…</option>
                    <option value={DE_FORA}>Alguém de fora da empresa</option>
                    {instrutores.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </Selecao>
                  {instrutor === DE_FORA && (
                    <Campo
                      rotulo="Nome do instrutor"
                      name="instrutorNome"
                      value={nomeDeFora}
                      erro={erros.instrutorNome}
                      onChange={(e) => setNomeDeFora(e.target.value)}
                    />
                  )}
                </Grid>
              </Flex>
            </Card>
            {!editado && (
              <Flex direction="column" gap="3" minWidth="0">
                {semVerBrigada && (
                  <Callout.Root color="amber" size="2">
                    <Callout.Text size="3">{SO_A_SI}</Callout.Text>
                  </Callout.Root>
                )}
                <EscolherPessoas
                  pessoas={opcoes.pessoas}
                  marcadas={marcadas}
                  aoMudar={setMarcadas}
                  erro={erros.participantes}
                />
              </Flex>
            )}
          </Grid>
        </Travavel>
        {/* No fim, no fluxo, à direita. No celular, um embaixo do outro com a
            largura toda e o principal em cima (por isso a coluna invertida). */}
        <Flex
          direction={{ initial: "column-reverse", sm: "row" }}
          justify="end"
          gap="2"
        >
          <Link
            href={editado ? `/treinamentos/${editado.id}` : "/treinamentos"}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Cancelar
          </Link>
          <Botao type="submit" tamanho="grande" carregando={enviando}>
            {editado ? "Salvar" : "Criar treinamento"}
          </Botao>
        </Flex>
        {sair.pergunta}
      </form>
    </Flex>
  );
}
