import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { meuPerfil } from "@/modulos/identidade/perfil";
import { Bloco } from "@/ui/bloco";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { cn } from "@/ui/cn";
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
      {/* A página usa a largura toda. Os blocos se arrumam pela largura do
          CONTEÚDO (o menu toma um pedaço da tela): um embaixo do outro; com
          48rem, os dados em cima, na largura toda, e cargos e senha lado a
          lado; com 80rem, os três lado a lado. Os da mesma linha têm a mesma
          altura. Sem empresa são dois blocos, lado a lado. */}
      <div className="@container mt-4 text-leitura">
        <div
          className={cn(
            "grid grid-cols-1 gap-4 md:gap-6 @3xl:grid-cols-2",
            empresa && "@7xl:grid-cols-3",
          )}
        >
          <Bloco
            titulo="Seus dados"
            className={empresa ? "@3xl:col-span-2 @7xl:col-span-1" : undefined}
          >
            <div className="grid grid-cols-1 gap-4 p-4">
              <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-4">
                {dados.map(([nome, valor]) => (
                  <div key={nome}>
                    <dt className="text-apoio">{nome}</dt>
                    <dd className="wrap-anywhere">{valor}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-apoio">
                Para corrigir um dado, fale com quem administra a empresa.
              </p>
            </div>
          </Bloco>

          {empresa && (
            <Bloco titulo="Seus cargos">
              {empresa.cargos.length === 0 ? (
                <p className="p-4 text-apoio">Você ainda não tem um cargo.</p>
              ) : (
                <ul>
                  {empresa.cargos.map((c) => (
                    <li
                      key={`${c.nome}:${c.unidade}:${c.lugar}`}
                      className="border-b border-borda px-4 py-2 wrap-anywhere"
                    >
                      {c.nome}
                      <span className="text-apoio">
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
              <div className="grid grid-cols-1 p-4">
                <LimparAoSair>
                  <MinhaFicha />
                </LimparAoSair>
              </div>
            </Bloco>
          )}

          <Bloco titulo="Trocar senha">
            <div className="p-4">
              {/* Saiu da página: os campos e o aviso não voltam com ela. */}
              <LimparAoSair>
                <TrocarSenha voltouComAviso={trocou} />
              </LimparAoSair>
            </div>
          </Bloco>
        </div>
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
