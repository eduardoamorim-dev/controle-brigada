# Painel e alertas

Tarefa T-058, 24/12/2026. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`; prazos em `equipamentos.md`; rondas e não-conformidades em `rondas.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** quem abre o sistema sabe, em poucos segundos, o que fazer agora. Quem não abre fica sabendo por e-mail.

**Quem usa:** o Master e o Chefe de brigada, para cuidar de tudo. O brigadista, para saber o que é dele. O Auditor, para consultar.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Painel | `/painel` | O que fazer agora e como está o mês |
| Alertas | `/alertas` | A lista de tudo que venceu, atrasou ou está perto |
| Avisos por e-mail (**fase 2**) | `/conta/avisos` | Escolher se recebe o resumo |
| Parar avisos (**fase 2**) | `/parar-avisos` | Desligar pelo link do e-mail, sem entrar |

**O que já era decisão** (vault): o alerta é calculado na hora, e só o envio é gravado; cada alerta leva ao equipamento; os prazos avisam com 30 dias; o alerta segue só o prazo técnico, nunca o interesse de quem anuncia.

**Decisões novas:** seção 11, todas PROVISÓRIAS, com a alternativa.

## 1. As regras

- **Alerta não é mensagem.** Não tem "lido", "arquivar" nem "adiar". Ele some quando o problema é resolvido, e só assim.
- **Só o que a pessoa alcança.** Quem vê um prédio vê, conta e recebe por e-mail só o que é daquele prédio. O texto nunca diz que existe mais.
- **Cada número abre uma lista com a mesma quantidade.** O 3 de "3 com prazo vencido" abre 3 linhas.
- **Não se somam os números.** Um extintor com a recarga vencida e o teste vencendo conta nos dois. Não existe "20 pendências no total".
- **"Sem data" pede atenção.** Nunca conta como em dia.
- **O sistema nunca diz que a empresa está "segura", "regular" ou "em dia".** Diz só que não há nada vencido nem atrasado.
- **Datas** no fuso de Brasília. Prazos e não-conformidades viram à meia-noite; rondas, às 2 horas, como já é no código.

**O que vira alerta:**

| Assunto | Vira alerta quando | Some quando |
| --- | --- | --- |
| Prazo vencendo | Faltam 30 dias ou menos, contando hoje | O serviço é registrado, ou o equipamento é retirado |
| Prazo vencido | No dia seguinte ao "vence em" | O mesmo |
| Sem data | O tipo tem o prazo e ninguém informou | A data é informada |
| Item crítico reprovado | A inspeção é salva. É a não-conformidade de gravidade alta ainda aberta | Ela é concluída |
| Não-conformidade fora do prazo | No dia seguinte ao "resolver até" | Ela é concluída, ou o prazo muda |
| Ronda atrasada | Passou do "fazer até" e falta algum equipamento | Tudo é resolvido, ou o mês fecha |
| Ronda que vai fechar incompleta | Faltam 7 dias ou menos para o mês acabar, e falta algum equipamento | O mesmo |
| Espera a sua resposta | Chega uma justificativa, ou um item não crítico reprovado fica sem decisão | Alguém responde, ou o mês fecha |

## 2. Quem vê o quê

O sistema olha a **permissão**, não o nome do cargo, porque a empresa cria os próprios cargos.

| Painel | Para quem | Hoje |
| --- | --- | --- |
| **De quem cuida** | Tem, em algum lugar: `equipamentos.editar`, `nao_conformidades.tratar`, `rondas.aceitar_justificativa`, `rondas.distribuir` ou `rondas.planejar`. Também quem só consulta: vê, mas não tem `rondas.inspecionar` | Master, Chefe de brigada, Auditor |
| **De quem faz** | Tem `rondas.inspecionar` e nenhuma das de cima | Brigadista |

