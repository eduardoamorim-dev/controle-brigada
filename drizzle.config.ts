import { defineConfig } from "drizzle-kit";

// As migrações rodam com o dono do banco, não com o usuário da aplicação.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migracoes",
  dbCredentials: { url: process.env.DATABASE_URL_MIGRACAO ?? "" },
});
