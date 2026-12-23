# Controle de Brigada

Sistema para empresas controlarem a brigada de incêndio e os equipamentos preventivos: rondas pelo celular, prazos, não-conformidades e a equipe da brigada. Gratuito para a empresa.

Em construção. Hoje existe a base: contas, empresas, cargos e permissões, e os temas claro e escuro.

## Rodar na sua máquina

Precisa de Node 24, pnpm e Docker.

```bash
pnpm install
cp .env.example .env.local   # e troque BETTER_AUTH_SECRET
pnpm db:subir                # Postgres na porta 5434
pnpm db:migrar
pnpm dev
```

Abra http://localhost:3000 e crie uma conta.

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Servidor de desenvolvimento |
| `pnpm test` | Testes |
| `pnpm typecheck` | Confere os tipos |
| `pnpm lint` | Confere estilo e erros comuns |
| `pnpm format` | Formata o código |
| `pnpm db:gerar` | Gera uma migração a partir das tabelas em `src/modulos/*/schema.ts` |
| `pnpm db:migrar` | Aplica as migrações |

## Como o código está organizado

```
src/
  app/        telas e rotas (Next.js)
  modulos/    regras do sistema, um diretório por assunto
  db/         conexão com o banco e migrações
  ui/         componentes visuais base
```

Cada módulo guarda as próprias tabelas (`schema.ts`), regras e testes. As telas em `app/` chamam os módulos; os módulos não conhecem as telas.

## Três regras que seguram a segurança

1. **A empresa vem da sessão, nunca do navegador.** Nenhuma tela ou ação aceita "id da empresa" como parâmetro. O contexto sai de `exigirContexto()`.
2. **Todo acesso a dado de empresa passa por `comContexto()`.** Ele informa ao banco quem age e em qual empresa, e o próprio banco recusa linhas de outra empresa (Row-Level Security, migração `0001`).
3. **Toda ação pergunta `pode()` antes de agir.** Negado por padrão. O menu esconder um item é conforto; a permissão é conferida de novo na página e na ação.

## Tecnologias

Next.js (App Router) e TypeScript · PostgreSQL com Drizzle · Better Auth · Tailwind e Radix Primitives · Motion · Vitest · Biome.