| Parte | Permissão para aparecer |
| --- | --- |
| Prazos dos equipamentos | `equipamentos.ver` |
| Não-conformidades | `nao_conformidades.ver` |
| Esperam a sua resposta | `rondas.aceitar_justificativa` (justificativas) e `nao_conformidades.abrir` (problemas sem decisão) |
| Rondas do mês | `rondas.ver` |

- O Auditor vê os números e não vê botão de agir.
- **Alertas no menu**, depois de Painel, com o ícone `Bell`, só para quem tem o painel de quem cuida. O brigadista tem o que é dele no Painel. Sem número ao lado do item.
- Nome de pessoa só com `brigada.ver` ali, como já é nas outras telas.

## 3. O painel de quem cuida

`/painel` · "Olá, Rita" · nome da empresa

```
┌ celular, 390 px ─────────────┐   ┌ computador ────────────────────────────────────┐
│ Olá, Rita                    │   │ Olá, Rita                  Unidade [Todas    ▾]│
│ Metalúrgica Souza            │   │ ┌────────────────────────────────────────────┐ │
│ Unidade [Todas ▾]            │   │ │ Comece por aqui                            │ │
│ ┌──────────────────────────┐ │   │ │ 2 não-conformidades de gravidade alta      │ │
│ │ Comece por aqui          │ │   │ │ sem responsável      [Definir responsáveis]│ │
│ │ 2 não-conformidades …    │ │   │ └────────────────────────────────────────────┘ │
│ │ [ Definir responsáveis ] │ │   │ É seu                                          │
│ └──────────────────────────┘ │   │ Extintores 1º andar e 2º andar, faltam 12    › │
│ É seu                        │   │ Pede atenção                                   │
│ Extintores 1º andar, …     › │   │ ┌Prazos─────┐ ┌Não-conform.┐ ┌Esperam você┐   │
│ Pede atenção                 │   │ │! 3 venc. ›│ │! 2 fora   ›│ │ 3 justif. ›│   │
│ ┌ Prazos dos equipamentos ─┐ │   │ │  5 vencem›│ │  2 sem    ›│ │ 1 problema›│   │
│ │ ! 3 com prazo vencido  › │ │   │ └───────────┘ └────────────┘ └────────────┘   │
│ │   5 vencem em 30 dias  › │ │   │ Rondas de dezembro                             │
│ └──────────────────────────┘ │   │ Extintores  ▓▓▓░░ 18 de 48  Atrasada  [Ver]    │
│ …                            │   │ Vencidos e próximos a vencer                   │
└──────────────────────────────┘   └────────────────────────────────────────────────┘
```

A ordem é esta nas duas larguras. **Sem gráfico.** Só o número, a frase e a barra de progresso das rondas, que já existe.

**Unidade:** `Selecao`, só com mais de uma no alcance. "Todas as unidades" ou uma. Fica no endereço e vale para a página toda.

### 3.1 Comece por aqui

Um cartão com **o único botão vermelho da página**. Vale a primeira linha que se aplicar e que a pessoa possa resolver:

