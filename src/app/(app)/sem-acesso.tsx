import { ShieldX } from "lucide-react";
import Link from "next/link";
import { classesDoBotao } from "@/ui/classes-botao";
import { TelaDeEstado } from "@/ui/tela-de-estado";

export function SemAcesso() {
  return (
    <TelaDeEstado
      icone={ShieldX}
      titulo="Você não tem acesso a esta página"
      texto="O seu cargo não inclui essa permissão. Se precisar dela, fale com quem administra a empresa."
    >
      <Link href="/painel" className={classesDoBotao({ tamanho: "grande" })}>
        Voltar ao painel
      </Link>
    </TelaDeEstado>
  );
}
