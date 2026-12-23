import { urlDaAplicacao } from "./endereco";

// Ambiente dos testes que falam com o Postgres da porta 5434, no banco
// temporário da rodada (banco-temporario.ts).
// Os valores são os de docker-compose.yml e .env.example, públicos de propósito.
// Precisa ser o primeiro import do teste: src/env.ts valida ao ser carregado.

// Sempre sobrescreve: um DATABASE_URL exportado no terminal não pode levar os
// testes para o banco de alguém.
process.env.DATABASE_URL = urlDaAplicacao();
process.env.BETTER_AUTH_SECRET ??= "segredo-usado-somente-nos-testes-locais";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
