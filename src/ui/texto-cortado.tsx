import { cn } from "./cn";

/**
 * Uma linha só, com reticências. `fim` guarda os últimos caracteres à vista
 * (é o fim que distingue um código do outro). O texto inteiro continua no
 * nome acessível e na dica.
 */
export function TextoCortado({
  children,
  fim = 0,
  className,
}: {
  children: string;
  fim?: number;
  className?: string;
}) {
  if (!fim || children.length <= fim) {
    return (
      <span title={children} className={cn("block truncate", className)}>
        {children}
      </span>
    );
  }
  return (
    <span title={children} className={cn("flex min-w-0", className)}>
      <span className="sr-only">{children}</span>
      <span
        aria-hidden="true"
        className="overflow-hidden text-ellipsis whitespace-pre"
      >
        {children.slice(0, -fim)}
      </span>
      <span aria-hidden="true" className="shrink-0 whitespace-pre">
        {children.slice(-fim)}
      </span>
    </span>
  );
}
