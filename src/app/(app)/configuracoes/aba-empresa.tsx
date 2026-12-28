import { env } from "@/env";
import { caminhoDaEtiqueta } from "@/modulos/etiquetas/endereco";
import { svgDoQr } from "@/modulos/etiquetas/qr";
import { exigirContexto } from "@/modulos/identidade/sessao";
import {
  dadosDaEmpresa,
  EMPRESA_MUDOU,
} from "@/modulos/organizacoes/dados-da-empresa";
import type { AbaDeConfiguracoes } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { pode } from "@/modulos/organizacoes/pode";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { EntradaSuave } from "@/ui/entrada-suave";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import { SemAcesso } from "../sem-acesso";
import { FaixaDeAbas } from "./faixa-de-abas";
import { FormularioDaEmpresa } from "./formulario-da-empresa";
import { tituloDeConfiguracoes } from "./nomes-das-abas";

// A ABA EMPRESA: o nome da empresa e a prévia de onde ele aparece, em dois
// blocos que o formulário desenha.
export async function AbaEmpresa({ abas }: { abas: AbaDeConfiguracoes[] }) {
  const { ator } = await exigirContexto();
  // Só na empresa inteira: é a mesma conferência de quem grava.
  if (!pode(ator, "empresa.dados", {})) return <SemAcesso />;
  const dados = await dadosDaEmpresa(ator);
  // O QR da etiqueta de exemplo é um QR de verdade, feito pela mesma função
  // das etiquetas e com o endereço no formato do real (origem, /q/ e 16
  // caracteres). O código é inventado e fixo: nunca o de um equipamento.
  const qrDeExemplo = svgDoQr(
    new URL(env.BETTER_AUTH_URL).origin + caminhoDaEtiqueta("EXEMPLO0EXEMPLO0"),
  );
  return (
    <EntradaSuave>
      <CabecalhoDaPagina titulo={tituloDeConfiguracoes(abas)} />
      <div className="mt-4 flex flex-col gap-4 md:gap-6">
        <FaixaDeAbas abas={abas} atual="empresa" />
        <LimparAoSair>
          {/* A frase é do servidor: a tela reconhece por ela a recusa que
                pede releitura, sem copiar o texto. */}
          <FormularioDaEmpresa
            dados={dados}
            recusaDeMudanca={EMPRESA_MUDOU}
            qrDeExemplo={qrDeExemplo}
          />
        </LimparAoSair>
      </div>
    </EntradaSuave>
  );
}
