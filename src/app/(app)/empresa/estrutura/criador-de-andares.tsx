"use client";

import { useEffect, useState } from "react";
import { AreaDeTexto } from "@/ui/area-de-texto";
import { Caixa } from "@/ui/caixa";
import { Campo } from "@/ui/campo";
import { Selecao } from "@/ui/selecao";
import {
  chaveDoNome,
  ESTILOS,
  type Estilo,
  gerarAndares,
  lerNumero,
  linhas,
} from "./andares";
import { plural } from "./arvore";

const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" });

export type ErrosDosAndares = {
  acima?: string;
  subsolos?: string;
  setores?: string;
  pavimentos?: string;
};

/** O que o criador de andares guarda. Usado em duas páginas. */
export function useAndares(existentes: string[] = []) {
  const [acima, setAcima] = useState("");
  const [subsolos, setSubsolos] = useState("0");
  const [cobertura, setCobertura] = useState(false);
  const [estilo, setEstilo] = useState<Estilo>("andar");
  const [setores, setSetores] = useState("");
  // Por posição no prédio: continua desmarcado quando os números mudam.
  const [fora, setFora] = useState(() => new Set<string>());

  const nAcima = lerNumero(acima, 60);
  const nSubsolos = lerNumero(subsolos, 10);
  const andares =
    nAcima === null || nSubsolos === null
      ? []
      : gerarAndares({
          acima: nAcima,
          subsolos: nSubsolos,
          cobertura,
          estilo,
        });
  const ja = new Set(existentes.map(chaveDoNome));
  const itens = andares.map((a) => {
    const existe = ja.has(chaveDoNome(a.nome));
    return { ...a, existe, marcado: !existe && !fora.has(a.chave) };
  });
  const escolhidos = itens.filter((a) => a.marcado).map((a) => a.nome);
  const emCada = linhas(setores);

  const erros: ErrosDosAndares = {
    acima: nAcima === null ? "Informe um número de 0 a 60." : undefined,
    subsolos: nSubsolos === null ? "Informe um número de 0 a 10." : undefined,
    setores: emCada.length > 10 ? "São no máximo 10 por vez." : undefined,
    pavimentos:
      itens.length > 0 && escolhidos.length === 0
        ? "Marque pelo menos um pavimento."
        : undefined,
  };

  return {
    campos: { acima, subsolos, cobertura, estilo, setores },
    mudar: { setAcima, setSubsolos, setCobertura, setEstilo, setSetores },
    itens,
    escolhidos,
    emCada,
    erros,
    valido: Object.values(erros).every((e) => !e),
    marcar: (chave: string, marcado: boolean) =>
      setFora((antes) => {
        const depois = new Set(antes);
        if (marcado) depois.delete(chave);
        else depois.add(chave);
        return depois;
      }),
  };
}

export function CriadorDeAndares({
  andares,
  erros,
}: {
  andares: ReturnType<typeof useAndares>;
  /** Só os que já devem aparecer: os da tela e os do servidor. */
  erros: ErrosDosAndares;
}) {
  const { campos, mudar, itens, escolhidos, emCada } = andares;
  const total = escolhidos.length;
  const titulo =
    total === 1
      ? "Vai ser criado 1 pavimento"
      : `Vão ser criados ${total} pavimentos`;
  // Meio segundo de espera: o leitor de tela não lê a cada tecla.
  const [anuncio, setAnuncio] = useState("");
  useEffect(() => {
    const espera = setTimeout(
      () => setAnuncio(itens.length ? titulo : ""),
      500,
    );
    return () => clearTimeout(espera);
  }, [titulo, itens.length]);

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[repeat(2,minmax(0,var(--container-formulario)))]">
        <Campo
          rotulo="Andares acima do térreo"
          name="acima"
          inputMode="numeric"
          autoComplete="off"
          value={campos.acima}
          onChange={(e) => mudar.setAcima(e.target.value)}
          ajuda="Um prédio de 10 pavimentos tem o térreo e mais 9."
          erro={erros.acima}
        />
        <Campo
          rotulo="Subsolos"
          name="subsolos"
          inputMode="numeric"
          autoComplete="off"
          value={campos.subsolos}
          onChange={(e) => mudar.setSubsolos(e.target.value)}
          erro={erros.subsolos}
        />
        <Caixa
          rotulo="Tem cobertura"
          marcada={campos.cobertura}
          aoMudar={mudar.setCobertura}
        />
        <Selecao
          rotulo="Nome dos andares"
          value={campos.estilo}
          onChange={(e) => mudar.setEstilo(e.target.value as Estilo)}
        >
          {ESTILOS.map((e) => (
            <option key={e.valor} value={e.valor}>
              {e.rotulo}
            </option>
          ))}
        </Selecao>
        <AreaDeTexto
          rotulo="Setores que se repetem em todos (opcional)"
          rows={3}
          value={campos.setores}
          onChange={(e) => mudar.setSetores(e.target.value)}
          ajuda="Um por linha. Exemplo: Corredor, Escada, Copa."
          erro={erros.setores}
        />
      </div>

      <p aria-live="polite" className="sr-only">
        {anuncio}
      </p>
      {itens.length > 0 && (
        <fieldset
          aria-invalid={erros.pavimentos ? true : undefined}
          tabIndex={-1}
          className="relative min-w-0 rounded-cartao border border-linha bg-painel p-cartao shadow-cartao"
        >
          <legend className="sr-only">Pavimentos a criar</legend>
          <h2 className="text-subtitulo">{titulo}</h2>
          <p className="text-corpo text-texto-suave">
            Desmarque o que não existe no prédio.
          </p>
          {emCada.length > 0 && emCada.length <= 10 && total > 0 && (
            <p className="mt-1 text-corpo wrap-anywhere">
              Cada um com {lista.format(emCada)}:{" "}
              {plural(total * (1 + emCada.length), "local", "locais")} no total.
            </p>
          )}
          {erros.pavimentos && (
            <p role="alert" className="mt-2 text-corpo text-critico">
              {erros.pavimentos}
            </p>
          )}
          <div className="mt-2 columns-[14rem] gap-grade">
            {itens.map((a) => (
              <div key={a.chave} className="break-inside-avoid">
                <Caixa
                  rotulo={a.nome}
                  marcada={a.marcado}
                  travada={a.existe}
                  motivo={
                    a.existe ? "Já existe. Não será criado de novo." : undefined
                  }
                  aoMudar={(m) => andares.marcar(a.chave, m)}
                />
              </div>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
