# Estrutura da empresa: unidades, edificações e locais

Tarefa T-030, 23/12/2026. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** dizer onde ficam os equipamentos. É o passo 2 do painel: sem local não há equipamento, e sem pavimento não há como distribuir a ronda.

**Quem usa:** quem monta a empresa, muitas vezes andando pelo prédio com o celular. Depois da montagem, a tela é pouco aberta.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Estrutura | `/empresa/estrutura` | Unidades e as edificações de cada uma |
| Adicionar edificação | `/empresa/estrutura/nova` | Criar o prédio já com todos os andares |
| Edificação | `/empresa/estrutura/<id>` | A árvore de pavimentos, setores e áreas |
| Criar vários andares | `/empresa/estrutura/<id>/andares` | O mesmo criador em lote, em prédio que já existe |

A árvore é dividida em duas telas porque uma empresa pode ter centenas de locais. Na primeira cabem todas as edificações; na segunda, um prédio por vez.

**Decisões:** todas tomadas, na seção 12 (ADR-011).

## 1. As regras da árvore

```
Empresa
└─ Unidade            Matriz
   └─ Edificação      Prédio administrativo
      ├─ Pavimento    1º andar
      │  └─ Setor     Almoxarifado
      │     └─ Área   Sala de tintas
      └─ Área         Estacionamento
```

| Tipo de local | O que é | Onde costuma ficar |
| --- | --- | --- |
| Pavimento | Andar, térreo, subsolo, mezanino, cobertura | Direto na edificação |
| Setor | Parte com um uso: Recepção, Almoxarifado, Produção | Dentro de um pavimento, ou direto na edificação |
| Área | Espaço aberto ou de passagem: Corredor, Pátio, Estacionamento | Igual ao setor |

- **O tipo é um rótulo, não uma trava:** qualquer tipo pode ficar dentro de qualquer outro. A tela só sugere o mais comum.
- **Até cinco níveis** de local. O uso normal são dois: pavimento e setor.
- **Nome não se repete entre irmãos ativos**, sem diferenciar maiúscula nem acento. "Corredor" pode existir em todos os andares, uma vez em cada.
- **Tamanho do nome:** unidade e edificação de 2 a 120 letras; local de 1 a 80, porque "A" e "3" são nomes comuns. Erros: "Informe um nome de 2 a 120 letras." e "Informe um nome de 1 a 80 letras."
- **Por envio:** até 100 nomes, até 10 setores repetidos em cada pavimento e no máximo 1.000 locais no total.
- **Tetos**, contando os arquivados. Ao bater, nada é gravado, e a frase aparece no alto do formulário:

| Teto | Frase do servidor |
| --- | --- |
| 100 unidades por empresa | "A empresa pode ter até 100 unidades, contando as arquivadas." |
| 500 edificações por empresa | "A empresa pode ter até 500 edificações, contando as arquivadas." |
| 2.000 locais por edificação | "Uma edificação pode ter até 2.000 locais, contando os arquivados." |
| 20.000 locais por empresa | "A empresa pode ter até 20.000 locais, contando os arquivados." |

- **Todo prédio nasce com pelo menos um pavimento.** O servidor recusa sem ele.
- **A ordem é da empresa.** Item novo entra no fim. Nos andares criados em lote, de baixo para cima: subsolos, térreo, andares, cobertura.
- **Nada é apagado:** o que sai de uso é arquivado (seção 8), inclusive no banco.
- **Sempre há uma unidade ativa.** A empresa já nasce com uma.

## 2. Quem pode

| Ação | Permissão | Onde precisa valer |
| --- | --- | --- |
| Ver a árvore | Qualquer cargo | Que alcance aquele lugar; a pessoa vê só o que o alcance dela cobre |
| Criar, reordenar, arquivar e reativar unidade | `empresa.estrutura` | Empresa inteira |
| Renomear unidade; criar e reordenar edificação nela | `empresa.estrutura` | Naquela unidade |
| Renomear, arquivar e reativar edificação; tudo o que é local | `empresa.estrutura` | Naquela edificação |
| Mudar edificação de unidade | `empresa.estrutura` | Nas duas unidades. **Na empresa inteira**, se a mudança tira ou dá acesso a alguém |

