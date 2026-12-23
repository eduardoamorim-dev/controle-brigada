# Layout: espaçamento, tipografia e grades

Tarefa T-003, 22/12/2026. Vale para todas as telas, nos dois temas: claro e escuro têm a mesma forma e mudam só as cores.

**Atualizado em 23/12/2026 (T-010):** letra maior (seção 2), página na largura toda (seção 4) e botões de 44 px em toda tela (seção 7). As telas estão em `telas-da-empresa.md`. A seção 9 é o registro da revisão de 22/12/2026: onde ela citar `text-apoio`, `max-w-lista` ou 40 px, vale o que está nas seções 2, 4 e 7.

**O mais urgente em 22/12/2026, já corrigido:** a área logada passa da largura da tela no celular e corta texto. Com o nome "Maria Aparecida Gonçalves de Albuquerque Queiroz", a página fica com 509 px em um aparelho de 390 px. A causa e a correção estão no item 1 da seção 9.

## Como ler este documento

- `rem` é a unidade de tudo que acompanha a letra. 1 rem = 16 px na configuração padrão; os valores em px são só para conferência.
- **Medido** quer dizer conferido em uma bancada: HTML com as mesmas classes, o `globals.css` do projeto e a fonte Geist, no Chrome, em larguras de 256 a 1440 px. Não é o app rodando, nem um celular de verdade.
- **Decisão nossa** quer dizer que nenhuma fonte manda fazer assim.

## 1. Espaçamento

Base de 4 px, a mesma do Tailwind (`--spacing: 0.25rem`). Atlassian e Carbon usam base 8 com meios-passos de 2, 4 e 12 px, e chegam a quase os mesmos números [1][2].

### Passos fixos

Use a classe numérica do Tailwind. O nome serve para conversar; não vira classe, para não haver duas formas de escrever a mesma coisa.

| Nome | Classe | px | Quando usar |
| --- | --- | --- | --- |
| fio | `0.5` | 2 | Ajuste óptico de ícone com a linha de texto |
| colado | `1` | 4 | Título e a sua descrição; ícone e rótulo na barra inferior; itens do menu |
| junto | `2` | 8 | Ícone e texto; rótulo, campo e ajuda; entre botões de ícone |
| próximo | `3` | 12 | Entre botões de texto; recuo lateral de item de menu; recuo de aviso |
| padrão | `4` | 16 | Ícone grande e bloco de texto; recuo de botão e de campo; título da seção e conteúdo |
| campo | `5` | 20 | Só entre campos de formulário |
| folgado | `6` | 24 | Entre grupos de campos; cabeçalho da tela de acesso e formulário |
| separado | `8` | 32 | Entre blocos sem relação direta |
| amplo | `10` | 40 | Respiro vertical em telas de acesso |
| vazio | `16` | 64 | Acima e abaixo de estado vazio ou de erro |

Fora da escala, não usar: `1.5`, `2.5`, `3.5`, `7`, `9`, `14` e valores entre colchetes para espaço.

### Passos que mudam com a tela

Estes viram token, porque o valor muda sozinho e a tela não precisa repetir `sm:` e `lg:`.

| Token | Celular | ≥ 640 px | ≥ 1024 px | Quando usar |
| --- | --- | --- | --- | --- |
| `pagina` | 16 | 24 | 32 | Margem lateral da página: `px-pagina` |
| `topo` | 24 | 32 | 40 | Acima e abaixo do conteúdo: `py-topo` |
| `secao` | 32 | 32 | 40 | Entre seções: `mt-secao` |
| `cartao` | 16 | 24 | 24 | Recuo interno de cartão e de linha de lista: `p-cartao` |
| `grade` | 16 | 16 | 24 | Vão entre cartões: `gap-grade` |

Regra de proximidade: o espaço dentro de um grupo é sempre menor que o espaço entre grupos. Quem separa irmãos é o `gap` do pai, não a margem do filho.

## 2. Tipografia

Geist, com três pesos: 400 para texto, 500 para rótulo e botão, 600 para título. **Tudo que a pessoa lê tem 16 px ou mais.** O mínimo é 14 px, só em etiqueta. Informação secundária muda de cor (`text-texto-suave`), não de tamanho.

| Classe | Celular (360 px) | Computador (1280 px) | Altura de linha | Peso | Uso |
| --- | --- | --- | --- | --- | --- |
| `text-legenda` | 14 | 14 | 20 px | 500 | Só etiqueta de situação, iniciais do avatar, código de erro e barra inferior |
| `text-corpo` | 16 | 16 | 24 px | 400 | Tudo que se lê: texto, descrição, ajuda, erro, rótulo, menu, tabela, botão e **todo campo de digitação** |
| `text-subtitulo` | 18 | 18 | 26 px | 600 | Título de cartão e de item |
| `text-secao` | 20 | 22 | 1,4 | 600 | `h2` da página |
| `text-titulo` | 28 | 32 | 1,3 | 600 | `h1`, um por tela |
| `text-numero` | 32 | 40 | 1,25 | 600 | Número do painel, com `tabular-nums` |

