# Rondas, inspeções, não-conformidades e checklists

Tarefa T-046. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`; prazos e ficha do equipamento em `equipamentos.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** provar que alguém olhou cada equipamento, todo mês, e que o que estava errado foi resolvido.

**Quem usa:** o brigadista, em pé, andando pelo prédio, com o celular em uma mão. O Chefe de brigada planeja, distribui e trata os problemas, no computador ou no celular. O Auditor consulta.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Rondas | `/rondas` | As rondas do mês, com o progresso |
| Planejar rondas | `/rondas/planejar` | O quê, onde, quando e quem |
| Programação | `/rondas/programacao` | Ver, mudar e parar o que se repete |
| Ronda | `/rondas/<id>` | O que falta, o que foi feito e o que espera o chefe |
| Distribuir | `/rondas/<id>/distribuir` | Quem faz cada pavimento |
| **Inspecionar** | `/rondas/<id>/inspecionar/<equipamento>` | **A tela mais importante:** o checklist, item a item |
| Inspeção | `/rondas/<id>/inspecoes/<inspeção>` | O que foi respondido, só leitura |
| Não-conformidades | `/nao-conformidades` | O que está errado e com quem está |
| Não-conformidade | `/nao-conformidades/<id>` | Fotos, responsável, prazo, andamento e encerramento |
| Checklists | `/rondas/checklists` e `/rondas/checklists/<tipo>` | Ver e mudar as perguntas de cada tipo |

**O que já era decisão do dono** (vault, 22/12/2026) e este documento só desenha: uma ronda por tipo, unidade e mês; ronda compartilhada; pavimento livre ou definido, sem travar; um item por tela com três respostas; foto obrigatória no não conforme; item crítico abre não-conformidade sozinho; inspeção salva não se edita; a ronda conclui sozinha; checklist editável por empresa, com versões.

**Decisões novas:** seção 16, todas PROVISÓRIAS, com a alternativa. **Normas:** só a Portaria Inmetro 58/2022 foi lida. A seção 3 diz a origem de cada pergunta.

## 1. As palavras e as regras

| Palavra | O que é |
| --- | --- |
| Programação | O que se repete: "extintores da Matriz, todo mês, até o último dia" |
| Ronda | A lista de um mês: "extintores da Matriz, dezembro de 2026" |
| Inspeção | Um equipamento respondido por uma pessoa, em uma ronda |
| Não-conformidade | Um problema aberto, com responsável e prazo, até ser encerrado |
| Pavimento | O local de primeiro nível na edificação. Setor ou área direto na edificação também conta como um |

**Situação da ronda**, calculada das inspeções:

| Situação | Regra | Etiqueta |
| --- | --- | --- |
| Não começou | Nenhum equipamento resolvido | `neutra`, `Circle`: "Não começou" |
| Em andamento | Pelo menos um resolvido, e ainda falta algum | `neutra`, `CircleDashed`: "Em andamento" |
| Perto do fim | Faltam 7 dias ou menos para o "fazer até" | `atencao`, `CalendarClock`: "Faltam 5 dias", "Falta 1 dia" ou "Termina hoje" |
| Atrasada | Passou do "fazer até", e o mês não acabou | `critica`, `CalendarX`: "Atrasada há 3 dias" |
| Concluída | Todos resolvidos | `ok`, `CircleCheck`: "Concluída" |
| Incompleta | O mês virou e faltou algum | `critica`, `CircleAlert`: "Incompleta: faltaram 4" |

**Resolvido** é o equipamento inspecionado, ou sem acesso com a justificativa aceita. Um equipamento sem acesso à espera do chefe **não** está resolvido.

- **Entram todos os equipamentos em uso** daquele tipo, nas edificações da programação. A lista é viva: cadastrou, entra; retirou, sai; mudou de pavimento, muda de grupo.
- **Em manutenção não conta** como pendente. Aparece à parte, "Em manutenção (2)", e entra se voltar no mesmo mês.
- **A ronda vive dentro de um mês.** Às 2 horas da manhã do dia 1º, no fuso de Brasília, a ronda aberta fecha como está e a do mês novo nasce. São 2 horas, e não meia-noite, para o turno da noite terminar.
- **Ronda fechada não muda mais.** A lista dela fica guardada com o código, o que era e onde estava cada equipamento naquele dia.
- **Quem ficou sem inspeção em um mês vem marcado no seguinte:** "Não foi inspecionado em novembro".
- **Uma inspeção válida por equipamento e ronda.** Se duas pessoas salvarem o mesmo, vale a primeira.
- **Nada se apaga:** ronda, inspeção, foto e não-conformidade ficam.

## 2. Quem pode

| Ação | Permissão | Onde precisa valer |
| --- | --- | --- |
| Ver rondas e inspeções | `rondas.ver` | Na edificação; a pessoa vê só os pavimentos que alcança |
| Fazer inspeção, pegar pavimento livre, dizer que não tem acesso | `rondas.inspecionar` | Na edificação do equipamento |
| Distribuir pavimentos | `rondas.distribuir` | Na edificação do pavimento |
| Aceitar ou recusar justificativa | `rondas.aceitar_justificativa` | Na edificação do equipamento |
| **Planejar, mudar e parar programação** | **`rondas.planejar` (nova)** | Na unidade inteira |
| Editar checklists | `rondas.editar_checklists` | Na empresa inteira, porque o checklist é um só |
| Ver não-conformidades | `nao_conformidades.ver` | Na edificação do equipamento |
| Abrir não-conformidade por conta própria | `nao_conformidades.abrir` | Na edificação do equipamento |
| Definir responsável, prazo e gravidade; concluir | `nao_conformidades.tratar` | Na edificação do equipamento |
| Contar o que foi feito | Ser o responsável, ou `nao_conformidades.tratar` | Na edificação do equipamento |
| Reabrir | `nao_conformidades.reabrir` | Na edificação do equipamento |

**Uma permissão nova:** `rondas.planejar`, "Planejar as rondas", na área Rondas, com a explicação "Decide o que é inspecionado, de quanto em quanto tempo e em quais edificações." O Chefe de brigada de fábrica nasce com ela nas empresas novas; nas que já existem, o Master marca, como foi com `empresa.estrutura` (ADR-011).

- **Item crítico reprovado abre não-conformidade mesmo sem `nao_conformidades.abrir`.** Quem abre é o sistema.
- **Foto segue a tela:** vê a foto quem pode ver a inspeção ou a não-conformidade a que ela pertence.
- **Nome de pessoa** só aparece para quem tem `brigada.ver` ali, como já é na ficha do equipamento. Sem ela: "Inspecionado em 05/12/2026".
- Ação sem permissão não aparece. O servidor confere sempre, com a edificação lida do banco.

**Menu:** depois de Equipamentos, "Rondas" (`ClipboardCheck`, com `rondas.ver`) e "Não-conformidades" (`TriangleAlert`, com `nao_conformidades.ver`), em qualquer alcance. A gaveta continua valendo no celular. A barra inferior de `layout.md`, seção 5, fica para quando existir Perfil. Ver 16.17.

## 3. Checklists de partida

Toda empresa nasce com uma cópia destes seis. **Um responsável técnico precisa conferir esta seção antes do lançamento.**

**De onde vem cada pergunta:**

