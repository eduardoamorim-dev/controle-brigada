import { CabecalhoEsperando } from "@/ui/cabecalho-da-pagina";
import Geral from "../../../../loading";
import { DuasColunas } from "./no-computador";

const BARRA = "h-5 rounded-controle bg-fundo-recuo";

/** A espera desta tela. No computador, nas duas colunas do que vem depois;
 *  no celular, a mesma das outras telas. */
export default function Carregando() {
  return (
    <>
      <div className="lg:hidden">
        <Geral />
      </div>
      <div
        className="animate-pulse max-lg:hidden"
        aria-busy="true"
        aria-live="polite"
      >
        <span className="sr-only">Carregando</span>
        <CabecalhoEsperando />
        <div className="mt-secao">
          <DuasColunas
            esquerda={
              <>
                <div className={`${BARRA} w-full`} />
                <div className={`${BARRA} w-2/3`} />
                <div className="h-28 rounded-cartao border border-linha bg-fundo-recuo" />
              </>
            }
            direita={
              <div className="rounded-cartao border border-linha">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="grid gap-3 border-b border-linha p-4 last:border-b-0"
                  >
                    <div className={`${BARRA} w-3/5`} />
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-10 rounded-controle bg-fundo-recuo" />
                      <div className="h-10 rounded-controle bg-fundo-recuo" />
                      <div className="h-10 rounded-controle bg-fundo-recuo" />
                    </div>
                  </div>
                ))}
              </div>
            }
          />
        </div>
      </div>
    </>
  );
}
