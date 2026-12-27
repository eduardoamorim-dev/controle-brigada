"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";
import { Aba, Abas, ListaDeAbas, PainelDeAba } from "@/ui/abas";

/**
 * As abas do Início ficam no endereço (`?aba=vencimentos`): voltar,
 * recarregar e um link guardado abrem a mesma aba. Só a aba aberta é
 * desenhada; a outra é lida no servidor quando a pessoa troca.
 */
export function AbasDoInicio({
  valor,
  abas,
  children,
}: {
  valor: string;
  abas: { valor: string; rotulo: string; href: string; conta?: number }[];
  children: ReactNode;
}) {
  const router = useRouter();
  const [indo, iniciar] = useTransition();
  return (
    <Abas
      valor={valor}
      aoMudar={(novo) => {
        const aba = abas.find((a) => a.valor === novo);
        if (aba && novo !== valor) iniciar(() => router.push(aba.href));
      }}
    >
      <ListaDeAbas rotulo="Visões do Início">
        {abas.map((a) => (
          <Aba key={a.valor} valor={a.valor} conta={a.conta}>
            {a.rotulo}
          </Aba>
        ))}
      </ListaDeAbas>
      <PainelDeAba valor={valor}>
        <div aria-busy={indo || undefined}>{children}</div>
      </PainelDeAba>
    </Abas>
  );
}