- **Nenhuma permissão nova é necessária.** Arquivar não ganha uma própria porque tem volta, ao contrário de `equipamentos.excluir`.
- **Quem a recebe:** o Master sempre, e o Chefe de brigada por decisão do dono (ADR-011). Nas empresas novas o cargo de fábrica já nasce com ela; nas que já existem, o Master marca a permissão no cargo.
- **Sem `empresa.estrutura`, a tela é só leitura:** some todo botão de mexer, o "⋯" e "Ver arquivados". Ficam "Ver locais" e abrir e fechar os blocos.
- Ação sem permissão não aparece. O servidor confere sempre, com a edificação lida do banco (`AlcanceDaEdificacao`).

**Menu:** "Estrutura", ícone `Building2`, entre Pessoas e Cargos e permissões. Só aparece com `empresa.estrutura`, em qualquer alcance. Quem só lê chega por outras telas, como a ficha do equipamento; no menu do brigadista seria um item sem uso.

## 3. Estrutura (lista)

Cabeçalho: "Estrutura" · "Unidades, edificações e os locais onde ficam os equipamentos." · **Adicionar edificação** (primário, com +) · Adicionar unidade (só com alcance na empresa inteira).

```
Celular                              Computador
┌──────────────────────────────┐    ┌──────────────────────────────────────────────┐
│ Estrutura                    │    │ Estrutura   [Adicionar unidade] [+ Adicionar edificação]
│ [  + Adicionar edificação   ]│    │                                              │
│ [    Adicionar unidade      ]│    │ Matriz                                    ⋯  │
│                              │    │ ┌──────────────┐ ┌──────────────┐ ┌────────┐ │
│ Matriz                    ⋯  │    │ │ Prédio adm.  │ │ Galpão 2     │ │ …      │ │
│ ┌──────────────────────────┐ │    │ │ [Ver locais]⋯│ │ [Ver locais]⋯│ │        │ │
│ │ Prédio administrativo    │ │    │ └──────────────┘ └──────────────┘ └────────┘ │
│ │ 10 pavimentos, 14 setores│ │    │ Filial Contagem                           ⋯  │
│ │ [     Ver locais     ] ⋯ │ │    │ Nenhuma edificação nesta unidade.            │
│ └──────────────────────────┘ │    └──────────────────────────────────────────────┘
```

- **Unidade:** `<section>` com `h2` em `text-secao` e "⋯". Com uma unidade só, ela aparece igual: é onde se troca o nome "Matriz".
- **Edificação:** cartão com nome (`h3`, `text-subtitulo`), resumo e **Ver locais** (`secundario`), mais "⋯". Grade `minmax(min(100%,22rem),1fr)`.
- **Resumo:** "10 pavimentos, 14 setores e áreas", "1 pavimento", "3 setores e áreas" ou "Nenhum local ainda". Conta só o que está ativo.
- **Pé da página:** botão `secundario` "Ver arquivados (3)", só quando há algum.

| "⋯" de | Itens, nesta ordem |
| --- | --- |
| Unidade | Adicionar edificação · Renomear · Mudar a ordem · Arquivar |
| Edificação | Renomear · Mudar a ordem · Mudar de unidade · Arquivar |

"Mudar a ordem" só aparece com dois irmãos ou mais, e "Mudar de unidade", com duas unidades ativas ou mais. "Arquivar" vai em `text-critico` e não aparece na única unidade ativa.

**Adicionar unidade:** diálogo com o campo "Nome da unidade" e a ajuda "Exemplo: Matriz, Filial Contagem." · **Adicionar unidade** · Cancelar. Recado: "Unidade adicionada."

**Renomear** (unidade ou edificação): diálogo "Renomear Matriz" com o campo "Nome" preenchido e selecionado · **Salvar nome** · Cancelar. Recado: "Nome salvo."

