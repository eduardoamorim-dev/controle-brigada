# Auditoria

Tarefa T-063, 24/12/2026. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** responder "quem mexeu nisto, e quando?", sem precisar pedir a ninguém.

**Quem usa:** o Master, quando algo mudou e ninguém sabe por quê. O Auditor, para conferir um período. Quase sempre no computador.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Auditoria | `/empresa/auditoria` | Ver, filtrar e buscar os registros |
| Detalhes | Janela sobre a lista | Ver o antes e o depois, e abrir o que foi mexido |
| Exportar | Janela sobre a lista | Baixar um arquivo CSV |

**O que já era decisão** (vault): toda ação que muda dado da empresa fica registrada; o registro não se altera nem se apaga; exportar também fica registrado.

**Já existe no código:** a tabela `auditoria`, gravada na mesma transação da ação; o isolamento por empresa no banco; a proibição de alterar e apagar; e a permissão `empresa.auditoria`, "Ver a auditoria". Falta a tela e a consulta dela.

**Decisões novas:** seção 11, todas PROVISÓRIAS, com a alternativa.

## 1. As regras

- **É só leitura.** Não há editar, apagar, comentar, marcar nem desfazer.
- **A tela só mostra o que foi gravado.** Se um dado não está no registro, ela não adivinha.
- **Uma ação, uma linha**, mesmo em lote: mover 40 extintores é uma linha, com os 40 nos detalhes. Uma inspeção que abre uma não-conformidade são duas ações e aparecem em duas linhas.
- **Nomes são os de hoje.** O registro guarda o identificador, não o nome. Se "Prédio A" virou "Bloco A", as linhas antigas dizem "Bloco A". Só a linha da mudança de nome mostra os dois.
- **Datas e horas** no fuso de Brasília, com o ano sempre escrito.
- **Nada é escondido em silêncio.** Se o cargo da pessoa não inclui uma área, a tela diz qual.

## 2. Quem vê

**Nenhuma permissão nova.** Vale `empresa.auditoria`, que o Master tem sempre e o cargo Auditor já recebe de fábrica. O Chefe de brigada não tem; o Master pode marcar no cargo.

**Precisa valer na empresa inteira.** Quem recebeu a permissão só em uma unidade ou edificação **não vê a tela**. O motivo: o registro não guarda em que prédio a ação aconteceu, e muitas ações não são de prédio nenhum (cargos, convites, checklists). Filtrar por adivinhação deixaria escapar linhas de outro prédio.

**Cada área pede também a permissão de ver aquela área**, na empresa inteira. A auditoria não é um atalho para o que o cargo não mostra:

| Área na tela | Precisa também de |
| --- | --- |
| Empresa e estrutura | Nada a mais |
| Cargos | Nada a mais |
| Pessoas e convites | `brigada.ver` |
| Equipamentos | `equipamentos.ver` |
| Rondas e checklists | `rondas.ver` |
| Não-conformidades | `nao_conformidades.ver` |
| Auditoria | Nada a mais |

- Faltando alguma, aparece um `Aviso` acima da lista: "O seu cargo não inclui Equipamentos e Rondas e checklists. Os registros dessas áreas não aparecem aqui."
- **Nome de pessoa só com `brigada.ver`**, como nas outras telas. Sem ela, "Quem" mostra "Uma pessoa da equipe", e o filtro **Pessoa** não aparece.
- O Master e o Auditor de fábrica veem tudo.

**No menu:** "Auditoria", último item, depois de "Cargos e permissões", com o ícone `ScrollText`. Só para quem pode abrir.

## 3. A lista

`/empresa/auditoria` · "Auditoria" · "Quem fez o quê, e quando. Estes registros não podem ser alterados nem apagados."

```
┌ celular, 390 px ─────────────┐   ┌ computador ────────────────────────────────────┐
│ Auditoria                    │   │ Auditoria                        [ Exportar ]  │
│ Quem fez o quê, e quando…    │   │ Quem fez o quê, e quando…                      │
│ [        Exportar          ] │   │ Código, número ou nome                         │
│ Código, número ou nome       │   │ [                          ] [Buscar]          │
│ [                ] [Buscar]  │   │ Período ▾   Pessoa ▾   Área ▾   Ação ▾         │
│ [      Filtrar (1)         ] │   │                                                │
│                              │   │ Hoje, 24/12/2026                               │
│ Hoje, 24/12/2026             │   │ ┌────────────────────────────────────────────┐ │
│ ┌──────────────────────────┐ │   │ │14:10 Rita Souza  EXT-014 movido para     › │ │
│ │ 14:10                  › │ │   │ │                  Prédio A › 2º andar       │ │
│ │ Rita Souza               │ │   │ │                  Equipamentos              │ │
│ │ EXT-014 movido para o …  │ │   │ │09:32 Sistema     Ronda de extintores de  › │ │
│ │ Equipamentos             │ │   │ │                  dezembro criada, Matriz   │ │
│ └──────────────────────────┘ │   │ └────────────────────────────────────────────┘ │
│ [  Mostrar mais antigos    ] │   │ [Mostrar mais antigos]                         │
└──────────────────────────────┘   └────────────────────────────────────────────────┘
```