- **`text-apoio`, `text-sm` e `text-xs` saem.** Viram `text-corpo`. Rótulo de campo e cabeçalho de tabela são `text-corpo font-medium`; botão primário, peso 600.
- **O tamanho de 15 px sai.** O iPhone aproxima a página ao tocar em um campo com letra menor que 16 px [13]. Não resolver com `maximum-scale`, que atrapalha quem precisa ampliar.
- **Só três níveis são fluidos** (`secao`, `titulo`, `numero`), com `clamp()` em `rem` + `vw`. Texto de leitura tem tamanho fixo. O maior valor é no máximo 1,25 vez o menor, muito abaixo do limite de 2,5 vezes sugerido para não impedir a ampliação [10].
- **Largura de linha:** até 36 rem (576 px), `max-w-leitura`. Medido: cerca de 77 caracteres por linha com um texto nosso. O teto da WCAG é 80, no nível AAA [8]. No celular ficam de 36 a 46.
- **Texto corrido nunca justificado.** Títulos já usam `text-wrap: balance`; parágrafos curtos usam `text-pretty`.
- Rótulos em caixa alta saem: em português o acento encosta na linha de cima, e a leitura é pior. Usar `text-corpo` em caixa normal.

## 3. Pontos de quebra

Ficam os nomes do Tailwind, em `rem` [3]. O `2xl` é removido: nada muda nele. As classes sem prefixo são o celular.

| Prefixo | Largura | Quem está aqui | O que muda |
| --- | --- | --- | --- |
| (nenhum) | < 640 px | Celular. Tem de funcionar a partir de 320 px | Uma coluna. Barra no topo e gaveta. Botão principal na largura toda |
| `sm` | ≥ 640 px | Celular deitado, tablet pequeno | Margem 24. Botões de formulário e diálogo na largura do texto |
| `md` | ≥ 768 px | Tablet em pé | Cartões e campos em duas colunas. Botões do cabeçalho à direita do título. O menu continua na gaveta |
| `lg` | ≥ 1024 px | Tablet deitado, notebook | Menu lateral fixo. Margem 32. Painel de acesso em duas partes |
| `xl` | ≥ 1280 px | Computador | Coluna de apoio ao lado do conteúdo |

**Tela ou contêiner?** Ponto de quebra de tela decide só a moldura: menu, margens, colunas da página. Tudo que mora dentro do conteúdo usa container query (`@container` no pai, `@3xl:` no filho). Motivo: com o menu aberto, uma tela de 1024 px sobra só 696 px para o conteúdo.

O menu lateral passa de 768 para 1024 px. Em 768 px, 264 de menu e 80 de margem deixam 424 px para o conteúdo, pouco mais que um celular. O Android sugere um trilho de ícones em telas médias [5]. **Decisão nossa** é não usar: o menu terá até 11 seções, com nomes como "Não-conformidades" e "Regularização", que ícone sozinho não explica.

Zoom: um notebook de 1366 px com zoom de 200% se comporta como 683 px e recebe a gaveta. É o esperado.

## 4. Largura da página

**Na área logada a página ocupa a largura toda, alinhada à esquerda, ao lado do menu** (decisão do dono, 23/12/2026). A página é `w-full`, sem `mx-auto` e sem `max-w-*`; o recuo `px-pagina` fica no `<main>`. O que tem limite é o conteúdo:

| Classe | Largura | Onde |
| --- | --- | --- |
| `max-w-acesso` | 25 rem (400) | Entrar, criar conta, trocar senha, estados de erro. Únicas telas centralizadas |
| `max-w-formulario` | 35 rem (560) | Cada campo ou coluna de campos, não a página |
| `max-w-leitura` | 36 rem (576) | Parágrafo, ajuda, descrição de página |

Os tokens `--container-lista` e `--container-painel` saem.

**A sobra vira coluna, nunca linha esticada:**
- **Cartões:** `grid gap-grade grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]`. O `min(100%, …)` evita rolagem lateral em tela estreita.
- **Tabela:** largura toda, com as colunas de dado em proporção (`3fr 2fr 2fr`) e só a de ações com largura fixa. Item com um dado só vira cartão.
- **Formulário:** `md:grid-cols-[repeat(2,minmax(0,var(--container-formulario)))]`, alinhado à esquerda. Em tela muito larga sobra espaço à direita, e está certo: campo de 1500 px é pior.
- **Blocos de alturas diferentes:** colunas de CSS, `columns-[21rem] gap-grade`, com `break-inside-avoid` em cada bloco.

## 5. Grade por tipo de tela