| # | Situação | Título | Texto | Botão |
| --- | --- | --- | --- | --- |
| 1 | Ronda que fecha hoje ou amanhã, com algo faltando, para quem inspeciona, distribui ou planeja | "A ronda de extintores fecha amanhã" (ou "hoje") | "Faltam 4 equipamentos." | **Continuar ronda**, se pode inspecionar; senão **Ver ronda** |
| 2 | Gravidade alta sem responsável, com `nao_conformidades.tratar` | "2 não-conformidades de gravidade alta sem responsável" | "Defina quem resolve e até quando." | **Definir responsáveis** |
| 3 | Não-conformidade com a pessoa, fora do prazo | "1 não-conformidade sua está fora do prazo" | O problema e o código, se for uma só | **Abrir não-conformidade**, ou **Ver as minhas** |
| 4 | Justificativa esperando | "3 justificativas esperam você" | "Alguém não conseguiu inspecionar e explicou por quê." | **Responder** |
| 5 | Prazo vencido, com `equipamentos.editar` | "3 equipamentos com prazo vencido" | "Mande para o serviço, ou registre o que já foi feito." | **Ver vencidos** |
| 6 | Não-conformidade de outros fora do prazo, com `tratar` | "2 não-conformidades fora do prazo" | "Fale com quem ficou responsável, ou mude o prazo." | **Ver atrasadas** |
| 7 | Pavimento da pessoa com algo faltando | "Faltam 12 extintores nos seus pavimentos" | "1º andar e 2º andar, Matriz. Fazer até 31/12." | **Começar** ou **Continuar ronda de extintores** |
| 8 | Não-conformidade com a pessoa, no prazo | "1 não-conformidade para você resolver" | "Até 26/12/2026." | **Abrir não-conformidade**, ou **Ver as minhas** |
| 9 | Pavimento livre com algo faltando, para quem inspeciona | "Há pavimentos livres na ronda de alarme" | "3º andar, faltam 4." | **Ver pavimentos livres** |
| 10 | Prazo vencendo, com `equipamentos.editar` | "5 equipamentos vencem em até 30 dias" | "O primeiro é o EXT-021, em 02/01/2027." | **Ver o que vence** |
| 11 | Sem data, com `equipamentos.editar` | "12 equipamentos sem data de prazo" | "Sem a data, o sistema não consegue avisar." | **Informar datas** |

- Com um só item, o botão leva direto a ele. Com vários, à lista já filtrada.
- **Nada se aplica:** o cartão some, e no lugar vem `Aviso` de `ok`: "Nada vencido nem atrasado" · "Nos lugares que você vê, até agora." Só aparece com zero vencidos, zero sem data, zero não-conformidades fora do prazo e zero rondas atrasadas.
- O cartão tem fundo neutro. O vermelho fica só no botão, para não disputar com os vencidos (ADR-006).

### 3.2 É seu

Só quando há algo no nome da pessoa: pavimentos dela com pendência e não-conformidades com ela. Uma linha por ronda e uma para as não-conformidades:

- "**Extintores** 1º andar e 2º andar, faltam 12"
- "**1 não-conformidade** para você resolver até 26/12/2026" · "**3 não-conformidades** para você resolver, 1 fora do prazo"

O que já está em "Comece por aqui" não se repete aqui.

### 3.3 Pede atenção

Até três cartões. Cada linha é um link de 48 px ou mais, a linha inteira. **Linha com zero não aparece; cartão sem linha também não.**

| Cartão | Linhas | Leva para |
| --- | --- | --- |
| **Prazos dos equipamentos** | "3 com prazo vencido" · "5 vencem em até 30 dias" · "12 sem data informada" | Alertas, assunto Prazos, já no filtro |
| **Não-conformidades** | "2 fora do prazo" · "2 sem responsável" · "9 abertas ao todo" | `/nao-conformidades`, com os atalhos que já existem |
| **Esperam a sua resposta** | "3 justificativas de quem não teve acesso" · "1 problema sem decisão" | Alertas, assunto Respostas |

Vencido e fora do prazo vêm com `CircleAlert` e o número em `text-critico`. Os outros, em `text-texto`. Cor nunca vai sozinha.

### 3.4 Rondas do mês

"Rondas de dezembro" · uma linha por ronda: tipo, unidade e "Fazer até 20/12", barra, "18 de 48 resolvidos", a etiqueta de `rondas.md` e **Ver ronda** (`secundario`).

- **Ordem:** atrasada, perto do fim, não começou, em andamento, concluída.
- Mais de 8: mostra 8 e o link "Ver as 14 rondas".
- **Até o dia 10**, se o mês anterior fechou com falta, uma linha no alto: `CircleAlert`, "Novembro fechou com 4 sem inspeção." · **Ver**.
- Sem ronda no mês e com `rondas.planejar`: "Nenhuma ronda em dezembro." · **Planejar rondas** (`secundario`).

### 3.5 Vencidos e próximos a vencer

