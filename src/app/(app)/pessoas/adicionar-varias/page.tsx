import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { lugaresParaAdicionar } from "@/modulos/organizacoes/lugares";
import {
  LINHAS_POR_VEZ,
  listarCargosParaDar,
  listarEquipe,
} from "@/modulos/organizacoes/pessoas";
import { exigir, pode } from "@/modulos/organizacoes/pode";
import { LimparAoSair } from "@/ui/limpar-ao-sair";
import Carregando from "../../loading";
import { protegido } from "../../protegido";
import { FormularioDeVarias } from "./formulario";

export const metadata: Metadata = { title: "Adicionar várias pessoas" };

async function Conteudo() {
  const { ator, ehMaster } = await exigirContexto();
  const porEmail = pode(ator, "empresa.convidar", {});
  const porCpf = pode(ator, "brigada.cadastrar", {});
  if (!porEmail) exigir(ator, "brigada.cadastrar", {});
  const [cargos, lugares] = await Promise.all([
    listarCargosParaDar(ator),
    lugaresParaAdicionar(ator),
  ]);
  // Os e-mails servem só para avisar de repetido em um convite.
  const emails = porEmail
    ? (await listarEquipe(ator)).flatMap((p) => p.email ?? [])
    : [];

  return (
    <LimparAoSair>
      <FormularioDeVarias
        porEmail={porEmail}
        porCpf={porCpf}
        master={ehMaster}
        cargos={cargos}
        lugares={lugares}
        emails={emails}
        limite={LINHAS_POR_VEZ}
      />
    </LimparAoSair>
  );
}

const ConteudoProtegido = protegido(Conteudo);

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoProtegido />
    </Suspense>
  );
}