| Tela | Celular | Tablet (`md`) | Computador (`lg` e acima) |
| --- | --- | --- | --- |
| Acesso | Uma coluna, margem 16, formulário no alto depois de 40 px | Centralizado, 400 px | Duas partes: formulário e apresentação |
| Formulário | Uma coluna, vão 20 | Dois campos por linha | Dois campos por linha, cada um com até 560 px |
| Leitura | Uma coluna | 576 px | 576 px; índice ao lado só em `xl` |
| Lista | Itens empilhados em um painel só | Igual; vira tabela se o contêiner tiver 48 rem (56 rem se houver coluna de ações) | Tabela na largura toda |
| Cartões | Uma coluna | Duas, conforme couber | Quantas couberem, com 22 rem no mínimo |
| Painel | Indicadores em 2 colunas, blocos em 1 | Indicadores em 2, blocos em 2 | Indicadores em 4 se o contêiner tiver 48 rem; blocos em 12 colunas, 8 + 4 |
| Detalhe | Uma coluna; resumo primeiro | Uma coluna | `xl`: `minmax(0,1fr)` + 20 rem |
| Ronda | Uma coluna; resposta no pé da tela | Uma coluna de até 35 rem | Igual ao tablet |

Classes exatas:

```html
<!-- Indicadores. O 1 coluna do começo é para letra grande em tela estreita. -->
<div class="@container">
  <div class="grid gap-grade @2xs:grid-cols-2 @3xl:grid-cols-4">…</div>
</div>

<!-- Detalhe com coluna de apoio -->
<div class="grid gap-grade xl:grid-cols-[minmax(0,1fr)_20rem]">…</div>
```

**Indicador:** rótulo em cima, número embaixo com `mt-auto`, para os números alinharem mesmo quando um rótulo ocupa duas linhas.

**Lista ou tabela.** Abaixo de 48 rem de contêiner cada linha vira um cartão: nome (`text-subtitulo`), situação, no máximo dois dados (`text-corpo`) e as ações do item. Se houver página de detalhe e nenhuma ação, a linha inteira é o alvo do toque. Acima, tabela: linha com mínimo de 48 px, célula `px-4 py-3`, texto à esquerda, número à direita. Se ainda não couber, só a tabela rola (`overflow-x-auto` no contêiner dela), nunca a página. A WCAG aceita essa rolagem para a tabela, mas não para a busca, os filtros e a paginação em volta [6].

### A moldura da área logada

**Celular e tablet, menos de 1024 px, para quem tem gestão:** a pilha atual (236 px, ou cerca de 300 em página curta, porque a grade estica as linhas) vira uma barra de 56 px.

```
┌──────────────────────────────┐
│ ☰   Metalúrgica Souza    MA  │  56 px no mínimo, fixa ao rolar
├──────────────────────────────┤
│ conteúdo                     │
```

- **☰** abre a gaveta à esquerda: largura `min(20rem, 100vw - 3.5rem)`, com o mesmo menu do computador. Rótulo para leitor de tela: "Abrir menu"; para fechar: "Fechar menu".
- **Empresa** em até três linhas (`line-clamp-3`). Com duas, nomes de 47 letras cortavam na revisão do Vistoria. **Custo:** quando o nome ocupa a terceira linha, a barra vai de 57 para 81 px, já com 1 px de borda (3 linhas de 24, mais 8 de recuo). Com até duas linhas ela continua com 57. Contas feitas para a letra de 16 px; falta medir. Nome que passa de três linhas aparece inteiro na gaveta e no menu da conta.
- **MA** (iniciais) abre o menu da conta. Rótulo: "Sua conta".
- A gaveta é o `Dialog` do Radix: prende o foco, fecha com Esc, com toque fora e ao escolher uma página, e devolve o foco ao ☰.
- Entrada em 220 ms com a curva `SUAVE`; saída em 160 ms; o fundo escurece junto. Com "reduzir movimento", só esmaece.

**Celular para quem só faz ronda, quando a ronda existir:** barra inferior de 64 px mais a área segura, com ícone e nome sempre visíveis: Início, Rondas, Mural, Perfil. Enquanto não houver Mural, são três. **Decisão do coordenador em 22/12/2026:** até a ronda existir, todos usam a gaveta; não construir a barra agora. O token `--spacing-abas` fica reservado para ela. O Android recomenda de três a cinco destinos [5]. O topo mostra a empresa, sem ☰. O conteúdo ganha recuo embaixo da altura da barra, senão o último item fica escondido.

**Barra inferior e gaveta não aparecem juntas.** Quem tem gestão e também faz ronda usa a gaveta, com "Rondas" nela.

**Computador, 1024 px ou mais:** coluna de 264 px, `sticky top-0 h-dvh`, com três partes. Empresa no alto e conta no pé não rolam; o menu do meio rola se faltar altura. Hoje a coluna cresce com a página: medido com seis cargos em 1280 px, o "Sair" fica a 1710 px do topo.