**Mudar de unidade:** diálogo "Mudar Galpão 2 de unidade" · "Hoje está em: Matriz. Os locais vão junto." · `Selecao` "Nova unidade" · **Mudar de unidade** · Cancelar. Recado: "Galpão 2 agora está em Filial Contagem."
- **Se ninguém perde nem ganha acesso**, muda no primeiro toque.
- **Se alguém perde ou ganha**, nada é gravado ainda: o servidor devolve os nomes, e o mesmo diálogo passa a pedir confirmação. Título "Isto muda quem cuida de Galpão 2"; duas listas, só as que têm alguém: "Perdem acesso: Rita Lemos." e "Ganham acesso: João Pires e Carlos Nogueira." · **Mudar mesmo assim** · Voltar. Com mais de cinco nomes, os cinco primeiros e "e mais 7". O foco vai para o título.
- **Quem não cuida da estrutura da empresa inteira** é recusado nesse caso, dentro do diálogo: "Mudar este prédio de unidade mexe no acesso de outras pessoas. Só quem cuida da estrutura da empresa inteira pode fazer isso."
- **Quem não pode ver as pessoas nas duas unidades** (`brigada.ver`) recebe só as quantidades: "2 pessoas perdem acesso e 1 ganha."
- Se a lista de pessoas mudar entre o aviso e o sim, o servidor pergunta de novo, com os nomes certos.
- **Cargo dado só naquele prédio vai junto com ele.** Cargo na empresa inteira não muda. Só quem tem cargo em uma unidade inteira aparece nas listas.
- Nome repetido na outra unidade: "Já existe uma edificação com este nome em Filial Contagem."

## 4. Adicionar edificação, com todos os andares

O caso que manda no desenho: **um prédio de 10 pavimentos, pelo celular**. São dois campos digitados (o nome e o número 9), uma escolha e um botão.

Cabeçalho: ← Estrutura · "Adicionar edificação" · "Um prédio, um galpão ou uma portaria. Os andares podem ser criados junto."

| Campo | Regra e ajuda | Erros |
| --- | --- | --- |
| Nome da edificação | "Exemplo: Prédio administrativo." | "Informe um nome de 2 a 120 letras." · "Já existe uma edificação com este nome nesta unidade." |
| Unidade | `Selecao`. Só com mais de uma. Já vem escolhida quando se chega pelo "⋯" da unidade | "Escolha a unidade." |
| Quantos pavimentos ela tem? | `Escolha`, sem valor inicial: **Só o térreo** ("Galpão, portaria ou área aberta.") ou **Mais de um** ("Crie todos os andares de uma vez.") | "Escolha uma opção." |

**Só o térreo** cria a edificação com o local "Térreo", que pode ser renomeado. Assim todo prédio nasce com um lugar para receber equipamento.

**Mais de um** abre, embaixo, o **criador de andares**:

| Campo | Regra e ajuda | Erros |
| --- | --- | --- |
| Andares acima do térreo | `inputMode="numeric"`, de 0 a 60, vazio no início. "Um prédio de 10 pavimentos tem o térreo e mais 9." | "Informe um número de 0 a 60." |
| Subsolos | De 0 a 10, começa em 0 | "Informe um número de 0 a 10." |
| Tem cobertura | `Caixa`, desmarcada | |
| Nome dos andares | `Selecao`: "1º andar, 2º andar" (inicial) · "1º pavimento, 2º pavimento" · "Piso 1, Piso 2" | |
| Setores que se repetem em todos (opcional) | `AreaDeTexto`, 3 linhas. "Um por linha. Exemplo: Corredor, Escada, Copa." Até 10 | "São no máximo 10 por vez." · "São no máximo 1000 locais por envio, contando os setores." |

**A lista do que vai ser criado** aparece logo abaixo e muda enquanto a pessoa digita:

- `h2` "Vão ser criados 10 pavimentos" e "Desmarque o que não existe no prédio."
- Uma `Caixa` por pavimento, marcada, de baixo para cima: 2º subsolo, 1º subsolo, Térreo, 1º andar… 9º andar, Cobertura. Serve ao prédio sem 13º andar ou sem térreo.
- Em colunas (`columns-[14rem]`): uma no celular, mais no computador.
- Com setores repetidos, uma linha a mais: "Cada um com Corredor, Escada e Copa: 40 locais no total."
- O que foi desmarcado continua desmarcado quando os números mudam.
- O título fica em `aria-live="polite"`, com meio segundo de espera, para não ler a cada tecla.

