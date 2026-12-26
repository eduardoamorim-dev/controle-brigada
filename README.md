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

### Área do super admin, por comando

A área do super admin ainda não tem tela. O que existe roda no servidor, num terminal:

```bash
pnpm superadmin:criar       # cria uma conta de super admin
pnpm superadmin:remover     # APAGA uma conta de super admin
pnpm empresas:listar        # lista as empresas (data, id, nome e se está suspensa)
pnpm empresas:suspender     # para uma empresa: ninguém dela entra
pnpm empresas:reativar      # devolve o acesso e roda a virada do mês
pnpm empresas:exportar      # grava os dados de uma empresa numa pasta de CSVs
pnpm cargos:atualizar-chefe   # dá ao Chefe de brigada das empresas antigas as permissões novas
pnpm auditoria:plataforma   # mostra a auditoria que não é de empresa nenhuma
pnpm anunciantes:cadastrar  # cadastra um anunciante (não tem conta)
pnpm anunciantes:listar     # id, nome, situação, categorias e áreas
pnpm anunciantes:editar     # muda um campo por vez, ou apaga o contato
pnpm anunciantes:desativar  # para de valer, sem apagar o cadastro
pnpm anunciantes:reativar   # volta a valer, com e-mail e aceite
```

- **Precisam de `DATABASE_URL_MIGRACAO` no ambiente:** rodam com a conexão do dono do banco, a mesma das migrações, e recusam a da aplicação. Nenhuma tela e nenhuma ação usam essa conexão.
- **Perguntam tudo e não aceitam argumento.** A senha é digitada sem aparecer na tela, e nunca vai em argumento, variável, saída nem auditoria.
- **`superadmin:remover` APAGA a conta** (sessões, senha e aparelhos vão junto); não tira só a marca. Quem remove prova quem é, com o próprio e-mail de super admin e a senha. Se for a última conta de super admin, o comando avisa e pede uma confirmação a mais.
- **Suspender não apaga nada.** Ninguém da empresa entra (cai numa tela de acesso suspenso), convites dela não são aceitos, a virada do mês a pula e o que estiver guardado sem sinal nos aparelhos espera (até 7 dias). O comando pede o id, mostra a empresa, pede o motivo (uma lista fechada e uma observação curta, sem dado de pessoa) e o nome digitado. O motivo só é lido em `auditoria:plataforma`; a empresa vê que foi suspensa e reativada pelo suporte, sem motivo.
- **Reativar** devolve tudo e roda `rondas:virar-mes` (precisa das variáveis da aplicação): os meses parados aparecem como não feitos, até 12 meses para trás.
- **Exportar os dados** (`empresas:exportar`) serve também para a empresa suspensa. Pede o id, mostra os Masters ativos, quem pediu (lista fechada), a pasta e o nome digitado. Grava um CSV por tabela e um `LEIAME.txt`; CPF mascarado; fotos só em lista. A exportação fica registrada na trilha da plataforma e na auditoria da empresa.
  - **A pasta:** escolha uma do seu próprio usuário, em disco cifrado, fora de pasta sincronizada com a nuvem (no Windows as permissões que o comando pede não valem). Pasta dentro de repositório git é recusada. Não rode junto de uma migração: a leitura a faria esperar.
  - **Para entregar**, compacte com [7-Zip](https://www.7-zip.org), no formato 7z, com AES-256 e os nomes dos arquivos cifrados: `7z a -t7z -mhe=on -p exportacao.7z <pasta>`. O `-p` sem nada faz o programa **perguntar** a senha; nunca a escreva na linha de comando, que fica no histórico. A partir da versão 24.09 o que se digita ali **aparece na tela** e não é pedido de novo: esteja sozinho, confira o que digitou, abra o arquivo uma vez para testar a senha e limpe o terminal. Depois **apague a pasta aberta** (e esvazie a lixeira). Mande o arquivo por um canal com link que expira e a senha por **outro** canal. Sobra de uma queda de energia fica com `.incompleta` no nome: apague.
- **Anunciantes** são cadastro da plataforma, sem empresa: a aplicação não lê nem grava essas tabelas. Só CNPJ (com letras também), que é único e não se edita: errou, desative e cadastre outro. Categorias são uma lista fixa; área é a UF ou o código de 7 dígitos do município no IBGE, do qual se conferem só o formato e a UF. O e-mail de pedidos é digitado duas vezes e leva a data do aceite daquele endereço. Nome do contato, telefone e e-mail não vão para a auditoria e só aparecem a quem responde que quer ver (o que fica registrado). Apagar o contato desativa o anunciante.
- **Cada pessoa tem a sua conta.** Conta que já existe não vira super admin.
- **O que é feito deixa linha na auditoria da plataforma:** criar, remover, listar, ler a própria auditoria, e a tentativa de remover que chega à senha e é recusada. O que para antes (um e-mail que não serve, uma confirmação não digitada) não grava nada.
- **`auditoria:plataforma` mostra duas listas:** o que o dono do banco gravou (estes comandos) e o resto (o que a aplicação gravou, como `superadmin:senha` e `superadmin:liberar-cpf`, e as linhas antigas). Quem diz qual é qual é o banco. A aplicação consegue escrever na segunda lista o que quiser: uma linha dela, sozinha, não prova nada.
- **Na lista do dono, as leituras da trilha e as listagens de empresas não aparecem**, a não ser que se peça (última pergunta do comando); elas continuam gravadas. Cada lista mostra até 200 linhas; o rodapé dá uma marca para colar em "Até quando" e ver as anteriores. Os dias contam para trás a partir do "até". Um dia escrito no "até" vale até o fim dele em UTC (21h no horário de Brasília), e as horas da lista também são UTC.
- **Saem com código 0 quando fizeram e 1 quando recusaram** ou não fizeram nada.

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
| `pnpm superadmin:criar` | Cria uma conta de super admin, no servidor, com a conexão do dono do banco |
| `pnpm superadmin:remover` | Apaga uma conta de super admin, no servidor; quem remove prova com a senha |
| `pnpm empresas:listar` | Lista as empresas, no servidor |
| `pnpm empresas:suspender` | Suspende uma empresa, no servidor |
| `pnpm empresas:reativar` | Reativa uma empresa suspensa, no servidor |
| `pnpm empresas:exportar` | Exporta os dados de uma empresa, no servidor |
| `pnpm cargos:atualizar-chefe` | Acrescenta permissões novas ao cargo de fábrica Chefe de brigada: simula antes e não mexe em cargo editado |
| `pnpm anunciantes:cadastrar` (e `listar`, `editar`, `desativar`, `reativar`) | Cadastro de anunciantes, no servidor |
| `pnpm auditoria:plataforma` | Mostra a auditoria da plataforma, no servidor |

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

O Node 24, até o 24.15, tem um defeito no Windows, herdado da libuv (também o 25 e o 26.0): ao abrir uma conexão TCP, o processo às vezes morre com o código `3221226505` (`0xC0000409`), sem mensagem. Não é memória, nem o banco, nem o projeto: um script que só usa `node:net` cai do mesmo jeito. **Está corrigido a partir do Node 24.16.0 (na linha 26, do 26.1.0)**; a máquina de desenvolvimento usa o 24.22.3. Confira com `node -v`.

Em uma versão com o defeito, os testes mostram `Worker exited unexpectedly` e a rodada termina com erro e com menos testes que o total: **caiu, repete**. Só vale a rodada com a conta fechada. O `pnpm dev` também pode cair assim. No Linux o defeito não existe.

Nos testes o pool não fecha conexão ociosa, o que reduz as conexões novas e, numa versão com o defeito, a chance de cair. A rodada imprime quantas conexões abriu.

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