Os 5 primeiros da lista de Alertas, assunto Prazos: código, o que é, onde fica, etiqueta e nome do prazo. Depois, "Ver todos os prazos". Some sem nenhum.

### 3.6 O passo a passo de começo

- **Antes de a empresa estar em uso**, fica no alto, como hoje, com um botão vermelho. As outras partes vêm abaixo se já tiverem algo, e "Comece por aqui" não aparece, para não haver dois botões vermelhos.
- **Em uso** é ter um equipamento e uma inspeção salva. A partir daí os cartões saem, e o que faltar vira uma linha no fim da página: "Falta trazer a brigada." · **Adicionar pessoas** (`secundario`).
- **Tudo pronto:** some. Sem festa e sem botão de fechar.
- **O que precisa mudar no código:** hoje cada passo é conferido no alcance da pessoa, e "Trazer a brigada" nunca fica pronto para quem não tem as permissões de pessoas. Assim, um chefe de um prédio só veria o passo a passo para sempre. Os passos passam a valer pela **empresa inteira**, e o servidor devolve só sim ou não.

## 4. O painel do brigadista

`/painel` · "Olá, João" · nome da empresa. Só o que é dele hoje.

1. **Comece por aqui**, com as mesmas regras da seção 3.1. Para ele valem as linhas 1, 3, 7, 8 e 9.
2. **É seu**, como na seção 3.2.
3. **Livres para quem quiser:** "**Alarme** 3º andar, faltam 4". Até 5 linhas, depois "Ver as rondas".
4. **Ler QR Code** (`secundario`), de `qr-code.md`.

- Justificativa recusada volta para quem a enviou, em "É seu": "**EXT-031** o chefe pediu outra tentativa". Leva à ronda, onde está o recado.
- **Nada para fazer:** `EstadoVazio`, `CircleCheck`: "Nada pendente para você" · "Quando houver algo no seu nome, aparece aqui." · **Ver rondas** (`secundario`).
- **Nenhuma ronda ainda:** a tela de hoje, "Seu acesso está pronto", com o texto "Quando o chefe de brigada planejar uma ronda, ela aparece aqui."
- Os totais da empresa não aparecem. Equipamentos e não-conformidades continuam no menu.

## 5. Alertas

`/alertas` · "Alertas" · "3 vencidos, 2 atrasados, 5 nos próximos 30 dias."

**Filtros**, no endereço, sem o texto da busca:

| Filtro | Opções |
| --- | --- |
| Assunto | Tudo (inicial) · Prazos · Não-conformidades · Rondas · Respostas |
| Quando | Tudo (inicial) · Já passou · Próximos 30 dias · Sem data |
| Tipo | Todos · os seis tipos |
| Unidade e Edificação | Só com mais de uma |
| Busca | "Código, problema ou lugar" |

No celular ficam dentro de **Filtrar**, como em Equipamentos.

**Grupos, nesta ordem:** "Já passou do prazo" · "Gravidade alta" · "Esperam a sua resposta" · "Nos próximos 30 dias" · "Sem data". Dentro do grupo, o mais antigo primeiro. Sem filtro em **Quando**, cada coisa aparece **uma vez**, no primeiro grupo em que couber. Com o filtro, vem tudo que combina com ele, em um grupo só: é assim que "5 vencem em até 30 dias" abre 5 linhas, mesmo que uma delas também tenha outro prazo vencido.

| Linha | Título (link) | Embaixo | Etiqueta |
| --- | --- | --- | --- |
| Prazo | "EXT-014", leva à ficha | "Pó ABC, 6 kg" e o lugar | "Vencido há 12 dias" e, ao lado, "Recarga" |
| Não-conformidade | "Ponteiro fora da faixa verde" | "Nº 12 · EXT-031", o lugar, "Com Carlos Nogueira" ou "Sem responsável" | "Fora do prazo há 4 dias" ou "Gravidade alta" |
| Ronda | "Ronda de hidrantes" | "Matriz · 2 de 10 resolvidos" | "Atrasada há 4 dias" ou "O mês fecha em 7 dias" |
| Justificativa | "EXT-031: porta trancada" | O lugar, quem enviou e quando | "Espera a sua resposta" |

