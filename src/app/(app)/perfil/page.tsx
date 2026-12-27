import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { meuPerfil } from "@/modulos/identidade/perfil";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../loading";
import { MinhaFicha } from "./minha-ficha";
import { TrocarSenha } from "./senha";

export const metadata: Metadata = { title: "Meu perfil" };

type Busca = PageProps<"/perfil">["searchParams"];

async function Conteudo({ busca }: { busca: Busca }) {
  // O perfil é de quem está logado: a página não recebe id de ninguém.
  const perfil = await meuPerfil();
  if (!perfil) notFound();
  const trocou = (await busca).aviso === "senha-alterada";
  const { empresa } = perfil;
  const dados: [string, string][] = [
    ["Nome", perfil.nome],
    perfil.entrada.tipo === "cpf"
      ? ["Você entra com o CPF", perfil.entrada.cpf]
      : ["Você entra com o e-mail", perfil.entrada.email],
    ...(empresa
      ? ([
          ["Empresa", empresa.nome],
          ["Matrícula", empresa.matricula ?? "Não informada"],
        ] as [string, string][])
      : []),
  ];

  return (
    <EntradaSuave>
      <CabecalhoDaPagina titulo="Meu perfil" />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        <section aria-labelledby="dados" className="grid grid-cols-1 gap-4">
          <h2 id="dados" className="text-secao">
            Seus dados
          </h2>
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4">
            {dados.map(([nome, valor]) => (
              <div key={nome}>
                <dt className="text-texto-suave">{nome}</dt>
                <dd className="wrap-anywhere">{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="text-texto-suave">
            Para corrigir um dado, fale com quem administra a empresa.
          </p>
        </section>
        {empresa && (
          <section aria-labelledby="cargos" className="grid grid-cols-1 gap-4">
            <h2 id="cargos" className="text-secao">
              Seus cargos
            </h2>
            {empresa.cargos.length === 0 ? (
              <p className="text-texto-suave">Você ainda não tem um cargo.</p>
            ) : (
              <ul className="divide-y divide-linha">
                {empresa.cargos.map((c) => (
                  <li
                    key={`${c.nome}:${c.unidade}:${c.lugar}`}
                    className="py-3 wrap-anywhere"
                  >
                    {c.nome}
                    <span className="text-texto-suave">
                      {" · "}
                      {c.lugar === null
                        ? "Empresa inteira"
                        : [c.unidade, c.lugar].filter(Boolean).join(" › ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {/* A ficha inteira (treinamentos, certificados, atas, inspeções)
                abre em janela, pedida só neste toque. */}
            <LimparAoSair>
              <MinhaFicha />
            </LimparAoSair>
          </section>
        )}
        <section aria-labelledby="senha" className="grid grid-cols-1 gap-4">
          <h2 id="senha" className="text-secao">
            Trocar senha
          </h2>
          {/* Saiu da página: os campos e o aviso não voltam com ela. */}
          <LimparAoSair>
            <TrocarSenha voltouComAviso={trocou} />
          </LimparAoSair>
        </section>
      </div>
    </EntradaSuave>
  );
}

export default function Pagina({ searchParams }: PageProps<"/perfil">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo busca={searchParams} />
    </Suspense>
  );
}