Pé de formulário preso: **Criar com 10 pavimentos** (o número acompanha a lista) e Cancelar. Sem escolha ainda, ou com "Só o térreo": **Criar edificação**. Com tudo desmarcado: erro "Marque pelo menos um pavimento."

**Pronto:** abre a tela da edificação, com o recado "Prédio administrativo criado com 10 pavimentos." Tudo entra de uma vez ou nada entra.

## 5. A edificação e os locais

Cabeçalho: ← Estrutura · nome da edificação · "Matriz · 10 pavimentos, 14 setores e áreas" · **Adicionar locais** (primário, com +) · Criar vários andares.

```
┌──────────────────────────────┐
│ ⌄  Térreo                 ⋯  │  text-subtitulo; "4 locais" embaixo
│    4 locais                  │
├──────────────────────────────┤
│ Recepção · Setor          ⋯  │  tipo em texto suave
├──────────────────────────────┤
│ Almoxarifado · Setor      ⋯  │
│ │ Sala de tintas · Área   ⋯  │  terceiro nível, recuo de 16 px e linha
├──────────────────────────────┤
│ [      + Adicionar aqui     ]│
└──────────────────────────────┘
┌──────────────────────────────┐
│ ›  1º andar               ⋯  │
│    Nenhum local dentro       │
└──────────────────────────────┘
```

- **Cada local do primeiro nível é um bloco que abre e fecha.** A linha do nome é o botão, com 48 px no mínimo e `aria-expanded`. Setor ou área direto na edificação mostra o tipo na segunda linha: "Área · 2 locais".
- **O número conta tudo o que está dentro**, em todos os níveis.
- **Dentro do bloco aberto:** a lista e o botão com nome **Adicionar aqui** (`secundario`, largura toda). As linhas têm só "⋯": um botão com nome por linha faria uma parede de botões.
- **Do terceiro nível em diante**, cada um ganha 16 px de recuo e uma linha à esquerda (`border-l`). Ficam sempre à vista, sem abrir e fechar de novo.
- **Começam** todos abertos se a edificação tem até 12 locais; senão, todos fechados. "Abrir todos" e "Fechar todos" (`discreto`) ficam acima da lista. Depois de adicionar, o bloco que recebeu fica aberto.
- **Computador:** os blocos viram grade de `minmax(min(100%,22rem),1fr)` com `items-start`. Nunca linha esticada.
- **Leitor de tela:** listas `<ul>` dentro de `<ul>` e botões comuns. Não usar `role="tree"`: ele não aceita botões dentro dos itens e muda as teclas.

| "⋯" | Itens, nesta ordem |
| --- | --- |
| Local de qualquer tipo | Adicionar aqui (some no quinto nível) · Editar · Mover · Mudar a ordem · Arquivar |

**Adicionar locais.** O mesmo diálogo no cabeçalho e em "Adicionar aqui". Serve para um ou muitos:

| Campo | Regra e ajuda | Erros |
| --- | --- | --- |
| Onde | `Selecao`: "Direto na edificação" e os lugares que aceitam mais um nível, com o caminho ("Térreo › Almoxarifado"). Em "Adicionar aqui", já vem escolhido | |
| Tipo | `Selecao`: Setor (inicial), Área e Pavimento | |
| Nomes | `AreaDeTexto`, 4 linhas. "Um por linha. Para adicionar só um, escreva um nome." Até 100 | "Escreva pelo menos um nome." · "São no máximo 100 por vez." · "Já existe aqui: Copa. Tire da lista ou mude o nome." · "Copa aparece duas vezes." |

Botão: **Adicionar local**, ou **Adicionar 3 locais**, e Cancelar. Linhas vazias não contam. Entram todos ou nenhum. Recado: "3 locais adicionados em Térreo."

**Criar vários andares** é página, com o criador da seção 4 e o botão **Criar 5 pavimentos**. O que já existe aparece travado: "Já existe. Não será criado de novo." Os setores repetidos entram só nos pavimentos novos. Com tudo já existente, o botão some e aparece "Todos estes pavimentos já existem."

