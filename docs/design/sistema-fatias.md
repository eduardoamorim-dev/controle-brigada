# Sistema da interface: construção em fatias

T-077, 24/12/2026. A ordem para levar o [sistema.md](sistema.md) ao produto. Cada fatia é uma entrega que o dono abre e vê. O que ela mostra está escrito antes de começar.

## Regras

- **Uma fatia por vez para o dono.** A próxima pode estar em construção; não vai para ele antes da resposta da anterior.
- **Peça nova nasce dentro de uma tela**, nunca sozinha. Componente sem tela não se vê e não se testa.
- **Peça que está em todas as telas troca em todas na mesma fatia.** Meio app com cabeçalho novo parece mais quebrado do que o de hoje.
- Cada fatia sai com a lista da seção 13 do `sistema.md` conferida nas telas que ela toca.
- O pedido ao servidor (S1 a S8) fica pronto **antes** da fatia que o usa.

**O que espera o dono.** As perguntas são as da seção 14 do `sistema.md`. "Rumo" é o sim dele às três telas de exemplo.

| Pergunta | Trava |
| --- | --- |
| Rumo | Da fatia 3 em diante. Sem o sim, dá para construir, não para entregar |
| 1. Letra de 16 ou 15 | Nada. Construir com 16; mudar são dois tokens |
| 2. Equipamentos com abas | Fatia 10 |
| 3. Programação e Checklists no menu | Fatia 16. Até lá, ficam no "⋯" de Rondas |
| 4. Criar e editar em janela | Fatias 13 e 14 |
| 5. Ctrl K e visões salvas | Nada. Ficam fora desta ordem |

## A ordem

| # | Fatia | O dono vê | Servidor | Espera |
| --- | --- | --- | --- | --- |
| 0 | Consertos | Nada vaza, nada envia sozinho | – | – |
| 1 | Medidas | Botões e campos menores e iguais em todo o app; vermelho só na ação | – | – |
| 2 | Rodapé de formulário | `Salvar` e `Cancelar` no mesmo canto em todo formulário | – | – |
| 3 | Cabeçalho | Título e botão principal no mesmo lugar em todas as telas | – | Rumo |
| 4 | Menu | Menu estreito em grupos; no celular, o nome da tela no alto | – | Rumo |
| 5 | Lista, em Pessoas | A primeira lista de verdade | – | Rumo |
| 6 | Busca e filtro, em Pessoas | A barra única, com etiquetas | – | Rumo |
| 7 | Extintores e os outros tipos | 12 à vista em vez de 3 | S1 | Rumo |
| 8 | Não-conformidades | Lista por situação, com abas | S2 | Rumo |
| 9 | Painel lateral | Ver e resolver sem sair da lista | – | Rumo |
| 10 | Equipamentos em uma tela | Tipos em abas; some a página de cartões | S3 | 2 |
| 11 | Marcar várias | Mover e imprimir em lote | S4 | Rumo |
| 12 | Janelas | Todas com cabeçalho e rodapé iguais; nada se perde | – | Rumo |
| 13 | Adicionar e editar equipamento | O formulário do exemplo 3 | S5 | 4 |
| 14 | Adicionar pessoa e edificação | Janela no lugar da página | – | 4 |
| 15 | Ronda no celular | O primeiro pavimento sem rolar | – | Rumo |
| 16 | Rondas, Programação, Checklists | Três listas iguais | – | 3, só para o menu |
| 17 | Alertas e Painel | O que é urgente em linhas curtas | S6 | Rumo |
| 18 | Estrutura, Edificação, Cargos | Listas com busca | S7 | Rumo |
| 19 | Auditoria | Lista por dia, com painel | S8, se preciso | Rumo |
| 20 | Páginas longas | Planejar, Distribuir, Checklist, Cargo, Etiquetas | – | Rumo |
| 21 | Acabamento | Inspecionar, acesso, leitor; sobra velha apagada | – | Rumo |

