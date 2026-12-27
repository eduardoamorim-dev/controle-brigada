import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { meuPerfil } from "@/modulos/identidade/perfil";
import { Bloco } from "@/ui/bloco";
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
      {/* Molde de formulário: três blocos, um embaixo do outro, na largura
          de formulário. */}
      <div className="mt-4 grid max-w-formulario grid-cols-1 gap-4 text-leitura md:gap-6">
        <Bloco titulo="Seus dados">
          <div className="grid grid-cols-1 gap-4 p-4">
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4">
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
