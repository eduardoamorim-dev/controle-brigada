# Sistema da interface

Para quem vai construir a próxima tela. Descreve o que existe na main `5f9b434` (28/12/2026): a regra, a receita e o nome da peça. Se este documento e outro de `docs/design` divergirem no desenho, vale este. Se ele e o código divergirem, avise a coordenação.

O que está marcado **A DECIDIR** (seção 14) é incoerência de hoje. Não invente regra ali: siga a peça como está ou pergunte.

1. [Antes de começar](#1-antes-de-começar)
2. [As três réguas de revisão](#2-as-três-réguas-de-revisão)
3. [Qual receita usar](#3-qual-receita-usar)
4. [Moldura](#4-moldura)
5. [Listas](#5-listas)
6. [Texto longo](#6-texto-longo)
7. [Formulários](#7-formulários)
8. [Janelas](#8-janelas)
9. [Ações, saída e recados](#9-ações-saída-e-recados)
10. [Medidas, cor e movimento](#10-medidas-cor-e-movimento)
11. [Peças de src/ui](#11-peças-de-srcui)
12. [De onde copiar](#12-de-onde-copiar)
13. [Como conferir](#13-como-conferir)
14. [A DECIDIR](#14-a-decidir)

## 1. Antes de começar

- **Use a peça de `src/ui`.** Por baixo dela está o Radix Themes. Direto do Themes, na tela, só o que arruma o espaço e a moldura: `Grid`, `Flex`, `Card`, `Heading`, `Text`, `Callout`.
- **Ajuste do Themes só em `src/app/radix.css`.** Nenhuma tela conserta uma peça do Themes com classe própria. Se a peça está errada, está errada em todo lugar.
- **A ordem das camadas está em `src/app/camadas.css`** e `radix.css` entra antes de `globals.css` no `layout.tsx`. Não mude a ordem: é ela que faz a classe do Tailwind ganhar do Themes.
- **Cor do Themes:** só `gray`, `slate`, `red`, `amber`, `green` e `blue` estão carregadas. Outra cor sai sem estilo.
- **Uma ação principal por tela.** O resto é secundário, discreto ou vai no "⋯".
- **Letra de 16 para cima.** O rótulo de campo também é 16. 14 só em cabeçalho de coluna, etiqueta, aba, contador e dica. A compacta (seção 10) é escolha da pessoa e é a única exceção.
- **Nada vem marcado de antemão** em lista de pessoas ou de equipamentos.
- **Nada preso no pé da página.** As exceções são duas, ambas no celular: a barra de navegação e os botões da inspeção.
- **Tela inteira, sem teto de largura.** Só texto corrido tem limite (`max-w-leitura`, 36rem).

## 2. As três réguas de revisão

Qualquer uma barra a entrega, em toda tela.

1. **Vizinhos tortos.** Controles na mesma linha têm o mesmo topo e a mesma altura. Se um tem rótulo em cima, todos têm.
2. **Texto maior que a caixa.** Com dado comprido, nada sai da caixa nem fica por cima do vizinho. Teste com nome sem espaço.
3. **Sobra à direita.** Em 1366 e em 1920, nada acaba antes da borda direita sem motivo, e nenhum controle fica sozinho numa linha. A fileira de abas é exceção aceita: fica à esquerda, e a linha embaixo dela vai até a borda.

O contrário também reprova: campo curto (número, data, código) esticado na linha inteira.

## 3. Qual receita usar

| O que a pessoa vai fazer | Receita |
| --- | --- |
| Criar ou editar algo com vários campos | Página com blocos lado a lado (seção 7) |
| Preencher poucos campos sem sair de onde está | `Dialogo` com `rodape` (seção 8) |
| Confirmar algo que não se desfaz | `Dialogo alerta` com `BotoesDoDialogo` (seção 8) |
| Procurar e abrir um item | Lista com `BarraDeFiltros` e tabela (seção 5) |
| Escolher pessoas | `EscolherPessoas`, sempre em bloco, também na janela |
| Escolher um valor de uma lista | `Selecao`, também no celular |
| Trocar de assunto dentro da mesma tela | `Abas` |
| Ver um item da lista sem perder o lugar | `Dialogo largura="detalhe"`. Não há painel lateral |

## 4. Moldura

A moldura vem pronta de `src/app/(app)/layout.tsx`. A página entrega só o conteúdo, a partir do `CabecalhoDaPagina`.

- Quem rola é a janela do navegador. **Não ponha `overflow` em volta da página:** quebra tudo o que fica preso no alto.
- O que ficar preso no alto encosta embaixo da barra (`--altura-barra` mais 1px) e só vale com 34rem ou mais de altura de janela e 20rem ou mais de largura.

### 4.1 Menu

| Largura | O que há |
| --- | --- |
| 1024 ou mais | Menu lateral de 256, ou 56 recolhido (a pessoa escolhe). A conta fica no pé dele |
| Abaixo de 1024 | O menu inteiro é uma gaveta. A conta fica na barra de cima |
| Abaixo de 768 | Barra de navegação no pé: até três destinos, `Ler QR` no meio para quem lê, e `Mais`, que abre o menu |

- Item novo entra em `itens-do-menu.ts`, num dos grupos que existem: sem título (Início e Mural), `Operação`, `Planejamento`, `Empresa`. Grupo sem item some.
- O item aparece conforme a permissão. Isso é conforto: a página confere de novo.
- O item da tela atual é uma pastilha preenchida, com letra 600.
- Tela que não deve ser deixada sem aviso (senhas geradas) usa `semSaida` no cabeçalho: somem a volta, os alertas, a conta e a barra do pé.

**Barra de cima.** É do sistema: menu ou volta, caminho, tema e sino. **Ação de página nunca vai nela.** O número do sino é o que pede ação da pessoa; sem nada, só o ícone. Ele abre a aba Vencimentos do Início. Não há item "Alertas" no menu.

### 4.2 Cabeçalho da página

Peça: `CabecalhoDaPagina`. Título à esquerda; à direita, nesta ordem: "⋯", secundário, principal.

- As ações são dados: `rotulo`, `icone` e `href` ou `fazer`. A peça desenha o botão.
- `caminho` diz o nível de cima; ele aparece na barra de cima, e no celular vira a seta de voltar.
- O cabeçalho rola com a página. Título de 24, sem subtítulo.
- **No celular** o principal desce para baixo do título, na largura toda, e o secundário entra no "⋯".
- **Exceção: ficha em que o principal muda com a aba** (a do prédio). No celular ele fica embaixo do seletor ou da fileira de abas, na largura toda, como primeira coisa da aba. Acima, ele some ou aparece conforme a aba, e o controle anda debaixo do dedo. "Celular" é o corte do `max-md:` e do `useEstreito()`: menos de `48rem` (768 px na letra 16, 960 na letra 20).
- Carregando: `CabecalhoEsperando`. Tela de erro ou de "não encontrada": `CabecalhoDeEstado`.

### 4.3 Abas

Peças: `Abas`, `ListaDeAbas`, `Aba` (com `conta`) e `PainelDeAba`.

- Em linha, à esquerda, nunca esticadas. Quando não cabem, a fileira rola, esmaece na ponta que continua e traz a aba aberta à vista. Não quebre em duas linhas.
- A aba fica no endereço (`?aba=`), e trocar de aba não leva a página ao topo.
- Se a troca puder ser recusada (há algo por salvar), use `soAoEscolher`: a seta só move o foco, e Enter ou o toque trocam.

## 5. Listas

De cima para baixo: cabeçalho, abas (se houver), barra de filtros, tabela numa moldura, paginação.

### 5.1 Barra da lista

Peça: `BarraDeFiltros`, com `busca` e os filtros como filhos.

- Vai de borda a borda. Cada filtro tem 12rem ou mais, e as linhas saem sempre cheias: a peça faz a conta pela largura dela. Não ponha `max-w`, `w-` nem grade própria nos filtros.
- Até oito filtros.
- Filtro é `Selecao semRotulo`: o rótulo continua para o leitor de tela. Botão entra como filho com `w-full`.
- A busca tem `aria-label` completo e `placeholder` curto: `Buscar nome`.
- Equipamentos não usa a peça: tem código próprio, também de borda a borda. Não copie de lá ([A DECIDIR](#14-a-decidir)).

### 5.2 Filtros

- O filtro muda o endereço na hora, sem botão de aplicar. Voltar no navegador desfaz.
- **No celular,** a busca fica à vista e os filtros vão numa janela, atrás de um botão `Filtros (2)`, com quantos estão ligados. É assim em Pessoas, Atas, Não-conformidades e Equipamentos.
- `Limpar filtros` só aparece com algum filtro ligado.
- Valor guardado que saiu da lista (cargo excluído, prédio arquivado) mostra `Opção indisponível`. A `Selecao` faz isso sozinha, e o valor enviado não muda.

### 5.3 Linha no computador

- Escreva a própria `<table>` com as classes `TABELA`, `TH`, `TD` e `TR`, de `src/ui/bloco.tsx`. Não use o `Table.Root` do Themes.
- A altura da linha é a da densidade: 40, ou 36 na compacta. Não ponha recuo vertical na célula.
- `TABELA` tem colunas fixas: dê a largura de cada uma, e deixe a do texto comprido crescer.
- A célula não quebra linha. Quando o texto precisa quebrar, quem quebra é um elemento dentro dela (`block whitespace-normal wrap-anywhere`).
- Clicar em qualquer ponto da linha abre o item. O nome continua sendo um link, para o teclado e para abrir em outra aba.
- As ações do item vão em `MaisAcoes`, o "⋯", no fim da linha. Clicar nele não abre o item.
- Botão dentro da linha: `tamanho="pequeno"`.

### 5.4 Grupos

Para separar uma lista em partes, use um `Bloco` por parte, com o título e, à direita, a ação dela. O cabeçalho do bloco tem 48.

### 5.5 Celular e largura pequena

- A tabela vira lista. **Quem decide é a largura da própria lista**, com `useLargura`, porque o menu toma um pedaço da tela. `useEstreito` serve só para o que é mesmo do celular (menos de 768).
- `useLargura` devolve `null` antes de medir: até lá vale a tabela, ou a lista no celular.
- O item da lista tem o nome e a etiqueta na primeira linha, o resto embaixo separado por `·`, e o botão por último.

### 5.6 Marcar várias

Com linhas marcadas, a contagem e as ações tomam o lugar dos filtros, no mesmo espaço, e a linha prende no alto. A tabela não anda.

### 5.7 Estados

| Estado | O que mostrar |
| --- | --- |
| Vazia de verdade | `EstadoVazio`: o que falta, uma frase, e o botão que resolve, para quem pode |
| Vazia pelo filtro | `Nenhuma ata com estes filtros.` e `Limpar filtros` |
| Carregando | Formas paradas no tamanho do que vem, com `aria-busy` e "Carregando" para o leitor de tela |
| Atualizando por filtro | A lista fica à vista, com `aria-busy` |
| Erro numa parte | `AvisoDeErro` no lugar dela, com o que fazer. O resto da tela continua |
| Erro na página | `ErroInesperado` |
| Item recém-criado | `ItemNovo`: acende e apaga |

## 6. Texto longo

- **Nunca cortam:** data, número, situação e rótulo de botão.
- **Na ficha, tudo aparece inteiro**, com `wrap-anywhere`.
- **Na lista**, corte com reticências só o que se lê inteiro em outro lugar com um toque. A dica (`title`) ajuda, mas não é o único caminho.
- **Cargo e frase de auditoria quebram a linha em vez de cortar.** Em `EscolherPessoas`, nome e cargo aparecem inteiros.
- Dentro de `Flex` e `Grid`, o que tem texto precisa de `min-w-0`; a coluna que cresce, de `minmax(0,1fr)`.
- **Botão não leva nome de registro.** `Inspecionar`, não `Inspecionar EXT-0123`. O nome completo vai no `aria-label`.

## 7. Formulários

O modelo é `src/app/(app)/treinamentos/formulario.tsx`. De cima para baixo: `AvisoDeErro` do envio, blocos, botões.

**Blocos.** Cada assunto num `Card size="3"` com `Heading as="h2" size="4"`. Eles ficam lado a lado e vão de ponta a ponta:

```tsx
const BLOCOS = "repeat(auto-fit, minmax(min(100%, 28rem), 1fr))";
const CAMPOS = "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))";
```

`Grid columns={BLOCOS} gap="5"` por fora; `Grid columns={CAMPOS} gap="4" align="start"` dentro do bloco. Com três blocos ou mais, limite a dois por linha e faça o que sobra ocupar a linha toda, como em `equipamentos/formulario.tsx`.

**Campos.** Vão em fileiras que fecham na borda do bloco. Se um sobrar sozinho na última, quem fica com a linha é um campo que aguenta ser largo (uma escolha, a observação), nunca um número ou uma data. As classes para isso estão em `equipamentos/formulario.tsx`.

**Cada campo.**

- `Campo` para uma linha, `AreaDeTexto` para várias, `Selecao` para uma lista, `Caixa` para sim ou não, `Escolha` para duas ou três opções que precisam de explicação.
- Rótulo em cima, em 16 (14 na compacta, igual ao corpo). Rótulo que quebra em duas linhas entorta a fileira: passe o excesso para a ajuda. **O erro fica embaixo do campo** e, no `Campo`, toma o lugar da ajuda. O erro diz o que fazer: `Escolha onde vale.`
- Erro que não é de um campo vai no `AvisoDeErro`, no alto do formulário.
- Um campo que depende de outro só aparece quando faz sentido.

**Pessoas.** `EscolherPessoas` num bloco ao lado dos dados. Na janela, com `emJanela`.

**Envio.** `useEnvio` (`src/app/(app)/use-envio.ts`) manda sem limpar o formulário depois de um erro. `Travavel` trava os campos enquanto envia: os blocos vão dentro dele, nunca direto num `<fieldset>` escrito à mão. O botão recebe `carregando`.

**Botões.** No fim, no fluxo da página, à direita: `Cancelar` (secundário) e depois o principal, os dois `tamanho="grande"`. No celular, empilhados na largura toda, com o principal em cima. Peça: `BarraDeAcoes`, escrevendo o Cancelar antes. **Nunca uma barra fixa no pé.**

**Saída.** Todo formulário pergunta ao sair com algo preenchido (seção 9).

### 7.1 O nome de cada tipo

`Item` é só a pergunta do checklist. Equipamento sempre leva o nome dele. As palavras estão em `src/modulos/equipamentos/regras.ts` (`DO_TIPO`) e `src/app/(app)/equipamentos/tipos.ts`: use as de lá.

| Tipo | Um | Vários | No botão |
| --- | --- | --- | --- |
| Extintores | extintor | extintores | `Adicionar extintor` · `Adicionar 5 extintores` |
| Hidrantes e mangueiras | hidrante | hidrantes | `Adicionar hidrante` |
| Iluminação de emergência | luminária | luminárias | `Adicionar luminária` |
| Sinalização | placa | placas | `Adicionar placa` |
| Alarme e detecção | aparelho de alarme | aparelhos de alarme | `Adicionar aparelho` |
| Portas corta-fogo e rotas de fuga | porta ou rota | portas e rotas | `Adicionar porta ou rota`; escolhido o tipo, `Adicionar porta` ou `Adicionar rota` |

- São femininos: luminária, placa, porta, rota.
- `de alarme` só cai no botão e na contagem das telas do próprio tipo. Em ronda, alerta, histórico e auditoria vai inteiro.
- O recado conta, com o nome do botão: `5 rotas adicionadas.`

### 7.2 Cargo com lugar

Uma pessoa pode ter vários cargos. Cada um vale na empresa inteira, em unidades ou em edificações.

**Na janela `Cargos de …`** (`pessoas/mudar-cargo.tsx`)

- Uma `Caixa` por cargo. Marcada, abre embaixo `Onde vale`, com uma caixa por lugar e as edificações recuadas sob a unidade.
- Marcar a unidade cobre as edificações dela, que ficam marcadas e presas: `já incluído`.
- O Master não tem `Onde vale`: vale na empresa inteira. Só o Master dá ou tira o Master.
- `Onde vale` também não aparece quando a empresa tem um lugar só.
- Lugar arquivado não é oferecido; o que a pessoa já tem nele aparece com `(arquivado)`.
- Permissão que não funciona no lugar escolhido: a janela avisa qual é e deixa salvar.
- O que vem de um lugar maior, ou que quem edita não pode dar, aparece marcado e preso, com o motivo.
- Quem só dá cargos num lugar vê só os lugares dele, e salvar mexe só ali.

**Ao adicionar uma pessoa ou várias**, e no convite: `Cargo` e, escolhido ele, `Onde vale`, com um lugar só. Sem lugar, o servidor entende empresa inteira; por isso, quem não pode dar na empresa inteira precisa escolher.

| Situação | Texto |
| --- | --- |
| Marcou o cargo e não escolheu o lugar | `Escolha onde vale.` |
| Ficaria sem nenhum cargo | `Toda pessoa precisa de pelo menos um cargo. Escolha um.` |
| O lugar foi arquivado enquanto isso | `Este lugar foi arquivado. Escolha outro.` |
| Preso por um lugar maior | `Já vale na empresa inteira. Você não pode mudar.` · `Já vale na unidade toda. Você não pode mudar.` |
| Preso por falta de permissão | `Tem permissões que você não tem.` |

**Como se lê na lista:** empresa inteira, só o cargo (`Brigadista`); um lugar, `Brigadista · Sede`; dois ou mais, `Brigadista · 2 lugares`; vários cargos, com vírgula.

## 8. Janelas

Peça: `Dialogo`. Não monte janela com o Radix direto.

| `largura` | Medida | Uso |
| --- | --- | --- |
| `confirmacao` (sem dizer nada) | 28rem | Pergunta curta |
| `formulario` | 32rem | Poucos campos |
| `detalhe` | 48rem | Ver um item, tabela pequena |

- **Só o miolo rola.** Título e `rodape` ficam sempre à vista.
- **Abaixo de 640 é uma folha que sobe do pé,** com até 80% da altura. A peça cuida disso.
- **Botões de formulário vão sempre em `rodape`,** nunca no miolo, que rola: à direita, Cancelar antes do principal. No celular se empilham com o principal em cima. O `<form>` fica no miolo, com `id`, e o botão de enviar aponta para ele com `form`. Modelo: `predios/_regularizacao/vistorias.tsx`. Ainda há janelas antigas com os botões no miolo: não copie de lá.
- **Botões de confirmação** vão em `BotoesDoDialogo`: largura toda, o principal em cima.
- **`alerta`** é para confirmar: sem X, e o toque fora não fecha. Esc fecha.
- **Janela com campo leva `perguntaAoFechar`,** `"novo"` ou `"edicao"`. Marque o Cancelar com `data-fechar`, senão ele sai sem perguntar. Se comparar campos não basta (escolha em passos, foto, lista marcada), diga em `mudou`.
- **O foco volta a quem abriu.** Aberta por um item de menu, passe `devolverFocoA`.
- Passos de uma mesma tarefa trocam o miolo da janela. Uma segunda janela por cima, só para a pergunta de sair ou para uma confirmação.

## 9. Ações, saída e recados

**Rótulos.** Verbo e objeto: `Adicionar pessoa`, `Salvar cargos`, `Novo treinamento`. Nunca `OK` nem `Confirmar`.

**Botões.** `Botao`; para link com cara de botão, `classesDoBotao` no `<Link>`.

| `variante` | Uso |
| --- | --- |
| `primario` | A ação principal. Uma por tela, e uma por janela |
| `secundario` | As outras ações à vista, e o Cancelar |
| `discreto` | Ação pequena dentro do conteúdo |
| `perigo` | Tira ou exclui. Contorno vermelho, com ícone (lixeira ou arquivar) |

Só ícone: `BotaoIcone`, sempre com `aria-label`.

**Pergunta ao sair.** Uma só no sistema inteiro. Os textos estão em `src/ui/textos-de-saida.ts`; não escreva outros.

| | Título | Texto | Em cima | Embaixo |
| --- | --- | --- | --- | --- |
| `novo` | Sair sem adicionar? | O que você preencheu será perdido. | Sair sem adicionar | Continuar aqui |
| `edicao` | Sair sem salvar? | O que você mudou vai se perder. | Sair sem salvar | Continuar aqui |

- Em página: `usePerguntaAoSair(preenchido, "novo" ou "edicao")`, e ponha `pergunta` na tela.
- Em janela: `perguntaAoFechar` do `Dialogo`.
- Saída que não é link (um botão que navega) passa por `aoSairDaTela(ir)`.
- Sem mudança, sai direto. Depois de salvar, também.
- **Em página, o voltar e o avançar do navegador abrem a mesma pergunta,** e fechar ou recarregar a aba abre o aviso do próprio navegador, com o texto dele. As duas coisas já vêm em `usePerguntaAoSair` e `useSegurarSaida`.
- O voltar só pergunta em navegador com a API de navegação. Nos outros, sai sem perguntar. Um segundo voltar seguido, sem tocar na página, também sai.
- O voltar do navegador com uma **janela** aberta está em obra: ainda não há regra.

**Trava de envio.** Um envio por vez: `carregando` no botão e, fora do `useEnvio`, `useUmPorVez`. Enquanto envia, a janela não fecha: X, Esc, toque fora e Cancelar não fazem nada, e o X e o Cancelar ficam apagados.

- Janela com `perguntaAoFechar` já trava. **Confirmação sem campo que grava ou gera arquivo leva `travaNoEnvio`,** e o Cancelar dela é `BotaoQueFecha`, com `disabled` durante o envio.
- Quem diz à janela que está enviando é o `carregando` do botão. Sem ele, nada trava.
- Ainda sem a trava: `Excluir cargo`, as confirmações do checklist (publicar, retirar, descartar), `Parar de repetir` e `Exportar a auditoria`. Não copie de lá.

**Saída depois de 15 s.** Passados 15 segundos enviando, a janela avisa e deixa sair: X e Cancelar voltam a valer, sem pergunta. Ao sair, a página recarrega e mostra o que foi gravado. A peça faz tudo isso em toda janela que trava.

- O aviso fica **sempre acima dos botões:** `Ainda estamos salvando. Se fechar, confira depois se gravou.`
- Quando conferir depois não faz sentido (senha, relatório), escreva outro em `avisoDeDemora`, com o que se perde e o que fazer: `Ainda estamos preparando o relatório. Se fechar, ele não chega: peça de novo.`

**Senha na tela.** Janela que mostra, ou está gerando, algo que só aparece uma vez leva `seguraAba`: recarregar ou fechar a aba abre o aviso do navegador.

**Recados.** `useRecado` só para o que deu certo: `Participantes salvos.` Some sozinho em 6 segundos, 12 com ação. Erro nunca vai em recado que some: fica na tela, em `AvisoDeErro`.

## 10. Medidas, cor e movimento

**Medidas.** Use o nome, nunca o número: elas mudam juntas.

| Token | Confortável | Compacta | Celular (menos de 768) |
| --- | --- | --- | --- |
| `--medida-controle` (botão, campo, aba) | 40 | 36 | 48 |
| `--medida-pequeno` (botão pequeno) | 32 | 32 | 44 |
| `--medida-fileira` (linha de tabela) | 40 | 36 | 40, em lista |
| `--medida-letra` (`text-leitura`, `text-corpo`, `text-lista`, rótulo de campo) | 16 | 14 | 16 abaixo de 640 |

- Cantos: 8 no controle (`rounded-controle`), 12 no cartão (`rounded-cartao`).
- Margem lateral da página: 16, 24 a partir de 1024 e 32 a partir de 1280 (`px-pagina`).
- Vãos: 20 entre blocos de formulário (`gap="5"`), 16 entre campos (`gap="4"`), 8 entre rótulo, campo e ajuda.
- **Não use `space="7"` nem `gap="7"` do Themes:** esse passo virou a altura do controle.
- **Os cortes do Themes e do Tailwind têm o mesmo nome e medida diferente.** Em `direction={{ sm: … }}`, `sm` é 768 e `md` é 1024. Em `sm:` e `md:` do Tailwind, 640 e 768.

**Cor.** Só pelos tokens de `globals.css`. Os principais:

| Papel | Token |
| --- | --- |
| Texto, texto de apoio, texto discreto | `tinta`, `apoio`, `discreto` |
| Fundo da página, da casca, recuado | `tela`, `casca`, `recuado` |
| Linha e contorno de controle | `borda`, `borda-controle` |
| Vencido ou erro, a vencer ou atenção, em dia, sem dado | `vencido`, `avencer`, `emdia`, `semdado`, cada um com o seu `-fundo` |
| Contorno de foco | `contorno` |

- O botão principal é neutro: escuro no claro, claro no escuro. **O vermelho da marca não é cor de ação.**
- Estado nunca vai só pela cor: `Etiqueta` leva sempre ícone e palavra.
- Os nomes antigos (`texto`, `texto-suave`, `linha`, `painel`, `fundo`, `critico`, `atencao`) são apelidos dos novos. Em código novo, use os da tabela.

**Link.** Tem de parecer link sem o mouse em cima: `link-sublinhado`, com sublinhado fino que escurece no hover. Nunca vermelho. Exceção: o nome do item na tabela, onde a posição e o peso já dizem. Link solto no meio da tela: `LinkIsolado`, que tem área de toque.

**Movimento.** Curto (perto de 200 ms) e só para mostrar de onde algo veio. Janela, folha, menu e dica já se movem sozinhos. Para conteúdo que entra, `EntradaSuave`. Tudo respeita a preferência por menos movimento. Sem som.

**Camadas.** Preso na página até 20; gaveta 30; janela 40; lista de seleção, menu e dica 50.

## 11. Peças de src/ui

| Peça | Para quê |
| --- | --- |
| `CabecalhoDaPagina`, `CabecalhoEsperando`, `CabecalhoDeEstado` | Título e ações da página (4.2) |
| `Abas`, `ListaDeAbas`, `Aba`, `PainelDeAba` | Abas (4.3) |
| `BarraDeFiltros` | Busca e filtros da lista (5.1) |
| `Bloco`, `TABELA`, `TH`, `TD`, `TR` | Moldura de lista e tabela (5.3) |
| `Etiqueta` | Situação: `neutra`, `atencao`, `critica`, `ok` |
| `MaisAcoes`, `Menu`, `ItemDoMenu`, `SeparadorDoMenu` | O "⋯" e os menus |
| `EstadoVazio`, `TelaDeEstado`, `ErroInesperado` | Vazio, tela de estado, erro de página |
| `Campo`, `AreaDeTexto`, `Selecao`, `Caixa`, `Escolha`, `EscolherPessoas` | Campos (seção 7) |
| `Travavel`, `useUmPorVez`, `LimparAoSair` | Trava de envio; esvaziar a tela ao sair |
| `BarraDeAcoes` | Botões no fim do formulário |
| `Botao`, `BotaoEnviar`, `BotaoIcone`, `classesDoBotao` | Botões (seção 9). `BotaoEnviar` só dentro de `<form action>` |
| `Dialogo`, `BotoesDoDialogo`, `BotaoQueFecha` | Janelas (seção 8) e o Cancelar que espera o envio (seção 9) |
| `usePerguntaAoSair`, `useSegurarSaida`, `aoSairDaTela` | Sair com algo por salvar |
| `AvisoDeErro`, `AvisoDeSucesso`, `useRecado` | Avisos que ficam e recado que some |
| `Dica` | Nome de um ícone. Nunca informação que só exista ali |
| `useLargura`, `useEstreito` | Largura da própria lista; celular |
| `useFocoSalvo`, `ItemNovo`, `marcarNovo` | Foco e destaque depois de gravar |
| `Numero`, `FAIXA_DE_NUMEROS`, `BarraDeProgresso` | Números do Início e andamento |
| `EscolherFoto`, `ListaDeFotos`, `ImagemDaFoto`, `Leitor` | Fotos e leitura de QR Code |
| `LinkIsolado`, `EntradaSuave` | Link solto; conteúdo que entra |

QR Code nunca se desenha à mão: use o gerador que existe.

## 12. De onde copiar

| Para fazer | Copie de |
| --- | --- |
| Formulário em página | `treinamentos/formulario.tsx` |
| Formulário com muitos campos curtos | `equipamentos/formulario.tsx` |
| Tabela que vira lista pela própria largura | `predios/_regularizacao/processos.tsx` |
| Barra de filtros | `atas/lista-de-atas.tsx` |
| Escolher pessoas em página e em janela | `atas/formulario.tsx`, `treinamentos/[id]/ficha.tsx` |
| Duas colunas no computador, passo a passo no celular | `rondas/[id]/inspecionar/[equipamento]/` |

Os caminhos partem de `src/app/(app)/`. Inspecionar é a única tela com um desenho para cada tamanho: não use como modelo de formulário.

## 13. Como conferir

1. As três réguas (seção 2), medidas por programa, não a olho.
2. Larguras: 1920, 1366, 1024, 768 e 390.
3. Tema claro, tema escuro, compacta e letra do navegador em 20.
4. Dado comprido: nome de pessoa e de prédio sem espaços, cargo longo, lista com centenas de itens.
5. Estados: vazio, vazio pelo filtro, carregando, erro, envio demorado.
6. Teclado: tudo se alcança, o foco aparece, a janela prende e devolve o foco.
7. Sair com algo por salvar: em página, pelo menu, pelo sino, por Cancelar, pelo voltar do navegador e ao fechar a aba; em janela, por X, Esc, toque fora e Cancelar.

**Ainda não provado em aparelho:** toque num celular de verdade, Firefox, Safari e leitor de tela.

## 14. A DECIDIR

Até alguém decidir, siga o que a peça faz hoje. Ponto resolvido sai da lista, e os outros guardam o número.

**Letra e texto**

3. **Título do bloco.** No formulário (`Heading size="4"`) tem 18; no `Bloco` de lista, 16.
4. **`Bloco` corta o título** com reticências, sem outro lugar para ler inteiro.
5. **"Estes filtros" ou "esses filtros".** As listas usam os dois. Também convivem `Não foi possível` e `Não deu para`.
6. **"Painel" ou "Início".** O menu diz Início; a tela de não encontrada diz `Voltar ao painel`.

**Formulários e botões**

7. **Ajuda do campo.** Embaixo no `Campo`, em cima na `AreaDeTexto`. Com erro, o `Campo` troca a ajuda e a `AreaDeTexto` mostra os dois.
8. **`Escolha` tem teto de 45rem** (`max-w-formulario`). Num bloco mais largo, acaba antes da borda e fere a régua 3. O mesmo teto está em `equipamentos/lugar.tsx`.
9. **Botões do fim escritos de dois jeitos.** `BarraDeAcoes` (vão de 12) em etiquetas, importar, adicionar várias e checklist; um `Flex` repetido (vão de 8) em treinamento, ata, equipamento e cargo.
10. **Botões da confirmação em dois lugares.** Nas da regularização, o `BotoesDoDialogo` vai dentro do `rodape` e fica sempre à vista; nas outras, vai no miolo e rola com o texto.
11. **`BLOCOS` e `CAMPOS` estão copiados** em cada formulário. Viram peça de `src/ui`?

**Listas**

12. **Equipamentos tem barra de filtros própria,** e não a `BarraDeFiltros`.
13. **Três jeitos de filtrar no celular.** Pessoas, Atas, Não-conformidades e Equipamentos abrem uma janela pelo botão; Auditoria e os Vencimentos do Início abrem os filtros na própria página; Rondas e Treinamentos os deixam sempre à vista. O botão diz `Filtros` em Pessoas e Equipamentos e `Filtrar` nas outras. Os filtros de `FiltrosNoEndereco` (Rondas, Treinamentos, Vencimentos) têm rótulo em cima; os das listas da seção 5.2, não.
14. **Voltar nem sempre desfaz o filtro.** `FiltrosNoEndereco` e Auditoria trocam o endereço sem guardar o anterior, e o voltar do navegador sai da tela. Nas datas da Auditoria há um botão `Aplicar`.
15. **O clique na linha** é escrito de novo em cada lista. A peça única foi adiada.
16. **Treinamentos mede a largura com código próprio,** e não com `useLargura`.

**Saída, janelas e envio**

20. **Esc nos tipos de treinamento** fecha a janela inteira, mesmo no segundo passo. O Cancelar, ali, volta um passo.
21. **Arquivar documento da regularização** grava na hora, sem pergunta. Dá para reativar. Outras telas perguntam ao arquivar.

**Moldura**

22. **Endereço que não existe** abre a tela de não encontrada sem o menu, mesmo para quem está dentro do sistema.

**Cargo com lugar.** Três pontos foram construídos como provisórios e esperam o dono:

23. Quem só vê um lugar enxerga nos outros os cargos que valem ali, venham de onde vierem.
24. Ele só vê, para dar, os cargos que pode dar ali.
25. A lista de Pessoas dele traz só quem tem cargo que vale ali, e ele mesmo.