| Marca | O que quer dizer |
| --- | --- |
| **P58** | Está na Portaria Inmetro 58/2022, lida no texto oficial (itens 6.1.1, 6.1.3, 6.2.4.3 e Tabela 1) |
| **MG** | Está na IT 16 dos bombeiros de Minas, 2ª edição, lida em parte e **já substituída** |
| **NL** | Assunto de norma **não lida**. A pergunta é prática comum, escrita sem o texto da norma |

- **Atenção ao P58:** a Portaria trata da inspeção técnica feita por empresa registrada, não da ronda da brigada. Usamos dela o que dá para ver sem ferramenta. A ronda **não substitui** a inspeção técnica, e nenhuma tela pode sugerir isso.
- **A repetição mensal** vem do protótipo e do vault. Não foi conferida em norma.
- Provavelmente é preciso ler, e ninguém leu: NBR 12962 e 12693 (extintores), 13714 e 12779 (hidrantes e mangueiras), 10898 (iluminação), 16820 (sinalização), 17240 (alarme), 11742 e 9077 (portas e saídas), e as instruções dos bombeiros do estado. A lista também precisa ser confirmada.
- A tela nunca cita norma nem diz que a empresa está "regular".

**Cada item tem:** pergunta, como verificar, nome do problema (vira o título da não-conformidade), crítico ou não, e **vale para**, que evita perguntar do ponteiro a um extintor de CO₂. A pergunta é sempre escrita para que **"sim" seja conforme**.

**Extintores**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| Está no lugar, à vista e sem nada na frente? | Dá para pegar sem mover nada nem abrir cadeado. | Acesso ao extintor bloqueado | Sim | Todos | MG |
| A placa do extintor está no lugar e legível? | Procure a placa na parede, acima dele. | Placa do extintor ausente ou ilegível | Não | Todos | MG |
| O lacre está inteiro? | Olhe o lacre da trava. Não puxe. | Lacre rompido | Sim | Todos | P58 |
| O ponteiro está na faixa verde? | Olhe o marcador de pressão, perto da alça. | Ponteiro fora da faixa verde | Sim | Todos, menos CO₂ | P58 |
| A recarga está dentro do prazo? | Compare a etiqueta com a data do cadastro. | Recarga vencida | Sim | Todos | P58 |
| O teste hidrostático está dentro do prazo? | A data fica gravada no cilindro ou na etiqueta. | Teste hidrostático vencido | Sim | Todos | P58 |
| O cilindro está sem ferrugem, amassado ou furo? | Olhe a volta toda, inclusive embaixo. | Cilindro danificado | Sim | Todos | P58 |
| A mangueira e a saída estão inteiras e sem entupimento? | Procure rachadura e dobra. Olhe dentro do bico. Não aperte o gatilho. | Mangueira ou saída danificada | Sim | Todos | P58 |
| O quadro de instruções está legível? | É o rótulo com o modo de usar. | Quadro de instruções ilegível | Não | Todos | P58 |
| As rodas e o suporte funcionam? | Empurre um pouco e veja se anda livre. | Rodas ou suporte com defeito | Sim | Sobre rodas | P58 |

**Hidrantes e mangueiras**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| Está livre, à vista e sem nada na frente? | Dá para chegar e abrir sem mover nada. | Acesso ao hidrante bloqueado | Sim | Todos | NL |
| A sinalização está no lugar e legível? | Procure a placa ou a pintura. | Sinalização do hidrante ausente ou ilegível | Não | Todos | NL |
| O abrigo abre fácil e está limpo? | Abra e feche a porta. | Abrigo com defeito | Não | Com abrigo | NL |
| As mangueiras estão no lugar, secas e sem furo ou mofo? | Olhe sem desenrolar tudo. | Mangueira ausente ou danificada | Sim | Com mangueira | NL |
| O ensaio da mangueira está dentro do prazo? | Compare a etiqueta com a data do cadastro. | Ensaio da mangueira vencido | Sim | Com mangueira | NL |
| O esguicho e a chave de mangueira estão no lugar? | Procure os dois dentro do abrigo. | Esguicho ou chave faltando | Sim | Com mangueira | NL |
| O registro está inteiro e sem vazamento? | Olhe o volante e o chão embaixo. Não abra a água. | Registro com vazamento ou defeito | Sim | Todos | NL |
| A tampa abre e a tomada está limpa? | É a caixa na calçada, usada pelos bombeiros. | Recalque obstruído | Sim | Recalque | NL |

**Iluminação de emergência**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| Acende quando você aperta o botão de teste? | Segure o botão por alguns segundos. Sem botão, marque não se aplica. | Luz de emergência não acende | Sim | Todos | NL |
| Está presa, inteira e limpa? | Olhe o suporte e a tampa. | Luz de emergência solta ou danificada | Não | Todos | NL |
| Está ligada na tomada ou na rede? | A luz de carga costuma ficar acesa. | Luz de emergência sem energia | Sim | Todos | NL |
| Nada tapa a luz? | Veja caixas, cortinas e placas. | Luz de emergência encoberta | Sim | Todos | NL |
| A indicação de saída está legível? | Leia de longe, do meio do corredor. | Placa de saída ilegível | Sim | Placa de saída | NL |

**Sinalização**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| A placa está no lugar e bem presa? | Compare com o local do cadastro. | Placa ausente ou solta | Sim | Todos | NL |
| Dá para ver de longe, sem nada na frente? | Olhe do ponto de onde a pessoa viria. | Placa encoberta | Sim | Todos | NL |
| Está legível, sem desbotar nem rasgar? | Leia a placa inteira. | Placa ilegível | Não | Todos | NL |
| Ela ainda está certa para este lugar? | A seta aponta para uma saída que existe? | Placa com informação errada | Sim | Todos | NL |

**Alarme e detecção**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| A central está ligada e sem aviso de falha? | Leia o painel. Não silencie nem reinicie. | Central com falha | Sim | Central | NL |
| A bateria está dentro do prazo? | Compare a etiqueta com a data do cadastro. | Bateria da central vencida | Sim | Central | NL |
| Está livre, à vista e sem nada na frente? | Dá para chegar sem mover nada. | Acesso ao acionador ou à central bloqueado | Sim | Central e acionador | NL |
| Está inteiro e bem preso? | Olhe a tampa, o vidro e os fios. | Item de alarme danificado | Sim | Todos | NL |
| Está limpo e sem nada cobrindo? | Procure tinta, poeira, fita ou capa. | Detector coberto ou sujo | Sim | Detectores | NL |

Em alarme, o começo da inspeção mostra: "Não acione o alarme nesta ronda. Teste de disparo se combina antes com o prédio."

**Portas corta-fogo e rotas de fuga**

| Pergunta | Como verificar | Nome do problema | Crítico | Vale para | Origem |
| --- | --- | --- | --- | --- | --- |
| A porta fecha sozinha e encaixa? | Abra até o fim e solte. | Porta corta-fogo não fecha | Sim | Porta | NL |
| Está sem calço, cadeado ou trava? | Procure calço no chão e corrente. | Porta corta-fogo travada | Sim | Porta | NL |
| A barra antipânico abre com um empurrão? | Empurre com uma mão. | Barra antipânico com defeito | Sim | Porta com barra | NL |
| A folha, as dobradiças e a vedação estão inteiras? | Olhe as bordas e a borracha. | Porta corta-fogo danificada | Sim | Porta | NL |
| O caminho está livre em toda a largura? | Procure caixas, móveis e lixo. | Rota de fuga obstruída | Sim | Todos, menos porta | NL |
| O piso e o corrimão estão firmes? | Ande pelo trecho e segure o corrimão. | Piso ou corrimão com defeito | Sim | Corredor, escada e rampa | NL |
| A saída abre por dentro, sem chave? | Abra você mesmo. | Saída trancada | Sim | Saída | NL |
| O ponto de encontro está livre e sinalizado? | Veja se há carros ou material no lugar. | Ponto de encontro ocupado ou sem placa | Não | Ponto de encontro | NL |