**Componentes em `src/ui`:** `gaveta.tsx` (Radix Dialog), `menu.tsx` (Radix DropdownMenu, usado na conta), `botao-icone.tsx`. **Em `src/app/(app)`:** `barra-do-topo.tsx` e `menu-da-conta.tsx`. **Adiado até a ronda existir:** `barra-inferior.tsx`, que por isso não está no código.

**Menu da conta**, igual no celular e no computador: nome completo, cargos, nome completo da empresa (tudo com quebra, sem reticências), "Alternar tema" e "Sair". É ele que dá acesso ao que foi encurtado na barra.

| Estado | O que aparece |
| --- | --- |
| Carregando | Barra ou coluna já no tamanho final, com esqueleto só no texto. Nada muda de lugar quando os dados chegam |
| Sem cargo | "Sem cargo" no menu da conta |
| Erro ao carregar o menu | A tela de erro que já existe em `src/app/error.tsx` |

## 6. Texto que nunca corta

**Regra geral: quebrar linha é o normal; reticências são exceção.** A WCAG exige que o texto chegue a 200% sem ser cortado. Encurtar só é aceito quando há sinal de que existe mais e um jeito de ver tudo [7].

| Texto | O que fazer |
| --- | --- |
| Título, rótulo, ajuda, erro, aviso, valor de detalhe | Sempre quebra. Nunca `truncate` |
| Nome de empresa, pessoa, unidade, cargo | Quebra com `wrap-anywhere`. Na barra do topo e no menu lateral, nome de empresa e de pessoa com `line-clamp-3`; a lista de cargos no pé do menu, com `line-clamp-2` |
| Nome em linha de lista | `line-clamp-2`; o toque abre o detalhe com o nome inteiro |
| Item de menu | Quebra, com altura mínima em vez de fixa |
| E-mail, código de erro, endereço de site | `wrap-anywhere` |
| CPF, CNPJ, data, hora, número com unidade | `whitespace-nowrap tabular-nums`. Nunca encurta |
| Botão | Não quebra. Ver abaixo |
| Observação em tabela | `line-clamp-2`, inteira no detalhe |

**Como dar acesso ao texto inteiro.** Vale uma destas: a página de detalhe, o menu da conta ou o botão "Ver mais". `title` sozinho não vale: não funciona no toque nem no teclado. Dica (tooltip) só como extra no computador.

**`min-width: 0`.**
- Todo filho de `flex` com texto leva `min-w-0`; o ícone ao lado leva `shrink-0`. Sem isso o filho não encolhe abaixo do conteúdo [11].
- Toda grade declara a coluna: `grid-cols-1`, `minmax(0,1fr)`. Uma `grid` sem coluna no celular cresce com o texto que não quebra. Foi isso que causou o corte atual.
- Use `wrap-anywhere` dentro de `flex` e `grid`, não `break-words`: só o primeiro deixa a largura mínima encolher [12].

**Altura de linha com reticências.** `truncate` e `line-clamp` escondem o que passa da caixa, também embaixo. Medido na Geist: de "Ã" a "g" a letra ocupa cerca de 1,2 vez o tamanho, e `leading-tight` dá 1,25. Sobra menos de 1 px em 14 px, e o arredondamento pode raspar o "g" e o "ç". Com reticências, use no mínimo 1,4. `leading-none` é proibido.

**Altura fixa.** Nada que tem texto usa `h-*`; use `min-h-*` com recuo vertical. As exceções são ícone, avatar e esqueleto.

**Botões.**
- `whitespace-nowrap`, rótulo de até 24 caracteres, verbo primeiro: "Cadastrar equipamento".
- No celular o botão principal ocupa a largura toda. Em grupo, `flex flex-wrap gap-3`: quem desce é o botão, não a palavra.
- Válvula para letra gigante: `max-w-full max-[20rem]:whitespace-normal`. Com a letra em 200%, uma tela de 390 px conta como 12 rem, e aí o rótulo pode quebrar em vez de sair da tela.
- Ao carregar, o texto fica e o ícone gira ao lado.

**Números.** `tabular-nums` em coluna, contador, data e CPF, para não dançarem [14]. Na Geist, "1" tem 6 px e "0" tem 9,6 px em 14 px sem isso.

**Zoom e letra grande.** Toda tela passa em quatro provas antes de entregar:
1. 320 px de largura, sem rolagem lateral (equivale a 1280 px com zoom de 400% [6]).
2. Zoom do navegador em 200%, em 1280 px.
3. Letra padrão do navegador em 32 px (Chrome: Configurações, Aparência, Tamanho da fonte), em 390 px.
4. Empresa e pessoa com 120 caracteres, o limite do cadastro, e uma palavra única de 40 letras.

## 7. Toque e áreas seguras

