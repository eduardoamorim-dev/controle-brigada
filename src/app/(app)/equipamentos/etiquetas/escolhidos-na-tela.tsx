"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { etiquetasDosEscolhidos } from "@/modulos/etiquetas/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { LinkIsolado } from "@/ui/link-isolado";
import Carregando from "../../loading";
import { lerEscolhidos } from "./escolhidos";
import type { NomeDoPapel } from "./folha";
import { CabecalhoDasEtiquetas, TelaDeImpressao } from "./tela";

type Dados = Awaited<ReturnType<typeof etiquetasDosEscolhidos>>;

export function EscolhidosNaTela({
  empresa,
  papelGuardado,
}: {
  empresa: string;
  /** O papel que o aparelho lembra, lido do cookie e conferido pelo servidor. */
  papelGuardado?: NomeDoPapel;
}) {
  const router = useRouter();
  const [dados, setDados] = useState<Dados>();
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` pede de novo.
  useEffect(() => {
    const ids = lerEscolhidos();
    if (ids.length === 0) {
      router.replace("/equipamentos/etiquetas");
      return;
    }
    let vale = true;
    setFalhou(false);
    etiquetasDosEscolhidos(ids).then(
      (d) => vale && setDados(d),
      () => vale && setFalhou(true),
    );
    return () => {
      vale = false;
    };
  }, [router, tentativa]);

  // Enquanto não há tela de impressão, o título é daqui.
  const semImpressao = (conteudo: ReactNode) => (
    <>
      <CabecalhoDasEtiquetas />
      <div className="mt-4 flex flex-col gap-4">{conteudo}</div>
    </>
  );
  if (falhou) {
    return semImpressao(
      <div className="grid justify-items-start gap-3">
        <AvisoDeErro mensagem="Não foi possível carregar os escolhidos." />
        <Botao variante="secundario" onClick={() => setTentativa((t) => t + 1)}>
          Tentar de novo
        </Botao>
      </div>,
    );
  }
  if (!dados) return semImpressao(<Carregando />);
  // No modo "escolhidos" não há filtro: este trecho toma o lugar deles, no
  // bloco "O que imprimir".
  const escolhidos = (
    <div className="flex flex-wrap items-center gap-x-3">
      <p>
        {dados.total} {dados.total === 1 ? "escolhido" : "escolhidos"}
      </p>
      <LinkIsolado href="/equipamentos/etiquetas">Escolher outros</LinkIsolado>
    </div>
  );
  if (dados.itens.length > 0) {
    return (
      <TelaDeImpressao
        {...dados}
        empresa={empresa}
        filtros={escolhidos}
        papelGuardado={papelGuardado}
      />
    );
  }
  return semImpressao(
    <>
      {escolhidos}
      {dados.passouDoTeto ? (
        <p>Dá para imprimir até 200 etiquetas por vez. Escolha menos.</p>
      ) : (
        <p>
          Nenhum dos escolhidos tem etiqueta para imprimir.{" "}
          <Link href="/equipamentos" className="font-medium link-sublinhado">
            Voltar a Equipamentos
          </Link>
        </p>
      )}
    </>,
  );
}
