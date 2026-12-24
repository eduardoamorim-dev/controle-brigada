import { Client } from "pg";

/**
 * O convite pendente mais novo deste e-mail, em qualquer empresa. Precisa da
 * conta do dono do banco: a da aplicação só enxerga uma empresa por vez.
 */
export async function acharConvite(urlDoDono: string, email: string) {
  const cliente = new Client({ connectionString: urlDoDono });
  // Conexão que cai sem ouvinte vira exceção com os dados dela.
  cliente.on("error", (erro) =>
    console.error(`conexão perdida (${erro.name})`),
  );
  await cliente.connect();
  try {
    const { rows } = await cliente.query<{
      id: string;
      organizacao_id: string;
    }>(
      `select id, organizacao_id from convite
       where email = $1 order by criado_em desc limit 1`,
      [email],
    );
    return rows[0] ?? null;
  } finally {
    await cliente.end();
  }
}