| Alvo | Tamanho |
| --- | --- |
| Qualquer alvo no toque | Mínimo 44 × 44 px (`size-toque`, `min-h-toque`) |
| Botão médio, item de menu | `min-h-controle`: 44 px em qualquer tela |
| Campo e botão grande | 48 px (`min-h-12`) em qualquer tela |
| Respostas do checklist da ronda | 56 px (`min-h-14`), largura toda, vão de 12 px |
| Entre alvos vizinhos | 8 px. Itens de menu e da barra inferior podem encostar, porque já têm 44 px ou mais |

A WCAG AA pede 24 px [9] e a AAA pede 44 [9]; a Apple usa 44 pt e o Android 48 dp com 8 dp de vão [4]. **Decisão nossa** é 44 como piso e 48 a 56 nas ações principais, porque a ronda é feita em pé e às vezes de luva. O ícone continua com 18 a 20 px; quem cresce é a área em volta. Link no meio de frase é exceção; link sozinho na linha não é.

**Áreas seguras.** Ligar `viewportFit: "cover"` em `src/app/layout.tsx`, junto do uso dos recuos abaixo e nunca antes deles:
- Barra do topo: `pt-[env(safe-area-inset-top)]`.
- Barra inferior e pé da ronda: `pb-[env(safe-area-inset-bottom)]`.
- Laterais: já embutidas em `px-pagina`.

Altura de tela com `min-h-dvh`, que acompanha a barra do navegador. Não mexer em `interactiveWidget`: no padrão, o teclado cobre a barra inferior em vez de empurrá-la para cima do campo.

## 8. Tokens em `globals.css`

Tailwind 4.3.3. Uma variável de `@theme` não pode ficar dentro de `@media` [3]; por isso o valor que muda fica em `:root` e o `@theme inline` aponta para ele. Bloco compilado e medido na bancada, exceto as áreas seguras laterais, que precisam de um aparelho com recorte.

```css
/* Medidas que mudam com a tela. Os componentes usam só o nome. */
:root {
  --margem-pagina: 1rem;
  --margem-topo: 1.5rem;
  --vao-secao: 2rem;
  --recuo-cartao: 1rem;
  --vao-grade: 1rem;
  --altura-controle: 2.75rem;
}
@media (width >= 40rem) {
  :root {
    --margem-pagina: 1.5rem;
    --margem-topo: 2rem;
    --recuo-cartao: 1.5rem;
  }
}
@media (width >= 64rem) {
  :root {
    --margem-pagina: 2rem;
    --margem-topo: 2.5rem;
    --vao-secao: 2.5rem;
    --vao-grade: 1.5rem;
  }
}
@theme {
  --breakpoint-2xl: initial;
  --text-xs: initial;
  --text-sm: initial;

  --spacing-toque: 2.75rem;
  --spacing-barra: 3.5rem;
  --spacing-abas: 4rem;
  --spacing-lateral: 16.5rem;

  --container-acesso: 25rem;
  --container-formulario: 35rem;
  --container-leitura: 36rem;

  --text-legenda: 0.875rem;
  --text-legenda--line-height: 1.4286;
  --text-legenda--font-weight: 500;
  --text-corpo: 1rem;
  --text-corpo--line-height: 1.5;
  --text-subtitulo: 1.125rem;
  --text-subtitulo--line-height: 1.4444;
  --text-subtitulo--font-weight: 600;
  /* De 360 a 1280 px de largura. */
  --text-secao: clamp(1.25rem, 1.201rem + 0.217vw, 1.375rem);
  --text-secao--line-height: 1.4;
  --text-secao--font-weight: 600;
  --text-titulo: clamp(1.75rem, 1.652rem + 0.435vw, 2rem);
  --text-titulo--line-height: 1.3;
  --text-titulo--font-weight: 600;
  --text-titulo--letter-spacing: -0.02em;
  --text-numero: clamp(2rem, 1.804rem + 0.87vw, 2.5rem);
  --text-numero--line-height: 1.25;
  --text-numero--font-weight: 600;
  --text-numero--letter-spacing: -0.02em;
}

/* Juntar ao @theme inline que já existe. */
@theme inline {
  --spacing-pagina: max(
    var(--margem-pagina),
    env(safe-area-inset-left, 0px),
    env(safe-area-inset-right, 0px)
  );
  --spacing-topo: var(--margem-topo);
  --spacing-secao: var(--vao-secao);
  --spacing-cartao: var(--recuo-cartao);
  --spacing-grade: var(--vao-grade);
  --spacing-controle: var(--altura-controle);
}
```

Cuidados:
- Não criar `--text-texto`: a classe `text-texto` já é cor. Os nomes acima não batem com nenhuma cor atual.
- `cn()` só junta classes. Se o componente tem `size-8` e a tela passa `size-7`, vence a ordem do CSS, não a última escrita. Medidas precisam vir de uma propriedade do componente (`tamanho`), não de `className`.
- `text-sm` e `text-xs` deixam de existir com `initial`. Trocar os usos por `text-corpo` antes, senão o texto herda o tamanho do pai.