Em pergunta de prazo, "Como verificar" ganha a data do cadastro: "No cadastro, a recarga vence em 10/03/2027." Sem data: "O cadastro está sem esta data. Olhe a etiqueta." A resposta não muda o prazo do equipamento: isso é "Registrar serviço".

## 4. Rondas

`/rondas` · "Rondas" · "Dezembro de 2026"

- **Mês:** `Selecao`, do atual para trás. **Unidade:** só com mais de uma. Os dois ficam no endereço.
- **Um cartão por ronda**, na ordem de `equipamentos.md`: tipo, "Matriz · Fazer até 31/12", barra de progresso, "18 de 48 resolvidos", a etiqueta e "Seus: 1º andar e 2º andar", quando houver.
- **Botão do cartão:** **Começar ronda**, **Continuar ronda** ou Ver ronda. Só um é `primario`: a primeira em que a pessoa pode inspecionar e falta algo, com as que têm pavimento dela na frente. Os outros são `secundario`.
- **Para quem cuida:** **Planejar rondas**, Programação e Checklists (`secundario`). No computador, no cabeçalho; no celular, **embaixo dos cartões**, para a ronda ser a primeira coisa na tela.
- **Aviso no alto**, só para quem pode responder: "3 justificativas esperam você." · **Ver justificativas**.
- **Meses fechados:** os mesmos cartões, só leitura.

## 5. Planejar

`/rondas/planejar` · ← Rondas · "Planejar rondas" · "Escolha o que inspecionar. A ronda de cada mês é criada sozinha."

| Campo | Regra | Erros |
| --- | --- | --- |
| O que inspecionar? | Seis caixas, com "48 em uso". Marcadas as que têm equipamento; "Nenhum cadastrado" começa desmarcada. Tipo já programado na unidade fica preso: "Já está na programação" | "Escolha pelo menos um tipo." |
| Unidade | `Selecao`. Some com uma só | "Escolha a unidade." |
| Onde? | Caixa "Todas as edificações", já marcada: "Prédio novo entra sozinho." Desmarcar abre a lista de edificações | "Escolha pelo menos uma edificação." |
| Repetir | Todo mês (inicial) · A cada 2 meses · A cada 3 meses · A cada 6 meses · Só uma vez | |
| Fazer até | Último dia do mês (inicial) · Dia 5 · 10 · 15 · 20 · 25 | |
| Primeira ronda | Este mês (inicial) ou um dos 5 seguintes. Se o dia de "Fazer até" já passou neste mês, começa no próximo | |
| Quem faz? | `Escolha`: **Quem estiver na ronda** ("Cada um escolhe o pavimento na hora.", inicial) ou **Definir por pavimento** ("Você escolhe as pessoas logo depois de criar.") | |

- **Edificação de fora** gera aviso: "Galpão 2 fica fora: 14 extintores não serão inspecionados."
- **Repetir com mais de um mês** gera aviso: "Entre uma ronda e outra, ninguém confere estes equipamentos pelo sistema."
- **Botão:** "Criar ronda" ou "Criar 5 rondas" · Cancelar. Uma por tipo marcado.
- **Depois:** se escolheu definir, vai para Distribuir com as rondas recém-criadas; senão, volta a Rondas. Recado: "5 rondas criadas."
- **Tipo sem equipamento no mês:** a ronda não nasce, e a programação continua esperando.

**Programação** · "O que se repete, em cada unidade." Uma linha por tipo e unidade: "Extintores · Matriz · Todo mês, até o último dia · Todas as edificações · Próxima: janeiro de 2027". "⋯": **Mudar** · **Parar de repetir** (`text-critico`).

- **Mudar** abre o mesmo formulário para aquele tipo. Aviso: "Vale a partir da próxima ronda. A de dezembro não muda."
- **Parar:** `alerta`, "Parar as rondas de extintores da Matriz?" · "A de dezembro continua até o fim do mês. Depois, ninguém mais será chamado a inspecionar estes 48 extintores. O que já foi feito fica guardado." · **Parar de repetir** (`perigo`) · Voltar. Recado: "Programação parada." Para voltar, planeja-se de novo.

## 6. Distribuir

`/rondas/<id>/distribuir` · ← Extintores · "Distribuir a ronda" · "Extintores, dezembro de 2026 · Matriz"

Um cartão por pavimento, na ordem da estrutura e agrupado por edificação: nome, "14 extintores" e `Selecao` **Quem faz**: Livre · Pessoas definidas. "Pessoas definidas" abre **Escolher pessoas**: diálogo com busca e caixas, só com quem tem `rondas.inspecionar` naquela edificação.

- **Aplicar a todos os pavimentos deste prédio:** botão `discreto` no título da edificação.
- **Fazer igual nas outras rondas deste mês:** caixa no pé, desmarcada, só quando há outras.
- **Salvar distribuição** · Cancelar. Recado: "Distribuição salva." Vale na hora e pode mudar a qualquer momento.
- **A ronda do mês seguinte nasce com a mesma distribuição.** Quem saiu da empresa, foi suspenso ou perdeu o alcance sai dela; se o pavimento ficar sem ninguém, vira Livre, e a tela diz: "3º andar ficou livre: Rita Lemos não faz mais rondas aqui."
- **Definido não trava.** Ver seção 7.

## 7. A ronda

`/rondas/<id>` · ← Rondas · "Extintores" · "Dezembro de 2026 · Matriz · Fazer até 31/12"

```
┌ celular, 390 px ─────────────┐    ┌ computador ──────────────────────────────────┐
│ ← Rondas                     │    │ ← Rondas                        [Distribuir] │
│ Extintores                   │    │ Extintores                                   │
│ Dezembro · Matriz · até 31/12│    │ ▓▓▓▓▓░░░░░░░░  18 de 48 · 2 sem acesso       │
│ ▓▓▓▓▓░░░░░░░                 │    │ Esperam você (2)                             │
│ 18 de 48 resolvidos          │    │ [EXT-031 · Porta trancada  Aceitar  Recusar] │
│ Pavimento [Meus pavimentos▾] │    │ Mostrar [O que falta ▾]  Pavimento [Todos ▾] │
│ 1º andar        Seu · 6 de 14│    │ 1º andar · Carlos Nogueira · 6 de 14         │
│ │ EXT-015                  › │    │ │ EXT-015   Corredor        Pó ABC, 6 kg   › │
│ │ Corredor, ao lado do elev. │    │ │ EXT-016   Almoxarifado    CO₂, 6 kg      › │
│ 2º andar   [Vou fazer este]  │    │ 2º andar · Livre · 0 de 10                   │
│──────────────────────────────│    │                                              │
│ Próximo: Corredor, ao lado…  │    │                                              │
│ [   Inspecionar EXT-015    ] │    │ [Inspecionar EXT-015]                        │
└──────────────────────────────┘    └──────────────────────────────────────────────┘
```

