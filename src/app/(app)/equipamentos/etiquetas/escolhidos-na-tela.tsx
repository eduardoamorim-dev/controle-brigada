"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { etiquetasDosEscolhidos } from "@/modulos/etiquetas/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { LinkIsolado } from "@/ui/link-isolado";
import Carregando from "../../loading";
import { lerEscolhidos } from "./escolhidos";
import { TelaDeImpressao } from "./tela";

type Dados = Awaited<ReturnType<typeof etiquetasDosEscolhidos>>;

export function EscolhidosNaTela({ empresa }: { empresa: string }) {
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

  if (falhou) {
    return (
      <div className="grid justify-items-start gap-3">
        <AvisoDeErro mensagem="Não foi possível carregar os escolhidos." />
        <Botao variante="secundario" onClick={() => setTentativa((t) => t + 1)}>
          Tentar de novo
        </Botao>
      </div>
    );
  }
  if (!dados) return <Carregando />;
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
      <TelaDeImpressao {...dados} empresa={empresa} filtros={escolhidos} />
    );
  }
  return (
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
    </>
  );
}
