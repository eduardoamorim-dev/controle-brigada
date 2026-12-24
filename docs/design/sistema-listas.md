# Listas: medida e estado das fatias 5 a 8

T-080, 24/12/2026. Detalha Pessoas, busca e filtro, Extintores e Não-conformidades. A regra geral está em [sistema.md](sistema.md), seções 5 e 6; a ordem, em [sistema-fatias.md](sistema-fatias.md). Se algo aqui divergir da imagem, vale o texto.

"Largura da lista" é a da área ao lado do menu, medida por `@container`. Em 1440 ela tem 1200 px; em 1280, 1040; em 1024, 784; com o painel lateral aberto, 480 a menos.

## 1. O que vale para as quatro

### Empilhamento

| Faixa | Altura no computador | Altura no celular | Presa no alto |
| --- | --- | --- | --- |
| Cabeçalho | 56 | 56 | Sempre |
| Abas | 44 | 52 | Só no computador |
| Barra | 56, cresce se as etiquetas quebrarem | 64 | Sempre |
| Cabeçalho de coluna | 36 | não existe | Só no computador |
| Grupo | 36 | 40 | Não |
| Linha | 44 | no mínimo 72 | – |

- As faixas presas têm fundo `fundo` opaco e borda de baixo `linha`. A soma delas é o recuo de rolagem (`scroll-margin`) de qualquer linha que receba foco: nada focado fica escondido.
- Recuo lateral de 24 px no computador e 16 no celular, igual no cabeçalho, na barra e na linha: o título, a busca e a primeira coluna começam no mesmo ponto. As abas começam 8 px antes, para o texto da primeira alinhar.
- 16 px entre colunas. A lista vai de borda a borda da área, sem cartão, sem canto arredondado e sem sombra.

### Letra e cor da linha

| Parte | Letra | Cor |
| --- | --- | --- |
| Identificador (nome, código, problema) | 16, peso 500 | `texto` |
| O que é, cargo, próximo prazo | 16 | `texto` |
| Local, contato, número, responsável, data comum | 16 | `texto-suave` |
| Situação ou data que pede atenção | 16 | `atencao` ou `critico`, com palavra ou ícone |
| Cabeçalho de coluna | 14, peso 500 | `texto-suave`; a coluna ordenada, `texto` |
| Nome do grupo | 16, peso 500 | `texto`, com o ícone de 18 px na cor do estado |
| Contagem do grupo e da aba | 14 na aba, 16 no grupo | `texto-suave` |

### Linha

- Parada: fundo `fundo`. Mouse em cima: `fundo-recuo`, em 120 ms. Pressionada: `linha`. Marcada: `fundo-recuo`. Recém-criada: `animate-acender`, como hoje.
- Foco: o contorno do projeto em volta da linha inteira, para dentro (`outline-offset: -2px`), para não ser cortado.
- O link é o identificador, estendido à linha. O botão da linha e o "⋯" ficam por cima e não abrem o item.
- "⋯": área de 40 × 40 no computador e 48 × 48 no celular, ícone de 18. Nome: `Mais ações de EXT-014`. Com o menu aberto, a linha mantém o fundo do mouse em cima.
- Célula vazia mostra `–` em `texto-suave`, com `sr-only` "sem cargo", "sem local" e assim por diante.

### Marcação

- Uma só `<table>` por lista, com `<caption class="sr-only">` igual ao nome da tela. Um `<tbody>` por grupo, e o grupo em `<th scope="rowgroup">` que ocupa todas as colunas. Se a tabela for desenhada com `grid`, manter os papéis (`role`) de tabela, linha e célula.
- No celular é `<ul>`, com o nome do grupo em `<h2>`. Só uma das duas existe na página por vez, para o leitor de tela não ler tudo dobrado.
- Coluna que some por falta de largura some de verdade (`hidden`), inclusive o título.

### Corte no meio

