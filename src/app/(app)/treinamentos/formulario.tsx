"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  criarTreinamento,
  editarTreinamento,
} from "@/modulos/treinamentos/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { cn } from "@/ui/cn";
import { Selecao } from "@/ui/selecao";
import { Travavel } from "@/ui/travavel";
import { useChave } from "../equipamentos/dialogo";
import { useAcao } from "./comum";
import { pedirFoco } from "./foco";
import { type Lugares, lerLugar, opcoesDeLugar } from "./lugares";
import { EscolherPessoas, type PessoaDaLista } from "./participantes";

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
    <form
      ref={formulario}
      noValidate
      className="mt-secao flex flex-1 flex-col gap-secao"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <AvisoDeErro mensagem={estado.erro} resposta={estado} />
      <Travavel
        travado={enviando}
        className={cn(
          "grid min-w-0 grid-cols-1 content-start items-start gap-4",
          !editado && "lg:grid-cols-2 lg:gap-6",
        )}
      >
        <div
          className={cn(
            "grid min-w-0 grid-cols-1 items-start gap-4",
            editado && "md:grid-cols-2",
          )}
        >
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
              faltaLugar && !lugar ? "Escolha onde vale." : erros.edificacaoId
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
        </div>
        {!editado && (
          <div className="grid min-w-0 grid-cols-1 gap-3">
            {semVerBrigada && (
              <p className="text-corpo text-atencao">{SO_A_SI}</p>
            )}
            <EscolherPessoas
              pessoas={opcoes.pessoas}
              marcadas={marcadas}
              aoMudar={setMarcadas}
              erro={erros.participantes}
            />
          </div>
        )}
      </Travavel>
      <BarraDeAcoes largura="">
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
      </BarraDeAcoes>
    </form>
  );
}
