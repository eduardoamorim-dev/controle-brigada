# Sistema da interface

T-075, 24/12/2026. Vale para todas as telas do produto. **Decidido pelo dono em 24/12/2026:** ele aprovou as três telas de exemplo e os cinco pontos da seção 14.

A ordem de construção está em [sistema-fatias.md](sistema-fatias.md); o detalhe das listas de Pessoas, Equipamentos e Não-conformidades, em [sistema-listas.md](sistema-listas.md).

O problema em uma frase: cada tela foi desenhada sozinha, como página de texto, com título grande, filtros empilhados e cartões. Um sistema é o contrário: a moldura não muda, o botão está sempre no mesmo canto e a lista ocupa a tela.

1. [As três telas de exemplo](#1-as-três-telas-de-exemplo)
2. [Vistoria](#2-vistoria)
3. [Referências](#3-referências)
4. [Moldura](#4-moldura)
5. [Listas](#5-listas)
6. [Texto longo](#6-texto-longo)
7. [Formulários](#7-formulários)
8. [Janela, painel lateral ou página](#8-janela-painel-lateral-ou-página)
9. [Ações, confirmações e recados](#9-ações-confirmações-e-recados)
10. [Medidas, cor e movimento](#10-medidas-cor-e-movimento)
11. [Componentes](#11-componentes)
12. [Cada tela no padrão novo, em ordem de prioridade](#12-cada-tela-no-padrão-novo-em-ordem-de-prioridade)
13. [Como conferir](#13-como-conferir)
14. [Decisões do dono](#14-decisões-do-dono)
15. [O que não foi conferido](#15-o-que-não-foi-conferido)

## 1. As três telas de exemplo

As imagens do "depois" são montagens com os tokens reais, não o produto. Nomes, números e datas são inventados.

### 1.1 Equipamentos

![Equipamentos, antes e depois](sistema/1-equipamentos-antes-e-depois.png)

| | Antes | Depois |
| --- | --- | --- |
| Caminho | Menu → página de cartões → tipo → lista | Menu → lista. O tipo é uma aba |
| Primeiro item em 1440 × 900 | 519 px | 228 px |
| Extintores à vista | 3 | 12 |
| Filtros | 1 botão e 6 campos, sempre abertos | Busca, "Filtro" e só as etiquetas do que está aplicado |
| Botão principal | Muda de altura conforme a tela | Canto direito do cabeçalho, sempre |

**Estrutura, de cima para baixo**

1. Cabeçalho: título `Equipamentos`. À direita: "⋯", `Ler QR Code` (secundário) e `Adicionar extintor` (primário).
2. Abas de tipo com contagem: `Todos`, `Extintores`, `Hidrantes`, `Iluminação`, `Sinalização`, `Alarme`, `Portas e rotas`. O botão primário acompanha a aba: `Adicionar hidrante`, `Adicionar placa` ([nomes](#71-o-nome-de-cada-tipo)). Em `Todos` ele diz `Adicionar` e abre o menu dos tipos.
3. Barra: busca `Código, referência ou selo`, que é onde o servidor procura hoje; procurar também pelo local é pedido novo. Depois, `Filtro`, etiquetas, `Limpar`, contagem `21 de 24 extintores`.
4. Colunas: marcar · Código · O que é · Local · Próximo prazo · Quando · "⋯".
5. Grupos por prazo, nesta ordem: `Vencido`, `Vence em até 30 dias`, `Sem data`, `Em dia`, `Sem prazo` (tipos que não têm nenhum). Cada equipamento entra em um grupo só, o mais grave. Grupo vazio não aparece.

**Comportamento**

- Clicar na linha abre a ficha no painel lateral. Ctrl + clique abre a página em outra aba.
- "⋯" do cabeçalho: `Imprimir etiquetas`. "⋯" da linha: `Abrir ficha` e as ações que já existem em `acoes-do-item`, na ordem da seção 9. Só entra o que a pessoa pode fazer.
- Marcar uma linha troca a barra de filtros pela barra de lote: `3 marcados` · `Registrar serviço` · `Mover` · `Imprimir etiquetas` · `Desmarcar`. Mudar a situação é uma por vez, no "⋯" da linha ([por quê](sistema-fatias.md#11-marcar-várias)).
- Filtros: Unidade, Edificação, Local, Situação, Prazo. Situação começa em "Em uso e em manutenção", como hoje, sem etiqueta: é o normal da tela. Outro valor aparece como etiqueta.

**Celular**

![As três telas no celular, antes e depois](sistema/4-celular-antes-e-depois.png)

- `Ler QR Code` e `Adicionar` viram ícones de 48 px no cabeçalho, com nome para leitor de tela.
- Item com duas linhas. Em cima, código e data. Embaixo, o que é e o local. Cabem 7 em 390 × 844; hoje cabe 1.
- Sem "⋯" e sem marcar na lista: as ações ficam na página do equipamento. Imprimir etiquetas em lote é tarefa de computador.

**Vazio**: `Nenhum extintor cadastrado` / `Dá para adicionar vários iguais de uma vez.` / botão `Adicionar extintor`.
**Filtro sem resultado**: `Nada com estes filtros` / `Tire um filtro ou limpe todos.` / botão `Limpar filtros`.

**Servidor.** A contagem por tipo já existe (`resumoPorTipo`). Falta a aba `Todos`. Enquanto `Todos` não existir, a tela abre em `Extintores`. Os pedidos estão em [sistema-fatias.md](sistema-fatias.md).

### 1.2 Não-conformidades com painel lateral

![Não-conformidades, antes e depois](sistema/2-nao-conformidades-antes-e-depois.png)

**Lista**

- Abas: `Abertas`, `Minhas`, `Sem responsável`, `Vencidas`, `Concluídas`. `Abertas` junta aberta e em atendimento.
- Colunas: gravidade (ícone) · Nº · Problema · Equipamento · Responsável · Resolver até. Com o painel aberto, Responsável some da lista. Sem "⋯" na linha: as ações ficam no painel e na página.
- Grupos por situação. Dentro do grupo, o prazo mais perto vem primeiro; grave sem prazo vem logo depois das vencidas ([regra inteira](sistema-listas.md#grupos-e-ordem)).
- Gravidade é um ícone de barras com cor e com nome no texto alternativo e na dica: `Gravidade alta`. Nunca só cor.
- Sem botão primário no cabeçalho: não-conformidade nasce da ronda.

**Painel lateral, 480 px**

1. Topo de 48 px: `Nº 7`, anterior, próximo, `Abrir página`, fechar.
2. Título do problema, inteiro, sem corte.
3. Propriedades, uma por linha: Situação, Gravidade, Responsável, Resolver até, Equipamento, Local, De onde veio. O valor que a pessoa pode mudar é um botão no próprio lugar.
4. Foto, depois Andamento, com o mais novo em cima.
5. Rodapé preso, à direita: `Contar o que foi feito` (secundário) e a próxima ação (primário), com a regra que o código já tem: sem responsável, `Definir responsável`; com responsável, `Concluir`; para quem só pode contar, `Contar o que foi feito` é o primário. `Mudar gravidade` e `Mudar prazo` são os próprios valores da coluna de propriedades.

A lista continua viva: clicar em outra linha troca o painel sem fechar. ↑ e ↓ andam na lista. Esc fecha e devolve o foco à linha.

**Celular.** O item abre a página, com as mesmas partes. O rodapé tem um botão na largura toda, de 56 px; o resto vai no "⋯".

**Vazio**: `Nenhuma não-conformidade aberta` / `Os problemas achados nas rondas aparecem aqui.` Sem botão.

### 1.3 Adicionar extintor em janela

![Adicionar extintor, antes e depois](sistema/3-adicionar-extintor-antes-e-depois.png)

| | Antes | Depois |
| --- | --- | --- |
| Onde | Outra página, de 1.369 px, com rolagem | Janela de 640 px sobre a lista, sem rolagem em 1440 × 900 |
| Ordem | O que é, onde fica, prazos | O local primeiro: é a pergunta de quem está de pé na frente do extintor |
| Vencimentos | Campos próprios | Calculado, com `Mudar` ao lado |
| Botões | Embaixo, à esquerda | Rodapé da janela, à direita |

**Campos, nesta ordem**

| Campo | Tipo | Regra e texto |
| --- | --- | --- |
| Local | Lista com busca, largura toda | Vem preenchido com o último usado nesta sessão ou com o filtro da lista. Busca por prédio e andar. Erro: `Escolha o local.` |
| Agente | Lista | Erro: `Escolha o agente.` |
| Carga | Número com a unidade | A unidade segue o agente: kg ou L. Erro: `Informe a carga.` |
| Quantos iguais | Número, 1 a 50 | Começa em 1. Erro: `De 1 a 50.` |
| Código | Texto | Sugerido. Com vários iguais, a ajuda mostra a faixa: `De EXT-025 a EXT-029` |
| Última recarga | Data | Ajuda: `Vence em 10/03/2027.` e o botão `Mudar`, que abre o campo da data de vencimento ali mesmo |
| Último teste hidrostático | Data | Ajuda: `Opcional. Sem a data, fica como Sem data.` |
| Mais detalhes | Recolhido | Ponto de referência, selo do INMETRO, fabricante, observação e os outros campos de hoje. Com vários iguais, também `Cada um dos 5` |

- Rodapé: `Cancelar` e `Adicionar extintor`. Com cinco iguais: `Adicionar 5 extintores`. Enviando: `Adicionando…`, com a mesma largura.
- Sucesso: a janela fecha, as linhas novas aparecem marcadas por 2 s e o recado diz `EXT-025 adicionado.` ou, com vários iguais, `5 extintores adicionados.` ([regra](#71-o-nome-de-cada-tipo)), com os botões `Imprimir etiqueta` e `Adicionar outro`. `Adicionar outro` reabre com o mesmo local, agente e carga.
- Erro do servidor: aviso acima dos botões, no rodapé da janela, `Não deu para adicionar. Tente de novo.` Nada do que foi digitado some.
- Editar usa a mesma janela, com `Salvar`.
- O endereço `/equipamentos/extintores/novo` continua valendo e abre a lista com a janela.
- Celular: tela cheia, rodapé preso, campos de 48 px.

### 1.4 Letra das listas

**16 px, com linha de 44 px**, no computador e no celular. Decidido pelo dono em 24/12/2026. Só contagem, cabeçalho de coluna e nome de grupo do menu têm 14 px.

### 1.5 Tema escuro

![Tema escuro](sistema/5-tema-escuro.png)

## 2. Vistoria

Trinta e uma das 32 rotas do app, mais as de acesso, em 1440, 1024 e 390 px, nos dois temas, com os dados do banco de teste e com nomes longos simulados. As janelas e os menus que consegui abrir foram vistos em 1440 e 390.

![Telas atuais no computador](sistema/0-telas-computador.png)

![Telas atuais no celular](sistema/0-telas-celular.png)

### 2.1 Consertar já, sem esperar a aprovação

![Provas das falhas](sistema/0-falhas.png)

1. **Abrir "Escolher o local" envia o formulário.** Em Adicionar extintores, o clique pinta de vermelho todos os campos ainda vazios. Causa: `Botao` não define `type`, e o padrão do navegador dentro de formulário é enviar (`src/app/(app)/equipamentos/formulario.tsx:556`). Pela leitura do código, com tudo preenchido, clicar para trocar o local **cadastraria** o equipamento; isso eu não testei. O mesmo padrão aparece em `src/app/_ler-qr/janela.tsx:365`, "Usar a câmera", só lido. **Correção:** `type="button"` como padrão em `src/ui/botao.tsx`; enviar é escolha explícita. Antes, procurar os formulários que hoje dependem do padrão antigo.
2. **Botão que sai da caixa** em `/equipamentos`: `Ver portas corta-fogo e rotas de fuga` passa 14 a 15 px em 1920, 1600 e 1280. A mudança em curso em `classes-botao.ts` trata disso; conferir nessas três larguras.
3. **Botão que sai da tela** na ronda, em 390: `Inspecionar` com código longo passa 36 px. Mesma mudança; mesma conferência.
4. **Descrição do cargo que sai da janela** `Mudar cargo`: falta `wrap-anywhere` na ajuda de `src/ui/caixa.tsx`. Já há mudança em curso; conferir na janela.
5. **Descrição cortada sem aviso** ao editar cargo: o campo de uma linha esconde o fim do texto. Trocar por `AreaDeTexto`.

### 2.2 O que se repete em quase todas

- **A lista começa tarde.** Em 1440 × 900 os itens começam em 519 px (Extintores), 593 (Alertas), 543 (Não-conformidades) e 465 (Auditoria).
- **O botão principal passeia.** No alto à direita, em 40 px ou em 92 px; embaixo à esquerda nos formulários; dentro de um cartão na ronda; no fim da página em Etiquetas (1.088 px).
- **Três desenhos de lista** (tabela, cartão, linhas soltas) e **dois jeitos de buscar** (na hora e com botão).
- **Vermelho demais.** Voltar, contagem e link usam a cor da ação e do erro.
- **Formulário curto em página inteira**, com campo de 546 px para digitar "1".

### 2.3 Por tela

| Tela | O que está ruim | Vira |
| --- | --- | --- |
| Painel | Tudo em cartão. Não há hierarquia entre o que é para hoje e o resto | Uma coluna de listas curtas |
| Alertas | 1 item à vista em 1440, 2 em 390. Em 1024, os filtros ocupam a primeira dobra | Lista por urgência |
| Equipamentos | Página de cartões que só serve para escolher o tipo, cada um com um botão `Ver…` na largura toda. Botão vaza | Some: vira aba |
| Lista de equipamentos | 3 à vista em 1440, 1 em 390. Seis campos de filtro. Sem cabeçalho de coluna e sem ordenação. Em 1024, os filtros ocupam a primeira dobra. O ponto de referência aparece inteiro, até 120 letras, e estica a linha. Em seleção, barra com "0 selecionados" e botões mortos | Exemplo 1 |
| Ficha do equipamento | Dados espalhados em caixas; histórico longo empurra o resto. "⋯" espremido entre `Editar` e `Registrar serviço` | Painel lateral e página com propriedades à direita |
| Adicionar e editar equipamento | 1.369 px de altura, três blocos, erro antes da hora. Ao editar, `Código` sobra sozinho em meia linha. `Escolher o local` é botão com cara de campo | Exemplo 3 |
| Etiquetas | `Imprimir etiquetas` no fim da página | Página, botão no cabeçalho |
| Rondas | Programação, Planejar e Checklists escondidos no pé. Sem busca. `Ver ronda` na largura toda em cada cartão. 1 ronda à vista em 390 | Lista por situação; os três sobem |
| Ronda | No celular, 540 px antes do primeiro pavimento. `Ler QR Code` embaixo à esquerda no computador | Lista por pavimento, ação presa no pé do celular |
| Inspecionar | É o que mais funciona no celular. Falta só alinhar cabeçalho e rodapé | Ajuste fino |
| Distribuir | Um cartão por pavimento: 12 andares são 12 cartões. Botões embaixo à esquerda | Lista com marcar e `Dar para…` |
| Planejar rondas | 1.751 px numa coluna, metade da tela vazia | Página com etapas e resumo ao lado |
| Programação | Linhas soltas, sem busca nem colunas; o que muda entre elas fica no meio da frase | Lista |
| Editar programação | Não fotografada; vale o padrão | Janela |
| Checklists | Cartões com `Ver checklist` na largura toda. Sem busca, e são sempre seis | Lista de seis linhas, sem busca |
| Checklist | No celular, "⋯" sozinho numa linha | Página, com barra no pé |
| Não-conformidades | 2 à vista em 1440, 161 px cada. Em 1024, os filtros ocupam a primeira dobra. Botão `Buscar` | Exemplo 2 |
| Não-conformidade | Sem coluna de propriedades. No celular, "⋯" sozinho numa linha | Exemplo 2 |
| Pessoas | A busca por nome só aparece com 10 pessoas ou mais. `Mudar cargo` escrito em toda linha. Em 1024 vira cartão, com `Mudar cargo` na largura toda | Lista |
| Adicionar pessoa | Página inteira para 4 respostas | Janela |
| Adicionar várias | Sem `Cancelar` | Página com barra no pé |
| Estrutura | Sem busca. `Ver locais` na largura toda em cada cartão. Título longo quebra em 4 linhas em 1024 | Lista em árvore |
| Edificação | Pavimentos em cartões que abrem um a um, sem busca | Lista por pavimento, propriedades à direita |
| Nova edificação, vários andares | Botões à esquerda, campos largos | Janela |
| Cargos | Sem busca. Cartões de 280 a 436 px: 3 à vista, com a lista de permissões aberta | Lista |
| Cargo | Descrição cortada. Botões embaixo à esquerda | Página com barra no pé |
| Auditoria | 4 registros à vista em 1440, 1 em 390 | Lista por dia |
| Entrar, criar conta, senha, convite | Boas. Só alinhar botão e campo às medidas novas | Ajuste fino |

## 3. Referências

Abertas em 23 e 24/12/2026. De todas tirei estrutura e regra; nada de marca, cor, ícone ou texto.

### Linear, a principal

O que o faz parecer sistema: o menu e o cabeçalho formam uma moldura que nunca muda, e o conteúdo é uma lista.

| O que tem | Como entra aqui |
| --- | --- |
| Menu estreito, em grupos, mais apagado que o conteúdo | Seção 4.1 |
| Cabeçalho fino, com os mesmos controles no mesmo canto | Seção 4.2 |
| Lista alinhada, agrupada por estado, com contagem no grupo | Seção 5.4 |
| Filtro em etiqueta "campo é valor", que se soma e se tira; fica no endereço | Seção 5.2 |
| Visões salvas e "Exibir" (agrupar e ordenar) | Abas prontas agora; salvar a própria visão e escolher a ordem, na segunda etapa |
| Propriedades numa coluna à direita | Seção 8 |
| Criar em janela curta | Seção 7 |
| Menu de comandos | `Ctrl K`, segunda etapa |
| Quase tudo neutro, cor só em estado e ação | Seção 10 |

**Não serve:** letra de 13 px; teclado como caminho principal; ação que só aparece ao passar o mouse; filtro com "e/ou" ou com IA. O brigadista está no corredor, de luva e com pressa. Tudo aqui se faz com o dedo, e o teclado é atalho.

Fontes: [redesenho](https://linear.app/now/how-we-redesigned-the-linear-ui), [atualização da interface](https://linear.app/changelog/2026-03-12-ui-refresh), [filtros](https://linear.app/docs/filters), [visões](https://linear.app/docs/custom-views), [exibição](https://linear.app/docs/display-options), [criação](https://linear.app/docs/creating-issues). A página sobre a espiada (`docs/peek`) não abriu; o painel lateral vem das outras.

### Guias

| Fonte | Tirei | Não serve |
| --- | --- | --- |
| shadcn, painel e menu | Menu em grupos, cabeçalho fino com caminho | Cartão de número com tendência no alto |
| Carbon, tabela e filtro | Ordenar no cabeçalho; lote só com linha marcada; "⋯" sempre à vista; esqueleto com o formato da lista | Linhas de 24 a 40 px |
| PatternFly, filtros | "E" entre campos, "ou" dentro do campo; busca dentro de lista com mais de 10 opções | Repetir na etiqueta o que o controle já mostra |
| Wix, tabela e janela | Lote toma o lugar dos filtros; no celular, formulário vira tela cheia; sem janela sobre janela; foco nunca no botão que apaga | Imagem grande na linha |
| Adobe, tabela | Cabeçalho fixo; ação à direita; voltar ao topo ao filtrar | Arrastar largura de coluna |
| Smashing, janela ou página | Janela para tarefa única e curta; página para etapas | Tratar toda criação repetida como página: `Adicionar outro` resolve |

### Produtos da mesma área

- **MaintainX:** vi telas reais na ajuda. Tabela com filtros que se somam, busca e botão no alto à direita, lista com detalhe ao lado. Confirma o caminho. Não serve a quantidade de colunas. [Ordens](https://help.getmaintainx.com/view-and-filter-work-orders), [ativos](https://help.getmaintainx.com/view-and-filter-assets).
- **SafetyCulture:** só achei telas esquemáticas. Aproveitei a escolha de colunas, para o futuro. [Ajuda](https://help.safetyculture.com/004942).
- **UpKeep:** não achei tela legível do produto. Do texto da ajuda: filtro rápido por local e exportação que respeita o filtro. [Ajuda](https://help.onupkeep.com/en/articles/9265518-how-to-filter-work-orders-in-the-assets-section).

## 4. Moldura

### 4.1 Menu

Fixo, 240 px, a partir de 1024. Abaixo disso, gaveta aberta por ☰.

1. **Empresa**, 56 px: marca e nome em uma linha, com reticências e o nome inteiro na dica. Leva ao Painel.
2. **`Buscar ou ir para`**, com `Ctrl K` à direita: **segunda etapa**. Até lá o campo não aparece; por isso não está nas imagens.
3. **Sem título:** `Painel`, `Alertas` (com contagem).
4. **Operação:** `Equipamentos`, `Rondas`, `Não-conformidades`.
5. **Planejamento:** `Programação`, `Checklists`.
6. **Empresa:** `Pessoas`, `Estrutura`, `Cargos`, `Auditoria`.
7. **Conta**, preso no pé: iniciais e nome; abre o menu com tema e `Sair`.

Item: 40 px de altura e 16 px de letra no computador, 48 px na gaveta. Ícone de 18 px. Em repouso, `texto-suave`. Ativo: fundo neutro (`linha`), `texto` e peso 500, sem vermelho. Título de grupo: `text-legenda`, `texto-suave`. Grupo sem item permitido some inteiro; com um item só, mantém o título. Só o miolo rola.

**Quem vê os dois itens novos**

- `Programação`: quem pode planejar, como no "⋯" de Rondas até a fatia 3. A página continua abrindo, por link, para quem só vê rondas.
- `Checklists`: quem pode abrir a página. Inclui quem só executa, que já a via no "⋯" de Rondas.
- **PROVISÓRIO, espera o dono:** quem planeja, ou edita checklists, **sem** poder ver rondas passa a ver o item. A pessoa já podia abrir a página, mas não tinha caminho até ela.

**Item ativo**

- Acende o endereço mais longo que combina: `/rondas/checklists/extintores` acende `Checklists`, não `Rondas`.
- `/rondas/planejar` acende `Rondas`. Mudar programação acende `Programação`.
- Nunca há dois acesos.

**Empresa e nomes**

- A linha `Controle de Brigada` sai do alto do menu. O nome do produto fica nas telas de entrada e no título da aba do navegador.
- O item é `Cargos`. O título da página e o caminho continuam `Cargos e permissões`.
- **Contagem em `Alertas`:** está na imagem aprovada, mas não entra na fatia 4, porque a moldura não lê esse número hoje. Entra com a fatia 17, se vier barata.

**Gaveta, abaixo de 1024**

- De cima para baixo: empresa em uma linha com o fechar, os mesmos grupos, a conta presa no pé.
- **Conta:** iniciais e nome em uma linha, como no computador, em 56 px mais a área segura. Os cargos e o nome inteiro da empresa ficam dentro do menu dela, com tema e `Sair`. O menu abre para cima.
- Escolher uma página fecha a gaveta. Fechar devolve o foco ao ☰. Nomes: `Abrir menu`, `Fechar menu`, `Sua conta`.

### 4.2 Cabeçalho da página

Uma linha de 56 px, presa no alto, com borda fina embaixo.

- **Esquerda:** título em 18 px, peso 600. Em nível interno, o caminho: `Extintores › EXT-014` até a fatia 10; depois, `Equipamentos › EXT-014`. Os níveis de cima são links em `texto-suave`. O último é o `h1`.
- **Direita, sempre nesta ordem:** "⋯", secundário (no máximo 1), primário (no máximo 1). O "⋯" vem antes para não ficar espremido entre dois botões com texto. O primário encosta na margem direita. Sem primário, o canto fica com o que houver; nada desce.
- **Sem subtítulo.** Contagem vai para a barra da lista; explicação, para o estado vazio.
- Falta de largura: primeiro o secundário entra no "⋯"; depois o título ganha reticências. O primário nunca quebra nem some.
- **Celular:** ☰ na tela principal ou ← nas internas, título, até 2 ícones de 48 px. O "⋯" é um deles, sempre na mesma linha do título, nunca sozinho embaixo. A empresa e a conta ficam na gaveta.

#### O que era subtítulo

- **Dado** (mês, prazo, unidade, situação, versão) vira a primeira linha do corpo: 16 px, `texto-suave`, 24 px abaixo do cabeçalho, quebra se precisar. Não repete o que já está no título ou no caminho.
- **Contagem** vai para a barra da lista. Onde ela ainda não existe, fica em uma linha logo acima da lista.
- **Explicação** some. Se sem ela a pessoa erra, vira ajuda do campo ou uma linha no corpo, como na tabela.

| Tela | Primeira linha do corpo |
| --- | --- |
| Ronda | `Dezembro de 2026 · Fazer até 31/12 · Matriz`, 12 px acima do progresso |
| Rondas | O mês escolhido, `Dezembro de 2026`, até as abas da fatia 16 |
| Ficha do equipamento | `CO₂, 6 kg · Em uso` |
| Não-conformidade | O título inteiro, em 18 px, peso 600, como `h2`. Embaixo, `EXT-003 · Aberta em 24/12/2026`. No cabeçalho fica `Nº 7` |
| Inspeção salva | Quando, quem e versão |
| Edificação | `Matriz · 12 pavimentos, 23 setores e áreas` |
| Distribuir | `Dezembro de 2026`: o tipo já está no caminho |
| Mudar programação | `Extintores · Matriz` |
| Checklist | `Versão 3 · 10 itens` |
| Editar cargo | O texto de hoje: quantas pessoas têm o cargo, ou que o Master não muda. Na cópia, de qual cargo veio |
| Editar equipamento | `Os prazos mudam pelo serviço ou pela correção de data.` |
| Vários andares | `O que já existe não é criado de novo.` |
| Várias pessoas, ao colar | Nada. A ajuda do campo passa a `Uma pessoa por linha: nome e, depois, CPF ou e-mail. Exemplo: Carlos Nogueira; carlos@exemplo.com` |
| Várias pessoas, ao conferir | `1 pronta, 1 com problema.` |
| Auditoria | Nada no alto. No fim da lista: `Os registros não podem ser alterados nem apagados.` |
| Painel | Nada. O título é `Painel` |

**Senha pronta e pessoas adicionadas:** o texto de hoje fica no corpo, junto da senha. O cabeçalho só tem o título, sem caminho nem ←: sair dali perde a senha, e a saída é o botão da tela.

#### Ações de cada tela

Só aparece o que a pessoa pode fazer. Lista vazia: o primário fica só no estado vazio. Um vermelho por tela: com primário no cabeçalho ou na barra do pé, os botões dos cartões são secundários, como `Continuar ronda` em Rondas.

| Tela | "⋯" | Secundário | Primário |
| --- | --- | --- | --- |
| Painel, até a fatia 17 | – | `Ler QR Code` | – (o vermelho é o do cartão) |
| Equipamentos, os cartões, até a fatia 10 | `Imprimir etiquetas` | `Ler QR Code` | – |
| Lista por tipo | `Imprimir etiquetas` | `Ler QR Code`, a partir da fatia 7 | `Adicionar extintor`; secundário enquanto a barra de seleção estiver aberta |
| Ficha do equipamento | `Editar`, quando não é o secundário, e o resto | `Inspecionar agora`; sem ela, `Editar` | `Registrar serviço` |
| Ficha aberta pela etiqueta | `Editar` e o resto | `Registrar serviço` | `Inspecionar agora` |
| Não-conformidade | O resto | `Reabrir`, só na concluída | A ação da vez |
| Rondas | `Programação`, `Checklists`, só até a fatia 4; depois, sem "⋯" | `Ler QR Code` | `Planejar rondas` |
| Rondas, para quem só executa | `Checklists`, até a fatia 4 | – | `Ler QR Code` |
| Ronda | – | `Distribuir` | –: `Ler QR Code` fica na barra do pé |
| Programação | – | – | `Planejar rondas` |
| Checklist | O de hoje | `Adicionar item` | –: `Publicar mudanças` fica na barra do pé |
| Estrutura | – | `Adicionar unidade` | `Adicionar edificação` |
| Edificação | O de hoje, se houver | `Criar vários andares` | `Adicionar locais` |
| Pessoas | `Adicionar várias` | – | `Adicionar pessoa` |
| Cargos | – | – | `Criar cargo` |
| Auditoria | – | `Exportar` | – |
| Alertas, Não-conformidades, Checklists | – | – | – |
| Formulário de página | – | – | –: `Cancelar` e o principal moram na barra do pé |

Quando a seção 12 diz `Salvar`, `Imprimir` ou `Planejar rondas` em uma página de formulário, é o botão da barra do pé, não do cabeçalho.

#### No celular

- **Voltar:** ← de 48 px à esquerda do título, no lugar do caminho. O nome acessível diz para onde: `Voltar para Extintores`. A pergunta de sair vale nele também.
- **Título:** 18 px. Se não cabe em uma linha, usa duas, dentro dos mesmos 56 px, e só então ganha reticências. O nome inteiro continua no `h1` para o leitor de tela. No computador, uma linha, com o inteiro na dica.
- **Primário que cria** (`Adicionar`, `Criar`, `Planejar`): ícone `+` de 48 px, em `acao-texto`, sem fundo, com o nome da ação: `Adicionar extintor`. Não usa `acao`: no escuro ela dá 3,06:1, e `acao-texto` dá 5,5:1.
- **Primário que não cria** (`Registrar serviço`, a ação da não-conformidade, `Inspecionar agora`, `Ler QR Code` para quem só executa): barra do pé, na largura toda, 56 px, com o texto. Não aparece no cabeçalho. Na ficha, se houver `Inspecionar agora` e `Registrar serviço`, os dois ficam na barra, um sobre o outro, pela regra da seção 7. Só com `Inspecionar agora`, ele fica na barra sem vermelho, secundário como no computador.
- **Secundário:** vira ícone só quando o desenho dispensa o texto: `Ler QR Code` (`scan-qr-code`), `Exportar` (`download`) e `Adicionar item` (`+` na cor do texto). O ícone não tem borda nem fundo, como o "⋯": com moldura ele pesa mais que o `+` vermelho. Os outros entram no começo do "⋯", que passa a existir se não havia.
- **Ordem:** "⋯", secundário, primário, como no computador. Até 2 ícones; Rondas tem 3 só até a fatia 4, quando `Programação` e `Checklists` vão para o menu e o "⋯" sai.

#### ☰ ou ←, a partir da fatia 4

Abaixo de 1024 a barra da empresa acaba, e o cabeçalho da página é a única barra. O primeiro lugar da linha é:

| Tela | Primeiro lugar | Texto da linha |
| --- | --- | --- |
| As que têm item no menu, com `Programação` e `Checklists` | ☰ | O título. As duas deixam de ter `Rondas ›` |
| Internas | ← | O título |
| Inspeção em andamento | O ✕ de hoje, que volta para a ronda | O cabeçalho próprio de hoje. Sem ☰ |
| Senha pronta, pessoas adicionadas | Nada | O título. Sair perde a senha: a saída é o botão da tela |
| Carregando | ☰, já funcionando, ou ←, o mesmo da tela que vem | Barra cinza |
| Sem acesso, erro, não encontrado, com a pessoa dentro do sistema | ☰ | O nome do item aceso no menu; sem nenhum aceso, o da empresa |

- Nas telas de estado o texto da linha é um parágrafo: o `h1` continua sendo a frase do corpo, como `Você não tem acesso a esta página`. A linha aparece também no computador, sem ☰.
- Entre 768 e 1023, ☰ e ← têm 48 px. Nas internas, o caminho com texto substitui o ←; para o ☰ não faltar ali, ele vem antes do caminho.
- **Prende também no celular**, em tela com 34rem de altura ou mais. Deitado, rola junto. Conta a área segura do alto. O que recebe foco para abaixo dela.
- **Letra muito grande** (menos de 20rem de largura): ☰ ou ← e os ícones ficam na primeira linha; o título desce para a segunda, inteiro, sem limite de linhas. O cabeçalho cresce e não prende.

#### Medidas

- De ponta a ponta da área do conteúdo, no alto (some o vão de hoje acima do título), fundo `fundo`, borda `linha` embaixo, recuo lateral da página. Botões de 40 no computador, centrados na altura.
- O caminho é um nível só, o do voltar de hoje: `Extintores › EXT-014`. Falta de largura corta primeiro o nível de cima.
- Presa no alto: no computador desde a fatia 3; no celular, a partir da 4. O que recebe foco ou é aberto por link não pode parar embaixo dela.
- Em tela com menos de 34rem de altura, não prende.
- A espera (`CabecalhoEsperando`) tem os mesmos 56 px: nada pula quando os dados chegam.
- A inspeção em andamento e as telas de acesso têm o cabeçalho próprio de hoje e não mudam.

### 4.3 Abas

Faixa de 44 px (52 no celular), só quando existem recortes prontos. Cada aba tem nome e contagem. Ativa: fundo `linha`. Quando não cabem, a faixa rola de lado e a ativa vem para a vista. A aba fica no endereço. São links, com `aria-current="page"`.

## 5. Listas

Toda lista de registros usa a mesma peça. Não há cartão por item.

### 5.1 Barra da lista

Uma linha com altura mínima de 56 px, presa abaixo das abas:

`[busca 280 px] [Filtro] [etiquetas…] [Limpar]` … `[contagem]`

- **Busca:** filtra ao digitar, com espera de 300 ms; Enter busca na hora. Sem botão `Buscar`. O rótulo dentro do campo diz onde procura: `Código, referência ou selo`. O mesmo texto é o nome para o leitor de tela. "×" limpa.
- **Toda lista que pode crescer tem busca, sempre à vista**, mesmo com poucos itens: controle que aparece depois muda a tela de lugar. Vale para Pessoas, Cargos, Estrutura e Programação, onde falta hoje. Checklists são sempre seis: sem busca.
- **O texto da busca não vai para o endereço**, como já é em Equipamentos. Em Pessoas ele pode ser CPF ou e-mail. Não-conformidades hoje põe; passa a seguir a regra.
- **Contagem:** `24 extintores`; com filtro, `21 de 24 extintores`. Anunciada com `aria-live="polite"`.
- **Nada de filtro aberto entre o título e a lista.** Acima do primeiro item só existem cabeçalho, abas e esta barra, em qualquer largura.
- **Falta de largura:** as etiquetas descem para uma segunda linha. No celular só ficam a busca e o botão de filtro com o número de filtros.

### 5.2 Filtros

- `Filtro` abre um menu com os campos. Escolher o campo mostra os valores no mesmo menu. Com mais de 10 valores, há busca no alto dele.
- O valor vale na hora. Um valor por campo; mais de um fica para a segunda etapa.
- Lista com um filtro só: o botão leva o nome do campo, como `Cargo`, e abre direto nos valores.
- Etiqueta em três partes: campo, `é`, valor, e "×". Clicar no valor reabre a escolha. O "×" tem nome: `Tirar o filtro Unidade`.
- `Limpar` aparece com um filtro ou mais.
- Filtro dependente: trocar a edificação tira o local que não pertence a ela.
- Filtros e aba ficam no endereço. Voltar da ficha devolve a lista igual, na mesma altura.
- Filtrar ou ordenar leva a lista ao começo.
- **Celular:** folha de baixo com todos os campos, botões `Limpar` e `Ver 21 extintores` no pé.

### 5.3 Linha no computador

- **Abrir é clicar na linha.** Não há botão `Ver ronda`, `Ver checklist` nem `Ver locais` em cada item. Ação repetida em toda linha, como `Mudar cargo`, vai para o "⋯". Fica na linha só o que resolve uma pendência daquele item, em botão pequeno: `Reenviar`.
- Altura 44 px, letra de 16 px. Uma linha de texto por célula, sem quebra. Borda fina entre linhas, sem zebra e sem caixa em volta.
- Cabeçalho de coluna de 36 px, preso. Ordena só quem tem a lista inteira na tela ou a ordem no servidor; nos outros, o título é texto comum. Um clique sobe, outro desce, o terceiro volta ao padrão. Seta só na coluna ativa. `aria-sort` no cabeçalho.
- Ordem das colunas: marcar, identificador, o que é, onde, quem, situação ou prazo, "⋯". Número e data com `tabular-nums`. Data à esquerda, quantidade à direita.
- Identificador com peso 500 e `texto`. O resto, `texto` ou `texto-suave`. Sem sublinhado.
- A linha inteira abre o item. O link de verdade é o identificador, estendido à linha; marcar e "⋯" ficam por cima.
- Passar o mouse: fundo `fundo-recuo`. Item aberto no painel: o mesmo fundo, com `aria-current="true"`.
- "⋯" e caixa de marcar **sempre visíveis**, quando a linha tem ação. A caixa só existe se há ação em lote que a pessoa possa fazer.
- **Coluna que não cabe some; a tela não rola de lado.** Some primeiro o que está no painel lateral, e nunca o identificador, a situação ou o prazo. A ordem em que somem está no [sistema-listas.md](sistema-listas.md). O que decide é a largura da lista (`@container`), não a da tela.
- A lista só vira item de celular quando ela própria tem menos de 560 px (640 em Pessoas). Em 1024, com o menu aberto, continua tabela.
- A coluna de data tem largura para `Venceu em 18/12/2026` inteiro: 188 px em letra de 16. Data nunca leva reticências.

### 5.4 Grupos

Faixa de 36 px em `fundo-recuo`, com ícone de estado, nome e contagem. Só o ícone tem cor. Grupo não recolhe na primeira versão. A contagem do grupo é do total filtrado, não da página carregada. A da aba é sem os filtros da barra: não muda enquanto a pessoa filtra.

### 5.5 Celular

Item com no mínimo 72 px, 16 px de letra e duas linhas:

- Em cima, o identificador (peso 500) e, à direita, a data ou situação, em formato curto: `02/12/26`.
- Embaixo, `texto-suave`: o que é e onde, separados por `·`. Até 2 linhas, depois reticências.

O item inteiro é o alvo. Sem ação escondida em arrastar.

### 5.6 Marcar várias

Com uma linha marcada, a barra da lista vira barra de lote, na mesma altura, sem empurrar a lista: `3 marcados`, até 3 ações com nome, "⋯" se houver mais, `Desmarcar`. Sem marca, ela não existe: acabam o `0 selecionados` e o botão `Selecionar vários`. A caixa do cabeçalho marca o que está carregado; se houver mais, a barra oferece `Marcar os 124`.

### 5.7 Estados

| Estado | O que mostra |
| --- | --- |
| Carregando | Moldura, abas e barra já prontas; 8 linhas de esqueleto com a altura real. Só depois de 200 ms |
| Trocando filtro | A lista antiga fica, em 60%, até a nova chegar. Nada pula |
| Vazio de verdade | Título, uma frase e a ação, se a pessoa puder. No alto da área da lista, com o quadrinho de ícone e sem ilustração |
| Filtro sem resultado | `Nada com estes filtros` / `Tire um filtro ou limpe todos.` / `Limpar filtros` |
| Busca sem resultado | `Nada encontrado para "EXT-99"` / `Confira o código ou limpe a busca.` / `Limpar busca` |
| Erro | `Não deu para carregar a lista.` / `Tentar de novo`. Abas e filtros continuam |
| Mais itens | 50 por vez, botão `Mostrar mais 50`. Sem rolagem infinita |

## 6. Texto longo

Substitui a regra do `layout.md` de que "quebrar é o normal": ela vale na ficha, não na lista.

| Campo | Na lista, computador | Na lista, celular | Na ficha e no painel |
| --- | --- | --- | --- |
| Código | Uma linha. Longo, corta **no meio**: `EXT-BLO…0123`. É o fim que distingue | Igual | Inteiro, `wrap-anywhere` |
| Nome de pessoa | Reticências no fim | Uma linha | Inteiro |
| E-mail | Reticências no fim | Uma linha | Inteiro, quebra antes do `@` |
| Local | Uma linha. Corta o começo e **guarda o último nível**: `Prédio admi… › 3º andar` | Até 2 linhas | Inteiro, quebra entre níveis |
| Ponto de referência | Não tem coluna. Se a busca achou por ele, aparece depois do local, na mesma linha, com reticências | Não aparece, com a mesma exceção | Inteiro, até as 120 letras |
| Problema, título | Reticências no fim | Até 2 linhas | Inteiro |
| Descrição, observação | Não aparece | Não aparece | Inteiro, largura de leitura |
| Data, número, situação | **Nunca corta** | **Nunca corta** | Inteiro |
| Botão | Nunca corta. Se o rótulo passa de 3 palavras, está errado | Igual | Igual |
| Empresa no menu | Reticências, inteiro na dica | Igual | – |

- Todo texto cortado se lê inteiro em outro lugar com um toque: painel, página ou janela. A dica (`title`) é ajuda a mais, nunca o único caminho.
- Corte no meio: o texto completo fica no nome acessível; o corte é só visual.
- **Botão não leva nome de registro.** `Inspecionar`, não `Inspecionar EXT-BLOCO-LESTE-0123`. O nome completo vai no `aria-label`.
- Toda célula com reticências precisa de `min-w-0`; toda coluna flexível, de `minmax(…, 1fr)`.

## 7. Formulários

- **Largura do campo diz o tamanho da resposta.** Janela de 640 px, duas colunas de 288. Data, número, carga e código ocupam uma; local, nome, e-mail e texto, as duas. No celular, uma coluna; dois campos muito curtos podem dividir a linha.
- **Campo não fica órfão.** Duas meias larguras por linha, ou um campo na largura toda. Se sobra um campo curto, ele mantém a meia largura só quando fecha o grupo; no meio do grupo, muda-se a ordem. Ao editar um extintor: Local; Agente e Carga; Código e selo; Ponto de referência.
- **Campo parece campo, botão parece botão.** Escolher o local é uma lista com busca, com seta à direita e o valor dentro. Botão com borda não faz o papel de campo.
- **Página de formulário:** corpo de até 720 px, alinhado à esquerda. Metade vazia só se há o que pôr nela: resumo ou prévia.
- Campo de 44 px no computador e 48 no celular. Rótulo em cima, 16 px, peso 500. Vão de 16 entre campos, 24 entre grupos.
- **Grupo** só com 3 campos ou mais. Título em 16 px, peso 600, sem caixa.
- **Obrigatório é o normal.** Marca-se só o opcional, com `Opcional` na ajuda. Sem asterisco.
- **Ajuda** só quando evita erro. Uma linha.
- **Erro** aparece ao sair do campo que a pessoa preencheu, ou ao enviar. Nunca antes de tocar nele. Vai embaixo do campo, com ícone, no lugar da ajuda. Ao enviar com erro, o foco vai para o primeiro.
- **Começar preenchido:** último local usado, próximo código, quantidade 1, data que dá para calcular.
- **Lista de opções:** até 5 e curtas, botões de escolha; de 6 a 10, lista; acima de 10, lista com busca. No celular, a lista abre em folha.
- **O principal fica sempre à direita e o `Cancelar` à esquerda dele.** Em janela, no rodapé preso. Em página, em barra presa no pé, alinhada à direita do corpo: 720 px no formulário e no checklist; em Distribuir e Cargo, que usam a largura toda, a direita da tela, no mesmo canto do botão principal do cabeçalho. No celular dividem a linha, com o principal ocupando o que sobra. Substitui a barra de hoje, com botões à esquerda.
- **A barra fica no pé da tela também em página curta.** O corpo cresce até ela. Assim o botão não muda de lugar entre um formulário e outro, nem desce quando aparece um erro. A inspeção no computador é a exceção: os botões seguem o conteúdo.
- **Barra que não cabe em uma linha no celular**, com três botões ou na ronda: o principal embaixo, na largura toda; os outros em cima, dividindo a linha por igual. Um só em cima ocupa a largura toda.
- **Erro geral**, que não é de um campo (sem internet, recusa do servidor), aparece na barra, acima dos botões: é onde a pessoa acabou de tocar.
- O botão de enviar não fica desabilitado por falta de resposta: ele envia e mostra o que falta. Só desabilita enquanto envia.
- **Nunca perder o que foi digitado.** Com algo preenchido, clique fora não faz nada, e Esc, "×", `Cancelar` e voltar perguntam: `Descartar o que você preencheu?` / `Continuar preenchendo` / `Descartar`. Essa pergunta troca o rodapé da janela; não abre outra janela por cima. Sem nada preenchido, fecham na hora.

### 7.1 O nome de cada tipo

`Item` é só a pergunta do checklist. Equipamento sempre leva o nome dele.

| Tipo | Um | Vários | No botão |
| --- | --- | --- | --- |
| Extintores | extintor | extintores | `Adicionar extintor` · `Adicionar 5 extintores` |
| Hidrantes e mangueiras | hidrante | hidrantes | `Adicionar hidrante` · `Adicionar 5 hidrantes` |
| Iluminação de emergência | luminária | luminárias | `Adicionar luminária` · `Adicionar 5 luminárias` |
| Sinalização | placa | placas | `Adicionar placa` · `Adicionar 5 placas` |
| Alarme e detecção | aparelho de alarme | aparelhos de alarme | `Adicionar aparelho` · `Adicionar 5 aparelhos` |
| Portas corta-fogo e rotas de fuga | porta ou rota | portas e rotas | `Adicionar porta ou rota`. No formulário, com o tipo escolhido: `Adicionar porta` · `Adicionar 5 portas`, ou `Adicionar rota` · `Adicionar 5 rotas` |

- São femininos: luminária, placa, porta, rota. `Nenhuma luminária cadastrada`.
- `de alarme` só cai no botão e na contagem das telas do próprio tipo, onde o título já diz. Em ronda, alerta, histórico e auditoria vai inteiro.
- **Recado, vários:** a contagem, com o nome do botão. `5 rotas adicionadas.`, `5 aparelhos adicionados.`
- **Recado, um só:** a partir da fatia 13, o código, no gênero do tipo: `EXT-025 adicionado.`, `POR-003 adicionada.` É o que a pessoa precisa para achar o equipamento e a etiqueta. Até lá, a contagem: `1 porta adicionada.`
- O título da página continua `Adicionar portas e rotas`: ele vem antes da escolha e não muda enquanto a pessoa preenche.
- `Aparelho` serve para central, detector, acionador e sirene. O nome do tipo, no menu e nas abas, não muda.

### 7.2 Cargo com lugar

Fatia 14.1. Uma pessoa pode ter vários cargos, e cada um vale na empresa inteira, em unidades ou em edificações. Hoje a tela só dá cargo na empresa inteira. Substitui a seção 5.4 do [telas-da-empresa.md](telas-da-empresa.md).

![Cargo com lugar](sistema/10-cargo-com-lugar.png)

No [tema escuro](sistema/10-cargo-com-lugar-escuro.png). Se a imagem e o texto divergirem, vale o texto.

**Onde se faz.** Em Pessoas, no "⋯" da linha, `Mudar cargo` ou `Dar cargo`. É a janela de hoje, com 640 px. Não há tela nova.

#### A janela `Cargos de Carlos Nogueira`

- Uma linha por cargo: caixa, nome, descrição. Marcar abre embaixo o campo `Onde vale`, alinhado com o nome. Desmarcar tira o cargo de todos os lugares que quem edita alcança.
- **Um lugar só na empresa** (uma unidade com uma edificação): o campo não aparece, e o cargo vale na empresa inteira, como hoje.
- **Valor inicial:** `Empresa inteira`, para quem pode dar na empresa inteira. Para os outros, vazio, com `Escolha`.
- **Fechado, o campo mostra** `Empresa inteira`, `Sede` ou `Sede, Filial Santos`. Com três ou mais, `3 lugares`, e os nomes inteiros embaixo, em `texto-suave`.
- **Aberto,** é `lista-com-busca` com caixas: `Empresa inteira`, um traço, e cada unidade com as edificações dela recuadas. À direita da unidade, `unidade toda`. A busca aparece com mais de 10 lugares. No celular abre em folha, com `Pronto`.
- Marcar `Empresa inteira` desmarca o resto. Marcar a unidade cobre as edificações dela, que ficam marcadas e presas, com `já incluído`. Quem recebe a unidade recebe também as edificações criadas depois.
- **O Master não tem `Onde vale`:** vale sempre na empresa inteira. Só o Master dá ou tira o Master, como hoje.
- **Permissão que não funciona num lugar só.** Se o cargo tiver uma, a ajuda do campo diz qual. Avisa e deixa salvar. São duas marcas, cada uma com a sua linha:
  - **Só na empresa inteira**, com qualquer unidade ou edificação escolhida: `Só valem na empresa inteira: cadastrar brigadista, editar checklists.` Com mais de três, `5 permissões deste cargo só valem na empresa inteira.`
  - **Não vale numa edificação só**, com alguma edificação escolhida sem a unidade toda: `Só vale na unidade toda ou na empresa inteira: planejar as rondas.` Hoje é só essa. Escolhida a unidade toda, a linha some.
- Lugar arquivado não é oferecido. O que a pessoa já tem num deles aparece como `Galpão 2 (arquivado)` e só pode ser tirado.
- Botões: `Cancelar` e `Salvar cargos`. Recado: `Cargos de Carlos salvos.`

| Situação | Texto |
| --- | --- |
| Marcou o cargo e não escolheu o lugar | `Escolha onde vale.`, embaixo do campo |
| Ficaria sem nenhum cargo, contando todos os lugares | `Toda pessoa precisa de pelo menos um cargo. Escolha um.` |
| O lugar foi arquivado enquanto a janela estava aberta | `Este lugar foi arquivado. Escolha outro.` |
| Outra pessoa mudou os cargos enquanto isso | O que ela mudou fica. Só vale o que mudou nesta janela |
| Vai perder o próprio `Dar e tirar cargos` | A pergunta de hoje, dizendo onde: `Depois de salvar, você não consegue mais dar e tirar cargos em Sede.` |
| Único Master com e-mail, dar o Master | Como hoje |

#### Quem só dá cargos num lugar

Pode quem tem `empresa.atribuir` naquele alcance, e continua valendo a trava: ninguém dá permissão que não tem ali.

- Vê `Mudar cargo` ou `Dar cargo` no "⋯", e a janela abre com `Você dá e tira cargos em Sede. A mudança vale na hora.` Com dois lugares, `em Sede e Galpão 2`; com mais, `em 3 lugares`.
- **Um lugar só no alcance:** não há campo. O cargo marcado diz `Vale em Sede.` **Vários:** o campo mostra só esses, sem `Empresa inteira`, e só os lugares em que ele pode dar aquele cargo.
- **PROVISÓRIO 1, o que ele vê dos outros:** os cargos que **valem** no alcance dele, tenham sido dados ali ou num lugar maior que o inclui. Cargo da empresa inteira vale na Sede, então aparece; o da unidade toda, também. Só não aparece o que vale apenas em outro lugar, e a tela não avisa que existe. Vale igual para quem só tem `brigada.ver` num lugar. Os próprios cargos, cada um vê todos.
- **O que vem de um lugar maior aparece marcado e preso:** `Já vale na empresa inteira. Você não pode mudar.` ou `Já vale na unidade toda. Você não pode mudar.` Não há o que dar ali, e tirar é com quem alcança o lugar maior.
- **PROVISÓRIO 2, o que ele pode escolher:** só os cargos que pode dar ali. Os outros não entram na janela, a não ser que a pessoa já tenha: aí aparecem presos. O Master segue a mesma regra.
- **Cargo dado ali, que ele não pode dar:** marcado e preso, com `Tem permissões que você não tem.`
- Salvar mexe só no alcance dele. O resto fica como está.
- Tirar o último que ele vê é aceito se a pessoa tiver outro cargo só em outro lugar; ela então sai da lista dele. Só o servidor sabe; se não tiver, recusa com `Toda pessoa precisa de pelo menos um cargo. Escolha um.` e a janela continua aberta. O botão não trava antes.
- Nenhum cargo que ele possa dar, e nenhum que a pessoa tenha ali: `Você não tem nenhum cargo para dar em Sede.` e só `Fechar`.
- **PROVISÓRIO 3, que pessoas ele vê:** quem tem algum cargo que vale no alcance dele, e ele mesmo. Assim toda pessoa da lista tem pelo menos um cargo à vista. Quem só tem cargo em outro prédio não aparece; o primeiro cargo ali é dado por quem alcança os dois, ou ao adicionar.

#### Como aparece

| Onde | Texto |
| --- | --- |
| Lista de Pessoas, coluna Cargo | Empresa inteira: só o cargo, `Brigadista`. Um lugar: `Brigadista · Sede`. Dois ou mais: `Brigadista · 2 lugares`. Vários cargos, com vírgula: `Auditor, Brigadista · Sede`. Uma linha, reticências no fim |
| Janela da pessoa | Um cargo por linha, com os lugares embaixo em `texto-suave`, sem cortar. `Empresa inteira` aparece escrito |
| Conta, no pé do menu | O mesmo texto da lista, dentro do menu da conta |
| Auditoria | `Brigadista dado a Carlos Nogueira em Sede`. Na empresa inteira, a frase de hoje |

- Edificações com o mesmo nome em unidades diferentes levam a unidade: `Matriz › Bloco A`.
- Os cargos da empresa inteira vêm primeiro; depois, a ordem de hoje.
- O mesmo cargo na empresa inteira e num lugar: lê-se só o maior.
- O filtro `Cargo` acha a pessoa em qualquer lugar, entre os cargos que quem olha vê. Filtrar por lugar não entra agora.
- `Sem cargo` só para quem não tem cargo em lugar nenhum.

#### Ao adicionar

Uma pessoa pode nascer só de um prédio. Adicionar pessoa, Adicionar várias e `Cargo do convite` ganham `Onde vale` embaixo de `Cargo`, na mesma largura.

- **Um** lugar: `Empresa inteira`, uma unidade ou uma edificação. Outros lugares, depois, em `Mudar cargo`.
- Aparece depois de escolher o cargo e já vem com `Empresa inteira`. Se ele não puder dar o cargo na empresa inteira, vem vazio, com `Escolha`, e o erro é `Escolha onde vale.` Nunca vai em branco: para o servidor, sem lugar quer dizer empresa inteira.
- Não aparece com um lugar só na empresa, nem com o Master.
- Trocar o cargo mantém o lugar, se o novo puder ser dado ali. Se não, volta ao valor inicial.
- A ajuda das permissões que só valem na empresa inteira é a mesma da janela.
- **Adicionar várias:** um `Cargo de todas` e um `Onde vale` para a lista inteira.
- **Convite pendente:** a lista mostra `Brigadista · Sede` desde já. `Mudar cargo` abre os dois campos.
- Quem pode adicionar não muda: continua sendo quem cadastra ou convida na empresa inteira.

**Fora desta versão:** validade do cargo (data de fim) e permissão avulsa.

## 8. Janela, painel lateral ou página

Responda na ordem. A primeira que der sim decide.

1. É só confirmar ou responder uma coisa? **Janela pequena**, 440 px.
2. É criar ou editar, com **até 8 campos à vista** e sem etapas? **Janela**, 640 px. Campos em `Mais detalhes` não contam.
3. É ver um item e agir sobre ele, vindo de uma lista? **Painel lateral**, 480 px.
4. Tem mais de 8 campos, etapas, tabela dentro ou impressão? **Página**.

| | Janela | Painel lateral | Página |
| --- | --- | --- | --- |
| Lista atrás | Escurecida e parada | Viva, clicável | Não há |
| Endereço | O da criação, quando já existe | Próprio: `?item=` | Próprio |
| Abaixo de 1280 | Igual | Por cima da lista, com sombra | Igual |
| Celular | Tela cheia; confirmação em folha | Vira página | Página |
| Esc | Fecha, com a pergunta se houver algo preenchido | Fecha | – |

- **Nunca janela sobre janela.** Escolha dentro de janela é lista com busca no próprio campo. `Escolher o local` deixa de ser janela.
- Painel sobre lista pode abrir uma janela, para editar. Painel não abre outro painel: o link leva à página.
- Todo item do painel tem página, com o mesmo conteúdo: é o que se manda por mensagem e o que a etiqueta QR abre.
- `?item=` guarda só o identificador do registro. O servidor confere empresa e permissão, como em qualquer página.
- **Página do item no computador:** conteúdo à esquerda; propriedades à direita, em 320 px. Rótulo em 132 px, valor ao lado.

## 9. Ações, confirmações e recados

- **Uma ação primária por vez.** Com painel lateral aberto, o primário é o dele, e o do cabeçalho vira secundário. Com janela aberta, só o dela conta.
- **Ações da linha** no "⋯", na ordem: abrir, editar, mudar algo, imprimir; depois um traço e as que tiram ou encerram, em `critico`. No máximo 7. A que a pessoa não pode fazer não aparece.
- Verbo e objeto: `Mudar cargo`, `Tirar da empresa`. Nunca `OK` nem `Confirmar`.
- **Confirmar só o que não se desfaz** ou atinge outra pessoa. Título é a pergunta, texto é a consequência, botão repete o verbo: `Desativar EXT-014?` / `Ele sai das rondas e dos alertas. O histórico fica.` / `Cancelar` / `Desativar`. O foco começa no `Cancelar`.
- **O que dá para desfazer não pergunta:** faz e o recado oferece `Desfazer`.
- **Recado:** embaixo ao centro, uma frase, até 2 ações, 6 s; para enquanto o ponteiro ou o foco está nele. Só sucesso. Erro fica onde aconteceu.

## 10. Medidas, cor e movimento

**Espaço:** 4, 8, 12, 16, 24, 32. Nada entre eles. 8 dentro de um controle, 16 entre campos, 24 entre grupos e na margem da página; 16 de margem no celular.

| Token | Hoje | Passa a |
| --- | --- | --- |
| `--spacing-lateral` | 16.5rem | 15rem |
| `--spacing-toque` | 2.75rem | 3rem |
| `--spacing-linha` | não existe | 2.75rem; no celular, mínimo de 4.5rem |
| `--text-lista` | não existe | 1rem. Token próprio, para a letra das listas mudar em um lugar só |
| `--spacing-faixa` | não existe | 2.25rem: cabeçalho de coluna e grupo |
| `--container-janela` | não existe | 40rem |
| `--container-painel` | não existe | 30rem |
| `--container-formulario` | 35rem | 45rem |

**Letra**

| Uso | Tamanho |
| --- | --- |
| Título do cabeçalho, da janela e do painel | 18 px, 600 (`text-subtitulo`) |
| Tudo o que se lê | 16 px (`text-corpo`) |
| Lista no computador | `text-lista` |
| Contagem, cabeçalho de coluna, nome de grupo do menu | 14 px (`text-legenda`) |
| `text-titulo`, 28 a 32 px | Só acesso e telas de estado |

**Botão**

| Tamanho | Altura | Onde |
| --- | --- | --- |
| Pequeno | 36 px | Só dentro da linha da lista, no computador |
| Médio | 40 px | Cabeçalho, barra da lista, janela e painel, no computador |
| Grande | 48 px | Celular e acesso |
| Ronda | 56 px | Ação principal da ronda, da inspeção (`Começar`, `Concluir`) e do detalhe, no celular |
| Resposta da inspeção | 64 px | `Conforme`, `Não conforme`, `Não se aplica`, em toda largura |
| Ao lado ou no lugar de um campo | A do campo: 44 px, e 48 no celular | `Buscar` ao lado da busca; `Escolher o local`, com o recuo do campo, 12 |

Largura é a do rótulo, com recuo de 16; na largura toda, só no celular. O ícone vem antes do texto. Variantes: primário (vermelho), secundário (borda), fantasma, perigo (texto `critico` e borda; cheio só na confirmação). Canto de 10 no controle e 12 na janela.

**Cor.** Vermelho da marca só em três lugares: o símbolo do produto, o botão primário e o ícone que faz o papel dele no cabeçalho do celular (`+`). `critico`, `atencao` e `ok` só para estado, sempre com ícone ou texto. Sombra só no que flutua. Lista não tem caixa.

- **Avatar com iniciais:** fundo `linha`, letra `texto`.
- **Quadrinho com ícone** (estado vazio, telas de estado): fundo `fundo-recuo`, borda `linha`, ícone `texto-suave`. Se o ícone diz um estado, usa a cor do estado: `ok` numa conclusão, `critico` num erro.
- **Marcados:** a caixa é cheia em `texto`, com o sinal em `fundo`; a escolha redonda é um anel com ponto, os dois em `texto`. Não são a ação da tela.

**Link.** Tem de parecer link sem passar o mouse. Sempre em `texto`, nunca em vermelho.

| Onde | Como |
| --- | --- |
| Dentro de frase | Sublinhado sempre |
| **Sozinho**, fora de menu ou lista: `Esqueci minha senha`, `Ver todos`, `Mudar` ao lado de um valor | Peso 500 e sublinhado sempre. Área de toque de 44 px no computador e 48 no celular |
| Onde o lugar já diz que se clica: menu, abas, caminho do cabeçalho, voltar com seta, identificador na lista | Sem sublinhado parado; ao passar o mouse, o fundo ou a cor muda |
| Ação importante | Não é link: é botão |

O sublinhado tem 1 px, em `texto-suave`, a 4 px da letra; ao passar o mouse, passa a `texto`. Botão que se parece com link segue a mesma regra: **o discreto só com texto**, como `Corrigir data`, `Deixar livre`, `Marcar tudo` e `Limpar busca`, vai em `texto`, peso 500 e sublinhado, com a altura do botão médio. O discreto com ícone, como `← Voltar ao começo` e "⋯", fica sem sublinhado.

**Movimento.** Janela: 160 ms, sobe 8 px com opacidade. Painel: 200 ms, entra 24 px da direita. Menu: 120 ms. Linha nova: fundo `ok-suave` que some em 2 s. Trocar o item do painel não anima. Com movimento reduzido, só opacidade.

**Teclado.** Tab na ordem da tela. `/` foca a busca, ↑ ↓ andam na lista, Enter abre, Esc fecha a camada de cima. `C` cria e `F` filtra ficam para depois. Atalho de letra não vale com o foco em campo. Nada se faz só pelo teclado.

## 11. Componentes

**Nascem em `src/ui`**

| Peça | O que faz |
| --- | --- |
| `barra-da-lista.tsx` | Busca, filtro, etiquetas, contagem; troca pela barra de lote |
| `filtro.tsx` | Menu de campo e valor, etiqueta removível, folha no celular |
| `lista.tsx` | Colunas, grupos, ordenação, marcar, "⋯", item do celular, esqueleto. Uma `<table>` de verdade no computador, `<ul>` no celular |
| `abas.tsx` | Links com contagem |
| `painel-lateral.tsx` | Sobre `Dialog` do Radix sem bloqueio quando há lugar; com bloqueio abaixo de 1280 |
| `propriedades.tsx` | `<dl>` de rótulo e valor, com valor editável |
| `barra-de-acoes.tsx` | Rodapé preso de página, janela e painel. Substitui `estrutura/barra.ts` |
| `lista-com-busca.tsx` | Escolha com busca: local, pessoa, cargo |
| `texto-cortado.tsx` | Corte no fim ou no meio, com o texto inteiro acessível |
| `esqueleto.tsx` | Linhas com a altura real |

**Mudam**

| Peça | Mudança |
| --- | --- |
| `botao.tsx` | `type="button"` por padrão |
| `classes-botao.ts` | Tamanhos da seção 10 |
| `cabecalho-da-pagina.tsx` | Uma linha de 56 px; `caminho`, `secundario`, `mais` e `primario` no lugar de `acoes` livres. É isso que impede o botão de passear |
| `dialogo.tsx` | Larguras 440 e 640; cabeçalho e rodapé presos; botões lado a lado à direita; proteção do que foi preenchido; tela cheia no celular |
| `caixa.tsx` | Quebra na ajuda; versão compacta para a lista |
| `campo.tsx`, `selecao.tsx`, `area-de-texto.tsx` | Altura 44 e 48; unidade dentro do campo |
| `etiqueta.tsx` | Na lista, só ícone e texto, sem fundo. Com fundo, só em ficha |
| `estado-vazio.tsx` | Sem caixa, no alto da área |
| `menu.tsx` | Traço e item de perigo |
| `recado.tsx` | Duas ações, `Desfazer` |
| `(app)/layout.tsx`, `navegacao.tsx` | Seção 4 |

**Saem:** `equipamentos/page.tsx` como página de cartões, os selects de `FiltrosNoEndereco`, a janela `Escolher o local`, `Selecionar vários`.

**Ordem de construção:** em fatias, em [sistema-fatias.md](sistema-fatias.md).

## 12. Cada tela no padrão novo, em ordem de prioridade

As três primeiras são os exemplos da seção 1.

| # | Tela | Forma | Abas | Filtros | Primário | O que mais muda |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Equipamentos e lista por tipo | Lista | Tipos | Unidade, Edificação, Local, Situação, Prazo | `Adicionar extintor` | Seção 1.1 |
| 2 | Não-conformidades e detalhe | Lista e painel | Abertas, Minhas, Sem responsável, Vencidas, Concluídas | Gravidade, Tipo, Responsável, Unidade | – | Seção 1.2 |
| 3 | Adicionar e editar equipamento | Janela | – | – | `Adicionar extintor` / `Salvar` | Seção 1.3 |
| 4 | Ronda | Página-lista | `O que falta`, `Tudo` | Pavimento | `Ler QR Code` | Progresso em uma linha no cabeçalho da lista: `2 de 3`. Pavimento é grupo, com `Vou fazer este` ou `Deixar livre` na faixa. No celular, o primário fica preso no pé, com 56 px |
| 5 | Rondas | Lista | Todas, A fazer, Atrasadas, Concluídas | Mês, Unidade, Tipo | `Planejar rondas` | As abas recortam o mês escolhido. Colunas: Ronda, Unidade, Progresso, Seus pavimentos, Fazer até. Para quem só executa, o primário é `Ler QR Code` |
| 6 | Ficha do equipamento | Painel e página | – | – | `Registrar serviço` | Propriedades à direita; histórico em linhas, 10 por vez |
| 7 | Pessoas | Lista | Todas, Convites, Suspensas | Cargo | `Adicionar pessoa` | Busca por nome, sempre à vista. Colunas: Nome, E-mail ou CPF mascarado, Cargo, Situação. `Mudar cargo` no "⋯". `Adicionar várias` no "⋯" do cabeçalho |
| 8 | Adicionar pessoa | Janela | – | – | `Adicionar pessoa` | A senha gerada aparece na mesma janela, como hoje, que só fecha por `Já anotei a senha` |
| 9 | Alertas | Lista | Todos, Vencidos, Próximos 30 dias, Sem data | Tipo, Unidade | – | Grupos por urgência; a linha abre a ficha no painel |
| 10 | Painel | Página | – | Unidade, no cabeçalho | `Ler QR Code` | `Para você hoje`, `Vencidos` e `Rondas do mês`, até 5 linhas cada e `Ver todos`. `Vencidos` são as linhas da aba Vencidos de Alertas. **O filtro de unidade vale para todos os blocos, linhas e número,** e `Ver todos` leva a unidade junto: Alertas abre na aba Vencidos, com a etiqueta `Unidade é Matriz`. Lá a aba conta todas as unidades (`12`), e a barra diz `5 de 12 vencidos`: o primeiro número é o do Painel. Sem saudação grande |
| 11 | Planejar rondas | Página | – | – | `Planejar rondas` | Etapas à esquerda; à direita, o resumo do que será criado |
| 12 | Programação | Lista | – | Tipo, Unidade | `Planejar rondas` | Busca por unidade ou tipo. Editar em janela. Programação parada some da lista, como hoje |
| 13 | Distribuir ronda | Página-lista | – | – | `Salvar` | Marcar pavimentos e `Dar para…` |
| 14 | Auditoria | Lista | – | Quem, O que, Período | – | Grupos por dia. Colunas: Hora, Quem, O que fez, Em quê. A linha abre o painel com antes e depois |
| 15 | Estrutura | Lista em árvore | – | – | `Adicionar edificação` | Unidade é grupo, edificação é linha, com nº de andares e de equipamentos. Tem busca |
| 16 | Edificação | Página | – | – | `Adicionar locais` | Locais em lista; propriedades à direita |
| 17 | Nova edificação, vários andares | Janela | – | – | `Adicionar` | Prévia dos nomes no próprio corpo |
| 18 | Cargos | Lista | – | – | `Criar cargo` | Busca por nome. Colunas: Cargo, Pessoas, Permissões (número) |
| 19 | Criar e editar cargo | Página | – | – | `Salvar` | Permissões por área, em colunas, como hoje; descrição em área de texto |
| 20 | Checklists e checklist | Lista e página | – | – | `Salvar` | "⋯" no cabeçalho também no celular |
| 21 | Etiquetas | Página | – | – | `Imprimir` | Opções à esquerda, prévia à direita |
| 22 | Adicionar várias pessoas | Página | – | – | `Adicionar 12 pessoas` | Ganha `Cancelar` |
| 23 | Inspecionar e ver inspeção | Página | – | – | Como hoje | Cabeçalho e rodapé nas medidas novas. Não mudar o fluxo |
| 24 | Acesso e leitor | Como hoje | – | – | Como hoje | Só medidas |

Abas e colunas que o banco ainda não responde só entram se o dado existir. Na dúvida, sai a aba, não o padrão.

**O que substitui no `layout.md`:** largura do menu, cabeçalho de página, tamanho do título, "quebrar é o normal", lista em cartões de 22rem, ação única como cartão e botões à esquerda. Continuam valendo: largura total sem coluna central, alvo de toque, áreas seguras, letra em 200% e as provas de lá.

Nas especificações das telas em `docs/design`, texto e regra de negócio continuam valendo. Onde a posição, a forma ou a medida divergir, vale este documento.

## 13. Como conferir

Cada tela entregue passa por esta lista, em 1920, 1440, 1280, 1024, 390 e 360, nos dois temas:

1. Nenhuma rolagem lateral e nenhum texto fora da caixa, com nome de 84 letras, código de 40 sem espaço e e-mail longo.
2. O primário está na margem direita do cabeçalho, na mesma altura das outras telas.
3. O primeiro item aparece até 240 px em 1440 e mostra 10 itens ou mais; em 390 × 844, 6 ou mais.
4. Nenhuma data, número ou situação com reticências.
5. Nada abaixo de 14 px, e nada que se lê abaixo de 16 px.
6. No celular, todo alvo com 48 px; na ronda, 56 na ação principal.
7. Botão dentro de formulário, menos o de enviar, não envia nem acende erro.
8. Formulário preenchido sobrevive a clique fora, Esc e erro do servidor.
9. Tudo se alcança por Tab, o foco se vê, e fechar devolve o foco a quem abriu.
10. Letra do navegador em 200%: nada some.
11. Vazio, carregando, erro e filtro sem resultado, vistos de verdade.

## 14. Decisões do dono

Decididas em 24/12/2026.

1. **Letra das listas no computador:** 16 px.
2. **Equipamentos** é uma tela só, com os tipos em abas.
3. **Programação e Checklists** sobem para o menu, no grupo Planejamento.
4. **Criar e editar em janela** até 8 campos à vista. Página só para o que é longo.
5. **Ctrl K e visões salvas** ficam para a segunda etapa.

## 15. O que não foi conferido

- O padrão novo no produto: as imagens são montagens. Nelas, medi 1920, 1440, 1280, 1024 e 390 px; não testei teclado nem leitor de tela.
- O botão que envia o formulário com tudo preenchido: li o código, não gravei equipamento para provar.
- A tela de editar programação, convite válido, leitor com câmera ligada, a janela `Definir responsável` e o menu da conta de perto.
- Aparelho de verdade, uso com luva e sol na tela.
- As contagens e os grupos das imagens são inventados e não vieram do servidor.
- As medidas da vistoria são de antes das mudanças em curso em `src/ui`, Pessoas e Etiquetas.
- SafetyCulture e UpKeep por dentro: só vi a ajuda pública.