**Editar:** diálogo "Editar Almoxarifado" com Nome e Tipo. **Salvar** · Cancelar. Recado: "Local salvo."

## 6. Mudar a ordem

Diálogo "Mudar a ordem" · "Escolha um item e use Subir ou Descer." Mostra só os irmãos daquele nível, e o item de onde se abriu já vem escolhido.

- A lista rola por dentro. **Subir** e **Descer** ficam parados no pé, 48 px, lado a lado: dá para tocar várias vezes sem perseguir o item, e com uma mão só.
- Sem arrastar. No celular ele briga com a rolagem, e a WCAG 2.2 (2.5.7) exige uma alternativa de todo jeito.
- A lista é um grupo de opções (`RadioGroup`). Cada toque anuncia "3º andar, posição 4 de 10". No começo ou no fim, o botão continua focável e usa `aria-disabled`.
- Botão `discreto` **Inverter a ordem**, acima da lista, para quem prefere o último andar no alto.
- **Salvar ordem** · Cancelar. Recado: "Ordem salva." O que outra pessoa criou enquanto isso vai para o fim, sem erro.

A mesma ordem vale depois na ronda e nos filtros.

## 7. Mover um local

Diálogo "Mover Almoxarifado" · "Hoje está em: Térreo." · `Selecao` "Mover para", com "Direto na edificação" e os caminhos possíveis · **Mover** · Cancelar.

- Ficam fora da lista: o lugar atual, ele mesmo, o que está dentro dele e onde passaria de cinco níveis.
- Com filhos: "O que está dentro vai junto: 1 local."
- Entra no fim do novo lugar. Recado: "Almoxarifado movido para 1º andar."
- Nome repetido: "Já existe Almoxarifado em 1º andar. Mude o nome antes de mover."
- Sem nenhum destino possível, "Mover" não aparece.
- **Só dentro da mesma edificação.** Se for preciso levar a outro prédio, criar lá e arquivar aqui.

## 8. Arquivar e reativar

**Arquivar esconde o item e tudo o que está dentro dele.** Só o item escolhido é marcado; os filhos somem por causa dele. Por isso reativar devolve tudo como estava, e o que já tinha sido arquivado antes continua arquivado.

| Situação | Diálogo |
| --- | --- |
| Sem nada dentro | "Arquivar Copa?" · "Sai das listas. Você pode reativar quando quiser." |
| Local com filhos | "Arquivar 1º andar?" · "Os 4 locais dentro dele também saem das listas. Você pode reativar tudo depois." |
| Edificação | "Arquivar Galpão 2?" · "Os 12 locais dela também saem das listas. Você pode reativar tudo depois." |
| Unidade | "Arquivar Filial Contagem?" · "As 3 edificações dela, com 40 locais, também saem das listas. Você pode reativar tudo depois." |
| Alguém tem cargo só ali | Frase a mais: "2 pessoas têm cargo só aqui e ficam sem acesso a este lugar até ele voltar." |
| Única unidade ativa | A ação não aparece. Se a situação mudou, o servidor recusa: "A empresa precisa de pelo menos uma unidade ativa." |
| **Futuro:** há equipamento em uso, em qualquer nível | "Galpão 2 ainda tem equipamentos" · "São 14 em uso. Mova ou retire cada um antes de arquivar." · **Ver equipamentos** · Fechar |

Botão: **Arquivar** (`perigo`, com ícone `Archive` no lugar da lixeira) · Cancelar. Recado: "Galpão 2 arquivado."

O bloqueio por equipamento existe porque esconder o lugar tiraria os extintores da ronda sem ninguém notar. Ronda e inspeção antigas não mudam: continuam mostrando o lugar.

**Ver arquivados.** Bloco que abre no pé da página. Na lista, traz unidades e edificações; na edificação, os locais. Cada linha: nome, onde ficava ("Matriz"), "com 12 locais dentro" e o botão **Reativar**. Sem diálogo, porque nada se perde. Recado: "Galpão 2 reativado."

