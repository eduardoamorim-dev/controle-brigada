// Fecha as rondas do mês passado e abre as do mês corrente, em todas as
// empresas. Pode rodar quantas vezes for preciso: `pnpm rondas:virar-mes`.
import { Client } from "pg";
import { virarOMes } from "@/modulos/rondas/ciclo";
import { descartarSoltas } from "@/modulos/rondas/fotos";
import { fraseDaVirada } from "@/modulos/rondas/frase-da-virada";

async function main() {
  // Só a lista de ids das empresas vem pelo dono do banco; tudo o mais roda
  // como a aplicação, uma empresa por vez, com o isolamento valendo.
  const url = process.env.DATABASE_URL_MIGRACAO;
  if (!url) throw new Error("falta DATABASE_URL_MIGRACAO");
  const dono = new Client({ connectionString: url });
  // Conexão que cai sem ouvinte vira exceção com os dados dela.
  dono.on("error", (erro) => console.error(`conexão perdida (${erro.name})`));
  await dono.connect();
  const { rows } = await dono.query<{ id: string; suspensa: boolean }>(
    "select id, suspensa_desde is not null as suspensa from organizacao",
  );
  await dono.end();
  // Sem passar por cima do isolamento, o dono não enxerga empresa nenhuma:
  // melhor falhar do que dizer que está tudo em dia.
  if (rows.length === 0) throw new Error("nenhuma empresa visível");
  // Puladas DEPOIS da conferência acima: tirá-las na consulta faria "todas
  // suspensas" parecer "nenhuma empresa visível".
  const ativas = rows.filter((e) => !e.suspensa);
  let falhas = 0;
  for (const { id } of ativas) {
    try {
      const frase = fraseDaVirada(await virarOMes(id));
      await descartarSoltas(id);
      if (frase) console.log(`${id}: ${frase}`);
    } catch (erro) {
      // Uma empresa com problema não segura as outras.
      falhas += 1;
      console.error(`${id}: falhou`, (erro as Error).message);
    }
  }
  console.log(
    `${rows.length} empresas, ${rows.length - ativas.length} suspensas puladas, ${falhas} falhas`,
  );
  process.exitCode = falhas ? 1 : 0;
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (erro) => {
    console.error(erro.message);
    process.exit(1);
  },
);
