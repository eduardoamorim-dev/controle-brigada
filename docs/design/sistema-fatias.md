# Sistema da interface: construção em fatias

T-077, 24/12/2026. A ordem para levar o [sistema.md](sistema.md) ao produto. Cada fatia é uma entrega que o dono abre e vê. O que ela mostra está escrito antes de começar.

## Pausa em 24/12/2026

O dono mandou construir as funcionalidades primeiro e cuidar do desenho depois. **As fatias da 6 em diante estão pausadas até ele retomar.** As fatias de 0 a 5 estão prontas; a 5 entrou no commit `2f498ba`. Durante a pausa, as entregas não passam por conferência de desenho.

**Exceção: a 14.1, cargo com lugar, será construída agora, só pela função e sem conferência de desenho.** A aparência se confere na retomada. O que está marcado como PROVISÓRIO nela continua esperando o dono.

**Sobras em aberto.** Ao retomar, cada uma entra na sua fatia:

- **6, Pessoas:**
  - Depois de `Limpar busca`, o foco se perde. Deve ir ao campo de busca.
  - A recusa de `Reenviar` aparece acima da lista e pode ficar fora da tela para quem rolou. Deve ser vista de onde a pessoa está.
  - Com dois `Reenviar` seguidos, conferir para onde vai o foco: a resposta de um não deve tirá-lo de onde a pessoa está.
- **12, Janelas:**
  - Resolvido: o texto da pergunta ao sair (`pergunta-ao-sair`) é o da seção 9 do `sistema.md`.
  - O Voltar do navegador sai sem perguntar.
  - Distribuir sai sem perguntar, com mudança sem salvar.
  - As janelas comuns têm 448 px. O desenho pede 440, em todas de uma vez.
- **17, Painel:** a leitura da estrutura que decide se o botão `Planejar rondas` aparece derruba o Painel inteiro quando falha. Deve só esconder o botão.
- **21, Acabamento:**
  - Com a letra a 200%, a gaveta do menu fica estreita. Deve ocupar a tela toda.
  - Endereço que não existe abre a página de erro sem o menu.

## Regras

- **Uma fatia por vez para o dono.** A próxima pode estar em construção; não vai para ele antes da resposta da anterior.
- **Peça nova nasce dentro de uma tela**, nunca sozinha. Componente sem tela não se vê e não se testa.
- **Peça que está em todas as telas troca em todas na mesma fatia.** Meio app com cabeçalho novo parece mais quebrado do que o de hoje.
- Cada fatia sai com a lista da seção 13 do `sistema.md` conferida nas telas que ela toca.
- O pedido ao servidor (S1 a S8) fica pronto **antes** da fatia que o usa.

**O dono aprovou o rumo e os cinco pontos em 24/12/2026.** Nenhuma fatia espera decisão dele, só o item 12.1; ele continua vendo cada uma antes da seguinte.

As fatias 5 a 8 estão detalhadas em [sistema-listas.md](sistema-listas.md).

## A ordem

| # | Fatia | O dono vê | Servidor |
| --- | --- | --- | --- |
| 0 | Consertos | Nada vaza, nada envia sozinho | – |
| 1 | Medidas | Botões e campos menores e iguais em todo o app; vermelho só na ação | – |
| 2 | Rodapé de formulário | `Salvar` e `Cancelar` no mesmo canto em todo formulário | – |
| 3 | Cabeçalho | Título e botão principal no mesmo lugar em todas as telas | – |
| 4 | Menu | Menu estreito em grupos; no celular, o nome da tela no alto | – |
| 5 | Lista, em Pessoas | A primeira lista de verdade | – |
| 6 | Busca e filtro, em Pessoas | A barra única, com etiquetas | – |
| 7 | Extintores e os outros tipos | 12 à vista em vez de 3 | S1 |
| 8 | Não-conformidades | Lista por situação, com abas | S2 |
| 9 | Painel lateral | Ver e resolver sem sair da lista | – |
| 10 | Equipamentos em uma tela | Tipos em abas; some a página de cartões | S3 |
| 11 | Marcar várias | Mover e imprimir em lote | S4 |
| 12 | Janelas | Todas com cabeçalho e rodapé iguais; nada se perde | – |
| 13 | Adicionar e editar equipamento | O formulário do exemplo 3 | S5 |
| 14 | Adicionar pessoa e edificação | Janela no lugar da página | – |
| 14.1 | Cargo com lugar | O cargo vale na empresa inteira, em unidades ou em prédios | S9 |
| 15 | Ronda no celular | O primeiro pavimento sem rolar | – |
| 16 | Rondas, Programação, Checklists | Três listas iguais | – |
| 17 | Alertas e Painel | O que é urgente em linhas curtas | S6 |
| 18 | Estrutura, Edificação, Cargos | Listas com busca | S7 |
| 19 | Auditoria | Lista por dia, com painel | S8, se preciso |
| 20 | Páginas longas | Planejar, Distribuir, Checklist, Cargo, Etiquetas | – |
| 21 | Acabamento | Inspecionar, acesso, leitor; sobra velha apagada | – |

