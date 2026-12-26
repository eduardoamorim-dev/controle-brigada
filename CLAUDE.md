# Controle de Brigada

@AGENTS.md

Sistema de brigada de incêndio e equipamentos preventivos. Leia o `README.md` para rodar e para a organização do código.

## Regras que não se quebram

- A empresa (organização) vem sempre da sessão, por `exigirContexto()`. Nunca aceite id de empresa vindo do navegador.
- Dado de empresa só se lê ou grava dentro de `comContexto()` (`src/db/cliente.ts`). Tabela nova de empresa tem `organizacao_id` e entra nas regras de isolamento em uma migração.
- Toda ação confere `pode()` ou `exigir()` (`src/modulos/organizacoes/pode.ts`) com o recurso. Permissão nova entra no catálogo em `permissoes.ts`.
- A conta da plataforma (`user.super_admin`) nunca tem vínculo com empresa e nunca recebe contexto de empresa. Só o dono do banco põe ou tira a marca; a aplicação não muda essa marca. `pode()` e `exigir()` valem para quem age dentro de uma empresa: o que a conta da plataforma vier a fazer terá guarda própria, que relê a marca no banco, e nunca passa por `exigirContexto()`. Os comandos de `scripts/` que criam ou apagam conta da plataforma usam a conexão do dono do banco (`src/modulos/plataforma`), que nenhuma tela e nenhuma ação importam.
- Tabela da plataforma (sem empresa, como `anunciante`) não tem `organizacao_id` e nunca guarda dado de empresa. Quem a protege é o privilégio: a migração que a cria tira todo direito de `brigada_app`, e só os comandos de `scripts/`, pela conexão do dono (`src/modulos/plataforma`), gravam nela. Se um dia a aplicação precisar ler, uma migração própria libera só leitura, coluna por coluna. Toda tabela sem `organizacao_id` está na lista fechada do teste de privilégios, com o que a aplicação pode nela.
- Login só pelas ações em `src/modulos/identidade/acoes.ts`. Não crie rota `/api/auth`.
- As mensagens de entrada nunca revelam se um e-mail ou CPF tem conta.
- CPF, senha e token nunca vão para log, auditoria, URL nem chave de cache.
- Ação que muda dado de empresa grava auditoria na mesma transação.
- Toda página da área logada obtém a sessão (`exigirContexto()` ou `obterSessao()`) ANTES de qualquer leitura do banco. O Next roda cada página uma segunda vez, numa pré-renderização que ninguém vê e que também tem os cookies; ela para na leitura da sessão (`await io()` em `src/modulos/identidade/sessao.ts`). O que for ao banco antes disso roda dobrado, grava duas vezes e pode ficar guardado na pré-busca do navegador. Não tire aquela linha.
- Nunca abra nem commite `.env.local`. O repositório é público.

## Convenções

- Nomes do domínio em português (`organizacao`, `cargo`, `ronda`); texto de tela em português do Brasil.
- Comentário explica o porquê, em português, para quem está aprendendo o código.
- Cores só pelos tokens de `src/app/globals.css` (`bg-painel`, `text-texto-suave`, `bg-acao`). Nada de cor solta. Toda tela funciona nos dois temas.
- Componentes base em `src/ui`, sobre Radix Primitives. Animação com `motion/react`, discreta; expressiva só em conclusões. Sem som.
- Página que lê a sessão fica dentro de um `<Suspense>` próprio (ver `src/app/(app)/painel/page.tsx`).
- Antes de entregar: `pnpm lint`, `pnpm typecheck`, `pnpm test`, e a tela conferida no navegador nos dois temas.
- Commits em português, sem linhas de atribuição a IA.
