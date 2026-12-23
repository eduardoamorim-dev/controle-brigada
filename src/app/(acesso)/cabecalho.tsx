export function Cabecalho({
  titulo,
  texto,
}: {
  titulo: string;
  texto: string;
}) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-texto-suave">
        {texto}
      </p>
    </div>
  );
}