**Enquanto o dono não responde:** Esguicho entrega a 0 e constrói a 1 e a 2; o coordenador decide se elas entram antes do sim. Depois, prepara a 5 e a 6 para mostrar. Mangote faz S1 e S2. Nada disso depende das cinco perguntas, e se perde pouco se o rumo mudar.

## Fatias uma a uma

### 0. Consertos

Os cinco da seção 2.1. O do `Botao` já foi corrigido, com o terceiro caso, `Tentar de novo` na janela Mover.
**Pronta quando:** as três larguras do botão de Portas, a ronda em 390 com código longo e a janela `Mudar cargo` com descrição sem espaço passam sem vazar; a descrição do cargo é área de texto.

### 1. Medidas

- Tokens da seção 10. Os de lista podem entrar já, com 16 px e 44 px.
- `classes-botao.ts` com 36, 40, 48 e 56. Em `campo`, `selecao` e `area-de-texto`, 44 no computador e 48 no celular.
- Link e voltar em `texto`; vermelho só no botão primário.
- **Não muda:** lugar de nada.

**Pronta quando:** nenhuma tela tem altura de botão ou campo escrita à mão, e no celular todo alvo tem 48 px.

### 2. Rodapé de formulário

- Nasce `barra-de-acoes.tsx` no lugar de `estrutura/barra.ts`, que cinco telas usam: Equipamento, Checklist, Planejar, Distribuir e Ronda. As páginas de formulário com botão solto no corpo passam a usá-la.
- `Cancelar` à esquerda, principal à direita, encostados na direita do corpo. No celular dividem a linha.
- `Adicionar várias pessoas` ganha `Cancelar`.
- O recado continua acima da barra.

**Pronta quando:** o botão de salvar está no mesmo ponto em todos os formulários de página.

### 3. Cabeçalho

- `cabecalho-da-pagina.tsx` troca `acoes` livres por `caminho`, `mais`, `secundario` e `primario`. São cerca de 30 usos: a peça aceita os dois formatos enquanto se migra, e o antigo sai no fim **desta** fatia.
- Uma linha de 56 px. Sai o subtítulo; o que era contagem vai para junto da lista, e o que era explicação, para o estado vazio.
- `Imprimir etiquetas` sobe para o cabeçalho. Em Rondas, `Planejar rondas` é o primário; `Programação` e `Checklists` entram no "⋯".
- No celular ainda aparece abaixo da barra da empresa, até a fatia 4. Por isso a 3 e a 4 vão ao dono em dias seguidos.

**Pronta quando:** com as telas abertas lado a lado em 1440, o primário cai no mesmo ponto em todas.

### 4. Menu

- 240 px, três grupos, ativo neutro. `Buscar ou ir para` **não** entra: ainda não busca.
- `Programação` e `Checklists` ainda não entram (pergunta 3). O grupo Planejamento só nasce com eles.
- Celular: a barra do alto passa a ser o cabeçalho da página, com ☰ ou ←. Empresa e conta vão para a gaveta.
- Contagem ao lado de `Alertas` só se vier de uma leitura que a moldura já faz. Não vale uma consulta por página.

**Pronta quando:** as duas barras do celular viraram uma, e quem tem poucas permissões não vê grupo vazio.

### 5. Lista, em Pessoas

Pessoas primeiro porque todos os dados já estão na tela: dá para acertar a peça sem esperar servidor.

- Nascem `lista.tsx`, `texto-cortado.tsx` e `esqueleto.tsx`: colunas, ordenação, "⋯", item de celular.
- Tabela até a lista ter 560 px; abaixo, item. Em 1024 deixa de virar cartão.
- `Mudar cargo` vai para o "⋯". `Reenviar convite` fica na linha.
- A busca e o filtro de hoje continuam por enquanto.

**Pronta quando:** 10 pessoas ou mais à vista em 1440 × 900 e 6 ou mais em 390 × 844, com os nomes longos da empresa de teste.

### 6. Busca e filtro, em Pessoas