**A linha**, sempre com estas quatro partes:

| Parte | Como é |
| --- | --- |
| Hora | "14:10". O dia é o título do grupo: "Hoje, 24/12/2026", "Ontem, 23/12/2026", "Terça-feira, 22/12/2026" |
| Quem | O nome da pessoa, ou uma das formas da tabela abaixo |
| O que aconteceu | A frase da seção 6, em `text-corpo font-medium` |
| Área | O nome da área, em `text-texto-suave` |

- **A linha inteira é um botão** que abre os Detalhes. Mais recente primeiro.
- Sem etiqueta colorida e sem ícone por ação: nada aqui é "bom" ou "ruim".
- Nenhum botão vermelho nesta tela. **Exportar** é `secundario`, porque é raro.
- No celular, as quatro partes ficam uma embaixo da outra. No computador, três colunas: hora, quem, e a frase com a área embaixo.

**Quem fez:**

| O registro diz | A tela mostra |
| --- | --- |
| Uma pessoa da empresa | "Rita Souza" |
| Uma pessoa suspensa | "Rita Souza (acesso suspenso)" |
| Uma pessoa que não está mais na empresa | "Pessoa que saiu da empresa" |
| Sem autor, em rondas, programação, convite que não chegou e acesso vencido | "Sistema" |
| Sem autor, em conta apagada e nos convites cancelados por causa dela | "Suporte do Controle de Brigada" |

**"Sistema"** tem uma explicação nos Detalhes: "Feito automaticamente. Ninguém da empresa pediu." Fechar o mês, por exemplo, acontece quando alguém abre a tela de rondas, mas essa pessoa não decidiu nada, e o registro não a cita.

### 3.1 Filtros

No endereço, menos o texto da busca. No celular ficam dentro de **Filtrar**, como em Alertas.

| Filtro | Opções |
| --- | --- |
| Período | **Últimos 30 dias** (inicial) · Hoje · Últimos 7 dias · Últimos 12 meses · Desde o começo · Escolher datas |
| Pessoa | Todas (inicial) · Sistema · as pessoas da empresa, em ordem de nome, também as suspensas |
| Área | Todas (inicial) · só as áreas que a pessoa pode ver |
| Ação | Aparece depois de escolher a **Área**: Todas (inicial) · as da seção 6, pela coluna "No filtro" |

- **Escolher datas** abre dois campos, "De" e "Até", e **Aplicar**. Os dois dias entram na conta. "De" depois de "Até": "A data inicial precisa vir antes da final."
- "Sistema" mostra todos os registros sem autor, também os do suporte.
- Mudar a área limpa a ação. Mudar qualquer filtro volta ao começo da lista e limpa a busca.
- **Limpar filtros** (`discreto`) aparece quando há algum fora do inicial.

### 3.2 Busca

Campo "Código, número ou nome", com a ajuda "Exemplos: EXT-014, 12, Carlos, 2º andar". Botão **Buscar**.

| O que se escreve | O que acha |
| --- | --- |
| Código de equipamento | Tudo que aconteceu com ele, também dentro de lotes, e as inspeções, justificativas e não-conformidades dele |
| Número | A não-conformidade com aquele número |
| Nome | O que foi feito **com** aquela pessoa, lugar ou cargo. O que foi feito **por** uma pessoa está no filtro **Pessoa** |

- **A busca respeita os filtros**, inclusive o período. Embaixo do campo, com a busca ativa: "Buscando nos últimos 30 dias." · **Buscar desde o começo** (`discreto`).
- Procura primeiro o que tem aquele nome e depois os registros. **Não procura dentro das frases:** "movido" não acha nada. Para isso existe o filtro **Ação**.
- O que já foi apagado de vez (convite cancelado, cargo excluído, conta apagada) não é achado pelo nome.
- **CPF não é aceito.** Com 11 números, com ou sem pontos, nada é enviado: "A busca não usa CPF. Escreva o nome da pessoa."
- O texto da busca não vai para o endereço, porque pode ser o nome de alguém.
- Nome que combina com mais de 100 coisas: "Muitos resultados com este nome. Escreva um pouco mais."

### 3.3 Muitos registros

