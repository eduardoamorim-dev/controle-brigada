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

## Criar conta

Depois do cadastro, a conta só funciona com o e-mail confirmado: o sistema envia um link, que vale 24 horas e uma vez. Abrir o link e confirmar ativa a conta; só já entra no navegador que fez o cadastro, com o link de menos de uma hora. Se houve mais de um cadastro com o e-mail, nenhuma das senhas passa a valer: vai um link para criar a senha.

Quem esqueceu a senha usa "Esqueci a senha": o link vale 15 minutos. Em desenvolvimento, `pnpm link:senha pessoa@exemplo.test` imprime esse link, com as mesmas travas do `link:confirmacao` (abaixo).

A sessão vence 7 dias depois da entrada, com ou sem uso (12 horas para o super admin). O "aparelho conhecido" dura 90 dias, renovados pelo uso.

### Senha do super admin

O super admin não recupera a senha por e-mail. Ela se redefine no próprio servidor, inclusive em produção:

```bash
pnpm superadmin:senha
```

O comando pergunta o e-mail e a senha nova (sem mostrá-la; não aceita argumento), pede o e-mail de novo para confirmar, encerra as sessões, apaga os aparelhos da conta e grava auditoria. Só vale para quem já é super admin. Precisa de um terminal interativo, das variáveis de ambiente da aplicação e das dependências de desenvolvimento instaladas (usa o `tsx`).

### Liberar um CPF travado

A conta de CPF é uma só no sistema inteiro. Quando ela prende o número (por exemplo, alguém cadastrou o CPF de outra pessoa), só o super admin libera, enquanto não houver a área dele, por comando no servidor:

```bash
pnpm superadmin:liberar-cpf
```

O comando pergunta o CPF (sem mostrá-lo; não aceita argumento), mostra o nome mascarado e as empresas, e pede a palavra `LIBERAR`. Então encerra sessões e aparelhos e apaga a conta, com os vínculos e os convites que ela fez; cada empresa fica com o registro na auditoria, sem o CPF. **Não tem volta.** Nunca apaga conta de e-mail nem de super admin. Toda empresa precisa de um Master ativo que entre com e-mail, então uma conta de CPF não deveria ser o único Master de nenhuma; se for (dados de antes da regra) e houver mais gente na empresa, o comando avisa qual é e quantas pessoas tem, e pede também `SEM MASTER`: a empresa fica sem Master, e a auditoria da plataforma registra isso. Se uma empresa vai ficar sem ninguém, o comando avisa que os dados dela continuam guardados, sem acesso. Precisa do mesmo que o comando da senha, acima.

### Links em desenvolvimento

Sem `RESEND_API_KEY` no `.env.local`, nada é enviado (o terminal mostra só o destinatário mascarado e o assunto). Para pegar o link em desenvolvimento:

```bash
pnpm link:confirmacao pessoa@exemplo.test
```

O script se recusa a rodar em produção, com `BETTER_AUTH_URL` fora de localhost ou com um banco que não seja o de desenvolvimento (local, com a senha do `docker-compose.yml`).

O endereço do link, aqui e no e-mail de verdade, vem de `BETTER_AUTH_URL`, não da porta em que o servidor subiu: os dois precisam bater com a porta do `next dev`. Se o `pnpm dev` estiver em outra porta (por exemplo `pnpm dev -p 3100`), ajuste `BETTER_AUTH_URL` no `.env.local`, ou defina a variável só para o comando:

```bash
BETTER_AUTH_URL=http://localhost:3100 pnpm link:confirmacao pessoa@exemplo.test
```

No PowerShell: `$env:BETTER_AUTH_URL="http://localhost:3100"; pnpm link:confirmacao pessoa@exemplo.test`.

Com a chave preenchida, o `pnpm dev` envia e-mails de verdade.

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Servidor de desenvolvimento |
| `pnpm test` | Testes rápidos, sem banco |
| `pnpm test:banco` | Testes contra o Postgres (`pnpm db:subir` antes; cada rodada cria e apaga o próprio banco) |
| `pnpm typecheck` | Confere os tipos |
| `pnpm lint` | Confere estilo e erros comuns |
| `pnpm format` | Formata o código |
| `pnpm db:gerar` | Gera uma migração a partir das tabelas em `src/modulos/*/schema.ts` |
| `pnpm db:migrar` | Aplica as migrações |
| `pnpm link:confirmacao <e-mail>` | Só em desenvolvimento: imprime o link de confirmação de um cadastro |
| `pnpm link:senha <e-mail>` | Só em desenvolvimento: imprime o link de criar uma senha nova |
| `pnpm link:convite <e-mail>` | Só em desenvolvimento: imprime um link novo de um convite pendente |
| `pnpm superadmin:senha` | Redefine a senha do super admin, no servidor |
| `pnpm rondas:virar-mes` | Fecha as rondas do mês passado, abre as do mês e apaga fotos sem uso há 7 dias |
| `pnpm superadmin:liberar-cpf` | Apaga uma conta de CPF travada, no servidor |

## Rondas: virar o mês e fotos

`pnpm rondas:virar-mes` roda às 2h do dia 1º (ainda sem agendador) e pode ser
repetido. Se ninguém rodar, abrir a tela das rondas faz o mesmo para a empresa.
Meses em que ninguém abriu o sistema são criados e fechados como incompletos,
até 12 meses para trás. O comando lista as empresas com a conexão do dono do
banco (`DATABASE_URL_MIGRACAO`), que precisa enxergar além do isolamento.

As fotos ficam em disco (`FOTOS_PASTA`, ou `.fotos-locais`) enquanto o R2 não
está ligado. **Isso não serve para hospedagem sem disco persistente:** a cada
publicação as fotos se perderiam.
Em produção com endereço público, `FOTOS_PASTA` é obrigatória, com caminho
absoluto e fora do projeto; `public` é recusada em qualquer ambiente.

## Etiquetas com QR Code

**Não imprima nenhuma etiqueta antes de o domínio definitivo estar no ar.** O endereço vai dentro do QR Code (`<BETTER_AUTH_URL>/q/<código>`) e fica colado na parede: se ele mudar, toda etiqueta para de abrir. Pelo mesmo motivo, o domínio não pode ser abandonado enquanto houver etiqueta colada.

O sistema só ajuda em parte: fora de produção as etiquetas saem marcadas como teste, e em produção sem `https` (ou em `localhost`) a impressão fica bloqueada. Ele não sabe se um endereço com `https` é o definitivo.

## Queda do Node no Windows (testes)

No Windows, com Node 24.15.0, um processo às vezes morre ao abrir uma conexão TCP, com o código `3221226505` (`0xC0000409`) e sem mensagem. Acontece com um script que só usa `node:net`, sem nada do projeto; não apareceu em Linux (testado com Node 22). Nos testes ela surge como `Worker exited unexpectedly`, e a rodada termina com erro e com menos testes que o total: **rode de novo**, não é falha de teste.

Quanto menos conexões novas, menor a chance. Por isso o pool não fecha conexão ociosa nos testes; a rodada imprime quantas conexões abriu.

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
