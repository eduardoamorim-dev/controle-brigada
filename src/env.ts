import "server-only";
import { z } from "zod";

// Variáveis de ambiente validadas na subida: se faltar alguma, o sistema
// não inicia, em vez de falhar no meio de uma requisição.
const esquema = z.object({
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

const lido = esquema.safeParse(process.env);

if (!lido.success) {
  const faltando = lido.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Variáveis de ambiente inválidas ou ausentes: ${faltando}`);
}

export const env = lido.data;