## Fatias uma a uma

### 0. Consertos

Cinco: `Botao` que enviava o formulário sem querer, botão que saía da caixa em Equipamentos, botão que saía da tela na ronda, descrição do cargo que saía da janela e descrição cortada ao editar cargo. O do `Botao` já foi corrigido, com o terceiro caso, `Tentar de novo` na janela Mover.
**Pronta quando:** as três larguras do botão de Portas, a ronda em 390 com código longo e a janela `Mudar cargo` com descrição sem espaço passam sem vazar; a descrição do cargo é área de texto.

### 1. Medidas

- Tokens da seção 10. Os de lista podem entrar já, com 16 px e 44 px.
- `classes-botao.ts` com 36, 40, 48 e 56. Em `campo`, `selecao` e `area-de-texto`, 44 no computador e 48 no celular.
- Vermelho só onde a seção 10 deixa. Nesta fatia, avatar, quadrinho de ícone, caixa marcada, voltar e links deixam de ser vermelhos.
- Link sozinho, como `Esqueci minha senha`, é sublinhado sempre. A tabela está na seção 10.
- **Não muda:** lugar nem largura de nada. Por isso dois tokens ficam para depois: `--container-formulario` na fatia 2 e `--spacing-lateral` na 4.

**Pronta quando:** nenhuma tela tem altura de botão ou campo escrita à mão, e no celular todo alvo tem 48 px.

### 2. Rodapé de formulário

- Nasce `barra-de-acoes.tsx` no lugar de `estrutura/barra.ts`, que cinco telas usam: Equipamento, Checklist, Planejar, Distribuir e Ronda. As páginas de formulário com botão solto no corpo passam a usá-la.
- `Cancelar` à esquerda, principal à direita, encostados na direita do corpo. No celular dividem a linha.
- `Adicionar várias pessoas` ganha `Cancelar`.
- `--container-formulario` passa a 45rem aqui, porque a barra se alinha pela direita do corpo.
- O recado continua acima da barra.
- `Imprimir etiquetas` e a conferência de `Adicionar várias pessoas` usam o corpo de 720, como os outros.
- `Cancelar` com a lista de pessoas colada pergunta antes de sair.
- Os botões de adicionar equipamento usam os nomes da seção 7.1 do `sistema.md`, e os textos que hoje dizem `item de iluminação` e `item de alarme` acompanham.
- Em Distribuir e Cargo a barra termina na direita da tela, porque o corpo usa a largura toda.
- No checklist, `Adicionar item` fica onde está nesta fatia: no fim da lista, fora da barra. Sobe na 3.

**Pronta quando:** o botão de salvar está no mesmo ponto em todos os formulários de página.

### 3. Cabeçalho