- **De 50 em 50.** O botão **Mostrar mais antigos** traz os próximos embaixo, sem trocar de página. O foco vai para a primeira linha nova, e o leitor de tela ouve "Mais 50 registros".
- No fim: "Você chegou ao primeiro registro deste período."
- **Não mostra o total.** Contar tudo custa caro em uma empresa grande e não ajuda a achar nada.
- Registro novo não entra sozinho enquanto a pessoa lê. Recarregar a página busca de novo.
- Uma empresa com 2.000 equipamentos grava pelo menos 2.000 linhas por mês só de inspeções. É por isso que o período começa em 30 dias.

## 4. Detalhes

`Dialogo` com o título "Detalhes do registro" e a frase da linha. Abre sem sair da lista, então fechar devolve a pessoa ao mesmo lugar.

| Campo | Exemplo |
| --- | --- |
| Quando | "24/12/2026, às 14:10:32" |
| Quem | "Rita Souza" |
| Área | "Equipamentos" |
| Antes e Depois | Só nas ações que guardam os dois. "Antes: Prédio A › 1º andar" · "Depois: Prédio A › 2º andar" |
| O que mudou | Na edição de equipamento: um campo por linha. Texto livre aparece como "Observação: mudou", sem o conteúdo |
| Itens | No lote: os 20 primeiros códigos e "Mostrar todos os 40" |

**Botão** (`primario`), só se a pessoa pode abrir a outra tela e o item ainda existe:

| O que foi mexido | Botão | Leva a | Para quem |
| --- | --- | --- | --- |
| Equipamento | **Abrir EXT-014** | A ficha | `equipamentos.ver` |
| Inspeção | **Ver a inspeção** | `/rondas/inspecoes/<id>` | `rondas.ver` |
| Ronda ou justificativa | **Ver a ronda** | `/rondas/<id>` | `rondas.ver` |
| Programação | **Ver a programação** | `/rondas/programacao` | `rondas.ver` |
| Checklist | **Ver o checklist** | `/rondas/checklists/<tipo>` | `rondas.ver` |
| Não-conformidade | **Ver a nº 12** | `/nao-conformidades/<id>` | `nao_conformidades.ver` |
| Pessoa ou convite | **Ver Pessoas** | `/pessoas` | `brigada.ver` |
| Unidade | **Ver a estrutura** | `/empresa/estrutura` | `empresa.estrutura` |
| Edificação ou local | **Ver o prédio** | `/empresa/estrutura/<id da edificação>` | `empresa.estrutura` |
| Cargo | **Ver o cargo** | `/empresa/cargos/<id>` | `empresa.cargos` |

- No lote, cada código é um link, e não há botão.
- Sem botão para abrir: só **Fechar** (`secundario`).
- O que não existe mais diz isso: "Este cargo foi excluído." · "Este convite não existe mais."
- **O motivo escrito por alguém não aparece aqui**, porque não é gravado na auditoria. Quando houver um, o texto é: "O motivo escrito está na não-conformidade."

## 5. O que nunca aparece

| O quê | Por quê |
| --- | --- |
| CPF, senha, código de link | Não são gravados. Se um dia aparecerem no registro por erro, a tela não os mostra, porque só mostra campos conhecidos |
| E-mail | Nem o de quem foi convidado, nem o de quem age |
| Endereço de internet (IP) de quem agiu | **É gravado, mas é dado pessoal** e não responde "quem mexeu nisto?". Fica para uma investigação, com o suporte |
| Texto livre: observação, recado, motivo, o que foi feito, referência, título digitado | Não é gravado. Alguém pode ter escrito ali um CPF ou algo sobre a saúde de um colega |
| Descrição do cargo | **É gravada hoje, e é texto livre.** A tela diz só "Descrição: mudou". Ver a seção 9, item 11 |
| Que um CPF já teve conta em outra empresa | O registro de acesso criado guarda essa marca (`cpfLiberado`). Mostrar revelaria a passagem da pessoa por outra empresa |
| Que existe outra empresa | Conta apagada e acesso vencido não dizem por quem nem por causa de quem |
| Nomes internos e identificadores | "nc.vista_de_novo", `local_id` e parecidos nunca vão para a tela |
| Registros da plataforma | As ações do super admin não têm empresa, e o banco já não as devolve |

**Ação que a tela não conhece** aparece como "Alteração registrada", com quem e quando. Nunca some da lista e nunca mostra o conteúdo cru.

## 6. Todas as ações e as frases

São **69 ações da empresa** e **2 da plataforma**, lidas no código em 24/12/2026. As partes entre ‹ › vêm do registro ou do cadastro. "No filtro" é o nome na opção **Ação**; ações com o mesmo nome são uma opção só.

**Quando falta o nome** (o item não existe mais): "uma pessoa", "um cargo excluído", "um convite", "um equipamento", "um lugar".

