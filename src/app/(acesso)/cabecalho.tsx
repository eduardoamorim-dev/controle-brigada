export function Cabecalho({
  titulo,
  texto,
}: {
  titulo: string;
  texto: string;
}) {
  return (
    <div className="mb-6 wrap-anywhere">
      <h1 className="text-titulo">{titulo}</h1>
      <p className="mt-2 text-pretty text-corpo text-texto-suave">{texto}</p>
    </div>
  );
}
