/** O texto ao lado diz o mesmo para quem vê; o `rotulo` diz para quem ouve. */
export function BarraDeProgresso({
  feito,
  total,
  rotulo,
}: {
  feito: number;
  total: number;
  rotulo: string;
}) {
  const parte = total > 0 ? Math.min(1, feito / total) : 0;
  return (
    <div
      role="progressbar"
      tabIndex={-1}
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={feito}
      className="h-2 w-full overflow-hidden rounded-full bg-linha"
    >
      {/* Em CSS: a animação em JavaScript ficava um valor atrás quando o
          Next mostrava de novo uma página guardada. */}
      <div
        className="h-full origin-left rounded-full bg-texto transition-transform duration-200 motion-reduce:transition-none"
        style={{ transform: `scaleX(${parte})` }}
      />
    </div>
  );
}