### 6.1 Empresa e estrutura

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `empresa.criada` | Empresa ‹Metalúrgica Souza› criada, com a unidade ‹Matriz› | Empresa criada |
| `unidade.criada` | Unidade ‹Matriz› criada | Lugar criado |
| `unidade.renomeada` | Unidade ‹Matriz› passou a se chamar ‹Sede› | Lugar editado |
| `unidade.arquivada` | Unidade ‹Matriz› arquivada | Lugar arquivado |
| `unidade.reativada` | Unidade ‹Matriz› reativada | Lugar reativado |
| `unidade.reordenadas` | Ordem das unidades mudou | Ordem mudada |
| `edificacao.criada` | Edificação ‹Prédio A› criada na unidade ‹Matriz› | Lugar criado |
| `edificacao.renomeada` | Edificação ‹Prédio A› passou a se chamar ‹Bloco A› | Lugar editado |
| `edificacao.movida` | Edificação ‹Prédio A› passou da unidade ‹Matriz› para ‹Filial›. Se mudou quem alcança: "‹2› pessoas perderam o acesso a ela e ‹1› ganhou" | Lugar movido |
| `edificacao.arquivada` | Edificação ‹Prédio A› arquivada | Lugar arquivado |
| `edificacao.reativada` | Edificação ‹Prédio A› reativada | Lugar reativado |
| `edificacao.reordenadas` | Ordem das edificações da unidade ‹Matriz› mudou | Ordem mudada |
| `local.criados` | ‹12› locais criados em ‹Prédio A›. Um só: "Local ‹1º andar› criado em ‹Prédio A›" | Lugar criado |
| `local.editado` | Local ‹1º andar› passou a se chamar ‹Térreo›. Só o tipo: "Local ‹Térreo›: tipo mudou de ‹pavimento› para ‹área›" | Lugar editado |
| `local.movido` | Local ‹Sala 3› movido para ‹2º andar›. Sem um local acima: "movido para ficar direto em ‹Prédio A›" | Lugar movido |
| `local.arquivado` | Local ‹Sala 3› arquivado | Lugar arquivado |
| `local.reativado` | Local ‹Sala 3› reativado | Lugar reativado |
| `local.reordenados` | Ordem dos locais de ‹Prédio A› mudou | Ordem mudada |

### 6.2 Cargos

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `cargo.criado` | Cargo ‹Supervisor› criado, com ‹8› permissões | Cargo criado |
| `cargo.editado` | Cargo ‹Supervisor› editado: ‹2› permissões a mais, ‹1› a menos. Só o nome: "Cargo ‹Supervisor› passou a se chamar ‹Líder›". Só a descrição: "Descrição do cargo ‹Supervisor› mudou" | Cargo editado |
| `cargo.excluido` | Cargo ‹Supervisor› excluído | Cargo excluído |
| `cargo.atribuido` | ‹Carlos Nogueira› recebeu o cargo ‹Supervisor› | Cargo dado |
| `cargo.retirado` | ‹Carlos Nogueira› deixou de ter o cargo ‹Supervisor› | Cargo tirado |

Os Detalhes de um cargo editado listam as permissões que entraram e as que saíram, com os nomes de `permissoes.ts`. O nome de um cargo excluído vem do próprio registro. Nas duas últimas, sem `brigada.ver`, o nome vira "Uma pessoa da equipe".

### 6.3 Pessoas e convites

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `pessoa.acesso_criado` | Acesso de ‹Carlos Nogueira› criado, com o cargo ‹Brigadista› e senha provisória | Acesso criado |
| `pessoa.primeiro_acesso` | ‹Carlos Nogueira› entrou pela primeira vez e criou a própria senha | Primeiro acesso |
| `pessoa.senha_provisoria_gerada` | Nova senha provisória gerada para ‹Carlos Nogueira› | Senha provisória gerada |
| `pessoa.suspensa` | Acesso de ‹Carlos Nogueira› suspenso | Acesso suspenso |
| `pessoa.reativada` | Acesso de ‹Carlos Nogueira› reativado | Acesso reativado |
| `pessoa.acesso_expirado` | Um acesso com senha provisória venceu sem ser usado e foi encerrado | Acesso encerrado |
| `pessoa.conta_apagada` | A conta de uma pessoa foi apagada pelo suporte | Acesso encerrado |
| `convite.enviado` | Convite enviado para ‹João Lima›, com o cargo ‹Chefe de brigada› | Convite enviado |
| `convite.reenviado` | Convite de ‹João Lima› enviado de novo | Convite enviado |
| `convite.cargo_mudado` | Convite de ‹João Lima›: cargo mudou de ‹Brigadista› para ‹Chefe de brigada› | Convite mudado |
| `convite.cancelado` | Convite de ‹João Lima› cancelado. Com motivo gravado: "Um convite foi cancelado porque quem convidou foi suspenso" ou "porque a conta de quem convidou foi apagada" | Convite cancelado |
| `convite.envio_falhou` | O e-mail do convite de ‹João Lima› não foi enviado | Convite não enviado |
| `convite.aceito` | ‹João Lima› aceitou o convite e entrou na empresa, com o cargo ‹Chefe de brigada› | Convite aceito |

