import type { Metadata } from "next";
import { EntradaSuave } from "@/ui/entrada-suave";
import { SemJavaScript } from "../sem-javascript";
import { NovaSenha } from "./formulario";

export const metadata: Metadata = { title: "Nova senha" };

// Sem mandar quem está logado para o painel: o link pode ser de outra conta.
export default function Pagina() {
  return (
    <EntradaSuave>
      <SemJavaScript titulo="Nova senha" />
      <div className="so-com-js">
        <NovaSenha />
      </div>
    </EntradaSuave>
  );
}
