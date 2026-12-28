"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { distribuir } from "@/modulos/rondas/acoes";
import type { telaDeDistribuicao } from "@/modulos/rondas/consulta";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { Dialogo } from "@/ui/dialogo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useUmPorVez } from "@/ui/um-por-vez";
import { semCair } from "../../../(acesso)/sem-rede";
import { useJanelaNoEndereco } from "../janela-no-endereco";
import { mesPorExtenso } from "../textos";

type Tela = NonNullable<Awaited<ReturnType<typeof telaDeDistribuicao>>>;
type Predio = Tela["edificacoes"][number];

/** Quem está sendo escolhido: um pavimento, ou o prédio inteiro. */
type Escolhendo = { predio: Predio; pavimentos: string[]; titulo: string };

/**
 * A janela "Distribuir a ronda", sobre a página da ronda. "Escolher pessoas" é um SEGUNDO PASSO da mesma janela, para não
 * abrir janela sobre janela: o primeiro passo fica guardado atrás (só
 * escondido), e "Voltar" ou "Escolher" o trazem de volta como estava.
 */
export function Distribuir({
  tela,
  fechado,
}: {
  tela: Tela;
  /** O endereço da ronda sem a janela. */
  fechado: string;
}) {
  const janela = useJanelaNoEndereco();
  // A janela sai da tela na hora; o endereço acompanha logo depois.
  const [aberta, setAberta] = useState(true);
  const fechar = () => {
    setAberta(false);
    janela.fechar(fechado);
  };
  const salva = () => {
    recado("Distribuição salva.");
    setAberta(false);
    // A ronda de trás está velha (de quem é cada pavimento mudou).
    janela.fechar(fechado, { gravou: true });
  };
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
  // De volta ao primeiro passo, o foco retorna a quem abriu o segundo.
  const voltou = useRef(false);
  useLayoutEffect(() => {
    if (escolhendo || !voltou.current) return;
    voltou.current = false;
    if (origem?.isConnected) origem.focus();
  }, [escolhendo, origem]);
  const voltar = () => {
    voltou.current = true;
    setEscolhendo(undefined);
  };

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
    voltar();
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
      salva();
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
    salva();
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
    <Dialogo
      aberto={aberta}
      // No segundo passo, Esc (e o X) voltam ao primeiro, com o que foi
      // mudado intacto: fechar a janela toda dali perderia o que não foi
      // salvo. Só do primeiro passo a janela fecha.
      aoFechar={escolhendo ? voltar : fechar}
      // No segundo passo, fechar só volta: não há o que perguntar.
      perguntaAoFechar={escolhendo ? undefined : "edicao"}
      mudou={mexidos.size > 0}
      largura="detalhe"
      titulo={escolhendo?.titulo ?? "Distribuir a ronda"}
      texto={escolhendo ? undefined : mesPorExtenso(tela.mes)}
      rodape={
        escolhendo ? (
          <>
            <Botao variante="secundario" onClick={voltar}>
              Voltar
            </Botao>
            <Botao onClick={aplicar}>Escolher</Botao>
          </>
        ) : (
          <>
            <Botao variante="secundario" data-fechar onClick={fechar}>
              Cancelar
            </Botao>
            <Botao carregando={enviando} onClick={salvar}>
              Salvar distribuição
            </Botao>
          </>
        )
      }
    >
      <div
        hidden={Boolean(escolhendo)}
        className="grid grid-cols-1 gap-6 [&[hidden]]:hidden"
      >
        {tela.edificacoes.map((predio) => (
          <section
            key={predio.id}
            aria-labelledby={`e-${predio.id}`}
            className="grid grid-cols-1 gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id={`e-${predio.id}`}
                className="text-subtitulo wrap-anywhere"
              >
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
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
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
                    className="flex min-w-0 flex-col gap-3 rounded-controle border border-borda bg-recuado p-4 wrap-anywhere"
                  >
                    <div>
                      <h3 className="text-subtitulo">{p.pavimento}</h3>
                      <p className="text-leitura text-apoio">
                        {p.total}{" "}
                        {p.total === 1 ? "equipamento" : "equipamentos"}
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
                      <p className="text-leitura text-apoio">
                        Pegaram na ronda:{" "}
                        {pegaram.map((id) => nomeDe(predio, id)).join(", ")}
                      </p>
                    )}
                    {escolhidas.length > 0 && (
                      <>
                        <p className="text-leitura">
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
      </div>
      {escolhendo && (
        <div className="grid grid-cols-1 gap-4">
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
              <p className="text-leitura">
                {busca
                  ? "Ninguém com este nome."
                  : "Ninguém faz rondas neste prédio."}
              </p>
            )}
          </div>
        </div>
      )}
    </Dialogo>
  );
}