### Acrescentado na construção

Criado pelo Esguicho fora da primeira versão deste documento; lido no código e adotado como padrão.

- **`--veu`**, usado como `bg-veu`: o fundo que escurece atrás da gaveta e, no futuro, de qualquer diálogo. Claro: `rgb(17 24 39 / 0.45)`. Escuro: `rgb(0 0 0 / 0.65)`, mais forte porque o fundo já é escuro. Só para isso; não serve de cor de texto nem de painel.
- **`overflow-wrap: anywhere` em `h1`, `h2` e `h3`**, na camada base: nenhuma tela precisa lembrar de `wrap-anywhere` no título. Cuidado: ele deixa a largura mínima do título cair a uma letra. Ao lado de um botão ou contador, o pai leva `flex-wrap`, para o vizinho descer antes de o título ser espremido.
- **Regras para letra gigante, `max-[20rem]:`.** Valem quando a tela tem menos de 20 vezes a letra padrão: 390 px com letra em 200% conta 12 rem. Um celular de 320 px com letra normal conta 20 e não entra; um de 360 px com letra em 125% conta 18 e entra.

| Onde | O que muda abaixo de 20 rem |
| --- | --- |
| Barra do topo | Deixa de ficar fixa (`static`), para não tomar a tela; o nome da empresa desce para uma linha própria, inteiro, sem limite de linhas |
| Gaveta | O símbolo some e o nome ganha a largura |
| Passos do painel | O número sobe para cima do texto |
| Botão | O rótulo pode quebrar |

Fora desses casos, prefira container query. O limite é sempre 20 rem; não criar um segundo.

### Moldura

Já com os tokens. É o desenho de partida; a versão completa, com áreas seguras e letra gigante, está em `src/app/(app)/layout.tsx`.

```html
<div class="min-h-dvh lg:grid lg:grid-cols-[var(--spacing-lateral)_minmax(0,1fr)]">
  <header class="sticky top-0 z-20 flex min-h-barra items-center gap-3 border-b border-linha bg-fundo-recuo px-pagina lg:hidden">…</header>
  <aside class="sticky top-0 hidden h-dvh flex-col border-r border-linha bg-fundo-recuo lg:flex">
    <div class="shrink-0 p-3">…</div>
    <nav class="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto p-3">…</nav>
    <div class="shrink-0 border-t border-linha p-3">…</div>
  </aside>
  <main class="min-w-0 px-pagina py-topo">…</main>
</div>
```

Medido nesta moldura em 256, 320, 390, 768, 1024 e 1440 px, com empresa de 84 caracteres e palavra única longa: sem rolagem lateral. Também com a letra em 200% em 320, 390 e 1280 px.

## 9. O que as telas atuais violam

Linhas conferidas em 22/12/2026 na pasta de trabalho, que tem mudanças ainda sem commit. Se a linha andou, procure pela classe.

### Corta texto ou quebra a tela: corrigir primeiro

| # | Onde | Problema | Correção |
| --- | --- | --- | --- |
| 1 | `src/app/(app)/layout.tsx:100` e `:101` | `grid` sem coluna no celular e `aside` sem `min-w-0`: os nomes com `truncate` alargam a página. Medido em 320 e 390 px: 509 px com nome de pessoa de 47 letras, 662 px com empresa de 84 | Moldura da seção 8. **Remendo imediato:** `min-w-0` no `aside`; medido, a rolagem some |
| 2 | `src/app/(app)/layout.tsx:101` | No celular o menu empilha e ocupa cerca de 236 px antes do conteúdo | Barra de 56 px com gaveta |
| 3 | `src/app/(app)/layout.tsx:101` e `:52` | No computador a coluna cresce com a página e leva o "Sair" para o fim dela | `sticky top-0 h-dvh`, com rolagem só no menu |
| 4 | `src/app/(app)/empresa/cargos/page.tsx:66` | Nome de cargo sem quebra em `flex`: palavra longa sai do cartão. Medido em 768 px: página com 942 | Nome em `<span class="min-w-0 wrap-anywhere">`; `shrink-0` no cadeado (linha 70) |
| 5 | `src/app/(app)/painel/page.tsx:49` | Primeiro nome longo não quebra e alarga a página. Medido em 768 px: 789 | `text-titulo wrap-anywhere` |
| 6 | `src/app/(app)/layout.tsx:41`, `:60` e `:63` | Empresa, pessoa e cargos com reticências, sem outro lugar para ler inteiro | `line-clamp-3` nos nomes, `line-clamp-2` nos cargos, e menu da conta |
| 7 | `src/app/(app)/layout.tsx:41` e `:60` | `truncate` com `leading-tight`: caixa de 17,5 px, no limite do "g" e do "ç" | `text-apoio`, sem `leading-tight` |
| 8 | `src/app/(app)/navegacao.tsx:30` e `:37` | Altura fixa de 36 px e rótulo com reticências: "Cargos e permissões" some com letra grande | `min-h-controle py-2`; trocar `truncate` por `min-w-0 wrap-anywhere` |
| 9 | `src/ui/classes-botao.ts:14`, `:15` e `:30` | Altura fixa e sem `whitespace-nowrap`: o rótulo quebra e transborda | `min-h-controle` e `min-h-12`, `py-2`, `whitespace-nowrap max-w-full max-[20rem]:whitespace-normal` |
| 10 | `src/ui/campo.tsx:35` | Letra de 15 px: o iPhone aproxima a página ao tocar. Altura fixa de 44 | `min-h-12 px-4 text-corpo` |
| 11 | `src/app/(app)/painel/page.tsx:48` | Nome da empresa sem quebra para palavra longa | `wrap-anywhere` |
| 12 | `src/ui/marca.tsx:28` e `src/app/(acesso)/layout.tsx:30` | Marca com `nowrap` em cabeçalho sem folga: a página estoura abaixo de 262 px, situação de letra grande. Em 320 px cabe | `gap-3` no cabeçalho, `min-w-0` na marca, tirar o `nowrap` |

