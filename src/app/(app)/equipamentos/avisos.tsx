import { avisosDaRecarga } from "@/modulos/equipamentos/regras";

/** Os avisos que não impedem de salvar. Quem decide quais são é a regra. */
export function AvisosDaRecarga(dados: Parameters<typeof avisosDaRecarga>[0]) {
  return (
    <div aria-live="polite">
      {avisosDaRecarga(dados).map((aviso) => (
        <p key={aviso} className="mt-1 text-corpo text-atencao">
          {aviso}
        </p>
      ))}
    </div>
  );
}