- Nascem `barra-da-lista.tsx`, `filtro.tsx` e `abas.tsx`. Abas: Todas, Convites, Suspensas.
- Um valor por filtro nesta primeira versão, como o servidor aceita hoje. Dois valores no mesmo campo ficam para depois da 21.
- `Exibir` não entra: só faz sentido quando houver mais de uma ordem no servidor.
- O texto da busca não vai para o endereço.

**Pronta quando:** filtrar, tirar pela etiqueta, limpar e voltar da ficha funcionam só com o teclado e só com o dedo.

### 7. Extintores e os outros tipos

- A lista nova nas seis páginas de tipo que já existem. A página de cartões continua até a fatia 10.
- Sem o S1 pronto, a lista entra sem grupos e com a contagem simples. Não inventar número no navegador: ele só conhece a página carregada.
- Marcar várias continua como hoje até a fatia 11.

**Pronta quando:** 10 ou mais à vista em 1440 × 900, e nenhuma linha cresce com ponto de referência de 120 letras.

### 8. Não-conformidades

- Abas com contagem, grupos por situação, gravidade em ícone com nome.
- Some o botão `Buscar`, e a busca sai do endereço.
- Clicar ainda abre a página.

### 9. Painel lateral

- Nascem `painel-lateral.tsx` e `propriedades.tsx`. Primeiro em Não-conformidades; na mesma fatia, a ficha do equipamento.
- `?item=` no endereço. A página lê a ficha no servidor com a mesma função de hoje, que já confere empresa e alcance.
- Anterior e próximo andam só pelo que está carregado.
- A página do item usa o mesmo conteúdo, com propriedades à direita. No celular, "⋯" sobe para o cabeçalho.

**Pronta quando:** dá para definir responsável de três não-conformidades seguidas sem sair da lista, e o endereço copiado abre igual para outra pessoa com acesso.

### 10. Equipamentos em uma tela

- Abas por tipo no lugar da página de cartões. `/equipamentos` abre a primeira aba com equipamento, ou `Todos` se o S3 estiver pronto.
- Os endereços de cada tipo continuam valendo: as etiquetas e os links já enviados dependem deles.

**Se o dono disser não:** a página de cartões vira uma lista de seis linhas com as contagens que já existem, e o resto da ordem não muda.

### 11. Marcar várias

- Caixa em toda linha e barra de lote. Some `Selecionar vários`.
- Só no computador. `Marcar os 124` só com o S4; antes dele, marca-se o que está carregado e a barra diz isso.

### 12. Janelas

- `dialogo.tsx`: larguras 440 e 640, cabeçalho e rodapé presos, botões à direita, tela cheia no celular, proteção do que foi preenchido. São 28 arquivos com janela: a peça muda por dentro, e cada uso só passa os botões para o rodapé.
- As confirmações ganham o foco em `Cancelar`.

**Pronta quando:** clique fora, Esc e erro do servidor não apagam nada em nenhuma janela com campo.

### 13. Adicionar e editar equipamento

- Nasce `lista-com-busca.tsx`, com o Local. Some a janela `Escolher o local`.
- **Se o dono disser não à janela:** a mesma ordem de campos e a mesma lista de locais, na página, com a barra da fatia 2. O S5 serve aos dois casos.

### 14. Adicionar pessoa e edificação

Adicionar pessoa, nova edificação, vários andares, editar programação. Mesmas ações do servidor, em janela. A senha gerada continua aparecendo uma vez e só fecha por `Já anotei a senha`.

### 15. Ronda no celular

A tela do brigadista. Se o dono quiser ver o celular antes, esta fatia pode subir para logo depois da 6: não depende das outras.

- Progresso em uma linha, filtros atrás do botão, pavimento como faixa com `Vou fazer este`.
- `Ler QR Code` preso no pé, 56 px. Botão `Inspecionar` sem o código no rótulo.

**Pronta quando:** o primeiro pavimento aparece até 240 px em 390 × 844. Hoje são 540.

### 16 a 21