- **Um equipamento, uma linha**, mesmo com dois prazos. A segunda etiqueta vem embaixo da primeira, com o nome dela. É o que faz o número do painel bater com a lista.
- **Sem botão por linha e sem botão vermelho.** O serviço se registra na ficha, onde estão os dados.
- De 50 em 50, com "Anteriores" e "Próximas".
- No computador, três colunas alinhadas: o quê, onde, prazo.

## 6. O resumo por e-mail (fase 2)

> **Fora desta fase.** *Mudou em 24/12/2026 (T-063):* o resumo passou para a fase 2, como já dizia o Roadmap, porque ainda não há agendador nem domínio. Nada foi construído além da conta dos números (`src/modulos/painel/resumo.ts`). O desenho abaixo fica guardado.

**Um e-mail por dia, no máximo.** Sai às 7 horas, no fuso de Brasília, e só se houver novidade desde o último.

| Dia | O que vai |
| --- | --- |
| Segunda-feira | As novidades e **tudo que continua aberto** |
| Outros dias | Só as novidades. Sem novidade, não sai nada |

**O que conta como novidade, e para quem:**

| Novidade | Quem recebe |
| --- | --- |
| Um prazo entrou nos 30 dias | `equipamentos.editar` no prédio |
| Um prazo venceu | `equipamentos.editar` no prédio |
| Um item crítico foi reprovado | `nao_conformidades.tratar` no prédio |
| Uma não-conformidade passou do prazo | O responsável e quem tem `nao_conformidades.tratar` no prédio |
| Uma não-conformidade ficou com a pessoa | O responsável |
| Uma justificativa chegou | `rondas.aceitar_justificativa` no prédio |
| Uma ronda vai fechar incompleta: 7 dias antes e na véspera do fim do mês | `rondas.distribuir` ou `rondas.planejar` no prédio, e quem tem pavimento com pendência, só sobre o dele |
| Um mês fechou com falta | `rondas.distribuir` ou `rondas.planejar` no prédio |

- **Sem aviso dobrado:** a mesma coisa aparece como novidade uma vez, e depois só na segunda-feira.
- **O alcance é conferido na hora do envio.** Quem saiu, foi suspenso ou perdeu o prédio não recebe.
- **Quem começa recebendo:** quem tem e-mail confirmado e alguma permissão da tabela, ou algo no próprio nome. O Auditor não recebe.
- **Conta só de CPF não tem e-mail.** Nada é enviado, e o endereço interno dela nunca é usado. O aviso dela é o Painel. O chefe continua vendo a pendência no nome da pessoa.

**O texto.** Só números e textos fixos: **sem código, lugar, nome de pessoa nem nome da empresa.** O e-mail pode ser encaminhado, e um equipamento vencido é uma fraqueza da empresa. Também mantém a regra de `mensagens.ts`: nada digitado por alguém vai para dentro do e-mail.

> **Assunto:** Resumo da brigada, 24/12/2026
>
> Novidades desde o último resumo:
>
> 2 equipamentos com prazo vencido
> 1 item crítico reprovado em uma ronda
> 3 justificativas esperando a sua resposta
>
> [Ver os alertas]
>
> Este resumo é uma ajuda e pode falhar. Confira sempre o Painel.
> Para mudar ou parar estes avisos: [Avisos por e-mail]

Na segunda-feira, o assunto é "Resumo da semana, 28/12/2026", e depois das novidades vem "Continua aberto:", com os números de tudo.

"Ver os alertas" abre `/alertas`, ou `/painel` para o brigadista. Quem não está com a conta aberta entra e volta para lá.

## 7. Escolher e desligar (fase 2)

