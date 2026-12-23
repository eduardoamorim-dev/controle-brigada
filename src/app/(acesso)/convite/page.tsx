import type { Metadata } from "next";
import { Suspense } from "react";
import { obterSessao } from "@/modulos/identidade/sessao";
import { carregarContextoDaEmpresa } from "@/modulos/organizacoes/servico";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { Carregando } from "../carregando-link";
import { SemJavaScript } from "../sem-javascript";
import { Convite } from "./convite";

export const metadata: Metadata = { title: "Aceitar convite" };

// Só para escolher o botão das telas sem convite. Quem está logado fica aqui:
// o link pode ser de outra conta.
async function ComSessao() {
  const sessao = await obterSessao();
  const comEmpresa = sessao
    ? Boolean(await carregarContextoDaEmpresa(sessao.user.id))
    : false;
  return <Convite logado={Boolean(sessao)} comEmpresa={comEmpresa} />;
}

export default function Pagina() {
  return (
    <EntradaSuave>
      <SemJavaScript titulo="Aceitar convite" />
      <div className="so-com-js">
        {/* Ao sair da tela, o token que estava na memória é esquecido. */}
        <LimparAoSair>
          <Suspense
            fallback={
              <Carregando titulo="Aceitar convite" texto="Abrindo o convite…" />
            }
          >
            <ComSessao />
          </Suspense>
        </LimparAoSair>
      </div>
    </EntradaSuave>
  );
}