- **Pé preso, no alcance do polegar:** "Próximo: Corredor, ao lado do elevador" e **Inspecionar EXT-015** (`primario`). É o primeiro pendente dos pavimentos à vista, na ordem da estrutura e depois do código. Tocar em outro da lista também funciona.
- **Pavimento:** Meus pavimentos (inicial, se houver) · Todos · cada um. Sem pavimento próprio, começa em Todos. Os livres aparecem logo abaixo dos seus.
- **Mostrar:** O que falta (inicial) · Feitos · Sem acesso · Com problema · Em manutenção. No celular, os dois filtros ficam em uma linha se couberem, senão um embaixo do outro.
- **Título do grupo:** "1º andar" com "Seu · 6 de 14", "Carlos Nogueira · 6 de 14" ou "Livre · 0 de 10".
- **Livre:** **Vou fazer este** (`secundario`) põe o nome da pessoa ali para os outros verem. Recado: "2º andar é seu nesta ronda." Depois, "⋯" traz **Deixar livre**. Inspecionar em pavimento livre, sem ter pegado, pega sozinho.
- **De outra pessoa:** ao abrir um equipamento, `alerta`: "Este pavimento é de Carlos Nogueira" · "Você pode inspecionar mesmo assim. A inspeção fica no seu nome, e o chefe vê isso na ronda." · **Inspecionar mesmo assim** · Voltar. Pergunta uma vez por pavimento.
- **Outros inspecionando ao mesmo tempo:** a lista se atualiza a cada 10 segundos com a tela à vista. O que outro fez sai com transição; o progresso anda. O foco e a rolagem não pulam.
- **Marca na linha:** "Não foi inspecionado em novembro" (`atencao`), "Recarga vencida" (`critica`) e "1 não-conformidade aberta" (`atencao`).

**Esperam você**, só para quem pode agir, acima da lista:

- **Justificativas:** código, motivo, foto, quem e quando · **Aceitar** · Recusar. Ver seção 9.
- **Problemas sem não-conformidade:** itens não críticos reprovados. "Placa do extintor ilegível · EXT-020 · 1 foto" · **Abrir não-conformidade** · Deixar só registrado. Assim o que não é crítico também não se perde.

**Feitos:** "Conforme" (`ok`) ou "2 não conformes" (`critica`), quem e quando. Leva à inspeção.

**Fim de um pavimento:** a tela que aparece depois da última inspeção dele. "1º andar pronto" · "14 extintores: 13 conformes, 1 com problema." Se há outro tipo pendente ali: "Aqui também faltam 3 hidrantes." · **Continuar com hidrantes** (`primario`) · Voltar à ronda. Evita subir o andar duas vezes.

**Fim da ronda:** "Ronda concluída" · "48 extintores, por 3 pessoas, de 02/12 a 23/12." · resumo por pavimento com quem fez · "5 não-conformidades abertas" · **Ver rondas**. Se só faltam justificativas: "Sua parte acabou. 2 equipamentos esperam a resposta do chefe."

**Incompleta:** no alto, "O mês fechou com 4 sem inspeção." e a lista deles. Não dá para completar depois.

## 8. Inspecionar: a tela mais importante

Medida para **390 px, uma mão, em pé, às vezes de luva**. Caso de referência: um extintor sem problema em 12 toques (abrir, começar, 9 respostas e salvar), todos no pé da tela.

**Moldura:** no celular, tela inteira, sem menu e sem barra do topo da empresa. No alto só há **Sair** (`X`, 48 px), código e "3 de 9". Tudo o que se toca para seguir fica preso no pé. No computador (1024 ou mais), a tela é outra, dentro da moldura normal e na largura toda: o equipamento à esquerda, em 20 rem, preso no alto, e todas as perguntas à direita. Com menos de 54 rem de conteúdo, uma coluna só. Nada fica preso no pé.

### 8.1 Começo

```
┌──────────────────────────────┐
│ ✕  EXT-014                   │
│ Você está neste extintor?    │
│ Código          EXT-014      │
│ O que é         Pó ABC, 6 kg │
│ Onde fica       1º andar ›…  │
│ Referência      Ao lado do … │
│ (Recarga vencida há 12 dias) │
│──────────────────────────────│
│ [     Começar, 9 itens     ] │
│ [ Não consigo inspecionar  ] │
└──────────────────────────────┘
```

- Existe para ninguém responder pelo equipamento errado. **Ler a etiqueta não pula esta tela**: ela abre com "Etiqueta lida: EXT-014" no alto (`qr-code.md`, seção 5.3).
  - *Mudou em 24/12/2026 (T-063):* dizia que a etiqueta pulava a tela. Com uma etiqueta colada no lugar errado, a pessoa responderia pelo equipamento errado sem perceber.
- Os outros tipos: "Você está neste hidrante?"; para iluminação, sinalização, alarme e rotas, "É este aqui?".
- O número de itens já vem filtrado pelo "vale para".
- Avisa o que se sabe: prazo vencido, sem data ou perto; não-conformidade aberta, com link; "Não foi inspecionado em novembro".
- **Rascunho deste aparelho:** o botão vira **Continuar do item 4**, e "Começar de novo" fica embaixo, no lugar de "Não consigo inspecionar", que passa ao "⋯".

### 8.2 Um item

```
┌──────────────────────────────┐
│ ✕  EXT-014            3 de 9 │
│ ▓▓▓▓▓▓░░░░░░░░░░             │
│ O ponteiro está na faixa     │
│ verde?                       │
│ Olhe o marcador de pressão,  │
│ perto da alça.               │
│ Item crítico                 │
│──────────────────────────────│
│ [ ✓      Conforme          ] │
│ [ ✕      Não conforme      ] │
│ [ –      Não se aplica     ] │
│         Item anterior        │
└──────────────────────────────┘
```

- **Três respostas de 64 px**, largura toda, vão de 12 px, sempre no mesmo lugar e na mesma ordem. `layout.md` pede 56 no mínimo; aqui são 64. Cada uma com ícone, palavra e cor: `ok`, `critico` e neutra. Aqui não há botão vermelho de ação: as três respostas valem o mesmo, e destacar uma induziria.
- **Nada vem marcado.** "Conforme" nunca é o padrão, e não existe "marcar tudo como conforme".
- **Um toque responde e avança.** "Não conforme" leva à foto (8.3).
- **Proteção contra toque duplo:** depois de avançar, os botões ignoram toques por 300 ms. Sem isso, dois toques rápidos responderiam o item seguinte sem ninguém ler.
- **Item anterior** volta com a resposta dada marcada por borda e "Sua resposta". Tocar de novo confirma ou troca.
- **"Não se aplica" em item crítico** pede o porquê: "Por que não se aplica?" · texto de 3 a 200 letras · **Continuar**. Sem foto.
- **Pergunta grande:** o texto rola; as respostas não saem do lugar. Em tela com menos de 34 rem de altura, ou com letra muito aumentada, o pé deixa de ser preso e rola junto, para não cobrir a pergunta.
- **Vibração curta** ao responder, onde o aparelho permitir. Não é a única confirmação.

### 8.3 Não conforme