> **Fora desta fase.** *Mudou em 24/12/2026 (T-063):* sem o resumo, não há o que escolher. "Avisos por e-mail" não aparece no menu da conta, e nenhuma das duas telas existe.

**No menu da conta**, "Avisos por e-mail" (`Mail`), só para quem tem e-mail.

`/conta/avisos` · "Avisos por e-mail" · "Vão para r***@exemplo.test." `Escolha`:

| Opção | Explicação |
| --- | --- |
| **Todo dia, se houver novidade** (inicial) | "Às 7 horas. Na segunda, vem também o que continua aberto." |
| **Só na segunda-feira** | "Um resumo por semana." |
| **Não receber** | "Você continua vendo tudo no Painel e em Alertas." |

- **Salvar** (`primario`). Recado: "Avisos salvos."
- Embaixo: "Último resumo enviado em 21/12/2026." ou "Nenhum resumo enviado ainda." É como a pessoa descobre que o envio parou.
- Quem não recebe nada por causa do cargo: "O seu cargo não recebe avisos por e-mail." e, sem escolha, o link "Ir para o Painel".
- E-mails da conta (confirmação, senha, convite) não mudam: "Os e-mails sobre a sua senha continuam chegando."

**Pelo link do e-mail**, `/parar-avisos`, sem precisar entrar:

| Situação | Tela |
| --- | --- |
| Abriu | "Parar os avisos por e-mail?" · "Você continua vendo tudo no Painel." · **Parar os avisos** (`primario`) · Só na segunda-feira (`secundario`) |
| Feito | "Pronto" · "Você não recebe mais os resumos. Para voltar, use Avisos por e-mail, no menu da conta." · **Entrar** |
| Feito, na opção da semana | "Pronto" · "Agora só na segunda-feira." · **Entrar** |
| Link ruim ou velho | "Este link não vale mais" · "Entre e mude em Avisos por e-mail." · **Entrar** |

- Abrir o link não desliga nada: só o botão desliga. Programas de segurança abrem links sozinhos.
- O código do link vai depois do `#`, como nos outros links do sistema, e só serve para isto. Vale 90 dias. A tela não mostra de quem é o e-mail.

## 8. O gancho do fornecedor

**Nada aparece agora.** Fica preparado para a fase de divulgação:

| O quê | Como fica |
| --- | --- |
| Categoria do alerta | Cada prazo já diz qual serviço resolve: recarga e inspeção do CO₂ são "Recarga e manutenção de extintores"; teste hidrostático e ensaio de mangueira têm a sua; bateria depende do tipo do equipamento |
| Lugar na tela | Uma linha embaixo da etiqueta, só em alerta de prazo, só para quem tem `fornecedores.pedir_orcamento` |
| Região | **A unidade não tem cidade no cadastro.** Vai precisar |

Regras que já valem: vem escrito "Patrocinado"; não muda a ordem, a quantidade nem o texto do alerta; nenhum dado sai sem a pessoa clicar e ler o que será enviado; não entra no e-mail; não existe em não-conformidade nem em ronda.

## 9. Estados

| Estado | O que aparece |
| --- | --- |
| Alertas sem nada | `EstadoVazio`, `CircleCheck`: "Nada vencido nem atrasado" · "Nos lugares que você vê, até agora." |
| Filtro sem resultado | "Nenhum alerta com estes filtros" · **Limpar filtros** |
| Sem nenhum equipamento | "Os alertas começam com os equipamentos" · "Cadastre o primeiro, com as datas." · **Cadastrar equipamento**, com `equipamentos.editar` |
| Carregando | Esqueleto na altura final. "Comece por aqui" tem o lugar guardado, para a página não pular |
| Uma parte falhou | Só ela mostra "Não foi possível carregar esta parte." · **Tentar de novo**. O resto continua. **Nunca vira zero nem "Nada vencido"** |
| Falha geral | `ErroInesperado` |
| Pessoa sem nenhum cargo | "Seu acesso ainda não tem um cargo" · "Fale com quem administra a empresa." |
| Sem a permissão de ver | `SemAcesso`, em Alertas |
| Sem rede ao salvar os avisos | Os textos de `sem-rede.ts`, com a escolha mantida |

