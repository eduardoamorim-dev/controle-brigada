import { Mail } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirUsuario } from "@/modulos/identidade/sessao";
import { ROTA_DA_SUSPENSA } from "@/modulos/organizacoes/regra";
import {
  acessoAEmpresa,
  contaDaPlataforma,
} from "@/modulos/organizacoes/servico";
import { EntradaSuave } from "@/ui/entrada-suave";
import { Cabecalho } from "../cabecalho";
import { FormularioDaEmpresa } from "./formulario";
import { oQueMostrar } from "./qual";
import { BotaoSair } from "./sair";

export const metadata: Metadata = { title: "Sua empresa" };

/** O que aparece depende da conta: por isso tudo lê a sessão antes. */
async function Conteudo() {
  const usuario = await exigirUsuario();
  const { situacao } = await acessoAEmpresa(usuario.id);
  if (situacao === "suspensa") redirect(ROTA_DA_SUSPENSA);
  if (situacao === "ativa") redirect("/painel");

  const mostrar = oQueMostrar({
    daPlataforma: await contaDaPlataforma(usuario.id),
    temEmail: Boolean(usuario.email),
  });

  // Conta que não participa de empresas: o servidor recusa criar empresa e
  // aceitar convite, e o formulário só a deixaria num vai e volta sem recado.
  // A página não diz que conta é essa; só aparece para ela, já dentro.
  if (mostrar === "nao_usa_por_aqui") {
    return (
      <>
        <Cabecalho
          titulo="Esta conta não usa o sistema por aqui"
          texto="Ela não participa de empresas. Se você esperava outra coisa, saia e entre com a sua conta."
        />
        <BotaoSair />
      </>
    );
  }

  // Conta de CPF vem sem e-mail da sessão, e o servidor não a deixa criar
  // empresa: mostrar o formulário só levaria à recusa.
  if (mostrar === "so_cpf") {
    return (
      <>
        <Cabecalho
          titulo="Sua conta não está em uma empresa"
          texto="O seu acesso com CPF depende da empresa que cadastrou você. Fale com quem cuida da brigada lá."
        />
        <div className="mb-6 rounded-cartao border border-linha bg-fundo-recuo p-4 text-corpo text-pretty">
          <p className="font-semibold">Quer criar uma empresa?</p>
          <p>Saia e crie uma conta com o seu e-mail.</p>
        </div>
        <BotaoSair />
      </>
    );
  }

  return (
    <>
      <Cabecalho
        titulo="Sua empresa"
        texto="Crie a empresa que você vai administrar. Você será o Master: decide o que cada pessoa pode fazer."
      />
      <div className="mb-6 flex items-start gap-3 rounded-cartao border border-linha bg-fundo-recuo p-4 text-corpo">
        <Mail className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 text-pretty">
          <span className="block font-semibold">Recebeu um convite?</span>
          Não crie uma empresa. Abra o link que chegou no seu e-mail para entrar
          na equipe.
        </p>
      </div>
      <FormularioDaEmpresa />
      {/* Quem caiu aqui por engano, num aparelho de outra pessoa, precisa de
          uma saída: é o Sair que tira o que ficou guardado. */}
      <div className="mt-4">
        <BotaoSair variante="secundario" />
      </div>
    </>
  );
}

export default function Pagina() {
  return (
    <EntradaSuave>
      <Suspense
        fallback={
          <div aria-busy="true">
            <Cabecalho titulo="Sua empresa" texto="Um instante." />
          </div>
        }
      >
        <Conteudo />
      </Suspense>
    </EntradaSuave>
  );
}
