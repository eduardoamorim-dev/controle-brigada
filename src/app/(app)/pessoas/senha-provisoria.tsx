"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Botao } from "@/ui/botao";

/**
 * A senha provisória, que só existe na memória desta tela: nunca vai para
 * endereço, log ou armazenamento do navegador.
 */
export function SenhaProvisoria({ senha }: { senha: string }) {
  const [copia, setCopia] = useState<"feita" | "falhou">();

  useEffect(() => {
    if (copia !== "feita") return;
    const espera = setTimeout(() => setCopia(undefined), 2000);
    return () => clearTimeout(espera);
  }, [copia]);

  const Icone = copia === "feita" ? Check : Copy;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-2 rounded-cartao border border-linha bg-fundo-recuo p-cartao">
        <p className="text-corpo font-medium">Senha provisória</p>
        <p data-senha className="select-all font-mono text-secao wrap-anywhere">
          {senha}
        </p>
        <Botao
          type="button"
          variante="secundario"
          className="justify-self-start"
          onClick={() =>
            navigator.clipboard.writeText(senha).then(
              () => setCopia("feita"),
              () => setCopia("falhou"),
            )
          }
        >
          <Icone className="size-5 shrink-0" aria-hidden="true" />
          {copia === "feita" ? "Copiada" : "Copiar senha"}
        </Botao>
        {copia === "falhou" && (
          <p role="alert" className="text-corpo text-critico">
            Não deu para copiar. Selecione a senha e copie.
          </p>
        )}
      </div>
      <ol className="grid list-inside list-decimal grid-cols-1 gap-1 text-corpo wrap-anywhere">
        <li>Abrir {window.location.host}</li>
        <li>Entrar com o CPF e esta senha</li>
        <li>Criar a própria senha</li>
      </ol>
      <p className="flex items-start gap-2 text-corpo text-atencao">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        Ela só aparece agora. Se perder, gere outra na lista de pessoas.
      </p>
    </div>
  );
}