**Atualização:** os números são de quando a página abriu. Voltar ao Painel depois de resolver algo busca de novo.

**Movimento:** a entrada suave que o Painel já tem. Os números não contam de zero até o valor. A etiqueta e as linhas não piscam. Com "reduzir movimento", tudo aparece na hora.

**Leitor de tela:** cada linha é um link com a frase inteira, "3 com prazo vencido". A barra diz "Ronda de extintores: 18 de 48 resolvidos". Títulos em ordem: um `h1`, um `h2` por parte.

## 10. Componentes e servidor

**Em `src/ui`, nada novo.** Usa `CabecalhoDaPagina`, `Selecao`, `Etiqueta`, `BarraDeProgresso`, `EstadoVazio`, `Aviso`, `Escolha`, `Botao`, `EntradaSuave` e `useRecado`. **Na pasta da tela:** "Comece por aqui", a linha com número e seta, e a linha de alerta. `EtiquetaDePrazo` e `EtiquetaDaRonda` já existem.

**O servidor precisa ter** (os itens 7 a 12 e o 14 são do e-mail e ficam para a **fase 2**):

1. **Uma consulta do painel**, com a pessoa e a unidade, que devolve os números, "o que é seu" e as rondas. As contas de cada número e de cada lista usam o mesmo filtro.
2. **Prazos de todos os tipos juntos**, com página. Hoje a lista é de um tipo por vez.
3. **"Comece por aqui"** como função pura: recebe os números e as permissões e devolve uma linha da tabela 3.1. Fácil de testar.
4. **O que falta em cada pavimento** da pessoa e nos livres. Hoje a consulta devolve só os nomes.
5. **Justificativas e problemas sem decisão da empresa toda**, contados sem abrir ronda por ronda.
6. **Os passos de começo pela empresa inteira** (3.6), só com sim ou não.
7. **Preferência por membro:** diário, semanal ou nenhum. Fica na empresa, não na conta.
8. **Registro do envio:** membro, dia, tipo, situação, tentativas. **Um por membro e dia**, garantido no banco: rodar duas vezes não manda dois. Sem endereço e sem o texto.
9. **O comando do resumo**, às 7 horas, uma empresa por vez, como `rondas:virar-mes`. A novidade é calculada pelo período desde o último envio da pessoa, então um dia perdido não se perde: entra no próximo.
10. **O mesmo cálculo de alcance** da tela, montado com `concessoesDosMembros`. Nunca uma consulta própria para o e-mail.
11. **Nova tentativa** até as 12 horas, em falha do Resend. Depois disso, fica para o dia seguinte. Hoje `enviarDepois` não repete e se perde se o servidor parar: não serve para isto.
12. **Código do link de parar:** assinado, só para esta ação, 90 dias. Fora de log e de auditoria.
13. **Voltar para onde ia** depois de entrar, de uma lista fixa de destinos. É o mesmo mecanismo de `qr-code.md`, seção 5.
14. **Auditoria** da mudança de preferência, na mesma transação.

**O que ainda não existe e segura o e-mail:**

- **O agendador** (pg-boss ou o do servidor). Sem ele, ninguém roda o comando.
- **O domínio**, que está sem registro. Sem ele, o Resend não envia.
- **O limite gratuito do Resend: 100 por dia e 3.000 por mês**, conferido em busca na web, em 24/12/2026. É a mesma cota dos e-mails de senha e de confirmação. O resumo usa no máximo **60 por dia**, somando todas as empresas; o que passar fica para o dia seguinte, e quem espera há mais tempo vai primeiro. Senha e confirmação nunca esperam. Com umas 60 pessoas recebendo por dia, já é hora do plano pago.