O identificador longo vira dois pedaços na mesma linha: o começo, que encolhe com reticências, e o fim, que não encolhe. No código, o fim são os **4 últimos caracteres**. No local, é o **último nível**, com no máximo 60% da célula; passou disso, ele também ganha reticências. Assim o corte acompanha a largura, sem contar letras. O texto inteiro vai no nome acessível e na dica.

### Estados

| Estado | Medida |
| --- | --- |
| Primeira carga | Depois de 200 ms: cabeçalho e abas reais; barra com os controles desligados; 8 linhas de 44 px (6 de 72 no celular) com traços de 12 px de altura em `linha`, larguras de 60, 40, 70 e 50% da coluna. `aria-busy`, e "Carregando" para o leitor de tela. Sem faixa de grupo |
| Trocando filtro, aba ou busca | A lista atual em 60%, clicável. A contagem mantém o número antigo até chegar o novo |
| Mostrar mais | Rodapé da lista, 24 px acima e abaixo: botão secundário `Mostrar mais 50`, à esquerda. Carregando, o botão gira e a lista não muda. Ao chegar, o foco vai à primeira linha nova. Se o grupo continua, as linhas entram nele |
| Sem internet | Aviso de erro entre a barra e a lista, com `Tentar de novo`. O que já estava na lista fica |
| Vazio | A 48 px do alto da área, alinhado à esquerda no recuo da lista: quadrinho de ícone de 40 px, título de 18, frase de 16 em até 36rem e botão. 12 px entre eles |

No vazio de verdade não aparecem abas, barra nem cabeçalho de coluna, e o botão fica só no vazio: o primário do cabeçalho some. Com filtro ou busca sem resultado, abas e barra continuam.

## 2. Fatia 5: a lista, em Pessoas

![Pessoas](sistema/6-pessoas.png)

A imagem já mostra as abas e a barra da fatia 6. Na 5, entre o cabeçalho e a lista ficam a busca e o `Cargo` de hoje, em uma linha.

### Cabeçalho

`Pessoas`. À direita, "⋯" com `Adicionar várias` e o primário `Adicionar pessoa`. No celular, os dois viram ícones. Quem não pode adicionar não vê nenhum.

### Colunas