**O convite é apagado quando é aceito ou cancelado**, e o registro não guarda o nome. Se foi aceito, a tela acha a pessoa pelo registro do aceite, que cita o convite. Se foi cancelado, os registros dele dizem "um convite".

### 6.4 Equipamentos

Com um equipamento, a frase usa o código. Em lote, a quantidade: "‹40› equipamentos movidos para ‹Prédio A › 2º andar›".

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `equipamento.adicionado` | ‹EXT-014› cadastrado em ‹Prédio A › 1º andar›. Em lote: "‹12› extintores cadastrados em …" | Cadastrado |
| `equipamento.editado` | Dados de ‹EXT-014› editados. Se o código mudou: "Código ‹EXT-014› mudou para ‹EXT-114›" | Editado |
| `equipamento.servico` | Serviço registrado em ‹EXT-014›: ‹recarga›, feito em ‹20/12/2026› | Serviço registrado |
| `equipamento.data_corrigida` | Data de ‹recarga› de ‹EXT-014› corrigida | Data corrigida |
| `equipamento.movido` | ‹EXT-014› movido para ‹Prédio A › 2º andar› | Movido |
| `equipamento.manutencao` | ‹EXT-014› enviado para manutenção | Manutenção |
| `equipamento.voltou_da_manutencao` | ‹EXT-014› voltou da manutenção | Manutenção |
| `equipamento.retirado` | ‹EXT-014› retirado de uso: ‹condenado ou descartado› | Retirado de uso |
| `equipamento.voltou_ao_uso` | ‹EXT-014› voltou ao uso. Se mudou de lugar: ", agora em ‹Prédio A › 2º andar›" | Voltou ao uso |
| `equipamento.etiqueta_impressa` | Etiqueta de ‹EXT-014› impressa | Etiqueta impressa |

### 6.5 Rondas e checklists

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `programacao.criada` | Rondas de ‹extintores› planejadas para ‹Matriz›, ‹todo mês› | Planejamento |
| `programacao.mudada` | Planejamento das rondas de ‹extintores› de ‹Matriz› mudado | Planejamento |
| `programacao.parada` | Rondas de ‹extintores› de ‹Matriz› paradas | Planejamento |
| `programacao.encerrada` | Ronda única de ‹extintores› de ‹Matriz›, de ‹novembro de 2026›, encerrada porque o mês acabou | Planejamento |
| `ronda.criada` | Ronda de ‹extintores› de ‹dezembro de 2026› criada, ‹Matriz› | Ronda criada |
| `ronda.fechada` | Ronda de ‹extintores› de ‹novembro de 2026› fechada, ‹Matriz›. Com faltas: "‹3› equipamentos sem inspeção". Mês que ninguém abriu: "Ninguém abriu o sistema naquele mês" | Ronda fechada |
| `ronda.distribuida` | Pavimentos da ronda de ‹extintores› de ‹dezembro de 2026› distribuídos | Distribuição |
| `ronda.pavimento_pego` | ‹1º andar› assumido na ronda de ‹extintores› de ‹dezembro de 2026› | Distribuição |
| `ronda.pavimento_livre` | ‹1º andar› deixado livre na ronda de ‹extintores› de ‹dezembro de 2026› | Distribuição |
| `inspecao.salva` | ‹EXT-014› inspecionado: ‹conforme› ou ‹2 itens não conformes›. Repetida: "‹EXT-014› inspecionado de novo: …" | Inspeção |
| `inspecao.falha_dispensada` | Problema de ‹EXT-014› dispensado, sem abrir não-conformidade | Problema dispensado |
| `justificativa.registrada` | Sem acesso a ‹EXT-014›: ‹porta trancada› | Justificativa |
| `justificativa.aceita` | Justificativa de ‹EXT-014› aceita | Justificativa |
| `justificativa.recusada` | Justificativa de ‹EXT-014› recusada | Justificativa |
| `checklist.publicado` | Checklist de ‹extintores› publicado, versão ‹3›. Se saiu item crítico: "‹1› item deixou de ser crítico ou saiu" | Checklist publicado |

### 6.6 Não-conformidades

