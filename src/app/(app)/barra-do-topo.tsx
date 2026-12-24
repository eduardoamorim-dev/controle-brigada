"use client";

import { Gaveta } from "@/ui/gaveta";
import { Simbolo } from "@/ui/marca";
import { type Conta, MenuDaConta } from "./menu-da-conta";
import { type ItemDeMenu, Navegacao } from "./navegacao";

/** Barra das telas estreitas: gaveta, empresa e conta. */
export function BarraDoTopo({
  itens,
  ...conta
}: Conta & { itens: ItemDeMenu[] }) {
  return (
    <div className="flex min-h-barra flex-wrap items-center gap-3 py-1">
      <Gaveta
        titulo={
          <div className="flex items-center gap-2">
            <Simbolo tamanho="medio" className="max-[20rem]:hidden" />
            <p className="min-w-0 text-corpo font-semibold wrap-anywhere">
              {conta.empresa}
            </p>
          </div>
        }
      >
        {(fechar) => <Navegacao itens={itens} aoEscolher={fechar} />}
      </Gaveta>
      {/* Com a letra gigante não há espaço ao lado: o nome desce, inteiro. */}
      <p
        title={conta.empresa}
        className="line-clamp-3 min-w-0 flex-1 text-corpo font-semibold wrap-anywhere max-[20rem]:order-last max-[20rem]:line-clamp-none max-[20rem]:basis-full"
      >
        {conta.empresa}
      </p>
      <div className="ml-auto">
        <MenuDaConta {...conta} compacto />
      </div>
    </div>
  );
}