"Mostre o problema" · em suave, a pergunta reprovada.

1. **Antes da foto:** quadro vazio com `Camera` e "Tire uma foto de perto, que mostre o problema." Pé: **Tirar foto** (`primario`) · Escolher uma foto (`secundario`).
2. **Com a foto:** a imagem, "Enviando", "Foto enviada" ou "A foto não foi enviada." com **Tentar de novo**; **Tirar outra** (até 3) e **Remover**. O pé passa a **Continuar** (`primario`), sem esperar o envio terminar.
3. **Observação (opcional):** até 500 letras. "Conte o que viu." O microfone do teclado do aparelho já permite ditar.

- **Sem foto não continua.** Quem tocou errado usa **Voltar ao item**, no alto, e responde de novo.
- **Aviso fixo:** "Evite mostrar rostos e documentos."
- **Antes de enviar**, o aparelho reduz a foto para 1600 px no lado maior e retira a localização. O servidor confere e refaz a imagem.
- **Câmera indisponível:** "Não foi possível abrir a câmera. Escolha uma foto do aparelho."
- **Arquivo que não serve:** "Este arquivo não é uma foto que o sistema abre. Tire outra." · Mais de 20 MB: "Esta foto é grande demais. Tire outra."
- **Mesmo problema já aberto neste equipamento:** "Já existe a não-conformidade nº 12 para isto. Sua foto entra nela." Não se abre outra.

### 8.4 Conferir e salvar

"Confira e salve" · "8 conformes, 1 não conforme."

- **Primeiro os não conformes**, com foto e "Vai abrir não-conformidade" ou "Fica registrado para o chefe". Depois os outros. Tocar em um item volta a ele e retorna aqui.
- Em item não crítico, com `nao_conformidades.abrir`: caixa "Abrir não-conformidade para este também", desmarcada.
- Observação geral, opcional.
- **Salvar inspeção** (`primario`). Fica preso enquanto houver foto indo: "Enviando 1 foto…". Se falhou: "1 foto não foi enviada." · **Tentar de novo**.
- **Depois:** volta à ronda, a barra avança e um aviso diz "EXT-014 salvo." ou "EXT-014 salvo. 1 não-conformidade aberta." O pé já mostra o próximo.

### 8.5 Sair, retomar e o que dá errado

| Situação | O que acontece |
| --- | --- |
| Sair no meio | Sai na hora, sem pergunta. Aviso na ronda: "EXT-014 ficou pela metade. Suas respostas estão neste aparelho." |
| Retomar | O equipamento aparece como "Pela metade, item 4 de 9" e é o primeiro do pé. O rascunho vale só neste aparelho, some ao salvar, ao sair da conta ou depois de 7 dias |
| Sem rede ao responder | Nada trava: as respostas ficam no aparelho. Faixa: "Sem internet. Pode responder; para salvar, é preciso conexão." |
| Sem rede ao salvar | O texto de `sem-rede.ts`, com **Tentar de novo**. Repetir não duplica |
| Outra pessoa salvou antes | "Carlos Nogueira já inspecionou este, às 14:10." · "Suas respostas não foram gravadas." · **Ir para o próximo** · Ver a inspeção. Se havia não conforme, também **Abrir não-conformidade** com a foto já tirada |
| O equipamento saiu de uso, foi para manutenção ou mudou de unidade | "Este equipamento saiu da ronda." · **Ir para o próximo** |
| O checklist mudou no meio | Nada muda para quem já começou: vale a versão do começo |
| O mês virou no meio | Se ele está na ronda nova: "A ronda de dezembro fechou. Salvar na de janeiro?" · **Salvar em janeiro**. Se não está: "A ronda de dezembro fechou, e esta inspeção não pôde entrar." |
| Perdeu a permissão | `SemAcesso`; nada é gravado |

### 8.6 Teclado e leitor de tela

Cada item é um título que recebe o foco ao entrar, seguido de "Item 3 de 9". As respostas são botões de verdade, nesta ordem. As teclas 1, 2 e 3 respondem no computador, menos com o foco em campo de texto. Fotos pedem descrição automática: "Foto de EXT-014: ponteiro fora da faixa verde, 23/12/2026".

## 9. Não consigo inspecionar

É o "pular com motivo". Diálogo "Por que não dá para inspecionar?"

| Motivo | O que acontece |
| --- | --- |
| Porta trancada · Passagem bloqueada · Área interditada | Foto e observação. Fica "Sem acesso", esperando o chefe |
| **Não encontrei o equipamento** | Foto do lugar. Fica "Sem acesso" **e abre não-conformidade de gravidade alta**: "Equipamento não encontrado" |
| Outro | Foto e observação obrigatória: "Conte o motivo." |

**Enviar justificativa** · Voltar. Sem motivo: "Escolha o motivo." Sem foto: "Tire uma foto do lugar." Recado: "EXT-031 marcado como sem acesso."

- **Só para depois?** Basta sair e tocar em outro equipamento. Não precisa de motivo, porque ele continua pendente.
- **Enquanto espera**, qualquer pessoa ainda pode inspecionar, e isso resolve sem o chefe.
- **Aceitar** (chefe): "Aceitar a justificativa de EXT-031?" · "Ele conta como resolvido nesta ronda, sem inspeção." · **Aceitar** · Voltar. No histórico fica "Sem acesso", nunca "Conforme".
- **Recusar:** texto obrigatório, "O que falta fazer?" · **Recusar**. Volta a pendente com o recado à vista: "O chefe pediu outra tentativa: a chave está na portaria."
- **Ninguém aceita a própria justificativa**, a não ser que seja a única pessoa da empresa com a permissão ali. Recusa: "Outra pessoa precisa responder a esta justificativa."

## 10. A inspeção salva

"Inspeção de EXT-014" · "23/12/2026, 14:10 · Carlos Nogueira · Checklist versão 3". Resultado, itens com resposta, fotos, observações e "Aberto pela lista". Só leitura.

**Inspecionar de novo** (`secundario`), enquanto a ronda está aberta: "O que houve com a inspeção anterior?" (obrigatório) e começa outra. A nova passa a valer; a antiga fica, marcada "Substituída em 23/12/2026". Não-conformidade aberta pela antiga continua: quem trata pode encerrar como "Aberta por engano".

## 11. Não-conformidades

`/nao-conformidades` · "Não-conformidades" · "7 abertas, 2 em atendimento."

- **Atalhos:** "3 com prazo vencido", "2 sem responsável", "4 comigo". Só os que têm algum.
- **Filtros:** busca (número, código ou problema), Situação (Abertas e em atendimento, inicial · Abertas · Em atendimento · Concluídas), Gravidade, Tipo, Unidade, Edificação, Responsável. No celular, dentro de **Filtrar**, como em equipamentos.
- **Ordem:** prazo vencido primeiro; depois gravidade; depois o prazo mais perto; sem prazo no fim da gravidade dela.
- **Linha:** problema (link), "Nº 12 · EXT-014", local, situação com responsável e prazo, e as etiquetas. De 50 em 50.
- Sem botão vermelho: ela nasce na ronda ou na ficha do equipamento.

**Gravidade:**