| Ação gravada | Frase | No filtro |
| --- | --- | --- |
| `nc.aberta` | Não-conformidade nº ‹12› aberta em ‹EXT-014›, gravidade ‹alta› | Aberta |
| `nc.vista_de_novo` | Não-conformidade nº ‹12› vista de novo | Vista de novo |
| `nc.responsavel` | ‹Carlos Nogueira› ficou responsável pela não-conformidade nº ‹12›, até ‹26/12/2026› | Responsável definido |
| `nc.andamento` | Andamento registrado na não-conformidade nº ‹12› | Andamento |
| `nc.gravidade` | Gravidade da não-conformidade nº ‹12› mudou de ‹média› para ‹alta› | Gravidade mudada |
| `nc.prazo` | Prazo da não-conformidade nº ‹12› mudou de ‹26/12/2026› para ‹30/12/2026› | Prazo mudado |
| `nc.concluida` | Não-conformidade nº ‹12› concluída: ‹resolvida› ou ‹aberta por engano› | Concluída |
| `nc.reaberta` | Não-conformidade nº ‹12› reaberta, com prazo até ‹10/01/2027› | Reaberta |

### 6.7 Auditoria: ação nova

| Ação a criar | Frase | No filtro |
| --- | --- | --- |
| `auditoria.exportada` | Auditoria exportada: de ‹24/11/2026› a ‹24/12/2026›, ‹1.204› registros | Exportação |

### 6.8 Da plataforma: não aparecem para a empresa

`superadmin.senha_redefinida` e `superadmin.cpf_liberado`. São gravadas sem empresa. A tela delas é a "Auditoria geral" da área do super admin, que não faz parte desta tarefa.

### 6.9 O que não fica registrado aqui

Para ninguém procurar e achar que sumiu: entrar e sair, senha errada, troca da própria senha, abrir ou ler telas, ler QR Code, enviar uma foto sem salvar, e o rascunho de checklist antes de publicar. A ajuda no fim da lista diz: "Entradas no sistema e consultas não ficam registradas aqui."

## 7. Exportar

**Quem pode:** quem vê a Auditoria e tem também `relatorios.exportar` na empresa inteira. São o Master e o Auditor de fábrica. Sem a permissão, o botão não aparece.

`Dialogo` · "Exportar a auditoria"

> Vai para o arquivo o que os filtros mostram agora: **24/11/2026 a 24/12/2026, todas as pessoas, todas as áreas.**
>
> O arquivo tem nomes de pessoas e mostra o que a empresa mudou. Guarde em um lugar seguro.
>
> Fica registrado que você exportou.
>
> [**Baixar arquivo CSV**] [Cancelar]

- **Com busca ativa**, o texto diz "e a busca que você fez". O termo buscado não vai para o registro da exportação.
- **Colunas:** Data · Hora · Quem · Área · O que aconteceu · Antes · Depois · Itens. As frases são as mesmas da tela.
- **Nunca vão:** IP, e-mail, identificadores e tudo da seção 5.
- **Nome do arquivo:** `auditoria-2026-11-24-a-2026-12-24.csv`, sem o nome da empresa.
- **Limites:** 12 meses e 10.000 registros por arquivo. Passou: "São muitos registros para um arquivo só. Escolha um período menor." Nunca entrega um arquivo cortado como se estivesse completo.
- Recado: "Arquivo baixado." Falhou: "Não foi possível gerar o arquivo. Tente de novo.", e nada fica registrado.

## 8. Estados

| Estado | O que aparece |
| --- | --- |
| Nada no período | `EstadoVazio`, `ScrollText`: "Nenhum registro neste período" · "Escolha um período maior." · **Ver desde o começo** (`secundario`) |
| Filtro sem resultado | `SearchX`: "Nenhum registro com estes filtros" · "Mude ou tire os filtros." · **Limpar filtros** |
| Busca sem resultado | "Nada encontrado" · "Confira o que você escreveu, ou busque em um período maior." · **Limpar busca** |
| Empresa nova | Nunca fica vazia: criar a empresa já é o primeiro registro |
| Carregando | Esqueleto com o cabeçalho e seis linhas na altura final |
| Carregando mais | O botão mostra que está trabalhando, e a lista continua na tela |
| Falhou ao carregar mais | "Não foi possível carregar mais. Tente de novo.", ao lado do botão. **Nunca vira "chegou ao primeiro registro"** |
| Falha geral | `ErroInesperado` |
| Endereço com filtro que não existe | O filtro volta ao inicial, sem erro |
| Sem a permissão, ou só em uma unidade | `SemAcesso` |

**Movimento:** só a entrada suave da página e a do diálogo. As linhas novas aparecem no lugar, sem deslizar. Com "reduzir movimento", tudo na hora.

**Leitor de tela e teclado:** `h1` da página e um `h2` por dia. Cada linha é um botão lido inteiro: "14:10, Rita Souza, EXT-014 movido para Prédio A, 2º andar. Ver detalhes". `Esc` fecha os Detalhes e o foco volta para a linha.

## 9. Componentes e servidor

