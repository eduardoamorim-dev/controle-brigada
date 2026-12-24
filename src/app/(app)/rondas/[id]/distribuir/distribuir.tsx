"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { distribuir } from "@/modulos/rondas/acoes";
import type { telaDeDistribuicao } from "@/modulos/rondas/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../../(acesso)/sem-rede";

type Tela = NonNullable<Awaited<ReturnType<typeof telaDeDistribuicao>>>;
type Predio = Tela["edificacoes"][number];

/** Quem está sendo escolhido: um pavimento, ou o prédio inteiro. */
type Escolhendo = { predio: Predio; pavimentos: string[]; titulo: string };

export function Distribuir({ tela }: { tela: Tela }) {
  const router = useRouter();
  const recado = useRecado();
  const [membros, setMembros] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      tela.edificacoes.flatMap((e) =>
        // Quem só pegou o pavimento não conta como "definido".
        e.pavimentos.map((p) => [p.pavimentoId, p.definido ? p.membroIds : []]),
      ),
    ),
  );
  // A tela pode estar velha: grava-se só o que a pessoa mexeu aqui. Mandar um
  // livre não mexido soltaria quem o pegou nesse meio tempo.
  const [mexidos, setMexidos] = useState(() => new Set<string>());
  const mexer = (ids: string[]) => setMexidos((m) => new Set([...m, ...ids]));
  const [origem, setOrigem] = useState<HTMLElement | null>(null);
  const [nasOutras, setNasOutras] = useState(false);
  const [escolhendo, setEscolhendo] = useState<Escolhendo>();
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState(false);
  const umPorVez = useUmPorVez();
  const [falha, setFalha] = useState<{ texto: string; vez: number }>();
  const volta = `/rondas/${tela.id}`;

  const escolher = (e: Escolhendo, de: HTMLElement) => {
    setOrigem(de);
    setEscolhendo(e);
    setMarcadas(membros[e.pavimentos[0]] ?? []);
    setBusca("");
  };
  const aplicar = () => {
    if (!escolhendo) return;
    setMembros((m) => ({
      ...m,
      ...Object.fromEntries(escolhendo.pavimentos.map((id) => [id, marcadas])),
    }));
    mexer(escolhendo.pavimentos);
    setEscolhendo(undefined);
  };

  const salvar = umPorVez(async () => {
    const pavimentos = Object.entries(membros)
      .filter(([id]) => mexidos.has(id))
      .map(([pavimentoId, membroIds]) => ({ pavimentoId, membroIds }));
    // O definido em que ninguém mexeu vai só pelo id: o servidor lê como está
    // agora e grava apenas nas outras rondas.
    const copiar = nasOutras
      ? tela.edificacoes.flatMap((e) =>
          e.pavimentos.flatMap((p) =>
            p.definido && !mexidos.has(p.pavimentoId) ? [p.pavimentoId] : [],
          ),
        )
      : [];
    if (pavimentos.length === 0 && copiar.length === 0) {
      if (nasOutras) {
        setFalha((f) => ({
          texto: "Não há nada definido aqui para fazer igual nas outras.",
          vez: (f?.vez ?? 0) + 1,
        }));
        return;
      }
      recado("Distribuição salva.");
      router.push(volta);
      return;
    }
    setEnviando(true);
    setFalha(undefined);
    const r = await semCair(() =>
      distribuir({
        rondaId: tela.id,
        pavimentos,
        copiar,
        nasOutras,
      }),
    );
    setEnviando(false);
    const texto = r.erro ?? Object.values(r.campos ?? {})[0];
    if (texto) {
      setFalha((f) => ({ texto, vez: (f?.vez ?? 0) + 1 }));
      return;
    }
    recado("Distribuição salva.");
    router.push(volta);
  });

  const nomeDe = (predio: Predio, id: string) =>
    predio.pessoas.find((p) => p.id === id)?.nome ?? "Pessoa sem nome";
  const achadas = escolhendo?.predio.pessoas
    .filter((p) =>
      p.nome
        .toLocaleLowerCase("pt-BR")
        .includes(busca.trim().toLocaleLowerCase("pt-BR")),
    )
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <div className="mt-secao grid grid-cols-1 gap-secao">
      {tela.edificacoes.map((predio) => (
        <section
          key={predio.id}
          aria-labelledby={`e-${predio.id}`}
          className="grid grid-cols-1 gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={`e-${predio.id}`} className="text-subtitulo wrap-anywhere">
              {predio.nome}
            </h2>
            {predio.pavimentos.length > 1 && (
              <Botao
                variante="discreto"
                className="max-md:-ml-4 max-md:self-start"
                tamanho="grande"
                onClick={(e) =>
                  escolher(
                    {
                      predio,
                      pavimentos: predio.pavimentos.map((p) => p.pavimentoId),
                      titulo: `Quem faz ${predio.nome}?`,
                    },
                    e.currentTarget,
                  )
                }
              >
                Mesmas pessoas no prédio todo
              </Botao>
            )}
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-grade">
            {predio.pavimentos.map((p) => {
              const escolhidas = membros[p.pavimentoId] ?? [];
              const abrir = (de: HTMLElement) =>
                escolher(
                  {
                    predio,
                    pavimentos: [p.pavimentoId],
                    titulo: `Quem faz ${p.pavimento}?`,
                  },
                  de,
                );
              const pegaram =
                !p.definido && !mexidos.has(p.pavimentoId) ? p.membroIds : [];
              return (
                <li
                  key={p.pavimentoId}
                  className="flex min-w-0 flex-col gap-3 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao wrap-anywhere"
                >
                  <div>
                    <h3 className="text-subtitulo">{p.pavimento}</h3>
                    <p className="text-corpo text-texto-suave">
                      {p.total} {p.total === 1 ? "equipamento" : "equipamentos"}
                    </p>
                  </div>
                  <Selecao
                    rotulo={`Quem faz ${p.pavimento}`}
                    value={escolhidas.length > 0 ? "definidas" : "livre"}
                    onChange={(e) => {
                      if (e.target.value === "definidas") abrir(e.target);
                      else {
                        setMembros((m) => ({ ...m, [p.pavimentoId]: [] }));
                        mexer([p.pavimentoId]);
                      }
                    }}
                  >
                    <option value="livre">Livre</option>
                    <option value="definidas">Pessoas definidas</option>
                  </Selecao>
                  {pegaram.length > 0 && (
                    <p className="text-corpo text-texto-suave">
                      Pegaram na ronda:{" "}
                      {pegaram.map((id) => nomeDe(predio, id)).join(", ")}
                    </p>
                  )}
                  {escolhidas.length > 0 && (
                    <>
                      <p className="text-corpo">
                        {new Intl.ListFormat("pt-BR").format(
                          escolhidas.map((id) => nomeDe(predio, id)),
                        )}
                      </p>
                      <Botao
                        variante="secundario"
                        tamanho="grande"
                        onClick={(e) => abrir(e.currentTarget)}
                      >
                        Escolher pessoas
                      </Botao>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {tela.outrasRondas > 0 && (
        <Caixa
          rotulo="Fazer igual nas outras rondas deste mês"
          marcada={nasOutras}
          aoMudar={setNasOutras}
        />
      )}

      <AvisoDeErro mensagem={falha?.texto} resposta={falha?.vez} />
      <BarraDeAcoes largura="">
        <Link
          href={volta}
          className={classesDoBotao({
            variante: "secundario",
            tamanho: "grande",
          })}
        >
          Cancelar
        </Link>
        <Botao tamanho="grande" carregando={enviando} onClick={salvar}>
          Salvar distribuição
        </Botao>
      </BarraDeAcoes>

      <Dialogo
        aberto={Boolean(escolhendo)}
        aoFechar={() => setEscolhendo(undefined)}
        devolverFocoA={origem}
        titulo={escolhendo?.titulo ?? ""}
      >
        {(escolhendo?.predio.pessoas.length ?? 0) > 6 && (
          <Campo
            rotulo="Buscar pessoa"
            name="busca"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        )}
        <div>
          {achadas?.map((p) => (
            <Caixa
              key={p.id}
              rotulo={p.nome}
              marcada={marcadas.includes(p.id)}
              aoMudar={(sim) =>
                setMarcadas((m) =>
                  sim ? [...m, p.id] : m.filter((id) => id !== p.id),
                )
              }
            />
          ))}
          {achadas?.length === 0 && (
            <p className="text-corpo">
              {busca
                ? "Ninguém com este nome."
                : "Ninguém faz rondas neste prédio."}
            </p>
          )}
        </div>
        <BotoesDoDialogo>
          <Botao tamanho="grande" onClick={aplicar}>
            Escolher
          </Botao>
          <Botao
            variante="secundario"
            tamanho="grande"
            onClick={() => setEscolhendo(undefined)}
          >
            Cancelar
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </div>
  );
}