| Gravidade | Quando | Prazo sugerido | Etiqueta |
| --- | --- | --- | --- |
| Alta | O equipamento pode não funcionar ou não dá para usar. É a de todo item crítico | 3 dias | `critica`, `TriangleAlert` |
| Média | Funciona, mas precisa de conserto. É a dos demais | 15 dias | `atencao`, `CircleAlert` |
| Baixa | Limpeza, placa, aparência | 30 dias | `neutra`, `Info` |

Os dias são sugestão nossa, sem norma por trás, e dá para mudar em cada uma.

**Situação:** Aberta → Em atendimento → Concluída, com volta por Reabrir. "Em atendimento" começa quando há responsável.

### 11.1 A ficha

← Não-conformidades · "Ponteiro fora da faixa verde" · "Nº 12 · EXT-014 · Aberta em 23/12/2026"

**Um botão vermelho por vez:** sem responsável, **Definir responsável**; com responsável, **Concluir**. Para o responsável sem `nao_conformidades.tratar`, **Contar o que foi feito**. No "⋯": Mudar gravidade · Mudar prazo · Abrir ficha do equipamento · Enviar equipamento para manutenção (com `equipamentos.editar`).

- **O problema:** fotos, observação, local do dia, gravidade, responsável, "Resolver até 26/12/2026" com "Venceu há 2 dias" quando for o caso, e de onde veio ("Ronda de extintores, dezembro de 2026").
- **Andamento:** do mais novo ao mais antigo, com foto quando houver. Cada mudança de responsável, prazo e gravidade entra aqui.

| Ação | Campos e textos |
| --- | --- |
| **Definir responsável** | Pessoa, entre as que alcançam o prédio e têm `nao_conformidades.ver` · Resolver até (sugerido pela gravidade, não antes de hoje) · Recado para a pessoa (opcional). Recado: "Rita Lemos ficou responsável até 26/12/2026." |
| **Contar o que foi feito** | Texto obrigatório de 3 a 500 letras e até 3 fotos. "Conte o que você fez." Não conclui. Recado: "Andamento registrado." |
| **Mudar gravidade** | Alta, Média ou Baixa, e "Por quê?" obrigatório. O prazo não muda sozinho. Há uma mudança PROVISÓRIA proposta no item 12.1 de [sistema-fatias.md](sistema-fatias.md) |
| **Mudar prazo** | Data e "Por quê?" obrigatório. O histórico guarda a anterior |
| **Concluir** | "Como terminou?": **Resolvido** ou **Aberta por engano**. Resolvido pede "O que foi feito?" e **foto de depois**, as duas obrigatórias. Engano pede só "Por que foi engano?". Recado: "Não-conformidade nº 12 concluída." |
| **Reabrir** | Só na concluída: "Por que reabrir?" obrigatório e novo prazo. Volta para "Em atendimento", com o mesmo responsável, ou "Aberta", se ele não alcança mais o lugar |

- **Foto de antes e de depois lado a lado** na concluída; no celular, uma embaixo da outra, com "Antes" e "Depois" escritos.
- **Concluir "Recarga vencida"** com a recarga ainda vencida no cadastro avisa: "No cadastro, a recarga continua vencida." · **Registrar serviço** (com `equipamentos.editar`) · Concluir mesmo assim.
- **Achada de novo na ronda seguinte:** continua a mesma, com "Visto de novo em 05/01/2027, por João Pires" e a foto nova.
- **Equipamento retirado de uso** com não-conformidade aberta: ela continua aberta, com o aviso "Este equipamento foi retirado de uso.", até alguém concluir.

### 11.2 Abrir fora da ronda

Na ficha do equipamento, "⋯" **Abrir não-conformidade**: "Qual é o problema?" (3 a 80 letras, vira o título) · Foto obrigatória · Observação · Gravidade, já em Média. **Abrir não-conformidade** · Cancelar. Recado: "Não-conformidade nº 13 aberta."

## 12. Checklists

`/rondas/checklists` · ← Rondas · "Checklists" · "As perguntas feitas em cada inspeção." Seis cartões: tipo, "10 itens, 8 críticos", "Padrão" ou "Mudado por Rita Lemos em 23/12/2026" · **Ver checklist** (`secundario`).

**`/rondas/checklists/extintores`** · "Checklist de extintores" · "Versão 3 · 10 itens". Uma lista numerada; cada item com pergunta, como verificar, "Crítico" ou "Comum" e "Vale para". Sem a permissão, é só leitura.

"⋯" do item: Editar · Subir · Descer · Retirar (`text-critico`). Embaixo, **Adicionar item**.

| Campo do item | Regra | Erros |
| --- | --- | --- |
| Pergunta | De 5 a 160 letras. "Escreva para que Sim queira dizer conforme." | "Escreva a pergunta, com 5 a 160 letras." · "Já existe esta pergunta no checklist." |
| Como verificar | Opcional, até 300 letras. "Diga onde olhar e o que não fazer." | |
| Nome do problema | De 3 a 80 letras. "Exemplo: Ponteiro fora da faixa verde." Vira o título da não-conformidade | "Dê um nome ao problema." |
| Item crítico | Caixa: "Se estiver errado, abre uma não-conformidade de gravidade alta." | |
| Vale para | "Todos" ou uma lista fixa do tipo. Extintores: por agente e por montagem. Hidrantes: por tipo, com mangueira, com abrigo. Alarme, iluminação e rotas: por tipo | "Escolha para quais vale." |

- **Nada vale até publicar.** Com mudanças, o pé mostra "3 mudanças sem publicar" · **Publicar mudanças** (`primario`) · Descartar. O rascunho é da empresa e aparece para quem mais edita, com o nome de quem mexeu.
- **Publicar:** "Publicar o checklist de extintores?" · "Vale para as próximas inspeções. As que já foram feitas não mudam." e a lista do que mudou. Recado: "Versão 4 publicada."
- **Retirar ou deixar de marcar crítico:** o mesmo diálogo destaca, em `atencao`: "Você está retirando 1 item crítico: O lacre está inteiro?"
- **De 1 a 30 itens.** Aviso com mais de 15: "Com muitas perguntas, a ronda fica demorada."
- **Todo equipamento precisa de pelo menos uma pergunta.** Recusa ao publicar: "Nenhuma pergunta vale para extintores de CO₂."
- **Voltar ao padrão:** "⋯" do cabeçalho. "Voltar ao checklist padrão?" · "As perguntas da empresa saem, e entram as do modelo. Você ainda precisa publicar." · **Voltar ao padrão** · Cancelar.
- **Versões anteriores:** "⋯" abre a lista com data e autor, só leitura.
- **Duas pessoas editando:** "Isto mudou enquanto você editava. Recarregue a página para ver como ficou."
- **Aviso no alto, até alguém conferir as normas:** "Este modelo é um ponto de partida. Confira com o responsável técnico da empresa."

## 13. Na ficha do equipamento

- **Seção Inspeções**, entre Prazos e Histórico: "Última: 23/12/2026, conforme" e as 12 mais recentes, com data, resultado e quem. Cada uma leva à inspeção. Vazia: "Nenhuma inspeção ainda."
- **Não-conformidades abertas**, acima dos prazos, só quando há alguma: problema, gravidade e prazo, com link.
- **Botão novo:** com ronda aberta, `rondas.inspecionar` e o equipamento pendente, **Inspecionar agora** (`secundario`; "Registrar serviço" continua o vermelho). Entra na ronda do mês.

**O que entra no Histórico**, com as frases que já existem:

