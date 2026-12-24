const LARGURAS = ["w-3/5", "w-2/5", "w-7/10", "w-1/2"];

/**
 * Linhas de espera com a altura das de verdade: 8 de 44 px no computador, 6 de
 * 72 no celular. Só aparecem depois de 200 ms, para a carga rápida não piscar.
 */
export function EsqueletoDaLista() {
  return (
    <div aria-hidden="true" className="-mx-pagina animate-surgir-depois">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
        <div
          key={n}
          className="flex h-11 items-center border-b border-linha px-pagina max-md:h-18 max-md:nth-[n+7]:hidden"
        >
          <div className={`h-3 max-w-md rounded bg-linha ${LARGURAS[n % 4]}`} />
        </div>
      ))}
    </div>
  );
}