| Ao reativar | O que acontece |
| --- | --- |
| Nome já usado por outro ativo no mesmo lugar | Recusa, em aviso acima da lista. Local: "Já existe Copa em Térreo. Mude o nome dele antes de reativar este." Unidade e edificação: a frase de nome repetido |
| O lugar onde ficava está arquivado | O item não aparece sozinho na lista; volta junto quando o de cima for reativado |
| Endereço de edificação arquivada | Abre só para leitura, com a etiqueta neutra "Arquivada" e um botão primário: **Reativar edificação**. Se a unidade é que está arquivada: **Ver a unidade**, que leva à lista com os arquivados abertos |
| Unidade arquivada | É só leitura, com todos os prédios e locais dela: nada se cria, edita, move, ordena nem reativa lá dentro. O único botão é **Reativar** na própria unidade |

## 9. Estados

| Estado | O que aparece |
| --- | --- |
| Nenhuma edificação (empresa nova) | `EstadoVazio`, ícone `Building2`: "Comece pelo primeiro prédio" · "Crie a edificação com todos os andares de uma vez." · **Adicionar edificação**. O botão do cabeçalho some; a unidade continua à vista, com "⋯" |
| Uma unidade sem edificação, entre outras | Quadro neutro: "Nenhuma edificação nesta unidade." · Adicionar edificação (`secundario`) |
| Edificação sem local | `EstadoVazio`, ícone `Layers`: "Nenhum local nesta edificação" · "Crie os andares ou adicione setores e áreas." · **Criar vários andares** · Adicionar locais |
| Carregando | Cabeçalho real e três cartões em esqueleto, na altura final |
| Enviando | Ícone girando no botão, com o mesmo texto; campos presos |
| Falha ao abrir | `ErroInesperado` |
| Sem rede ou falha ao enviar | Os textos de `sem-rede.ts`, dentro do diálogo ou no alto da página. Tudo o que foi digitado fica |
| Item mudado por outra pessoa enquanto se edita ou move | "Isto mudou enquanto você editava. Recarregue a página para ver como ficou." |
| Item que não existe mais | "Este local não está mais disponível. Recarregue a página." Igual para "Esta unidade" e "Esta edificação" |
| Lugar arquivado | ""1º andar" está arquivado. Reative antes.", "Esta edificação está arquivada. Reative antes." ou "Esta unidade está arquivada. Reative antes." |
| Endereço inválido ou de outra empresa | A página "não encontrado", igual nos dois casos |
| Sem `empresa.estrutura`, com algum cargo | A mesma tela, só leitura. Vazia: "Ainda não há edificações" · "Quem administra a empresa cuida desta parte." |
| Cargo que não alcança o lugar | A página "não encontrado" |

Com erro, o foco vai ao primeiro campo com problema. Ao fechar um diálogo, volta ao "⋯" que o abriu; se o item sumiu, vai para o título da página.

**Movimento:** o de `telas-da-empresa.md`, seção 7. O bloco abre em 220 ms, com a seta girando; item novo acende em `ok-suave`; em "Mudar a ordem", o item troca de lugar em 180 ms. Com "reduzir movimento", tudo troca na hora. Criar o prédio não tem comemoração: a lista de andares já é o resultado.

## 10. Passo 2 do painel

| Item | Como fica |
| --- | --- |
| Texto | "Unidades, edificações, pavimentos e locais onde ficam os equipamentos." (já está assim) |
| Botão | **Montar estrutura**, para `/empresa/estrutura` |
| Permissão | `empresa.estrutura` na empresa inteira |
| **Pronto quando** | Existe pelo menos um local ativo, em edificação e unidade ativas |
| Depois de pronto | "Pronto" e o botão `secundario` **Ver estrutura** |

- Como toda edificação nasce com um pavimento, criar a primeira já conclui o passo. Se tudo for arquivado, ele volta a faltar.
- Enquanto falta, este passa a ser o botão vermelho do painel, e "Adicionar pessoas" vira `secundario`. É a regra que já existe: um só, o primeiro que a pessoa consegue fazer.
- Quem não tem a permissão lê "Quem administra a empresa cuida desta parte."