| Evento | Frase |
| --- | --- |
| Inspeção sem problema | "Inspecionado: conforme." |
| Inspeção com problema | "Inspecionado: 2 itens não conformes." e o nome de cada um |
| Inspeção refeita | "Inspecionado de novo: conforme. A inspeção de 05/12/2026 foi substituída." |
| Sem acesso | "Sem acesso: porta trancada." e, depois, "Justificativa aceita." ou "Justificativa recusada." |
| Mês fechado sem inspeção | "Não foi inspecionado em novembro de 2026." |
| Não-conformidade | "Não-conformidade nº 12 aberta: ponteiro fora da faixa verde." · "Não-conformidade nº 12 concluída." · "Não-conformidade nº 12 reaberta." |

Cada linha tem data e quem fez, e leva ao registro. O texto livre não vai para o histórico, como já é hoje. Andamento, prazo e responsável ficam só na ficha da não-conformidade.

**No painel**, só o passo 5, como em `telas-da-empresa.md`, seção 6: botão "Abrir rondas", pronto quando existe uma inspeção salva. A permissão que cuida do passo passa a ser `rondas.planejar` ou `rondas.distribuir`. Para o brigadista, "Seu acesso está pronto" ganha o botão **Ver rondas**.

## 14. Estados

| Estado | O que aparece |
| --- | --- |
| Nenhuma programação, para quem planeja | `EstadoVazio`, `ClipboardCheck`: "Planeje a primeira ronda" · "Escolha o que inspecionar e o sistema cria a lista todo mês." · **Planejar rondas** (`primario`) |
| Nenhuma programação, para quem inspeciona | "Nenhuma ronda por enquanto" · "Quando o chefe de brigada planejar, ela aparece aqui." |
| Sem nenhum equipamento | "Primeiro, cadastre os equipamentos" · "A ronda é feita em cima deles." · **Cadastrar equipamento**, com `equipamentos.editar` |
| Mês sem ronda | "Nenhuma ronda em outubro de 2026." |
| Nada pendente nos seus pavimentos | "Seus pavimentos estão prontos" · "Ainda faltam 10 em pavimentos livres." · **Ver pavimentos livres** |
| Pessoa sem alcance em nenhum pavimento da ronda | A página "não encontrado" |
| Nenhuma não-conformidade | `EstadoVazio`, `CircleCheck`: "Nenhuma não-conformidade aberta" · "Os problemas achados nas rondas aparecem aqui." |
| Filtro sem resultado | "Nenhuma não-conformidade com estes filtros" · **Limpar filtros** |
| Carregando | Esqueleto na altura final. Entre um item e outro da inspeção não há espera: o checklist inteiro vem no começo |
| Foto carregando | Quadro neutro na proporção final. Falhou: "Não foi possível abrir a foto." · **Tentar de novo** |
| Enviando | Ícone girando no botão, com o mesmo texto; campos presos |
| Falha ao abrir | `ErroInesperado` |
| Sem rede ou falha ao enviar | Os textos de `sem-rede.ts`; tudo o que foi preenchido fica |
| Mudou enquanto se editava | "Isto mudou enquanto você editava. Recarregue a página para ver como ficou." |
| Endereço inválido, de outra empresa ou fora do alcance | A página "não encontrado", igual nos três casos |
| Sem a permissão de ver | `SemAcesso` |

**Movimento**, do ADR-006: ao responder, o botão afunda, o item sai para o lado e o próximo entra em 180 ms; ao salvar, a barra avança em 220 ms; o que outro inspecionou sai da lista em 180 ms. Expressivo só em três momentos: fim do pavimento, fim da ronda e não-conformidade concluída, com a marca se desenhando em até 600 ms e sem segurar o botão. Sem som. Com "reduzir movimento", tudo troca na hora.

## 15. Só o gancho, componentes e servidor

| Fora desta entrega | O que fica preparado |
| --- | --- |
| QR Code | A inspeção guarda como foi aberta (lista ou QR). O endereço de inspecionar recebe o equipamento. No pé da ronda há lugar para "Ler QR Code" ao lado do botão. Etiqueta de outra empresa responde "não encontrado" |
| Ronda sem internet | A inspeção tem um identificador criado no aparelho; o checklist vem inteiro no começo; o rascunho já mora no aparelho; salvar é uma chamada só, que pode repetir |
| Painel e alertas | Consultas prontas: rondas atrasadas, pendentes por unidade, não-conformidades abertas e vencidas. Eventos gravados: ronda concluída, item crítico reprovado, pavimento de outro inspecionado, responsável definido. **Nada é enviado ainda**: o chefe só vê ao abrir a tela |

**Em `src/ui`, dois componentes novos:** barra de progresso (`role="progressbar"`, com o texto ao lado) e foto (escolher, enviar, ver, remover). O resto já existe: `CabecalhoDaPagina`, `EstadoVazio`, `Dialogo`, `Menu`, `Campo`, `Selecao`, `AreaDeTexto`, `Escolha`, `Caixa`, `Etiqueta`, `Aviso`, `Botao`, `BotaoIcone`, `useRecado`. **Na pasta da tela:** as três respostas, a moldura de tela inteira e o rascunho.

**O servidor precisa ter:**

1. **Programação:** unidade, tipo, edificações (todas ou lista), repetição, dia, mês inicial, parada em. Uma ativa por tipo e unidade.
2. **Ronda:** programação, unidade, tipo, mês, fazer até, fechada em. **Única por tipo, unidade e mês**, garantido no banco.
3. **Nascer e fechar:** tarefa às 2 horas do dia 1º, que pode rodar de novo sem duplicar. Se ela atrasar, abrir `/rondas` faz o mesmo. Ao fechar, guarda a lista com código, descrição e caminho de cada equipamento.
4. **Distribuição:** ronda, pavimento, livre ou definido, pessoas, quem pegou. Copiada para a ronda seguinte, sem quem perdeu o alcance. Dois pegando o mesmo pavimento livre: vale o primeiro.
5. **Checklist:** modelos padrão da plataforma e cópia da empresa, por tipo, com versões que não mudam depois de publicadas e um rascunho. Uma função pura decide quais itens valem para um equipamento, a mesma na tela e no servidor.
6. **Inspeção:** identificador do aparelho, equipamento, ronda, versão do checklist, respostas, resultado, quem, começo, fim, como foi aberta, substituída por. **Uma válida por equipamento e ronda**, com índice único no banco. Não aceita alteração, só a marca de substituída.
7. **Salvar inspeção em uma transação:** confere permissão, ronda aberta, equipamento em uso, todos os itens respondidos, foto em cada não conforme e motivo onde é exigido; grava, abre as não-conformidades, escreve o histórico do equipamento e a auditoria. Repetir com o mesmo identificador devolve a mesma resposta.
8. **Justificativa:** motivo, foto, observação, situação, resposta e quem respondeu.
9. **Não-conformidade:** número em sequência por empresa, equipamento, item e inspeção de origem, gravidade, situação, responsável, prazo, ação corretiva, conclusão. Mudança de situação por tabela de transições. Uma aberta por equipamento e item. Andamento em tabela própria, só de acréscimo.
10. **Fotos no R2:** endereço assinado para enviar, preso à pessoa, à empresa, ao tamanho e ao tipo, com validade de minutos. Depois do envio: tipo conferido pelos bytes, limite de megapixels antes de abrir, imagem refeita sem dados de localização. Entrega só por endereço assinado e curto. Foto que não foi usada em 24 horas é apagada. **O R2 ainda não está ligado no projeto.**
11. **Isolamento** em toda tabela nova, e chaves que impedem ligar foto, inspeção ou não-conformidade a equipamento de outra empresa.
12. **Alcance:** contagens e listas só do que a pessoa alcança. Progresso da ronda também: quem vê um prédio lê "6 de 14 nos lugares que você vê".
13. **Consulta leve de progresso** para a atualização a cada 10 segundos, só com o que mudou.
14. **Permissão nova** `rondas.planejar` no catálogo e no cargo de fábrica.
15. **Limites:** 30 itens por checklist, 3 fotos por item, 20 MB por arquivo antes de reduzir e 3 MB depois.
16. **Auditoria na mesma transação** em planejar, distribuir, justificar, publicar checklist e em toda ação de não-conformidade, sem copiar o texto livre.

