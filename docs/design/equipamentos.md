# Equipamentos e prazos

Tarefa T-040, 23/12/2026. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** saber o que existe, onde está e o que vence. É o passo 3 do painel.

**Quem usa:** o Chefe de brigada, que cadastra andando pelo prédio com o celular e acompanha os prazos no computador. Brigadista e Auditor consultam.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Equipamentos | `/equipamentos` | Os seis tipos, com o que pede atenção em cada um |
| Lista do tipo | `/equipamentos/<tipo>` | Buscar, filtrar e agir |
| Adicionar | `/equipamentos/<tipo>/novo` | Cadastrar um ou vários iguais |
| Ficha | `/equipamentos/<tipo>/<id>` | Prazos, dados e histórico |
| Editar | `/equipamentos/<tipo>/<id>/editar` | Corrigir os dados |

`<tipo>`: `extintores`, `hidrantes`, `iluminacao`, `sinalizacao`, `alarme`, `portas-e-rotas`.

**Decisões:** as que seriam do dono estão na seção 14, como PROVISÓRIAS, com a alternativa. **Normas:** só as regras de extintor foram lidas no texto oficial; o resto está marcado na seção 3.

## 1. As regras

- **Todo equipamento tem um local ativo.** Pode ser pavimento, setor ou área, em qualquer nível.
- **Todo equipamento tem um código**, único na empresa entre todos os tipos. O código de um equipamento retirado não volta a ser usado, porque a etiqueta antiga pode continuar na parede.
- **O prazo que vale é o "vence em"**, copiado da etiqueta ou do certificado. O intervalo só sugere a data; quem digita pode mudar.
- **Nada se apaga.** O que sai é retirado de uso, com motivo, e pode voltar.
- **Datas sem hora**, no fuso de Brasília.

**Situação do equipamento:**

| Situação | O que significa | Conta nos prazos? |
| --- | --- | --- |
| Em uso | Está no lugar | Sim |
| Em manutenção | Saiu para serviço e vai voltar. O lugar dele não muda | Sim |
| Retirado | Saiu de vez | Não. Some da lista, salvo com o filtro |

**Situação do prazo**, calculada a cada abertura e nunca gravada:

| Situação | Regra | Etiqueta |
| --- | --- | --- |
| Vencido | "Vence em" é antes de hoje | `critica`, `CalendarX`: "Vencido há 12 dias" |
| Vence em breve | De hoje até daqui a 30 dias, contando os dois | `atencao`, `CalendarClock`: "Vence hoje", "Vence amanhã" ou "Vence em 18 dias" |
| Sem data | O tipo tem este prazo e ninguém informou | `atencao`, `CircleQuestionMark`: "Sem data" |
| Em dia | Falta mais de 30 dias | `ok`, `CircleCheck`: "Em dia" |

- **"Sem data" nunca vira "Em dia".** É o que impede um cadastro pela metade de parecer seguro.
- Com vários prazos, a lista mostra o mais grave, nesta ordem: vencido, vence em breve, sem data, em dia.
- Tipo sem prazo próprio não tem etiqueta de prazo. Também não mostra "Em dia", que seria uma promessa falsa.

## 2. Quem pode

| Ação | Permissão | Onde precisa valer |
| --- | --- | --- |
| Ver lista e ficha | `equipamentos.ver` | Na edificação do equipamento |
| Adicionar, editar, registrar serviço, mandar para manutenção | `equipamentos.editar` | Na edificação do equipamento |
| Mover | `equipamentos.editar` | Na edificação de origem e na de destino |
| Retirar de uso e voltar ao uso | `equipamentos.excluir` | Na edificação do equipamento |
| Imprimir etiqueta (depois) | `equipamentos.etiquetas` | Na edificação do equipamento |

- **Não falta permissão.** Muda só um nome: "Excluir equipamentos" passa a **"Retirar equipamentos de uso"**, porque nada é excluído. A chave continua a mesma.
- Hoje o Chefe de brigada de fábrica não tem `equipamentos.excluir`: quem retira é o Master. Ver 14.1.
- Listas, contagens e filtros só trazem o que o alcance da pessoa cobre. Ação sem permissão não aparece, e o servidor confere sempre, com a edificação lida do banco.

**Menu:** "Equipamentos", ícone `FireExtinguisher`, logo depois de Painel. Aparece com `equipamentos.ver`, em qualquer alcance.

## 3. Prazos de cada tipo

**O que entra agora:**