## 11. Componentes e servidor

**Em `src/ui`, nada novo.** Usa `CabecalhoDaPagina`, `EstadoVazio`, `Dialogo`, `Menu`, `Campo`, `Selecao`, `AreaDeTexto`, `Escolha`, `Caixa`, `Etiqueta`, `Botao`, `BotaoIcone`, `useRecado` e `item-novo`. Ficam na pasta da tela: o bloco que abre, o criador de andares (usado em duas páginas) e o diálogo de ordem.

**Servidor:** `src/modulos/estrutura` já traz as regras, os limites e as frases de recusa deste documento, inclusive o prédio com andares e setores em uma transação, a lista de nomes, as consultas da lista e da edificação e quantas pessoas têm cargo só em um lugar.

**Para depois:** a conferência de equipamento em uso, ao arquivar, entra com os equipamentos; o lugar dela já está no código. E a inspeção deve guardar o caminho do local no dia, porque renomear ou mover não pode mudar relatório antigo.

**Ordem de construção:** tabelas e regras; lista com unidade e edificação; adicionar edificação com andares; tela da edificação; ordem, mover e arquivar. O passo do painel liga quando a tela da edificação existir.

## 12. Decisões

O item 1 foi decidido pelo dono, e os itens 2 a 5 pelo coordenador, em 23/12/2026 (ADR-011).

| # | Pergunta | Resposta | O que trava |
| --- | --- | --- | --- |
| 1 | O Chefe de brigada pode montar a estrutura? | **Decidido pelo dono:** sim. O cargo de fábrica nasce com `empresa.estrutura` nas empresas novas. Nas que já existem, o cargo não muda sozinho: o Master marca a permissão | Nada |
| 2 | Arquivar um lugar que tem equipamento em uso | **Decidido:** bloqueia, com o caminho para mover ou retirar. Arquivar tudo junto tiraria equipamentos da ronda em silêncio | Vale quando houver equipamento |
| 3 | Dá para apagar de vez algo criado por engano? | **Decidido:** não. Nada se apaga de vez; arquivar resolve e tem volta | Nada |
| 4 | Pedir endereço e cidade da unidade, ocupação e área do prédio? O modelo de dados prevê | **Decidido:** depois. Cidade entra com os fornecedores; ocupação e área, com a regularização | Nada |
| 5 | Mudar uma edificação de unidade muda quem alcança o prédio. Basta avisar? | **Decidido:** só avisa, não recusa. A tela mostra quem perde e quem ganha acesso e pede confirmação; o cargo dado só naquele prédio vai junto (seção 3) | Nada |

**Decidi nesta especificação, e dá para rever:** "1º andar" como nome inicial; ordem de baixo para cima; "Estrutura" só no menu de quem pode mexer; "Só o térreo" já cria o local "Térreo"; item "Estrutura" direto no menu, embora o Mapa de telas o coloque em Configurações, área que ainda não existe.

## 13. O que foi conferido

**No código e no vault, por leitura:** `schema.ts`, `permissoes.ts`, `pode.ts`, o painel, o menu, `src/ui`, `src/modulos/estrutura`, Modelo de dados, Mapa de telas, Autorização, Protótipo e ADR-005.

**Bancada:** HTML com as classes deste documento e o `globals.css` atual, no Chrome. Lista, adicionar edificação, edificação com 10 pavimentos e o quadro de mudar a ordem, em 256, 320, 390, 768, 1280 e 1920 px: 24 casos sem rolagem lateral, com nome de 87 letras. Menor letra 16 px, menor botão 44 px. Vistos por imagem em 390 px, dois desenhos em cada tema, e a edificação em 1440 px no claro. Depois, a árvore com os cinco níveis foi medida nas mesmas larguras, sem estouro, e vista em 320 px nos dois temas. A primeira bancada tinha uma caixa "Tem térreo", retirada depois porque a lista já permite desmarcar.

**Não conferido:** diálogos de verdade (adicionar, mover, arquivar), "Criar vários andares", estados de erro, leitor de tela, teclado, zoom de 200%, letra de 32 px e aparelho real.