### Alvos de toque

| # | Onde | Problema | Correção |
| --- | --- | --- | --- |
| 13 | `src/ui/alternar-tema.tsx:27` | 36 px | `size-toque lg:size-controle` |
| 14 | `src/app/(app)/layout.tsx:73` | "Sair" com 36 px, encostado no botão de tema: toque errado encerra a sessão | Mover para o menu da conta, como item de 44 px |
| 15 | `src/app/(app)/navegacao.tsx:20` e `:30` | Itens de 36 px com 2 px entre eles | `min-h-controle`, `gap-1` |
| 16 | `src/ui/classes-botao.ts:14` | Botão médio com 40 px no celular | `min-h-controle` |

### Espaço, letra e largura fora do padrão

| # | Onde | Problema | Correção |
| --- | --- | --- | --- |
| 17 | `src/app/(app)/layout.tsx:100`, `:107` e `:108` | Menu fixo já em 768 px; margens 20 e 40; `max-w-5xl` para tudo | `lg`, `px-pagina py-topo`, contêiner por página |
| 18 | `src/app/(acesso)/layout.tsx:29`, `:35`, `:39` e `:44` | Margens 24 e 40, `max-w-[400px]`, `px-14`, `gap-7` | `px-pagina py-6`, `max-w-acesso`, `px-10`, `gap-6` |
| 19 | `src/app/(acesso)/layout.tsx:41` | `text-[28px]` com `leading-tight` | `text-titulo` |
| 20 | `src/app/(app)/empresa/cargos/page.tsx:49` e `src/app/(app)/painel/page.tsx:49` | `text-[28px]` também no celular | `text-titulo` |
| 21 | `src/app/(acesso)/cabecalho.tsx:10` e `src/ui/tela-de-estado.tsx:24` | `h1` com `text-2xl`, tamanho diferente do resto do app | `text-titulo` |
| 22 | `src/app/(acesso)/cabecalho.tsx:11`, `src/app/(app)/empresa/cargos/page.tsx:52`, `src/ui/tela-de-estado.tsx:25`, `src/ui/marca.tsx:28` e `src/ui/classes-botao.ts:15` | `text-[15px]` | `text-corpo`; na marca, `text-subtitulo` |
| 23 | `src/app/(app)/empresa/cargos/page.tsx:52` | Descrição com `max-w-2xl` (672 px): passa de 80 caracteres por linha | `max-w-leitura` |
| 24 | `src/app/(app)/empresa/cargos/page.tsx:29` | Rótulo em caixa alta | `text-legenda`, caixa normal |
| 25 | `src/app/(app)/empresa/cargos/page.tsx:26` | Colunas pela tela, não pelo cartão | `@container` no cartão e `@lg:grid-cols-2` |
| 26 | `src/app/(app)/empresa/cargos/page.tsx:62` e `src/app/(app)/painel/page.tsx:68` | Recuos `p-5 sm:p-6` e `px-5 py-4` | `p-cartao` |
| 27 | `src/app/(app)/painel/page.tsx:55` | Título e "1 de 5" em `flex` sem vão nem quebra | `flex-wrap gap-x-4 gap-y-1`; `whitespace-nowrap` no contador (linha 59) |
| 28 | `src/ui/aviso.tsx:19`, `src/ui/campo.tsx:25`, `src/ui/tela-de-estado.tsx:28`, `src/app/(app)/layout.tsx:38` e `:52`, `src/app/(app)/navegacao.tsx:30`, `src/app/(app)/empresa/cargos/page.tsx:32` | Passos fora da escala (`2.5`, `3.5`, `1.5`, `7`) | `2`, `3`, `4`, `2` e `6`, conforme a seção 1 |
| 29 | `src/ui/marca.tsx:8` e `:27`, e `src/app/(app)/layout.tsx:39` e `:87` | `size-8` do componente vence o `size-7` pedido: medido, o símbolo sai com 32 px, não 28 | Propriedade `tamanho` no `Simbolo` |
| 30 | `src/ui/aviso.tsx:21` e `src/ui/erro-inesperado.tsx:31` | Texto sem quebra para palavra longa; o código de erro pode sair da tela | `min-w-0 wrap-anywhere` |
| 31 | `src/app/error.tsx:9` e `src/app/not-found.tsx:11` | `px-5` | `px-pagina` |
| 32 | `src/app/layout.tsx:17` | Sem `viewportFit: "cover"` | Ligar junto com a barra nova e os recuos de área segura |