**Em `src/ui`, nada novo.** Usa `CabecalhoDaPagina`, `Campo`, `Selecao`, `Botao`, `Dialogo`, `EstadoVazio`, `Aviso`, `EntradaSuave` e `useRecado`. Os filtros no endereço e o **Filtrar** do celular já existem em Alertas. **Na pasta da tela:** a linha, os Detalhes e o Exportar.

**As frases** ficam em um arquivo só, sem servidor, como `equipamentos/historico.ts`, usado pela tela e pelo CSV. Reusar os nomes de prazos, motivos e gravidades que já existem.

**O servidor precisa ter:**

1. **`exigir(ator, "empresa.auditoria", {})`** em toda consulta e na exportação. O `{}` é o que pede a empresa inteira. No menu também: `pode(ator, "empresa.auditoria")`, sem o `{}`, mostraria o item a quem não pode abrir.
2. **As áreas permitidas decididas no servidor**, pela tabela da seção 2, e aplicadas na consulta, não na tela.
3. **Uma lista fixa de campos por ação.** O servidor monta o que a tela recebe; **nunca manda `dados` inteiro** nem o `ip`. O que chega ao navegador está exposto, mesmo sem aparecer.
4. **Lista por posição, não por número de página:** os próximos 50 antes de tal data **e** tal identificador. Os dois são necessários: tudo que é gravado na mesma transação tem a mesma hora, e só pela data linhas se perderiam entre uma leva e outra.
5. **Nomes em lote:** junta os identificadores das 50 linhas e busca cada tipo uma vez. Sem uma consulta por linha.
6. **Convite aceito:** achar a pessoa pelo `conviteId` do registro `convite.aceito`.
7. **Busca em dois passos:** acha até 100 itens pelo código, número ou nome, só entre os que a pessoa pode ver, e depois os registros deles. Para equipamento, procura também nas listas de lote (`dados.ids`), e em `dados.equipamentoId`. Recusa 11 números também no servidor.
8. **Índices novos**, em migração: por empresa, autor e data; por empresa, alvo e data; e um para procurar dentro dos lotes. O de empresa e data já existe. Medir com 500 mil linhas antes de entregar.
9. **Exportar por envio de formulário (POST)**, nunca por link: abrir um endereço não pode gerar arquivo. Grava `auditoria.exportada` na mesma transação da leitura, com período, filtros e quantidade, sem o termo da busca. Limite de 10 por hora por pessoa.
10. **CSV seguro:** separado por `;`, em UTF-8 com a marca que o Excel pede para os acentos. Célula que começa com `=`, `+`, `-`, `@`, tabulação ou quebra de linha recebe um apóstrofo na frente: nome de cargo ou de local digitado como fórmula seria executado pelo Excel de quem abre.
11. **Parar de gravar a descrição do cargo** em `cargo.criado`, `cargo.editado` e `cargo.excluido`. É texto livre, até onde li o único na auditoria, e contraria a regra do ADR-012. Basta "mudou". As linhas antigas não podem ser corrigidas; a tela não as mostra.
12. **Um teste que lê as ações do código** e falha se alguma não tiver frase, para nenhuma ação nova aparecer como "Alteração registrada".
13. **Um teste de vazamento:** registros com CPF, e-mail e IP plantados em `dados` não podem sair na resposta nem no CSV.

**Não é preciso:** guardar a unidade ou o prédio em cada registro. Só seria, se o dono quiser a auditoria por prédio (decisão 2). Vale a partir do dia em que mudar, porque registro antigo não se corrige.

**Ordem de construção:** as frases e o teste; a consulta com áreas; a lista com período; os outros filtros; Detalhes; busca; exportar.

## 10. Por quanto tempo se guarda

**Hoje:** para sempre. O sistema não tem como apagar: o banco recusa.

**PROVISÓRIO: guardar enquanto a empresa usar o sistema, sem apagar nada.** Na dúvida, apagar é o único erro que não tem volta. O dono decide, com um advogado, antes do lançamento.

| Opção | A favor | Contra |
| --- | --- | --- |
| **Enquanto a empresa usar** (provisório) | Responde a uma perícia de qualquer ano. Nada a construir | A LGPD pede um motivo para guardar dado pessoal; "para sempre" é difícil de defender |
| 5 anos | Um prazo claro, fácil de explicar. É também a alternativa das fotos em `rondas.md` | Precisa de uma tarefa com acesso especial ao banco, e tem o problema abaixo |
| Cada empresa escolhe | A empresa responde pelos dados da equipe dela | Mais uma tela, e uma empresa pode escolher errado |

**O que o advogado precisa saber:**

