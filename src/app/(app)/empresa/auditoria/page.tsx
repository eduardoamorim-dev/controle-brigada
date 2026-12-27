import { Suspense } from "react";
import { enderecoNovoDaAuditoria } from "@/modulos/organizacoes/endereco-de-configuracoes";
import { irParaConfiguracoes } from "../../configuracoes/desvio";
import Carregando from "../../loading";

// `/empresa/auditoria` virou a aba Auditoria de `/configuracoes`. Os filtros
// do endereço antigo vão junto, relidos pelo tradutor do módulo: o que vier
// torto some.
type Busca = PageProps<"/empresa/auditoria">["searchParams"];

async function Desvio({ busca }: { busca: Busca }) {
  return irParaConfiguracoes(async () => enderecoNovoDaAuditoria(await busca));
}

export default function Pagina({
  searchParams,
}: PageProps<"/empresa/auditoria">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Desvio busca={searchParams} />
    </Suspense>
  );
}