Ordem sugerida: o remendo do item 1 hoje; depois tokens, itens 8 a 10 (`src/ui`), moldura nova e, por fim, o resto.

## O que não foi conferido

- As telas com o app rodando: o servidor de desenvolvimento estava parado e as medidas vêm da bancada.
- iPhone e Android de verdade, incluindo recorte da tela, teclado e aproximação do campo.
- Tema escuro na bancada. As medidas não dependem de cor.
- A letra em 200% foi simulada no elemento raiz, o que não aciona os pontos de quebra. A prova 3 da seção 6 precisa ser feita no app.
- A gaveta e o menu da conta foram construídos depois. Aqui o código deles foi lido, não medido; o corte com duas linhas e as alturas de 57 e 69 px vêm da revisão do Vistoria.

## Fontes

Abertas e lidas em 22/12/2026, salvo as marcadas com *, conhecidas só pelo resultado da busca.

1. [Atlassian: Spacing](https://atlassian.design/foundations/spacing). Base 8, de 0 a 80 px; pequeno até 8, médio de 12 a 24, grande de 32 a 80.
2. [Carbon: Spacing](https://carbondesignsystem.com/elements/spacing/overview/) e [2x Grid](https://carbondesignsystem.com/elements/2x-grid/overview/). Passos de 2 a 160 px; grade de 4, 8 e 16 colunas; margens de 0 a 24.
3. [Tailwind: Theme variables](https://tailwindcss.com/docs/theme) e [Responsive design](https://tailwindcss.com/docs/responsive-design). Nomes de token, pontos de quebra em `rem`, container queries.
4. [Android: Touch target size](https://support.google.com/accessibility/android/answer/7101858) e Apple HIG: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)*. 48 dp com 8 dp de vão; 44 pt.
5. [Android: Window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/window-size-classes), [guia adaptativo](https://developer.android.com/codelabs/adaptive-material-guidance) e [padrões de navegação](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns)*. Cortes em 600, 840 e 1200 dp; trilho em telas médias; barra com três a cinco destinos.
6. [WCAG 2.2: Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). 320 px sem rolagem lateral; exceção para tabelas.
7. [WCAG 2.2: Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html) e [Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html). 200% sem corte; quando reticências são aceitas.
8. [WCAG 2.2: Visual Presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html). Até 80 caracteres, sem justificar, entrelinha de 1,5.
9. WCAG 2.2: [Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)* e [Enhanced](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html). 24 px no AA, 44 no AAA.
10. [web.dev: Responsive and fluid typography](https://web.dev/articles/baseline-in-action-fluid-type). `clamp()` com unidade relativa à letra; regra das 2,5 vezes, que vem de um autor só e deve ser confirmada com zoom.
11. [MDN: min-width](https://developer.mozilla.org/en-US/docs/Web/CSS/min-width). Em filho de `flex` e `grid`, o automático usa a largura do conteúdo.
12. [MDN: overflow-wrap](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-wrap) e [text-overflow](https://developer.mozilla.org/en-US/docs/Web/CSS/text-overflow). `anywhere` conta na largura mínima, `break-word` não.
13. [Rick Strahl: zoom de campos no iOS](https://weblog.west-wind.com/posts/2023/Apr/17/Preventing-iOS-Textbox-Auto-Zooming-and-ViewPort-Sizing)*. Aproximação abaixo de 16 px.
14. [MDN: font-variant-numeric](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric), [env()](https://developer.mozilla.org/en-US/docs/Web/CSS/env) e [unidades de tela](https://developer.mozilla.org/en-US/docs/Web/CSS/length). Números tabulares, áreas seguras, `dvh`.

A escala da Geist na [página da Vercel](https://vercel.com/geist/typography) lista só os nomes, sem altura de linha nem peso. Os valores da seção 2 são nossos.