| Tipo | Prazo | Sugestão | De onde vem | Certeza |
| --- | --- | --- | --- | --- |
| Extintor | Recarga | 12 meses depois da última | Portaria Inmetro 58/2022, item 6.2.3.1 (manutenção de 2º nível) | **Lido no texto oficial** |
| Extintor | Teste hidrostático | 5 anos depois do último, ou da fabricação | Portaria 58/2022, item 6.2.4.3. É um limite máximo | **Lido no texto oficial** |
| Extintor de CO₂ | Inspeção técnica, com pesagem | 6 meses depois da última | Portaria 58/2022, item 6.1.3 | **Lido no texto oficial.** Não estava no inventário |
| Hidrante com mangueira | Ensaio hidrostático da mangueira | 12 meses depois do último | ABNT NBR 12779, segundo fontes que a citam | **Confirmar** na norma |
| Iluminação com bateria | Troca da bateria | Nenhuma: a pessoa informa | Manual do fabricante | Nenhum intervalo encontrado |
| Central de alarme | Troca da bateria | Nenhuma: a pessoa informa | Manual do fabricante | Nenhum intervalo encontrado |
| Sinalização | Não tem | | Inventário | |
| Portas e rotas de fuga | Não tem | | Inventário | |

**Particularidades do extintor**, todas da Portaria 58:

- **Extintor novo:** a primeira recarga vence 12 meses depois da fabricação ou no fim da garantia do fabricante, **o que for maior** (6.2.3.2). Somar sempre 12 meses, como no protótipo, pode dar uma data errada.
- **CO₂:** depois da primeira, a empresa de manutenção pode alongar a recarga além de 12 meses, sem passar dos 5 anos do teste hidrostático (6.2.3.3).
- **Os demais** fazem inspeção técnica a cada 12 meses. Ela já faz parte da recarga (6.2.1.1), por isso não vira um prazo à parte.
- **O serviço maior inclui o menor:** o teste hidrostático faz parte da manutenção de 3º nível. Ver "Registrar serviço", na seção 8.
- Uso, perda de mais de 10% da carga de CO₂ ou pressão fora da faixa pedem recarga na hora (6.2.3.2.1). Isso é achado de ronda, não prazo.

**Ficam de fora até alguém conferir a norma:**

| Possível prazo | O que as fontes dizem | Problema |
| --- | --- | --- |
| Inspeção da mangueira | 6 meses, citando a NBR 12779 | Um guia da Prefeitura do Rio diz 3 meses |
| Teste de autonomia da iluminação | Semestral, citando a NBR 10898 | Só cópias não oficiais; a duração muda entre a edição de 2013 e a de 2023 |
| Manutenção preventiva do alarme | No máximo 3 meses, na NT 19 dos bombeiros de Goiás | É regra de outro estado; a NBR 17240 não foi lida |
| Manutenção da porta corta-fogo | Mensal e semestral, citando a NBR 11742 | Fontes comerciais, que divergem entre si |

As normas da ABNT são pagas e não foram lidas. **Antes do lançamento, um responsável técnico precisa conferir esta seção e as listas da seção 4**, também contra as instruções dos bombeiros do estado da empresa. A tela nunca cita norma nem diz que a empresa está "regular": fala só da data.