**Ordem de construção:** checklists de partida e a função "vale para"; programação e ronda; fotos; inspecionar; sem acesso; não-conformidades; distribuir e progresso ao vivo; edição de checklist; ficha do equipamento.

## 16. Decisões PROVISÓRIAS

O dono ainda não viu nenhuma. Em cada uma ficou a opção mais conservadora.

| # | Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- | --- |
| 1 | De quanto em quanto tempo? | Todo mês, com opção de 2, 3 e 6 meses ou uma vez. Mais de um mês gera aviso | Só mensal. Ou também semanal, que quebra a regra de uma ronda por mês e mudaria o modelo |
| 2 | Ronda que não terminou no mês | Fecha às 2 horas do dia 1º como "Incompleta", para sempre | Deixar terminar com atraso, nos primeiros dias do mês seguinte |
| 3 | Dá para deixar um prédio fora? | Sim, com aviso de quantos ficam sem inspeção | Sempre a unidade inteira |
| 4 | Quem planeja? | Permissão nova, `rondas.planejar` | Usar `rondas.distribuir`, sem permissão nova |
| 5 | Item não crítico reprovado | Fica registrado com foto e espera o chefe decidir | Abrir não-conformidade para todo não conforme |
| 6 | "Não se aplica" em item crítico | Pede o porquê | Aceitar sem explicação |
| 7 | "Não encontrei o equipamento" | Abre não-conformidade alta, além da justificativa | Só a justificativa |
| 8 | Aceitar a própria justificativa | Não, salvo se não houver outra pessoa | Permitir sempre |
| 9 | Foto da galeria | Aceita, porque a câmera pode falhar. A inspeção mostra "Foto escolhida do aparelho" | Só câmera. O navegador não garante isso por completo |
| 10 | Concluir não-conformidade | Texto e foto de depois obrigatórios, e só quem tem `nao_conformidades.tratar` | O responsável também conclui; ou foto opcional |
| 11 | Prazos por gravidade | 3, 15 e 30 dias, só como sugestão | Outros números, ou cada empresa define os seus |
| 12 | Não-conformidade sem equipamento | Não existe: todo problema é de um equipamento cadastrado | Permitir em um local, para casos como "goteira no corredor" |
| 13 | Rascunho no meio do checklist | Fica no aparelho, até 7 dias, e some ao sair da conta | Guardar no servidor e continuar em outro aparelho |
| 14 | Corrigir inspeção salva | Inspecionar de novo, com motivo, e só com a ronda aberta | Só o chefe pode mandar refazer |
| 15 | A empresa pode retirar item crítico? | Sim, com destaque ao publicar e registro na auditoria | Impedir: só acrescentar aos do padrão |
| 16 | Por quanto tempo guardar as fotos? | Sem prazo, enquanto a empresa existir. **Precisa de parecer sobre a LGPD** | Apagar depois de 5 anos |
| 17 | Barra inferior no celular do brigadista | Continua a gaveta, até existir a tela Perfil | Construir agora, com Início e Rondas |
| 18 | Quem confere os checklists? | Ninguém ainda. O aviso na tela diz que são um ponto de partida | Um responsável técnico assina a seção 3. **Precisa acontecer antes do lançamento** |

As mais caras de mudar depois: **1** e **2**, que definem o que é uma ronda, e **12**, que define a que o problema pertence.

**Dúvidas que não são só de gosto:**

- **Um tipo por vez cansa?** O dono decidiu uma ronda por tipo. Quem anda pelo andar passa por extintor, hidrante e placa juntos. O atalho "Aqui também faltam 3 hidrantes" alivia; se não bastar no uso real, o caminho é uma lista única por pavimento, com as rondas separadas por trás.
- **O chefe precisa abrir o sistema para saber de um item crítico**, até os alertas existirem.
- **Ronda extraordinária**, depois de um incidente, continua sem desenho, como já dizia o vault. "Só uma vez" não resolve, porque há uma por tipo e mês.

## 17. O que foi conferido

**No código e no vault, por leitura:** Mapa de telas e fluxo da ronda, Roadmap, Modelo de dados, Autorização, Segurança e LGPD, ADR-005, partes do ADR-006, Perguntas em aberto, `permissoes.ts`, o painel, o menu, `src/ui`, `src/modulos/equipamentos` (schema, regras e histórico), `escolher-local.tsx`, `layout.md`, `equipamentos.md` e `estrutura-da-empresa.md`.

**Nas normas:** Portaria Inmetro 58/2022, nos itens citados. Da IT 16 de Minas, só trechos de uma edição já substituída. Nenhuma norma da ABNT foi lida; os números delas na seção 3 são de memória.

**Bancada:** HTML com as classes deste documento e o `globals.css` atual, no Chrome. Doze telas (rondas, ronda, planejar, distribuir, lista e ficha de não-conformidade, checklist, e cinco da inspeção) em 256, 320, 390, 768, 1280 e 1920 px: 72 casos sem rolagem lateral, com nome de edificação de 87 letras. Menor letra 16 px, menor botão 44 px.

**Alcance do polegar:** nas cinco telas da inspeção, em 390 × 664, 360 × 560 e 320 × 480 px, os botões do pé ficaram sempre inteiros à vista, sem rolar. As três respostas têm 64 px, com 12 px entre elas. Com pergunta de 132 letras e ajuda longa, o texto rola e as respostas ficam. O pé das respostas ocupa 293 px: em 320 × 480 sobra pouco para a pergunta, e por isso a regra de soltar o pé em tela baixa.

**Vistos por imagem:** dez telas em 390 px, cada uma em um dos temas, e a lista de não-conformidades em 1440 px no claro.

**Diferenças entre a bancada e este texto:** na bancada, "Planejar" e "Checklists" estão acima dos cartões, "Concluir" aparece com o problema ainda sem responsável, e a etiqueta tem 16 px, não os 14 do componente. O pé que se solta em tela baixa e "Mostrar", na ronda, entraram depois e não foram medidos.

**Não conferido:** câmera e envio de foto em aparelho real, vibração, "Não consigo inspecionar", fim de pavimento e de ronda, edição de item, programação, diálogos da não-conformidade, erros, teclado, leitor de tela, zoom de 200%, letra de 32 px, uso com luva e com sol. **A tela de inspecionar precisa de um teste com um brigadista de verdade antes de ser dada como pronta.**