- **O que há de pessoal no registro:** o identificador de quem agiu e de quem foi afetado, o horário e o IP. O nome não fica no registro: vem do cadastro. Quando a conta é apagada, o registro continua e a pessoa vira "Pessoa que saiu da empresa".
- **O IP merece um prazo próprio**, mais curto. O Marco Civil da Internet (art. 15) manda guardar registros de acesso por 6 meses; se isso inclui este IP, é pergunta para o advogado.
- **A empresa que sai:** o vault promete exportar e excluir os dados dela a pedido. A auditoria **não está ligada** à tabela de empresas no banco, então excluir a empresa deixaria estes registros para trás.

**Cuidado técnico antes de apagar qualquer coisa:** o fechamento das rondas **lê a auditoria** para saber como a estrutura era no fim do mês (`estruturaNoFim`, em `src/modulos/rondas/lista.ts`). Ele usa `edificacao.movida`, `edificacao.renomeada`, `unidade.renomeada`, `local.editado` e `local.movido`. Apagar esses registros cedo demais mudaria o resultado de um mês fechado com atraso, sem nenhum erro aparecer.

## 11. Decisões PROVISÓRIAS

O dono ainda não viu nenhuma. Em cada uma ficou a opção mais conservadora.

| # | Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- | --- |
| 1 | Quem vê? | Quem tem `empresa.auditoria`: Master e Auditor. Sem permissão nova | Só o Master; ou também o Chefe de brigada |
| 2 | Ver só o próprio prédio? | Não existe: ou a empresa inteira, ou nada | Gravar o prédio em cada registro novo e filtrar por ele. O que já foi gravado ficaria de fora |
| 3 | A auditoria mostra uma área que o cargo não vê? | Não, e a tela avisa qual falta | Mostrar tudo a quem tem `empresa.auditoria` |
| 4 | Mostrar o IP? | Não, nem para o Master | Mostrar ao Master, nos Detalhes |
| 5 | Por quanto tempo guardar? | Enquanto a empresa usar | 5 anos, ou um prazo por empresa. **Precisa de parecer sobre a LGPD** |
| 6 | Exportar em CSV agora? | Sim, com permissão, aviso, limite e registro | Deixar para a fase 2, com os relatórios |
| 7 | O período inicial | Últimos 30 dias | Desde o começo, mais lento |
| 8 | Nome de hoje ou da época? | O de hoje | Gravar o nome em cada registro. Prenderia para sempre o nome de quem pedir para sair |
| 9 | Registrar quem abriu a Auditoria? | Não, só quem exportou | Registrar também a consulta |
| 10 | Mostrar entradas e saídas do sistema? | Não | Uma tela de acessos, que é outro assunto |
| 11 | Dizer que o suporte apagou uma conta? | Sim, "Suporte do Controle de Brigada", sem dizer quem | Mostrar "Sistema", menos claro |
| 12 | Mostrar as mudanças de ordem da estrutura? | Sim: tudo que foi gravado aparece | Esconder, por ser ruído |

As mais caras de mudar depois: **2** e **8**, porque só valem para os registros feitos dali em diante, e **5**, porque o que se apaga não volta.

**Dúvidas que não são só de gosto:**

- **O prazo de guarda e o do IP** precisam de advogado antes do lançamento (seção 10).
- **Quem atende o pedido de um IP** em uma investigação? Hoje só quem tem acesso ao banco conseguiria, e não há caminho escrito.
- **O brigadista sabe que as ações dele ficam registradas?** Os termos de uso precisam dizer. Eles ainda não existem.

## 12. O que foi conferido

**No código e no vault, por leitura:** `registrar.ts`, a tabela e as regras dela no banco, e todos os lugares que gravam auditoria em `src/modulos`; `permissoes.ts`, `pode.ts`, o menu, as telas de Alertas, a permissão pedida pelas telas de destino; Roadmap, Autorização, Segurança e LGPD, Mapa de telas, ADR-010, ADR-012 e ADR-013.

**As ações:** a lista da seção 6 foi comparada por programa com o código: as 71 gravadas hoje estão nas tabelas, sem faltar nem sobrar. A frase de cada uma foi escrita a partir dos dados que aquele registro guarda.

**Bancada:** HTML com as classes deste documento e o `globals.css` atual, no Chrome. A lista, Detalhes e Exportar em 256, 320, 390, 768, 1280 e 1920 px: 18 casos sem rolagem lateral, com nome de pessoa de 53 letras e de edificação de 87. Menor letra 16 px, menor botão 48 px. Vistos por imagem em 390 px (a lista nos dois temas, Detalhes no claro, Exportar no escuro) e a lista em 1176 px no claro.

**Por busca na web, em 24/12/2026:** o prazo de 6 meses do Marco Civil, em resultado de busca. Não li o texto oficial dele nem o da LGPD.

**Não conferido:** a velocidade com muitos registros, os índices, o CSV no Excel, os filtros abertos no celular, os estados vazios e de erro, teclado, leitor de tela e zoom de 200%. Não rodei lint nem testes, porque não há código nesta tarefa.