Fontes: [Portaria Inmetro 58/2022](https://www.ba.gov.br/ibametro/sites/site-ibametro/files/2026-07/PORTARIA%20N%C2%B0%2058%2C%20DE%2016%20DE%20FEVEREIRO%20DE%202022.pdf), [guia da Prefeitura do Rio](https://educacao.prefeitura.rio/wp-content/uploads/sites/42/2026/02/Anexo-II-Orientacoes-de-prevencao-e-combate-a-incendio.pdf), [Kidde, mangueiras](https://www.kidde.com/fire-safety/pt/br/media/Instru%C3%A7%C3%B5es%20de%20Uso_tcm530-213772.pdf), [NT 19 de Goiás](https://www.bombeiros.go.gov.br/wp-content/uploads/2021/03/NT-19_2022_-_Sistema_de_deteccao_e_alarme_de_incendio.pdf), [IT 16 de Minas, 2ª edição, já substituída](https://www.bombeiros.mg.gov.br/storage/files/shares/legislacaoantiga/IT_16_2_ed_portaria_17_2017.pdf). Não verifiquei se a Portaria 58 teve alteração posterior.

## 4. Campos

**Comuns a todos:**

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| Código | Sim | Já vem sugerido: prefixo do tipo e o próximo número. De 1 a 30 letras, números, ponto, hífen ou barra. Maiúscula e minúscula são iguais |
| Local | Sim | Escolhido na árvore (seção 6) |
| Ponto de referência | Não | Até 120 letras. "Exemplo: ao lado do elevador." |
| Observação | Não | Até 500 letras |

**Próprios de cada tipo.** Os obrigatórios ficam à vista; os demais, no bloco **Mais detalhes**, que começa fechado.

| Tipo e prefixo | Obrigatórios | Em "Mais detalhes" |
| --- | --- | --- |
| Extintores, `EXT` | **Agente:** Água, Espuma, Pó BC, Pó ABC, CO₂, Pó classe D, Classe K, Agente limpo. **Carga**, em L para água, espuma e classe K, e em kg para os demais | Montagem (Portátil, já marcado, ou Sobre rodas), capacidade extintora ("Exemplo: 3-A:20-B:C"), número do selo do INMETRO, altura da alça em metros, distância até ele em metros, empresa de manutenção |
| Hidrantes e mangueiras, `HID` | **Tipo:** Parede, Recalque, Externo. **Quantas mangueiras?** De 0 a 4 | Com mangueira: comprimento em metros, diâmetro em mm, tipo da mangueira (1 a 5). Sempre: esguicho, chave Storz e abrigo (Tem / Não tem / Não sei) |
| Iluminação de emergência, `ILU` | **Tipo:** Bloco autônomo, Placa de saída iluminada | Bateria (texto), autonomia do fabricante e autonomia observada, em minutos |
| Sinalização, `SIN` | **Categoria:** Orientação, Proibição, Alerta, Equipamento, Outra | O que a placa mostra ("Exemplo: Saída à direita"), material |
| Alarme e detecção, `ALA` | **Tipo:** Central, Detector de fumaça, Detector de temperatura, Detector de chama, Acionador manual, Sirene | Ligação (Endereçável, Convencional, Sem fio), endereço no sistema ("Exemplo: laço 1, 023") |
| Portas corta-fogo e rotas de fuga, `ROT` | **Tipo:** Porta corta-fogo, Corredor, Escada, Rampa, Saída, Ponto de encontro | Largura livre em metros. Só na porta: classificação ("Exemplo: P-90"), barra antipânico e vedação (Tem / Não tem / Não sei) |

- **Três acertos sobre o inventário:** entra **CO₂** entre os agentes, que faltava; entra **Central** entre os itens de alarme, porque o prazo é "bateria da central" e não havia central para cadastrar; entra "Convencional" ao lado de endereçável e sem fio.
- Categoria das placas, classificação da porta e tipos de mangueira são texto a confirmar na norma. Por isso classificação é campo livre com exemplo, e não lista fechada.
- Altura e distância são anotações. A tela não diz se estão certas, porque o limite depende do estado e do risco.
- Com zero mangueiras, os campos dela e o prazo do ensaio somem. Com mais de uma, a ajuda do prazo diz: "Se as datas forem diferentes, use a da mangueira que vence primeiro."
- Trocar de tipo depois de cadastrado não existe: retira-se um e cadastra-se outro.

## 5. Adicionar, um ou vários

O caso que manda no desenho: **12 extintores iguais em um pavimento, pelo celular**. Agente, carga, quantidade, local e as datas, uma vez só.

Cabeçalho: ← Extintores · "Adicionar extintores" · "Um só, ou vários iguais no mesmo local."

```
┌ celular ─────────────────────┐    ┌ computador ──────────────────────────────────┐
│ ← Extintores                 │    │ ← Extintores                                 │
│ Adicionar extintores         │    │ Adicionar extintores                         │
│ O que é                      │    │ O que é                                      │
│ Agente          [Pó ABC   ▾] │    │ [Agente       ▾]  [Carga (kg)      ]         │
│ Carga (kg)      [6         ] │    │ [Quantos iguais]  [Primeiro código ]         │
│ Quantos iguais? [12        ] │    │ Onde fica                                    │
│ Primeiro código [EXT-013   ] │    │ [Prédio administrativo › 1º andar  ›]        │
│ Vão de EXT-013 a EXT-024.    │    │ Prazos                                       │
│ Onde fica                    │    │ [Última recarga]  [Recarga vence em]         │
│ [Prédio adm. › 1º andar   ›] │    │ [Último teste  ]  [Teste vence em  ]         │
│ Prazos …                     │    │ ▸ Mais detalhes                              │
│ ▸ Mais detalhes              │    │ ▸ Cada um dos 12                             │
│ ▸ Cada um dos 12             │    │                                              │
│ [Adicionar 12 extintores]    │    │ [Adicionar 12 extintores] [Cancelar]         │
└──────────────────────────────┘    └──────────────────────────────────────────────┘
```

| Campo | Regra e ajuda | Erros |
| --- | --- | --- |
| Quantos iguais? | Número, já vem 1. Ajuda: "De 1 a 50." | "Informe um número de 1 a 50." |
| Código (com 1) ou Primeiro código (com 2 ou mais) | Já vem sugerido. Com vários, a ajuda mostra a faixa: "Vão de EXT-013 a EXT-024." | "Informe um código." · "O código EXT-015 já está em uso." · Com vários e sem número no fim: "Para adicionar vários, o código precisa terminar em número." |
| Local | Botão com o caminho escolhido, ou "Escolher o local" | "Escolha o local." |
| Última recarga | Data. "Se for novo, use a data de fabricação." | "Esta data ainda não chegou." |
| Recarga vence em | Preenchida quando a primeira muda. "Confira na etiqueta." | "O vencimento precisa ser depois da última recarga." |
| Último teste hidrostático | "Se só houver o ano, use 1º de janeiro." | "Esta data ainda não chegou." |
| Teste vence em | Preenchida quando a anterior muda | "O teste hidrostático vale no máximo 5 anos." |

- **As datas podem ficar vazias.** Aviso neutro acima do botão: "Sem as datas, estes extintores ficam marcados como Sem data." Assim dá para cadastrar o prédio primeiro e buscar os papéis depois.
- **Data de vencimento digitada à mão não é trocada** quando a primeira muda.
- **Recarga acima de 12 meses** não é recusada, só avisada: "Passa de 12 meses. Use só se estiver na etiqueta ou na garantia."
- **"Vence em" pode ser informado sozinho**, sem a data anterior. É o que mais aparece na etiqueta.
- **Sugestão em fim de mês:** se o dia não existe, vale o último do mês. 29/02 mais um ano é 28/02.
- **Mais detalhes** vale para todos os iguais.
- **Cada um dos 12** aparece com dois ou mais, fechado, com a linha "Opcional. Dá para preencher depois." Um cartão por código, com **Ponto de referência** e, no extintor, **Número do selo do INMETRO**. Só esses dois mudam de um para outro. Com um só, os dois ficam no lugar normal.
- **Tudo ou nada:** se um código já existe, nenhum é gravado, e o erro aparece no campo com o código em questão.
- **Botão:** "Adicionar extintor" ou "Adicionar 12 extintores", com o número real.
- **Depois:** volta à lista do tipo, com os novos no alto acesos em `ok-suave`, mesmo fora da ordem, até a próxima abertura. Recado: "12 extintores adicionados." e o botão **Adicionar outros**, que abre o formulário com o mesmo local, agente e carga, e datas vazias.
- **Sair com algo digitado:** "Sair sem adicionar?" · "O que você preencheu será perdido." · **Sair sem adicionar** · Continuar aqui.

Os outros tipos usam a mesma página, com seus campos e prazos. "Prazos" some em quem não tem.

## 6. Escolher o local

`Dialogo` "Escolher o local", folha presa embaixo no celular. Usado em adicionar, editar e mover; depois, na ronda.

1. **Edificação:** `Selecao`, agrupada por unidade. Com uma só, já vem escolhida e o campo some.
2. **Buscar local:** filtra por qualquer parte do nome, sem acento nem maiúscula, e mantém à vista os locais de cima.
3. **A árvore**, na ordem da empresa. Tocar no nome escolhe; tocar na seta abre e fecha. Qualquer nível pode ser escolhido.

Pé: **Usar este local** · Cancelar.

- Abre com o local atual à vista e marcado. Pavimentos fechados, menos o que contém a escolha.
- Só entram edificações onde a pessoa tem `equipamentos.editar`, e só o que está ativo.
- Busca sem resultado: "Nenhum local com este nome nesta edificação."
- Edificação sem local ativo: "Esta edificação não tem locais ativos."
- Teclado: a árvore segue o padrão `tree` da WAI-ARIA: setas andam, direita abre, esquerda fecha, Espaço escolhe.
- São até 2.000 locais: carrega uma edificação por vez, e o que está fechado não é desenhado.

## 7. Equipamentos e lista do tipo

**`/equipamentos`** · "Equipamentos" · "Escolha um tipo para ver, cadastrar e acompanhar os prazos."

Filtros Unidade e Edificação no alto, que seguem para a lista. Seis cartões na ordem da seção 4, sempre todos: nome, "48 em uso" ou "Nenhum cadastrado", as etiquetas "3 vencidos", "5 vencem em breve" e "2 sem data" (só as que têm algum; se nenhuma tiver, "Em dia") e o botão **Ver extintores**. Todos `secundario`: aqui não há botão vermelho.

**`/equipamentos/extintores`** · "Extintores" · "48 em uso, 2 em manutenção." · **Adicionar extintores** (`primario`)

De cima para baixo: atalhos de prazo, busca e filtros, contagem com **Selecionar vários**, e a lista.

| Filtro | Opções | Observação |
| --- | --- | --- |
| Buscar | Código, ponto de referência ou selo | "Código ou ponto de referência" |
| Unidade | Todas e as ativas | Some com uma só |
| Edificação | Todas e as da unidade | |
| Local | Todos e os da edificação, com o caminho | Espera escolher a edificação. Inclui o que está dentro do local |
| Situação | Em uso e em manutenção (inicial) · Em uso · Em manutenção · Retirados | |
| Prazo | Todos · Vencidos · Vencem em breve · Sem data · Em dia | Some em tipo sem prazo |

- **Atalhos:** "3 vencidos", "5 vencem em breve", "2 sem data", só os que têm algum. São botões que ligam e desligam o filtro Prazo (`aria-pressed`).
- **Contagem igual ao filtro:** um extintor com recarga vencida e teste sem data conta nos dois. O número do atalho é sempre o número de linhas que ele abre.
- **No celular**, ficam à vista os atalhos e a busca. O resto abre em **Filtrar (2)**, com o número de filtros ligados: folha com os campos, **Ver 14 extintores** e Limpar filtros.
- Os filtros ficam no endereço, para voltar e compartilhar. O texto da busca não vai para o endereço.
- **Ordem:** o prazo mais urgente primeiro (vencido há mais tempo, vence antes, sem data, em dia); depois, o código, com 9 antes de 10. Sem prazo, só o código.
- **De 50 em 50**, com **Mostrar mais**. O foco vai ao primeiro novo.

**Cada linha:** código (link para a ficha, `text-subtitulo`), o que é ("Pó ABC, 6 kg"), caminho do local, situação e etiqueta do prazo. A etiqueta diz só o tempo; qual é o prazo vem embaixo, em texto suave: "Recarga". No celular é um cartão; a partir de contêiner de 56 rem, colunas alinhadas: Código, Local, Situação, Prazo e "⋯".

"⋯", nesta ordem: Registrar serviço · Editar · Mover · Enviar para manutenção · Retirar de uso (`text-critico`).

**Selecionar vários:** as linhas ganham caixa, e uma barra presa embaixo mostra "12 selecionados" · **Registrar serviço** · Mover · Cancelar. Existe porque a recarga é feita em lote. Até 100 por vez, também tudo ou nada. "Marcar os 50 à vista" marca só o que está na tela. Mudar um filtro limpa a seleção.

## 8. Ficha

Cabeçalho: ← Extintores · "EXT-014" · "Pó ABC, 6 kg · Em uso" · **Registrar serviço** (`primario`) · Editar · "⋯" (Mover, Enviar para manutenção, Retirar de uso). Sem prazo próprio, não há botão vermelho.

- **Prazos:** um por linha, com nome, "Venceu em 11/12/2026" ou "Vence em 01/01/2029", "Última em 11/12/2025" e a etiqueta. Sem data: "Nenhuma data informada" e o botão **Informar data**.
- **Dados:** local com o caminho inteiro, ponto de referência e os campos preenchidos. Vazios não aparecem.
- **Histórico:** o que mudou, do mais novo ao mais antigo: "Recarga feita em 10/03/2026, por Extintores Minas. Registrado por Rita Lemos em 11/03/2026." Também cadastro, mudança de local, manutenção, retirada e volta. De 20 em 20. Para quem não tem `brigada.ver`, o nome da pessoa não aparece.
- **Inspeções:** a seção só aparece quando a ronda existir. Não há "Em breve".

No computador largo, Prazos à esquerda e Dados à direita; Histórico embaixo.

**Registrar serviço:** diálogo "Registrar serviço em EXT-014", ou "em 12 extintores".

| Campo | Regra |
| --- | --- |
| O que foi feito? | Caixas com os prazos do tipo. No extintor, marcar o teste hidrostático marca a recarga; marcar a recarga marca a inspeção técnica do CO₂. Dá para desmarcar. Erro: "Marque pelo menos um serviço." |
| Feito em | Hoje, já preenchido. Uma data só para todos os marcados |
| Vence em | Uma por serviço marcado, já calculada onde há intervalo. Obrigatória |
| Empresa que fez | Opcional, até 120 letras. Lembra a última usada nesta empresa |
| Voltou ao uso | Caixa, já marcada, só quando está em manutenção |

**Registrar serviço** · Cancelar. Recado: "Serviço registrado. A recarga vence em 23/12/2027."

- Serviço mais antigo que o último registrado: "Já há uma recarga em 10/03/2026. Para acertar uma data, use Corrigir data."
- **Corrigir data:** botão `discreto` na linha do prazo. Diálogo com "Feito em" e "Vence em" · **Salvar data**. O histórico guarda a data antiga e a nova.
- Vários de tipos diferentes de agente: a inspeção do CO₂ só é gravada em quem é de CO₂, e a tela avisa: "Inspeção técnica: só nos 3 de CO₂."

**Editar:** a mesma página do cadastro, com os dados preenchidos, sem quantidade e sem prazos (esses mudam pelo serviço ou pela correção). **Salvar**. Recado: "Alterações salvas."
- Trocar o agente para CO₂ cria a inspeção técnica como "Sem data"; sair de CO₂ esconde esse prazo e guarda o histórico.
- Mudar o código avisa: "A etiqueta colada no equipamento ainda tem o código antigo."

## 9. Mover, manutenção e retirar

**Mover:** abre "Escolher o local" com o título "Mover EXT-014" e a linha "Hoje está em: Prédio administrativo › Térreo." · Ponto de referência (vazio, porque o antigo não serve mais) · **Mover** · Cancelar. Recado: "EXT-014 agora está em 1º andar." Escolher o mesmo local: "Ele já está neste local."

**Enviar para manutenção:** diálogo "Enviar EXT-014 para manutenção?" · "O lugar dele fica descoberto até a volta. Se puder, coloque outro no lugar." · Empresa (opcional) · **Enviar para manutenção**. Recado: "EXT-014 em manutenção." Na ficha, a etiqueta neutra "Em manutenção desde 20/12/2026", e o "⋯" passa a ter **Voltou da manutenção**, que muda na hora.

**Retirar de uso:** diálogo com `alerta`, "Retirar EXT-014 de uso?" · "Sai das listas, dos prazos e das próximas rondas. O histórico fica guardado, e dá para voltar atrás."

| Campo | Regra |
| --- | --- |
| Motivo | `Selecao`, obrigatório: Condenado ou descartado · Substituído por outro · Vendido ou devolvido · Perdido ou furtado · Cadastrado por engano · Outro. Erro: "Escolha o motivo." |
| Observação | Opcional; obrigatória em "Outro": "Conte o motivo." |

**Retirar de uso** (`perigo`, ícone `Archive`) · Cancelar. Recado: "EXT-014 retirado de uso."

**Voltar ao uso:** na ficha do retirado, que é só leitura, com a etiqueta neutra "Retirado em 23/12/2026" e o motivo. O botão **Voltar ao uso** (`secundario`) volta para "Em uso" com os prazos que tinha. Se o local foi arquivado, abre antes "Escolher o local", com "O lugar onde ele ficava está arquivado. Escolha outro."

**Arquivar um lugar com equipamento:** passa a valer o bloqueio de `estrutura-da-empresa.md`, seção 8. Contam os em uso e os em manutenção, em qualquer nível; os retirados, não. "Ver equipamentos" abre `/equipamentos` já com o filtro do lugar.

## 10. Estados

| Estado | O que aparece |
| --- | --- |
| Empresa sem nenhum local | `EstadoVazio`, ícone `Building2`: "Primeiro, monte a estrutura" · "Todo equipamento precisa de um local." · **Montar estrutura**, com `empresa.estrutura`. Sem ela: "Quem administra a empresa cuida desta parte." |
| Tipo sem nenhum | `EstadoVazio`, ícone do tipo: "Nenhum extintor cadastrado" · "Dá para adicionar vários iguais de uma vez." · **Adicionar extintores**. O botão do cabeçalho some, e os filtros também |
| Vazio, só leitura | "Nenhum extintor cadastrado" · "Quem cuida dos equipamentos ainda não adicionou nenhum." |
| Filtro sem resultado | "Nenhum extintor com estes filtros" · **Limpar filtros** (`secundario`) |
| Carregando | Cabeçalho real, filtros e cinco linhas em esqueleto, na altura final |
| Filtrando | A lista antiga fica, um pouco apagada, até a nova chegar; o leitor de tela ouve "14 extintores" |
| Enviando | Ícone girando no botão, com o mesmo texto; campos presos |
| Falha ao abrir | `ErroInesperado` |
| Sem rede ou falha ao enviar | Os textos de `sem-rede.ts`, no alto da página ou dentro do diálogo. Tudo o que foi digitado fica |
| Mudou enquanto se editava | "Isto mudou enquanto você editava. Recarregue a página para ver como ficou." |
| Local arquivado durante o cadastro | No campo Local: "Este local foi arquivado. Escolha outro." |
| Limite da empresa | "A empresa pode ter até 20.000 equipamentos, contando os retirados." |
| Endereço inválido, de outra empresa ou fora do alcance | A página "não encontrado", igual nos três casos |
| Sem `equipamentos.ver` | `SemAcesso` |

Com erro, o bloco fechado que tem o campo abre sozinho e o foco vai ao primeiro. Ao fechar um diálogo, volta a quem abriu; se a linha sumiu, vai para o título da página.

**Movimento:** o de `telas-da-empresa.md`, seção 7. Blocos abrem em 220 ms; linha nova acende em `ok-suave`; ao registrar serviço, a etiqueta troca de "Vencido" para "Em dia" em 180 ms. A barra de seleção sobe de baixo em 220 ms. Com "reduzir movimento", tudo troca na hora. Sem comemoração por item.

## 11. Passo 3 do painel

| Item | Como fica |
| --- | --- |
| Texto | "Extintores, hidrantes, alarmes e os demais, cada um com a sua etiqueta." (já está assim) |
| Botão | **Cadastrar equipamento**, para `/equipamentos` |
| Permissão | `equipamentos.editar` na empresa inteira |
| **Pronto quando** | Existe pelo menos um equipamento em uso ou em manutenção |
| Depois de pronto | "Pronto" e o botão `secundario` **Ver equipamentos** |

Continua a regra do painel: um só botão vermelho, o do primeiro passo que a pessoa consegue fazer. O painel não ganha ainda os totais de vencidos; eles chegam com os alertas.

## 12. Só o gancho

| Assunto | O que fica preparado agora | O que não aparece |
| --- | --- | --- |
| Alertas | Prazo em tabela própria e uma consulta só para "vencido" e "vence em 30 dias" | Tela, e-mail ou número no menu |
| QR Code | Um código aleatório por equipamento, sem relação com o código da etiqueta. Não muda quando ele é editado | "Imprimir etiqueta" |
| Rondas e checklists | Todo equipamento tem tipo e local, e "em uso" define quem entra na ronda. A inspeção guarda o caminho do local no dia | Seção Inspeções na ficha |
| Planilha | As regras do cadastro ficam no servidor, fora da tela | "Importar" |

## 13. Componentes e servidor

**Em `src/ui`, nada novo.** Usa `CabecalhoDaPagina`, `EstadoVazio`, `Dialogo`, `Menu`, `Campo` (com `type="date"` e `inputMode`), `Selecao`, `AreaDeTexto`, `Escolha`, `Caixa`, `Etiqueta`, `Aviso`, `Botao`, `BotaoIcone`, `useRecado` e `item-novo`.

**Na pasta da tela:** "Escolher o local" (em lugar comum às telas, porque a ronda vai usar), a etiqueta de prazo, a barra de seleção e o formulário, montado a partir de uma descrição por tipo.

**O servidor precisa ter:**

1. **Equipamento:** `organizacao_id`, tipo, código, local, situação, ponto de referência, observação, atributos do tipo em JSON validado por esquema, código do QR, motivo e data da retirada. A edificação vem do local, nunca do navegador.
2. **Prazo:** equipamento, tipo de prazo, feito em, vence em. Um atual por tipo; os anteriores ficam no histórico. As duas tabelas entram nas regras de isolamento.
3. **Uma função pura por tipo**, que diz quais prazos existem e qual data sugerir. A tela usa a mesma, para a sugestão e a conferência não divergirem.
4. **Código único na empresa**, sem diferenciar maiúscula, contando os retirados. O próximo número sai na mesma fila que grava, para dois cadastros juntos não brigarem. A sugestão da tela pode ter mudado: se mudou, recusa e mostra a nova.
5. **Cadastro em lote** em uma transação, com até 50, e uma chave de envio: repetir por falha de rede não cria outros 12.
6. **Serviço e mudança de local em lote**, até 100, conferindo a permissão em cada edificação envolvida. Um fora do alcance recusa tudo.
7. **Consulta da lista** com os filtros, a ordem por urgência, as contagens e páginas de 50, tudo no banco e já dentro do alcance da pessoa.
8. **Hoje no fuso de Brasília**, em um lugar só.
9. **`exigirSemEquipamentoEmUso`** preenchida, e a trava ao contrário: gravar equipamento em local que está sendo arquivado ao mesmo tempo.
10. **Conferência de versão** ao editar, mover e retirar, e auditoria na mesma transação em toda ação.

**Ordem de construção:** tabelas, regras de prazo e testes; escolher o local; adicionar e lista de extintores; ficha, serviço e correção; mover, manutenção e retirar; os outros cinco tipos; seleção de vários. O passo do painel liga quando adicionar e listar extintores funcionarem.

## 14. Decisões PROVISÓRIAS

O dono ainda não viu nenhuma. Em cada uma ficou a opção mais conservadora.

| # | Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- | --- |
| 1 | Quem retira um equipamento de uso? | Só quem tem `equipamentos.excluir`: hoje, o Master. Retirar tira da ronda e dos prazos | O Chefe de brigada também, já que é ele quem troca o extintor condenado |
| 2 | Dá para apagar de vez? | Não. "Cadastrado por engano" é um motivo de retirada | Permitir apagar no mesmo dia, sem serviço nem inspeção |
| 3 | Com quanto tempo avisar? | 30 dias, igual para todos, como já está no vault | 60 ou 90 dias para o teste hidrostático, ou cada empresa escolhe |
| 4 | Data desconhecida impede o cadastro? | Não, mas fica marcada como "Sem data" até ser informada | Exigir a data |
| 5 | Extintor em manutenção continua vencendo? | Sim | Pausar o aviso até voltar |
| 6 | Recarga com mais de 12 meses | Aceita com aviso, porque a Portaria permite em dois casos | Recusar fora de CO₂ e de extintor novo |
| 7 | Prazos sem confirmação na norma (seção 3) | Ficam de fora; o inventário também não os tem | Ligar como "sugeridos" depois do parecer do responsável técnico |
| 8 | Inspeção técnica do CO₂ a cada 6 meses | Entra, porque está no texto oficial | Deixar só recarga e teste, como no protótipo |
| 9 | Cada mangueira é um equipamento? | Não. O hidrante guarda quantas tem e a data da que vence primeiro | Cadastrar cada mangueira com código e prazo próprios. Mais exato e mais trabalhoso; mudar depois exige recadastrar |
| 10 | Quantos por vez e por empresa? | 50 no cadastro, 100 na seleção, 20.000 por empresa | Outros números. O teto da empresa é técnico, não de plano: a pergunta 7 do vault segue sem limite comercial |
| 11 | Código | Sugerido pelo sistema (EXT-013), e a empresa pode usar o seu. Único entre todos os tipos | Único só dentro de cada tipo |
| 12 | Quem confere as normas? | Ninguém ainda. Os prazos ficam como sugestão editável | Um responsável técnico assina a seção 3. **Precisa acontecer antes do lançamento** |

As que custam mais caro mudar depois são a **9** e a **11**: mexem no que já foi cadastrado e nas etiquetas coladas.

## 15. O que foi conferido

**No código e no vault, por leitura:** `permissoes.ts`, o painel, o menu, `src/ui`, `src/modulos/estrutura`, Protótipo, Modelo de dados, Mapa de telas, Visão geral, Roadmap e Perguntas em aberto.

**Nas normas:** a Portaria Inmetro 58/2022 foi aberta e lida nos itens citados. As normas da ABNT não foram lidas.

**Bancada:** HTML com as classes deste documento e o `globals.css` atual, no Chrome. Equipamentos, lista, adicionar 12, ficha e escolher o local, em 256, 320, 390, 768, 1280 e 1920 px: 30 casos sem rolagem lateral, com nome de edificação de 87 letras e a árvore em cinco níveis. Menor letra 16 px, menor botão 44 px. Vistos por imagem em 390 px, cada um em um dos temas, e a lista em 1440 px no claro.

**Diferenças entre a bancada e este texto:** a bancada desenhou a etiqueta com 16 px, e a de `src/ui` usa `text-legenda`, 14 px; "Mais detalhes" não foi desenhado, e "Cada um dos 12" foi medido aberto; o nome do prazo embaixo da etiqueta entrou depois.

**Não conferido:** os diálogos de serviço, manutenção e retirada, a folha de filtros, a barra de seleção, os formulários dos outros cinco tipos, estados de erro, teclado, leitor de tela, zoom de 200%, letra de 32 px e aparelho real.