- **16. Rondas, Programação, Checklists.** Os dados já vêm inteiros; busca, filtros e abas são no navegador. Com o sim à pergunta 3, os dois últimos sobem para o menu.
- **17. Alertas e Painel.** O Painel reaproveita as linhas de Alertas, até 5 por bloco.
- **18. Estrutura, Edificação, Cargos.** Some `Ver locais`. Cargos mostra o número de permissões, não a lista.
- **19. Auditoria.** O detalhe, que hoje é janela, passa ao painel lateral.
- **20. Páginas longas.** Duas áreas quando há resumo ou prévia; uma quando não há.
- **21. Acabamento.** Inspecionar e acesso só nas medidas. Apagar o que ninguém mais usa: selects de filtro, cartões, classes antigas. Vistoria completa de todas as telas.

## O que se pede ao servidor

Levantado lendo as consultas em 24/12/2026. Vale para todos: empresa pela sessão, alcance de quem pede, filtro torto do navegador tratado como hoje, e medida de tempo com o banco grande, porque essas listas já deram trabalho.

| # | Para | Hoje | Pedido |
| --- | --- | --- | --- |
| S1 | 7 | `listarEquipamentos` já ordena pelo mais grave e devolve `contagens`, mas quem tem um prazo vencido e outro sem data conta nas duas | `grupos`: vencido, breve, sem data, em dia, sem prazo. Cada equipamento em um só, pela mesma regra da ordem. E o total sem filtro, para `21 de 24`. O grupo de cada linha vem com ela |
| S2 | 8 | `listarNaoConformidades` já filtra por minhas, vencidas e sem responsável, e conta cada uma. Ordena por atraso e gravidade, sem separar a situação. A busca vai no endereço | Situação antes na ordem: aberta, em atendimento. Contagem das concluídas. Total com o filtro aplicado. Uma ação de leitura para busca e `Mostrar mais`, como a de Equipamentos, para o texto sair do endereço |
| S3 | 10 | A lista exige um tipo. `resumoPorTipo` já dá as contagens das abas | Tipo opcional, com ordem estável entre tipos. As contagens das abas acompanhando os filtros de lugar, como já fazem |
| S4 | 11 | O lote recebe os ids marcados | Os ids de tudo o que o filtro alcança, com teto e com aviso quando passa dele. Cada ação continua conferindo item por item. Conferir o teto de hoje em mover e em etiquetas |
| S5 | 13 | `locaisDaEdificacao` traz a árvore de um prédio por vez | Procurar local por texto em todos os prédios em que a pessoa pode cadastrar: até 20, com o caminho completo. Sem texto, os primeiros da estrutura |
| S6 | 17 | `listarAlertas` pagina e conta vencidos, atrasados e próximos | Contagem por aba, com `Sem data`, e o grupo de cada linha. Conferir se as contagens de hoje já bastam antes de escrever outra |
| S7 | 18 | `estruturaDaEmpresa` traz pavimentos, setores e áreas | Quantos equipamentos em uso há em cada edificação, só no que a pessoa vê. É opcional: sem ele, a coluna não entra |
| S8 | 19 | A lista e o detalhe existem | Nada previsto. Só se o painel precisar abrir o registro pelo endereço |

**Mais tarde, fora destas fatias:** escolher a ordem e o agrupamento (`Exibir`), mais de um valor por filtro, procurar equipamento pelo nome do local, visões salvas, Ctrl K e `Desfazer`. Nenhuma peça deve mostrar o controle antes de ele funcionar.

**Pessoas, Cargos, Rondas, Programação e Checklists não pedem nada:** a consulta de hoje já traz a lista inteira. Se uma empresa passar de algumas centenas de pessoas, Pessoas vai precisar de páginas; não é agora.

## Não conferido

- O tempo de cada fatia: não estimei.
- O código das ações de lote e de etiquetas foi olhado por cima; o S4 precisa da leitura do Mangote.
- Ainda não vi no navegador as correções recentes do Esguicho. As medidas "hoje" são da vistoria da T-075.
