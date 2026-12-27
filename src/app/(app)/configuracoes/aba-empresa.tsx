import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  dadosDaEmpresa,
  EMPRESA_MUDOU,
} from "@/modulos/organizacoes/dados-da-empresa";
import type { AbaDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { pode } from "@/modulos/organizacoes/pode";
import { Bloco } from "@/ui/bloco";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import { FaixaDeAbas } from "./faixa-de-abas";
import { FormularioDaEmpresa } from "./formulario-da-empresa";
import { tituloDeConfiguracoes } from "./nomes-das-abas";

// A ABA EMPRESA (o endereço `/empresa/dados` desvia para cá): um bloco com o
// nome da empresa.
export async function AbaEmpresa({ abas }: { abas: AbaDeConfiguracoes[] }) {
  const { ator } = await exigirContexto();
  // Só na empresa inteira: é a mesma conferência de quem grava.
  if (!pode(ator, "empresa.dados", {})) return <SemAcesso />;
  const dados = await dadosDaEmpresa(ator);
  return (
    <EntradaSuave>
      <CabecalhoDaPagina titulo={tituloDeConfiguracoes(abas)} />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="empresa" />
        <Bloco titulo="Dados da empresa" className="max-w-formulario">
          <LimparAoSair>
            {/* A frase é do servidor: a tela reconhece por ela a recusa que
                pede releitura, sem copiar o texto. */}
            <FormularioDaEmpresa
              dados={dados}
              recusaDeMudanca={EMPRESA_MUDOU}
            />
          </LimparAoSair>
        </Bloco>
      </div>
    </EntradaSuave>
  );
}