**Ordem de construção:** painel de quem cuida; painel do brigadista; Alertas. Na **fase 2**: preferência; resumo, que dependem de agendador e de domínio.

## 11. Decisões PROVISÓRIAS

O dono ainda não viu nenhuma.

| # | Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- | --- |
| 1 | De quanto em quanto tempo vai o e-mail? | Um por dia, só com novidade; completo na segunda | Só semanal, ou um por dia sempre |
| 2 | Item crítico reprovado espera o resumo? | Sim, vai às 7 horas do dia seguinte | E-mail na hora, só para gravidade alta. **É a troca que eu mais recomendo discutir** |
| 3 | O e-mail diz qual equipamento? | Não, só números | Listar os códigos, mais prático e mais exposto |
| 4 | O e-mail diz o nome da empresa? | Não | Sim, quando uma pessoa puder abrir mais de uma empresa |
| 5 | Quem começa recebendo? | Quem pode resolver, com e-mail confirmado | Ninguém: cada um liga |
| 6 | Escolher por assunto? | Não. São três opções para tudo | Uma chave por assunto |
| 7 | Parar pelo link sem entrar? | Sim, com um botão | Exigir a entrada. Mais gente marcaria como spam, e o domínio é o mesmo da troca de senha |
| 8 | Dá para adiar ou esconder um alerta? | Não. Só some resolvido | "Lembrar em 7 dias", com registro |
| 9 | Quantos dias de aviso? | 30 para prazos, 7 para o fim do mês da ronda | Cada empresa escolhe |
| 10 | O brigadista vê os números da empresa? | Não, só o que é dele e o que está livre | Os mesmos cartões de quem cuida |
| 11 | O Auditor recebe e-mail? | Não | Recebe o da segunda-feira |
| 12 | Segunda sem nada aberto manda e-mail? | Não. A data do último envio fica em Avisos por e-mail | Mandar "Nada vencido nem atrasado", que prova que o envio funciona |
| 13 | Quando o passo a passo sai? | Com um equipamento e uma inspeção; o resto vira uma linha | Só com os cinco prontos |
| 14 | Número no menu, ao lado de Alertas? | Não: custa uma consulta em toda página | Mostrar o que já passou do prazo |

As mais caras de mudar depois: **2** e **3**, porque mudam o que as pessoas esperam do e-mail.

**Dúvidas que não são só de gosto:**

- **Fase do fornecedor.** O Roadmap diz fase 3, e a tarefa T-058 dizia fase 2. O e-mail já foi resolvido: fase 2, como no Roadmap.
- **Quem responde se um aviso falhar e um prazo vencer?** Já é a pergunta 17 do vault. O rodapé ajuda, mas não substitui um parecer.
- **Um prédio pode ficar sem ninguém que receba e-mail**, por exemplo com um chefe que só tem CPF. O Master recebe tudo, a menos que desligue. Ninguém é avisado disso ainda.

## 12. O que foi conferido

**No código e no vault, por leitura:** o painel, o menu, o menu da conta, `permissoes.ts`, `pode.ts`, `sessao.ts`, o envio de e-mail, as consultas e tabelas de equipamentos e de rondas, as telas de rondas, equipamentos e não-conformidades, Roadmap, Modelo de dados, Mapa de telas, Monetização, ADR-006 e Perguntas em aberto.

**Bancada:** HTML com as classes deste documento e o `globals.css` atual, no Chrome. Painel de quem cuida, painel do brigadista, Alertas e Avisos por e-mail em 256, 320, 390, 768, 1280 e 1920 px: 24 casos sem rolagem lateral, com edificação de 87 letras. Menor letra 16 px, menor alvo de toque 44 px. Vistos por imagem em 390 px, cada um em um tema, e o painel em 1176 px no claro.

**Não conferido:** o e-mail em programa nenhum, a tela de parar avisos, os filtros de Alertas dentro de **Filtrar**, os estados de erro e vazio, teclado, leitor de tela, zoom de 200% e o tempo da consulta em uma empresa grande.
