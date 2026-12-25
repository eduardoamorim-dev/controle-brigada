import type { Metadata } from "next";
import { AlternarTema } from "@/ui/alternar-tema";
import { Marca } from "@/ui/marca";
import { ProvedorDeRecado } from "@/ui/recado";
import { RegistrarSemSinal } from "../../(app)/rondas/sem-sinal/registrar";
import { RondaSemSessao } from "./tela";

// A página que abre SEM REDE. Ela não lê sessão, não lê o banco e não chama
// ação nenhuma: é texto fixo mais o programa da tela, igual para qualquer
// pessoa (e para ninguém logado). Tudo o que ela mostra vem do que está
// guardado neste aparelho. Quem envia é a página de verdade da ronda, com
// rede e com a sessão conferida.
//
// Por isso fica fora de `(app)`: o layout de lá lê a sessão.

export const metadata: Metadata = { title: "Ronda sem sinal" };

export default function Pagina() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[40rem] flex-col px-pagina pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <Marca />
        <AlternarTema />
      </header>
      <main className="min-w-0 flex-1 py-8">
        <h1 className="text-titulo">Ronda sem sinal</h1>
        <ProvedorDeRecado>
          <RondaSemSessao />
        </ProvedorDeRecado>
        <RegistrarSemSinal />
      </main>
    </div>
  );
}
