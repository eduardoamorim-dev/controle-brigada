"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { enderecoDoCargo } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { TABELA, TH, TR } from "@/ui/bloco";
import { cn } from "@/ui/cn";
import { useItemNovo } from "@/ui/item-novo";
import { AcoesDoCargo } from "./acoes-do-cargo";

// A TABELA DE CARGOS. Uma linha por cargo; a linha inteira abre a página do
// cargo, e o link de verdade é o nome. Do celular até 768 de tela a tabela
// vira uma lista de duas linhas (o nome; quem tem e o que acessa).

export type LinhaDeCargo = {
  id: string;
  nome: string;
  descricao: string;
  /** "Rondas, Equipamentos e Pessoas", "Todas as áreas", "Nada ainda". */
  acessa: string;
  pessoas: number;
  /** "3 pessoas", "Ninguém ainda". */
  quem: string;
  master: boolean;
  podeExcluir: boolean;
};

// As células de texto quebram a linha em vez de cortar: nome e descrição de
// cargo é o que a pessoa escreveu. Não partem do `TD` do molde, que fixa a
// altura e proíbe a quebra.
const CELULA =
  "border-b border-borda px-4 py-2 align-middle wrap-anywhere group-last:border-b-0";

/** Para quem vê Pessoas, o número leva à lista já filtrada pelo cargo. */
function QuemTem({ cargo, link }: { cargo: LinhaDeCargo; link: boolean }) {
  return cargo.pessoas > 0 && link ? (
    // Link de texto, sem altura própria: na lista do celular ele vai no meio
    // de uma frase que quebra a linha, e uma caixa mais alta abriria as linhas.
    <Link
      href={`/pessoas?cargo=${cargo.id}`}
      className="font-medium link-sublinhado"
    >
      {cargo.quem}
    </Link>
  ) : (
    cargo.quem
  );
}

function Acoes({
  cargo,
  vePessoas,
}: {
  cargo: LinhaDeCargo;
  vePessoas: boolean;
}) {
  return cargo.master ? (
    <span
      className="flex size-toque items-center justify-center text-apoio"
      title="Não pode ser alterado"
    >
      <Lock className="size-5 shrink-0" aria-hidden="true" />
      <span className="sr-only">Não pode ser alterado</span>
    </span>
  ) : (
    <AcoesDoCargo
      id={cargo.id}
      nome={cargo.nome}
      pessoas={cargo.pessoas}
      podeExcluir={cargo.podeExcluir}
      vePessoas={vePessoas}
    />
  );
}

function Linha({
  cargo,
  vePessoas,
}: {
  cargo: LinhaDeCargo;
  vePessoas: boolean;
}) {
  const router = useRouter();
  // O cargo que acabou de ser criado acende por um instante.
  const novo = useItemNovo(cargo.id);
  const href = enderecoDoCargo(cargo.id);
  return (
    <tr
      className={cn(TR, "cursor-pointer", novo && "animate-acender")}
      onClick={(e) => {
        // Só vale o clique que nasceu dentro da linha. A janela "Excluir o
        // cargo?" mora dentro dela (no menu "⋯") mas é desenhada fora, no
        // fim da página; no React o clique no fundo ou no título da janela
        // sobe até aqui mesmo assim, e a tela ia para a página do cargo.
        if (!e.currentTarget.contains(e.target as Node)) return;
        // O clique num link ou no menu já faz o que é dele.
        if ((e.target as HTMLElement).closest("a, button, [role=menu]")) return;
        router.push(href);
      }}
    >
      <td className={CELULA}>
        <Link href={href} className="block font-medium">
          {cargo.nome}
        </Link>
        {cargo.descricao && (
          <span className="block text-apoio">{cargo.descricao}</span>
        )}
      </td>
      <td className={CELULA}>{cargo.acessa}</td>
      <td className={`${CELULA} tabular-nums`}>
        <QuemTem cargo={cargo} link={vePessoas} />
      </td>
      <td className={`${CELULA} px-2`}>
        <span className="flex justify-end">
          <Acoes cargo={cargo} vePessoas={vePessoas} />
        </span>
      </td>
    </tr>
  );
}

function Item({
  cargo,
  vePessoas,
}: {
  cargo: LinhaDeCargo;
  vePessoas: boolean;
}) {
  const novo = useItemNovo(cargo.id);
  return (
    <li
      className={cn(
        "relative flex items-center gap-2 border-b border-borda py-2 pr-2 pl-4 wrap-anywhere last:border-b-0",
        novo && "animate-acender",
      )}
    >
      <div className="min-w-0 flex-1">
        {/* O link cobre a linha; o que se toca à parte fica por cima dele. */}
        <Link
          href={enderecoDoCargo(cargo.id)}
          className="block font-medium after:absolute after:inset-0"
        >
          {cargo.nome}
        </Link>
        {/* A descrição também aparece no celular, como nos cartões de antes. */}
        {cargo.descricao && <p className="text-apoio">{cargo.descricao}</p>}
        <p className="text-apoio">
          <span className="relative z-10 tabular-nums">
            <QuemTem cargo={cargo} link={vePessoas} />
          </span>
          {" · "}
          {cargo.acessa}
        </p>
      </div>
      <span className="relative z-10 shrink-0">
        <Acoes cargo={cargo} vePessoas={vePessoas} />
      </span>
    </li>
  );
}

export function TabelaDeCargos({
  cargos,
  vePessoas,
}: {
  cargos: LinhaDeCargo[];
  vePessoas: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-cartao border border-borda bg-tela text-leitura">
      <table className={`${TABELA} max-md:hidden`}>
        <thead>
          <tr>
            <th scope="col" className={TH}>
              Cargo
            </th>
            <th scope="col" className={`${TH} w-[34%]`}>
              Acessa
            </th>
            <th scope="col" className={`${TH} w-36`}>
              Quem tem
            </th>
            <th scope="col" className={`${TH} w-16`}>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {cargos.map((cargo) => (
            <Linha key={cargo.id} cargo={cargo} vePessoas={vePessoas} />
          ))}
        </tbody>
      </table>
      <ul className="md:hidden">
        {cargos.map((cargo) => (
          <Item key={cargo.id} cargo={cargo} vePessoas={vePessoas} />
        ))}
      </ul>
    </div>
  );
}