- `cabecalho-da-pagina.tsx` troca `acoes` livres por `caminho`, `mais`, `secundario` e `primario`. São cerca de 30 usos: a peça aceita os dois formatos enquanto se migra, e o antigo sai no fim **desta** fatia.
- Uma linha de 56 px. Sai o subtítulo; o que era contagem vai para junto da lista, e o que era explicação, para o estado vazio.
- `Imprimir etiquetas` sobe para o cabeçalho. Em Rondas, `Planejar rondas` é o primário; `Programação` e `Checklists` entram no "⋯", para não sumirem, e saem dele na fatia 4, quando chegam ao menu.
- No checklist, `Adicionar item` sobe para o cabeçalho, secundário, à direita do "⋯", e sai do fim da lista: com 10 itens ele fica a mais de 1.300 px do alto. Só para quem edita. O item novo entra no fim; ao fechar a janela, a tela rola até ele, a linha acende e recebe o foco. Com 30 itens, o botão continua, desabilitado, com `O checklist vai até 30 itens.` embaixo do cabeçalho. No celular, ícone `+` de 48 px, com o nome `Adicionar item`.
- Botão discreto só com texto, sozinho à esquerda, recua 16 px para o texto alinhar com o título: `Mesmas pessoas no prédio todo`, `Corrigir data`, `Abrir todos`. Dentro de um cartão, alinha com a coluna de cima: `Marcar tudo`, com as caixas.
- **O destino de cada subtítulo, as ações de cada tela e as regras do celular** estão no [sistema.md, 4.2](sistema.md#42-cabeçalho-da-página). Nenhuma regra de produto muda.
- Fichas de equipamento e de não-conformidade ganham a barra do pé no celular (`barra-de-acoes.tsx`), como na imagem aprovada.
- No celular o cabeçalho **não prende** nesta fatia: rola junto com a página. Preso embaixo da barra da empresa seriam 112 px parados, e na ronda, com a barra do pé, um terço da tela. Ele prende na fatia 4, quando as duas barras viram uma.
- No celular ainda aparece abaixo da barra da empresa, até a fatia 4. Por isso a 3 e a 4 vão ao dono em dias seguidos.

**Pronta quando:** com as telas abertas lado a lado em 1440, o primário cai no mesmo ponto em todas; e nenhum dado que estava no subtítulo sumiu, fora os da tabela.

### 4. Menu

- 240 px (`--spacing-lateral`), três grupos, ativo neutro. `Buscar ou ir para` **não** entra: ainda não busca.
- `Programação` e `Checklists` entram no grupo Planejamento e saem do "⋯" de Rondas.
- Celular: a barra do alto passa a ser o cabeçalho da página, com ☰ ou ←. Empresa e conta vão para a gaveta.
- Contagem ao lado de `Alertas` só se vier de uma leitura que a moldura já faz. Não vale uma consulta por página. Hoje a moldura não lê número nenhum: **a 4 sai sem contagem**.
- Quem vê cada item, item aceso, gaveta e conta: [sistema.md, 4.1](sistema.md#41-menu). ☰, ← ou nada em cada tela, prender no celular e letra muito grande: [sistema.md, 4.2](sistema.md#42-cabeçalho-da-página).
- Nenhuma tela pode ficar sem ☰ nem ←, fora as duas da senha. Conferir carregando, erro, sem acesso e não encontrado.
- **Título com a letra em 200%:** desde a fatia 3, em 195 px de largura, o título some em Rondas e no checklist, porque os ícones tomam a linha. A regra de letra muito grande resolve, e entra nesta fatia.
- **PROVISÓRIO:** o item aparecer para quem planeja, ou edita checklists, sem poder ver rondas. Se o dono disser não, os dois itens pedem também `rondas.ver`.

**Pronta quando:** as duas barras do celular viraram uma, e quem tem poucas permissões não vê grupo vazio.

### 5. Lista, em Pessoas

Pessoas primeiro porque todos os dados já estão na tela: dá para acertar a peça sem esperar servidor.

- Nascem `lista.tsx`, `texto-cortado.tsx` e `esqueleto.tsx`: colunas, ordenação, "⋯", item de celular.
- Tabela enquanto a lista tiver 640 px ou mais; abaixo, item. Em 1024 deixa de virar cartão.
- `Mudar cargo` vai para o "⋯". `Reenviar` e `Nova senha` ficam na linha.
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
- Grupos e contagens vêm do S1. O navegador não conta: ele só conhece a página carregada.
- `Selecionar vários` vai para o "⋯" do cabeçalho e, ligado, funciona como hoje até a fatia 11.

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

- Decidido pelo dono. Abas por tipo no lugar da página de cartões. `/equipamentos` abre a primeira aba com equipamento, ou `Todos` se o S3 estiver pronto.
- **Ordem em `Todos`:** urgência, data, tipo, código. O tipo segue a ordem das abas (extintor, hidrante, iluminação, sinalização, alarme, portas e rotas), não a do nome interno.
- Os endereços de cada tipo continuam valendo: as etiquetas e os links já enviados dependem deles.

### 11. Marcar várias

- Caixa em toda linha e barra de lote. Some `Selecionar vários`.
- Só no computador. `Marcar os 124` só com o S4; antes dele, marca-se o que está carregado e a barra diz isso.
- **Ações:** `Registrar serviço`, `Mover`, `Imprimir etiquetas`. São as que o servidor já faz em lote.
- **Quem pode marcar:** a caixa aparece na linha em que a pessoa pode fazer pelo menos uma das ações. Quem só imprime etiquetas também marca, e a barra dela só tem `Imprimir etiquetas`. Nenhuma permissão muda.
- **Servidor:** `marcarDoFiltro` passa a devolver o que a pessoa pode editar **ou** etiquetar, fora os retirados, com o total e o teto contados sobre isso. Cada item, aqui e na lista, diz as duas coisas: se pode editar (já diz) e se pode etiquetar (falta).
- **Marcados misturados:** cada ação vale só para os marcados em que a pessoa pode fazê-la, e só esses ids são enviados. Se forem menos que os marcados, o botão diz quantos, `Mover 3`, e a janela avisa: `2 dos 5 marcados ficam de fora: você não pode editá-los.` Se for nenhum, a ação não aparece. `Registrar serviço` já deixa de fora quem não tem prazo.
- **`Mudar situação` em lote saiu do desenho.** Enviar para manutenção pede a empresa, e retirar de uso pede o motivo de cada um. Continuam uma por vez, no "⋯" da linha. Não é pedido de função nova.

### 12. Janelas

- `dialogo.tsx`: larguras 440 e 640, cabeçalho e rodapé presos, botões à direita, tela cheia no celular, proteção do que foi preenchido. São 28 arquivos com janela: a peça muda por dentro, e cada uso só passa os botões para o rodapé.
- As confirmações ganham o foco em `Cancelar`.
- A pergunta ao sair passa ao texto da seção 9 do `sistema.md`, com `Sair sem adicionar` ou `Sair sem salvar` em cima e `Continuar aqui` embaixo, nas janelas e nos formulários de página, incluindo Distribuir, que hoje sai calado com mudança sem salvar. O botão de sair não é vermelho. O Voltar do navegador também pergunta.

**Pronta quando:** clique fora, Esc e erro do servidor não apagam nada em nenhuma janela com campo.

#### 12.1 Mudar gravidade oferece o prazo novo: PROVISÓRIO

**Espera o dono.** Muda uma regra do produto, não só o desenho. A fatia 12 pode sair sem este item.

**O problema.** Hoje o prazo não muda com a gravidade. Uma média com 15 dias que vira alta continua com os 15 dias e fica, na lista, abaixo de médias que vencem antes.

**A regra**

| Caso | Prazo |
| --- | --- |
| Subiu a gravidade | A janela oferece o prazo sugerido da gravidade nova, contado de hoje (alta 3 dias, média 15), e **nunca depois do atual**. A pessoa confirma ou troca |
| Subiu, e o prazo atual já é igual ou mais curto | O campo vem com o prazo atual |
| Subiu, sem prazo | O campo vem com o sugerido |
| Subiu, já vencida | O prazo não muda e o campo não aparece: um prazo novo a tiraria de `Vencidas` e esconderia o atraso. Para combinar outro, `Mudar prazo` |
| Baixou, ou ficou igual | O prazo não muda e o campo não aparece |

Nesta janela a data vai de hoje até o prazo atual; sem prazo atual, não há limite para a frente. Adiar é outra decisão, com motivo próprio, e continua em `Mudar prazo`.

**A janela, 440 px**

1. Título: `Mudar gravidade`. Sai a frase `O prazo não muda sozinho.`
2. `Gravidade`, com a atual escolhida.
3. `Resolver até`, só quando sobe e não está vencida. Trocar a gravidade de novo refaz a sugestão, mesmo que a data já tenha sido mexida.
4. `Por quê?`, obrigatório, de 3 a 200 letras. Um motivo só, para as duas mudanças.
5. Rodapé: `Cancelar` e `Mudar gravidade`.

| Quando | Texto |
| --- | --- |
| Ajuda da data, prazo encurtado | `Antes era 06/01/2027. Para gravidade alta, sugerimos 3 dias.` |
| Ajuda da data, prazo atual mantido | `O prazo atual já cabe nos 3 dias sugeridos.` |
| Ajuda da data, sem prazo antes | `Estava sem prazo. Para gravidade alta, sugerimos 3 dias.` |
| No lugar da data, já vencida | `O prazo venceu em 20/12/2026 e continua o mesmo. Para combinar outro, use Mudar prazo.` |
| No lugar da data, ao baixar | `O prazo continua 27/12/2026.` Sem prazo: `Continua sem prazo.` |
| Erro, data vazia | `Escolha o prazo.` |
| Erro, antes de hoje | `O prazo não pode ser antes de hoje.` |
| Erro, depois do atual | `Aqui o prazo vai até 06/01/2027. Para adiar, use Mudar prazo.` |
| Recado, com prazo novo | `Gravidade mudada para alta, com prazo até 27/12/2026.` |
| Recado, sem prazo novo | `Gravidade mudada para alta.` |

O campo aparece e some em 160 ms, sem mover o foco, que fica em `Gravidade`. O texto de ajuda é lido por `aria-live="polite"`. Com movimento reduzido, aparece direto.

**Servidor**

- Gravidade e prazo mudam juntos: uma transação e uma subida de versão. Nunca um sem o outro.
- O servidor lê o prazo e a gravidade atuais do banco, confere se subiu e valida o limite. A data que a tela sugeriu não vale como prova.
- Pedido sem data mantém o prazo. Data enviada quando a gravidade não subiu, ou já vencida, é ignorada.
- Permissão: a mesma de hoje para as duas, `nao_conformidades.tratar`.

**Auditoria, na mesma transação**

| Registro | Dados | Quando |
| --- | --- | --- |
| `nc.gravidade` | `antes`, `depois` | Sempre, como hoje |
| `nc.prazo` | `antes`, `depois` | Só se a data mudou de verdade |

São as duas ações que já existem, com as frases que a tela de Auditoria já mostra. Assim, quem procura mudanças de prazo acha esta também. O motivo escrito **não** vai para a auditoria: fica na não-conformidade, como hoje.

**Andamento:** uma entrada só, `gravidade`, com o motivo e os dados `antes`, `depois`, `prazoAntes` e `prazoDepois` (os dois últimos só se a data mudou). Na ficha: `Gravidade mudada`, embaixo `De média para alta. Prazo de 06/01/2027 para 27/12/2026.` e o motivo. Entrada antiga, sem esses dados, mostra só o que tiver.

**Para o dono decidir**

| Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- |
| Ao subir a gravidade, o prazo encurta? | A janela já traz o prazo mais curto, e a pessoa confirma ou troca | Continua como hoje: só muda em `Mudar prazo` |
| Dá para adiar o prazo nessa mesma janela? | Não, só em `Mudar prazo` | Sim, qualquer data de hoje em diante |

**Pronto quando:** estes casos têm teste no banco: sobe com prazo longo; sobe com prazo curto; sobe sem prazo; sobe já vencida; baixa; data depois do atual; data que não mudou não gera `nc.prazo`; falha no meio não deixa só uma das mudanças.

### 13. Adicionar e editar equipamento

- Nasce `lista-com-busca.tsx`, com o Local. Some a janela `Escolher o local`.
- **Local já preenchido não precisa de busca por id.** O campo guarda o id e o caminho completo juntos. Ao editar, os dois vêm com o equipamento; em `Adicionar outros`, da memória da tela. Ao abrir a lista, o escolhido aparece primeiro, com o sinal, mesmo fora dos 20, e não se repete embaixo. Com texto digitado, só o que a busca achou.
- Quando `temMais` vier ligado, a última linha diz `Há mais locais. Escreva parte do nome.` Não é clicável.
- Se o local foi arquivado nesse meio-tempo, quem recusa é o servidor, ao salvar, e o erro aparece no campo.
- Janela até 8 campos: decidido pelo dono.

### 14. Adicionar pessoa e edificação

Adicionar pessoa, nova edificação, vários andares, editar programação. Mesmas ações do servidor, em janela. A senha gerada continua aparecendo uma vez e só fecha por `Já anotei a senha`.

### 15. Ronda no celular

A tela do brigadista. Se o dono quiser ver a ronda antes, esta fatia pode subir para logo depois da 6: não depende das outras.

- Progresso em uma linha, filtros atrás do botão, pavimento como faixa com `Vou fazer este`.
- `Ler QR Code` preso no pé, 56 px. Botão `Inspecionar` sem o código no rótulo.

**Pronta quando:** o primeiro pavimento aparece até 240 px em 390 × 844. Hoje são 540.

### 14.1 Cargo com lugar

Fecha uma lacuna: o banco e as permissões já respeitam o cargo por unidade ou edificação, mas nenhuma tela dá um. Desenho: [sistema.md, 7.2](sistema.md#72-cargo-com-lugar). É fatia própria, e não parte da 18, porque a 18 é de Estrutura e da lista de Cargos; aqui a tela é Pessoas, e o servidor é o grosso do trabalho.

- **Vem depois da 14** porque usa `lista-com-busca.tsx`, que nasce na 13, a janela da 12 e a Adicionar pessoa da 14. Se o dono precisar antes, cabe logo depois da 6, trazendo a `lista-com-busca` junto e pondo `Onde vale` nas páginas de hoje.
- **Uma entrega só:** `Mudar cargo`, lista, janela da pessoa, menu, Auditoria e `Onde vale` ao adicionar e no convite. Assim existe pessoa só de um prédio desde a entrada. O convite pede migração.
- O servidor pode começar já: não depende da tela.
- **PROVISÓRIO, espera o dono:** quem só dá cargos num prédio vê, dos outros, os cargos que valem ali, os da empresa inteira inclusive, presos; escolhe só entre os que pode dar ali; e vê só as pessoas com algum cargo que vale ali.

**Pronta quando:** pela tela, dá para criar um brigadista de um prédio só; ele entra e vê só aquele prédio em Equipamentos, Rondas, Não-conformidades e no menu; e quem dá cargos só ali não consegue dar em outro lugar, nem mudando o pedido do navegador.

### 16 a 21

- **16. Rondas, Programação, Checklists.** Os dados já vêm inteiros; busca, filtros e abas são no navegador. Os dois últimos já estão no menu desde a fatia 4.
- **17. Alertas e Painel.** O Painel reaproveita as linhas de Alertas, até 5 por bloco. O bloco `Vencidos` são as 5 primeiras linhas da aba Vencidos, na mesma ordem: prazo de equipamento vencido, não-conformidade fora do prazo e ronda atrasada. Sem unidade escolhida, o número do bloco é o da aba; com unidade, é só o dela, e `Ver todos` abre a aba já filtrada. Uma ronda atrasada aparece também em `Rondas do mês`: ali o assunto é o andamento.
- **18. Estrutura, Edificação, Cargos.** Some `Ver locais`. Cargos mostra o número de permissões, não a lista.
- **19. Auditoria.** O detalhe, que hoje é janela, passa ao painel lateral.
- **20. Páginas longas.** Duas áreas quando há resumo ou prévia; uma quando não há.
- **21. Acabamento.** Inspecionar e acesso só nas medidas. Apagar o que ninguém mais usa: selects de filtro, cartões, classes antigas. Vistoria completa de todas as telas.

## O que se pede ao servidor

Levantado lendo as consultas em 24/12/2026. Vale para todos: empresa pela sessão, alcance de quem pede, filtro torto do navegador tratado como hoje, e medida de tempo com o banco grande, porque essas listas já deram trabalho.

| # | Para | Hoje | Pedido |
| --- | --- | --- | --- |
| S1 | 7 | `listarEquipamentos` já ordena pelo mais grave e devolve `contagens`, mas quem tem um prazo vencido e outro sem data conta nas duas | `grupos`: vencido, breve, sem data, em dia, sem prazo. Cada equipamento em um só, pela mesma regra da ordem. E o total sem filtro, para `21 de 24`. O grupo de cada linha vem com ela |
| S2 | 8 | `listarNaoConformidades` já filtra por minhas, vencidas e sem responsável, e conta cada uma. Ordena por atraso e gravidade, sem separar a situação. A busca vai no endereço | Situação antes na ordem: aberta, em atendimento. Contagem das concluídas. Total com o filtro aplicado. Na aba Concluídas, a mais recente primeiro, com a data da conclusão na linha. Uma ação de leitura para busca e `Mostrar mais`, como a de Equipamentos, para o texto sair do endereço |
| S3 | 10 | A lista exige um tipo. `resumoPorTipo` já dá as contagens das abas | Tipo opcional, com ordem estável entre tipos. Contagem das abas sem os filtros da barra |
| S4 | 11 | O lote recebe os ids marcados | Os ids de tudo o que o filtro alcança, com teto e com aviso quando passa dele. Cada ação continua conferindo item por item. Conferir o teto de hoje em mover e em etiquetas |
| S5 | 13 | `locaisDaEdificacao` traz a árvore de um prédio por vez | Procurar local por texto em todos os prédios em que a pessoa pode cadastrar: até 20, com o caminho completo. Sem texto, os primeiros da estrutura. E `adicionar` devolve também os códigos criados, para o recado `EXT-025 adicionado.` |
| S6 | 17 | `listarAlertas` pagina e conta vencidos, atrasados e próximos | Contagem por aba, com `Sem data`, e o grupo de cada linha. Conferir se as contagens de hoje já bastam antes de escrever outra |
| S7 | 18 | `estruturaDaEmpresa` traz pavimentos, setores e áreas | Quantos equipamentos em uso há em cada edificação, só no que a pessoa vê. É opcional: sem ele, a coluna não entra |
| S8 | 19 | A lista e o detalhe existem | Nada previsto. Só se o painel precisar abrir o registro pelo endereço |
| S9 | 14.1 | `definirCargos` só mexe na empresa inteira e pede `empresa.atribuir` nela. `listarEquipe` devolve o id do lugar, sem o nome. O convite guarda só o cargo | Detalhe abaixo |

#### S9, cargo com lugar

O plano do Mangote está aprovado (24/12/2026): dar e tirar um cargo numa unidade ou num prédio; as atribuições de uma pessoa, com cargo, lugar e se quem pede pode tirar; os lugares onde quem pede atribui; os cargos que pode dar em cada lugar; e o lugar, opcional, ao adicionar e no convite. Sem validade. Abaixo, o que a tela precisa disso. A lista do item 5 está confirmada por ele.

**Leitura**

1. `listarEquipe`: em cada cargo da pessoa, o lugar com tipo (empresa, unidade, edificação), nome, nome da unidade e se está arquivado. E se quem pede pode tirar aquele cargo dali. Para quem só atribui ou só tem `brigada.ver` num lugar, vêm as atribuições dos outros que **valem** no alcance: as dadas ali e as de um lugar maior que o inclui, **empresa inteira e unidade toda, que não se escondem**. As que valem só em outro lugar **não vêm**, nem como marca (PROVISÓRIO 1). Hoje quem só tem `brigada.ver` recebe todas. Não precisa de sinal de lista parcial: quem aparece tem sempre um cargo à vista.
2. `listarEquipe` aceita também quem tem `empresa.atribuir` só num lugar, com o corte de pessoas de `brigada.ver` naquele lugar: quem tem algum cargo que vale ali, o da unidade toda inclusive, e a própria pessoa (PROVISÓRIO 3). Contatos continuam só para quem os vê hoje.
3. Lugares em que a pessoa pode dar cargo: empresa inteira, sim ou não, e as unidades e edificações ativas onde tem `empresa.atribuir`, na ordem da estrutura.
4. `listarCargosParaDar`: os cargos que posso dar em cada lugar, porque a trava "ninguém dá o que não tem" depende do alcance. Quem só atribui num lugar recebe só esses (PROVISÓRIO 2). E, no cargo, duas marcas separadas: as permissões que só funcionam na empresa inteira e as que não funcionam numa edificação só.
5. A lista dessas permissões mora no servidor. **Só na empresa inteira,** sete, confirmadas pelo Mangote em 24/12/2026: `brigada.cadastrar`, `empresa.convidar`, `empresa.remover`, `empresa.cargos`, `empresa.auditoria`, `relatorios.exportar` e `rondas.editar_checklists`. `empresa.atribuir` fica fora: com este item, funciona em qualquer alcance. **Na unidade toda ou na empresa inteira, nunca numa edificação só:** `rondas.planejar`. Mudar qualquer outra é decisão à parte.

**Gravação**

6. `definirCargos` recebe **o que entra e o que sai**, cada um com cargo e lugar, e não o conjunto final: assim não desfaz o que outra pessoa mudou no meio. A janela salva várias mudanças de uma vez, tudo ou nada. Se a ação for uma por cargo, a tela precisa de uma que receba a lista: trocar o único cargo em dois pedidos deixaria a troca pela metade quando o segundo falha.
7. O lugar vem do navegador só como id, de unidade **ou** de edificação. A unidade da edificação é lida no banco, nunca aceita do pedido (revisão da Sentinela de 22/12/2026). Lugar de outra empresa ou arquivado é recusado; tirar de um arquivado pode.
8. Em cada lugar, para dar e para tirar: `empresa.atribuir` ali e `podeConceder` de todas as permissões do cargo ali. Pedido fora do alcance é **recusado inteiro**, não ignorado. `naEquipe` hoje exige a empresa inteira.
9. Dar na empresa inteira tira o mesmo cargo dos lugares menores; dar na unidade tira das edificações dela. Mesmo cargo no mesmo lugar não se repete: hoje o banco deixa. Dar num lugar o que a pessoa já tem num maior é recusado, e nada se grava: `A pessoa já tem este cargo na empresa inteira.` ou `na unidade toda.` A tela já mostra esse cargo preso, então só acontece se alguém o deu com a janela aberta. A recusa não conta nada escondido, porque quem dá vê o cargo maior.
10. No fim, a pessoa tem pelo menos um cargo em algum lugar. Hoje a conta olha só a empresa inteira e recusaria quem só tem cargo num prédio. A recusa não diz se há cargo em outro lugar. Master só na empresa inteira; o último com e-mail não sai.
11. Tudo na mesma transação e na fila de hoje, com auditoria de cada entrada e saída, agora com o lugar. As frases ganham `em Sede`, e quem não alcança o lugar não lê o nome dele.

**Menu e página**

12. `Pessoas` no menu e a página abrem para quem tem `empresa.atribuir` em qualquer alcance. E os cargos da sessão, que aparecem no menu da conta, passam a vir com o lugar: hoje vem só o nome.

**Ao adicionar**

13. Convite com unidade e edificação, com as mesmas travas da atribuição (FK composta e CHECK). Migração nova.
14. `criarAcessoPorCpf`, o convite, a mudança do cargo do convite e a lista de várias aceitam um lugar. Sem lugar, empresa inteira. Aceitar o convite grava o cargo com ele, e a conferência de quem convidou passa a olhar aquele lugar. Se ele tiver sido arquivado, o convite deixa de valer, como já acontece quando quem convidou perde o cargo.

**Testes no banco:** cargo num prédio não abre o vizinho; quem dá só na unidade 1 não dá num prédio da unidade 2, nem com o par trocado; tirar no próprio alcance não mexe fora dele; e dois pedidos ao mesmo tempo.

**Mais tarde, fora destas fatias:** escolher a ordem e o agrupamento (`Exibir`), mais de um valor por filtro, procurar equipamento pelo nome do local, visões salvas, Ctrl K e `Desfazer`. Nenhuma peça deve mostrar o controle antes de ele funcionar.

**Pessoas (fora o S9), Cargos, Rondas, Programação e Checklists não pedem nada:** a consulta de hoje já traz a lista inteira. Se uma empresa passar de algumas centenas de pessoas, Pessoas vai precisar de páginas; não é agora.

## Não conferido

- O tempo de cada fatia: não estimei.
- O código das ações de lote e de etiquetas foi olhado por cima; o S4 precisa da leitura do Mangote.
- Ainda não vi no navegador as correções recentes do Esguicho. As medidas "hoje" são da vistoria da T-075.
