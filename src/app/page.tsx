import { redirect } from "next/navigation";

// Ainda não há página pública de apresentação: a raiz leva à entrada.
export default function Pagina() {
  redirect("/entrar");
}