| Coluna | Largura | Conteúdo | Ordena |
| --- | --- | --- | --- |
| Pessoa | `minmax(9rem, 1.3fr)` | Nome, reticências no fim | Sim, é a ordem inicial |
| E-mail ou CPF | `minmax(10rem, 1.4fr)` | `ana@exemplo.test` ou `CPF ***.375.813-**`. Só para quem o servidor manda; sem nenhum contato, a coluna não existe | Não |
| Cargo | `minmax(8rem, 1fr)` | `Brigadista, Auditor`; em uma unidade só, `Brigadista (em uma unidade)`. Na fatia 14.1 passa a dizer onde: `Brigadista · Sede` ([sistema.md, 7.2](sistema.md#72-cargo-com-lugar)) | Sim |
| Situação | `14.5rem` | Ver abaixo | Não |
| Pendência, sem título visível | `7rem` | `Reenviar` ou `Nova senha`. A coluna só existe se alguma linha tiver um | Não |
| Ações, sem título visível | `2.5rem` | "⋯" | Não |

| Largura da lista | O que some |
| --- | --- |
| Menos de 960 | E-mail ou CPF |
| Menos de 768 | O botão de pendência, que passa a ser o primeiro item do "⋯" |
| Menos de 640 | Vira item de celular |

### Grupos

| Grupo | Quem entra | Ícone |
| --- | --- | --- |
| `Precisam de atenção` | O mesmo critério de hoje (`precisa`): sem cargo, convite que não saiu ou venceu, senha vencida e os outros de `PENDENTES` | `circle-alert`, `atencao` |
| `Ainda não entraram` | Com cargo, e `Convite enviado` ou `Falta o primeiro acesso` | `clock`, `texto-suave` |
| `Ativas` | `Ativa`, com cargo | `circle-check`, `ok` |
| `Suspensas` | `suspenso`, com ou sem cargo | `ban`, `texto-suave` |

Suspensa vai sempre para `Suspensas`; as outras entram no primeiro grupo que servir. A imagem não tem ninguém em `Ainda não entraram`, por isso ele não aparece nela. A ordenação vale dentro de cada grupo. Um grupo só na tela: a faixa continua, para a lista não mudar de cara ao filtrar.

### Situação

Ícone de 18 e texto, sem fundo.

| Situação | Texto | Cor |
| --- | --- | --- |
| Ativa | `Ativa`, sem ícone | `texto-suave` |
| Sem cargo | `Sem cargo`. Vence "Ativa" e "Convite enviado"; perde para as outras | `atencao` |
| Falta o primeiro acesso | `Falta o primeiro acesso` | `texto-suave` |
| Convite enviado | `Convite enviado` | `texto-suave` |
| Convite vencido | `Convite vencido` | `atencao` |
| Convite não saiu | `O convite não saiu` | `atencao` |
| Senha vencida | `A senha provisória venceu` | `atencao` |
| Suspensa | `Suspensa` | `texto-suave` |

### Botão de pendência e "⋯"

- `Reenviar`: convite vencido ou que não saiu. `Nova senha`: senha provisória vencida. Botão pequeno, 36 px, secundário. Nome para o leitor de tela: `Reenviar convite para Diego Ramos`, `Gerar nova senha para Maria Aparecida`.
- `Reenviar` enviando: gira no lugar do texto, mesma largura. Deu certo: `Convite reenviado para Diego Ramos.` no recado, como hoje. Recusa: aviso acima da lista, como hoje.
- "⋯", nesta ordem e só o que a pessoa pode: `Mudar cargo` ou `Dar cargo`, `Reenviar convite`, `Gerar nova senha provisória`, `Reativar acesso`, traço, `Suspender acesso` e `Cancelar convite` em `critico`. O que já está como botão na linha não se repete.
- As janelas e os textos de confirmação são os de hoje.

### Clicar na pessoa

Abre uma janela de 440 px com o nome inteiro como título e as propriedades: `E-mail` ou `CPF` (mascarado), `Cargo`, com a unidade quando houver, e `Situação`. Rodapé: `Fechar` e, se puder, `Mudar cargo` (secundário), que fecha esta e abre a outra. É onde se lê inteiro o que a lista cortou. Sem dado novo: tudo já está na tela.

### Celular

Item de 72 px, ou 100 com pendência, com 12 px em cima e embaixo:

1. Nome, peso 500, uma linha.
2. Cargo, `texto-suave`, uma linha. Sem cargo, o e-mail ou CPF.
3. Situação, só quando não é `Ativa`.

"⋯" à direita, no meio da altura. O botão de pendência não aparece na linha: é o primeiro item do "⋯".

### Vazios

| Caso | Título | Frase | Botão |
| --- | --- | --- | --- |
| Só você, e pode adicionar | `Sua brigada começa aqui` | `Convide por e-mail ou crie o acesso com CPF.` | `Adicionar pessoa` e, ao lado, `Adicionar várias` |
| Só você, sem poder | `Ainda não há outras pessoas` | `Quem administra a empresa pode adicionar.` | – |
| Busca | `Nenhuma pessoa encontrada` | `Confira o nome ou limpe a busca.` | `Limpar busca` |
| Cargo | `Ninguém tem este cargo` | `Escolha outro cargo ou veja todo mundo.` | `Ver todas as pessoas` |
| Aba Convites | `Nenhum convite esperando` | `Quem você convidar por e-mail aparece aqui até aceitar.` | – |
| Aba Suspensas | `Ninguém suspenso` | `Quem perder o acesso aparece aqui.` | – |

Só você na lista: a sua linha aparece e o vazio vem embaixo dela.

### Foco

O de hoje continua: ao cancelar um convite, o foco vai ao "⋯" da linha que subiu; sem linhas, ao título. Janela fechada devolve o foco ao "⋯" ou ao botão que a abriu.

## 3. Fatia 6: busca e filtro, em Pessoas

![Filtro no computador e no celular](sistema/7-filtro.png)

A imagem usa Extintores porque lá há mais de um filtro. A peça é a mesma.

### Abas

`Todas`, `Convites` (enviado, vencido ou que não saiu) e `Suspensas`. Endereço: nada, `?aba=convites`, `?aba=suspensas`. Valor desconhecido cai em `Todas`. Aba com zero continua na tela, com o `0`. Trocar de aba mantém o filtro e a busca.

| Medida | Computador | Celular |
| --- | --- | --- |
| Altura da aba | 32, em faixa de 44 | 40, em faixa de 52 |
| Recuo lateral | 10 | 12 |
| Entre abas | 4 | 4 |

Parada: `texto-suave`. Mouse em cima: `texto`. Ativa: fundo `linha`, `texto`, peso 500. Contagem a 6 px do nome.

### Barra

| Peça | Medida |
| --- | --- |
| Busca | 280 × 40; no celular ocupa o que sobra, 48 de altura. Lupa de 18 à esquerda, a 12 px da borda. Com texto, "×" de 32 px à direita: `Limpar busca` |
| `Filtro` | 40 de altura, secundário, ícone `list-filter`. No celular, 48 × 48 só com o ícone; com filtro ligado, o número ao lado e nome `Filtros, 1 ligado` |
| Etiqueta | 32 de altura, borda `linha-forte`, canto 10. Campo e `é` em `texto-suave`, valor em `texto`. Valor com no máximo 160 px e reticências |
| `Limpar` | Botão discreto. Tira todos os filtros, não a busca |
| Contagem | À direita, `texto-suave` |
| Entre peças | 8 |

- Quando as etiquetas não cabem, a barra quebra de linha com 8 px entre elas. A contagem quebra junto e continua à direita.
- **Busca em Pessoas:** por nome e e-mail, sem diferença de acento nem de maiúscula, no navegador, a cada tecla. Rótulo `Nome ou e-mail`; para quem não vê contato, `Nome`. Aparece sempre, até com duas pessoas. O texto não vai para o endereço nem fica guardado.
- **Esc** no campo com texto: limpa e continua no campo.
- **Contagem:** `13 pessoas`, `1 pessoa`; com busca ou filtro, `4 de 13 pessoas`. O segundo número é o da aba. O leitor de tela ouve o número depois de 500 ms parado.

### Menu do filtro no computador

- Caixa de 280 px, 8 de recuo, canto 12, encostada na esquerda do botão, 8 px abaixo. Altura máxima de 360, com rolagem só na lista de opções.
- **Um filtro só, como em Pessoas:** o botão diz `Cargo` e abre direto nos valores.
- **Mais de um:** abre nos campos, cada um com `›`. Escolher troca o conteúdo da mesma caixa pelos valores, com `← Edificação` no alto. Na imagem as duas aparecem lado a lado só para mostrar.
- Opção: 40 de altura, sinal de escolhido à esquerda, texto em uma linha com reticências. A escolhida vem com o sinal, na ordem normal.
- Mais de 10 opções: campo `Procurar edificação` no alto, já com o foco. Nada achado: `Nada com esse nome.`
- Escolher fecha a caixa, aplica e devolve o foco ao botão. Escolher de novo a opção marcada tira o filtro.
- Clicar no valor da etiqueta abre direto nos valores daquele campo, embaixo da etiqueta. O "×" tira e leva o foco para a etiqueta seguinte ou, sem ela, para o botão do filtro.
- Teclado: ↑ ↓ andam, Enter escolhe, ← ou Backspace com o campo vazio volta aos campos, Esc fecha tudo. É lista de opções (`listbox`), não menu de ações: precisa aceitar digitação.

**Cargo:** `Sem cargo` primeiro, depois os cargos na ordem que já vem. Etiqueta: `Cargo é Brigadista`; `Cargo é Sem cargo` lê mal, então essa diz só `Sem cargo ×`. O endereço continua `?cargo=`.

### Folha de filtros no celular

- Sobe do pé, canto 12 em cima, altura do conteúdo até 85% da tela. Título `Filtros` e fechar.
- Um campo por filtro, 48 de altura, 16 entre eles, com a lista do próprio aparelho.
- Cada escolha vale na hora, e o botão mostra o resultado: `Ver 21 extintores`, `Ver 1 pessoa`. Com zero: `Nenhum resultado`, desligado. Procurando: o número antigo, em 60%.
- `Limpar` volta tudo ao começo e não fecha.
- Não há etiquetas no celular: o número no botão avisa.

## 4. Fatia 7: Extintores e os outros tipos

![Extintores antes das abas](sistema/8-extintores-sem-abas.png)

### Cabeçalho

- `Equipamentos › Extintores`, com `Equipamentos` levando aos cartões, que existem até a fatia 10. No celular, ← e `Extintores`.
- "⋯": `Selecionar vários` e `Imprimir etiquetas`. Secundário: `Ler QR Code`. Primário, pelo tipo: `Adicionar extintor`, `Adicionar hidrante`, `Adicionar luminária`, `Adicionar placa`, `Adicionar aparelho`, `Adicionar porta ou rota` ([nomes](sistema.md#71-o-nome-de-cada-tipo)).
- No celular: "+" e o leitor em ícones; "⋯" não aparece, porque as duas ações são de computador.
- Sem abas nesta fatia. Somem os botões `6 sem data`: os grupos dizem isso.

### Colunas

| Coluna | Largura | Conteúdo |
| --- | --- | --- |
| Marcar | `1.125rem` | Só com `Selecionar vários` ligado, até a fatia 11. Na imagem ela já aparece |
| Código | `minmax(7.375rem, 1.1fr)` | Corte no meio |
| O que é | `minmax(6.875rem, 1fr)` | `descrever()`: `CO₂, 6 kg` |
| Local | `minmax(9.375rem, 2.2fr)` | Edificação e caminho, guardando o último nível. Em manutenção, começa por `Em manutenção · `, em `texto` |
| Próximo prazo | `minmax(8.5rem, 1fr)` | O prazo que deu o grupo: `Recarga`. Se dois empatam no mais grave, o de data mais antiga; sem data, o primeiro |
| Quando | `minmax(11.75rem, 1.2fr)` | `Venceu em 02/12/2026`, `Vence em 04/01/2027`, `Vence hoje`, `Sem data` |
| Ações | `2.5rem` | "⋯" |

Nenhuma ordena: a ordem é a do servidor, o mais grave primeiro. Título de coluna sem seta e sem clique.

| Largura da lista | O que muda |
| --- | --- |
| Menos de 960 | Some `O que é` |
| Menos de 784 | Some `Próximo prazo` |
| Menos de 640 | `Quando` fica curto, `02/12/2026`, em `7rem`; somem as caixas de marcar |
| Menos de 560 | Vira item de celular |

O grupo já diz `Vencido`, por isso a data curta pode vir sem a palavra. O nome acessível leva o texto inteiro.

### Grupos

Do servidor: `item.grupo` e `grupos`.

| Valor | Nome | Ícone e cor |
| --- | --- | --- |
| `vencido` | `Vencido` | `circle-alert`, `critico` |
| `breve` | `Vence em até 30 dias` | `clock`, `atencao` |
| `sem_data` | `Sem data` | `circle-help`, `atencao` |
| `em_dia` | `Em dia` | `circle-check`, `ok` |
| `sem_prazo` | `Sem prazo` | `minus`, `texto-suave` |

- A coluna `Quando` segue a cor do grupo nos três primeiros e `texto-suave` nos outros.
- **Recém-adicionados:** grupo próprio no alto, `Adicionados agora`, ícone `plus`, `texto-suave`. Some ao filtrar, buscar ou sair, como hoje. Eles não se repetem embaixo, e os outros grupos mantêm a contagem do servidor.
- **Tipo sem prazos** (`temPrazo` falso): sem grupos e sem as colunas de prazo. O filtro Prazo também não existe.
- **Filtro Situação = Retirados:** sem grupos. `Próximo prazo` mostra `–`, `Quando` mostra `Fora de uso`, e não há "⋯".

### Contagem

`24 extintores` com `totalSemFiltro`; com busca ou filtro, `21 de 24 extintores` com `total` e `totalSemFiltro`. Com Retirados, `3 extintores retirados`, sem o "de", a não ser que haja outro filtro junto.

### Busca e filtros

- Rótulo `Código, referência ou selo`. No servidor, 300 ms depois da última tecla, como hoje.
- **Achou pelo ponto de referência:** se o texto está na referência e não no código, o local ganha ` · ` e a referência, com reticências no fim. No celular, idem, dentro das 2 linhas. **Achou pelo selo:** nada extra na linha.
- Campos, nesta ordem: Unidade (só com mais de uma), Edificação, Local (só depois de escolher a edificação), Situação, Prazo.
- Trocar a unidade tira edificação e local que não são dela; trocar a edificação tira o local.
- Situação: `Em uso`, `Em manutenção`, `Retirados`. Sem escolha vale "em uso e em manutenção", sem etiqueta. Na folha do celular, a primeira opção é `Em uso e em manutenção`.
- Prazo: `Vencido`, `Vence em até 30 dias`, `Sem data`, `Em dia`. Os nomes são os dos grupos, para a pessoa reconhecer. O filtro usa `contagens`, que pode incluir quem tem outro prazo pior: em `Prazo é Sem data` pode aparecer também o grupo `Vencido`. Está certo.
- Os endereços de hoje continuam valendo, inclusive os que vêm do Painel e dos Alertas.

### "⋯" da linha

`Abrir ficha`, traço, e o que `acoesDe()` já devolve, na ordem de lá: `Registrar serviço`, `Editar`, `Mover`, `Enviar para manutenção` ou `Voltou da manutenção`, traço, `Retirar de uso`. Quem só vê não tem "⋯": a linha inteira já abre a ficha.

### Selecionar vários, até a fatia 11

Ligado, a coluna de marcar aparece, o "⋯" das linhas some, clicar na linha marca, e a barra de hoje fica no pé. `Cancelar` desliga e devolve o foco ao "⋯" do cabeçalho. O teto de 100 (`SELECAO_POR_VEZ`) continua.

### Celular

| Linha | Esquerda | Direita |
| --- | --- | --- |
| 1 | Código, peso 500, corte no meio | Data curta, `02/12/26`, na cor do grupo. `Sem data` por extenso |
| 2 | O que é ` · ` local, `texto-suave`, até 2 linhas | – |

Tipo sem prazo não tem nada à direita. Em manutenção, a segunda linha começa por `Em manutenção · `.

### Vazios

| Caso | Título | Frase | Botão |
| --- | --- | --- | --- |
| Sem estrutura | `Primeiro, monte a estrutura` | `Todo equipamento precisa de um local.` | `Montar estrutura`, ou a frase de hoje para quem não pode |
| Nenhum do tipo | `Nenhum extintor cadastrado`, no gênero certo | `Dá para adicionar vários iguais de uma vez.` | `Adicionar extintor` |
| Filtro | `Nenhum extintor com estes filtros` | `Tire um filtro ou limpe todos.` | `Limpar filtros` |
| Busca | `Nenhum extintor encontrado` | `Confira o código ou limpe a busca.` | `Limpar busca` |
| Só há retirados | `Nenhum extintor em uso` | `Há 3 retirados.` | `Ver retirados` |

## 5. Fatia 8: Não-conformidades

![Não-conformidades, lista](sistema/9-nao-conformidades-lista.png)

Clicar na linha abre a página, até o painel da fatia 9. Cabeçalho só com o título: sem primário, sem "⋯". A linha também não tem "⋯".

### Abas

| Aba | Endereço | Contagem | Barra diz |
| --- | --- | --- | --- |
| `Abertas` | nada | `abertas + emAtendimento` | `7 abertas` |
| `Minhas` | `?minhas=1` | `comigo` | `1 comigo` |
| `Sem responsável` | `?sem_responsavel=1` | `semResponsavel` | `3 sem responsável` |
| `Vencidas` | `?vencidas=1` | `vencidas` | `1 vencida` |
| `Concluídas` | `?situacao=concluida` | `concluidas` | `12 concluídas` |

- Com busca ou filtro: `3 de 7 abertas`. O primeiro número é `total`; o segundo, o da aba.
- São os endereços de hoje, que o Painel já usa. Se vierem dois juntos, a aba é a primeira nesta ordem: Concluídas, Sem responsável, Minhas, Vencidas. O outro vira etiqueta: `Só vencidas ×`.
- `?situacao=aberta` ou `em_atendimento`: aba Abertas, com a etiqueta `Situação é Aberta`. O filtro Situação não existe no menu, porque os grupos já separam.
- Trocar de aba mantém os filtros, menos Responsável ao entrar em `Minhas` ou `Sem responsável`.

### Colunas

| Coluna | Largura | Conteúdo |
| --- | --- | --- |
| Gravidade, sem título visível | `1.125rem` | Barras: `signal-high` em `critico`, `signal-medium` em `atencao`, `signal-low` em `texto-suave`. Nome e dica: `Gravidade alta` |
| Nº | `2.5rem` | `7`. De 1000 em diante, a coluna passa a `3.5rem` em todas as linhas |
| Problema | `minmax(12rem, 1fr)` | Título, peso 500, reticências no fim |
| Equipamento | `6.5rem` | Código, corte no meio |
| Responsável | `minmax(8.25rem, 11rem)` | Nome ou `Sem responsável`. Quando existe e a pessoa não pode ver o nome: `Definido` |
| Resolver até | `11.75rem` | `27/12/2026`, ou `Venceu em 20/12/2026` em `critico`. Sem prazo: `Sem prazo`, em `atencao` se a gravidade é alta e em `texto-suave` nas outras |

| Largura da lista | O que muda |
| --- | --- |
| Menos de 832 | Some Responsável |
| Menos de 672 | Problema com mínimo de `9rem`. Data curta em `7rem`; a vencida leva `circle-alert` com o nome `Vencida` |
| Menos de 560 | Vira item de celular |

Em `Concluídas`, a última coluna é `Concluída em`. Mostra a data, `20/12/2026`, em `texto-suave`.

### Grupos e ordem

`Aberta` com `circle`, `Em atendimento` com `circle-dot`, `Concluída` com `circle-check` em `ok`. Os dois primeiros ícones em `texto-suave`: a gravidade é que tem cor. Contagem do grupo: `grupos`.

**Ordem dentro de `Aberta` e de `Em atendimento`:**

1. Vencidas, a mais atrasada primeiro.
2. **Gravidade alta sem prazo.**
3. As que têm prazo de hoje em diante, a mais perto primeiro.
4. Média sem prazo e, depois, baixa sem prazo.

Empate: a gravidade maior e, depois, o número menor, que é a mais antiga. `Concluída` tem ordem própria: a mais recente primeiro.

Falta de prazo não pode esconder um problema grave: sem data, ninguém é cobrado. Ela só perde para as vencidas, que já falharam com um compromisso. Média e baixa sem prazo ficam no fim, para não passar na frente do que vence amanhã. Hoje isso é exceção: toda não-conformidade nasce com prazo e nenhuma ação o apaga. A regra protege a lista de dado antigo ou importado.

### Busca e filtros

- Rótulo `Número, código ou problema`, por ação do servidor (`listarMaisNaoConformidades`), 300 ms depois da última tecla. Some o botão `Buscar`. Um endereço antigo com `?busca=` abre a lista sem a busca, e o texto sai do endereço.
- Campos: Gravidade, Tipo, Unidade, Edificação, Responsável. Os três últimos só com mais de uma opção, como hoje; Responsável, com uma ou mais.
- `Anteriores` e `Próximas` viram `Mostrar mais 50`. O endereço antigo com `?pagina=` abre do começo.

### Celular

| Linha | Esquerda | Direita |
| --- | --- | --- |
| 1 | Ícone de gravidade e problema, peso 500, até 2 linhas | – |
| 2 | `Nº 7 · EXT-003 · Sem responsável`, uma linha, reticências no fim | `27/12/26`; vencida, com `circle-alert` e em `critico`; sem data, `Sem prazo`, com a cor da tabela |

### Vazios

| Aba | Título | Frase |
| --- | --- | --- |
| Abertas | `Nenhuma não-conformidade aberta` | `Os problemas achados nas rondas aparecem aqui.` |
| Minhas | `Nada com você agora` | `Quando alguém definir você como responsável, aparece aqui.` |
| Sem responsável | `Todas têm responsável` | `As novas aparecem aqui até alguém assumir.` |
| Vencidas | `Nenhuma vencida` | `O que passar do prazo aparece aqui.` |
| Concluídas | `Nenhuma concluída ainda` | `O que for resolvido fica guardado aqui.` |

Sem botão em nenhuma. O ícone é `circle-check` em `texto-suave`; em `Sem responsável` e `Vencidas`, em `ok`. Aba vazia **mantém** as abas e a barra; o vazio de verdade, sem nenhuma não-conformidade em nenhuma aba, mostra só o texto de `Abertas`. Com filtro: `Nada com estes filtros` / `Tire um filtro ou limpe todos.` / `Limpar filtros`.

## 6. Servidor

O que o Mangote já tem na pasta de trabalho em 24/12/2026 atende às fatias 7 e 8: `grupo`, `grupos`, `totalSemFiltro` em Equipamentos; `porSituacao`, `grupos`, `total`, `concluidas`, `temResponsavel` e `listarMaisNaoConformidades` em Não-conformidades.

A aba Concluídas também está atendida: a mais recente primeiro, com a data da conclusão na linha. Falta só a posição das sem prazo na ordem da seção 5.

Pessoas não pede nada.

## 7. Conferência destas fatias

Além da seção 13 do `sistema.md`:

1. **Larguras de quebra:** a lista com a largura exata de cada quebra das tabelas e com 1 px a menos. Nada sai pela direita.
2. **Nomes:** pessoa com 84 letras, e-mail sem ponto, código de 40 sem espaço, local de quatro níveis, referência de 120, problema de 200.
3. **Números:** zero, um (singular) e mais de 50 itens; a soma dos grupos é igual ao total da barra.
4. **Grupo que atravessa a leva de 50:** `Mostrar mais` não repete a faixa.
5. **Poder:** quem só vê, quem cadastra, quem só suspende. Sem coluna nem menu vazio.
6. **Foco:** depois de escolher filtro, tirar etiqueta, limpar, mostrar mais, cancelar convite e fechar cada janela.
7. **Endereço:** os atalhos do Painel e dos Alertas abrem a aba e as etiquetas certas; nenhum texto de busca aparece nele.

## 8. O que não foi conferido

- As montagens foram medidas em 1920, 1440, 1280 e 1024, sem nada fora da lista e sem data cortada. As quebras abaixo de 784 são conta, não medida: conferir no app.
- Teclado e leitor de tela no menu do filtro: é desenho, ainda sem peça para testar.
- As larguras em `rem` supõem a Geist a 16 px. Com a letra do navegador em 200%, a lista deve cair para o item de celular.
