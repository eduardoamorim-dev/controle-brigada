# QR Code nos equipamentos

Tarefa T-058, 24/12/2026. Para o Esguicho (telas) e o Mangote (servidor). Letra, botões, cabeçalho de página e largura total seguem `telas-da-empresa.md`, seções 1 a 3; medidas gerais em `layout.md`; a ficha em `equipamentos.md`; a ronda e a inspeção em `rondas.md`. Vale nos dois temas, celular primeiro.

**Objetivo:** apontar o celular para o equipamento e abrir o certo, sem procurar em lista.

**Quem usa:** o Chefe de brigada imprime e cola, no computador. O brigadista lê, em pé, com uma mão.

| Tela | Endereço | Para quê |
| --- | --- | --- |
| Imprimir etiquetas | `/equipamentos/etiquetas` | Escolher, conferir e imprimir |
| Ler QR Code | Janela sobre a tela em que a pessoa está | Abrir a câmera e ler |
| A etiqueta | `/q/<código do QR>` | O endereço impresso. Leva ao lugar certo |
| Etiqueta não encontrada | `/etiqueta-nao-encontrada` | A mesma resposta para tudo que a pessoa não pode ver |

**O que já era decisão do dono** (vault, 22/12/2026): QR entra na fase 1; a lista fica como reserva; código de outra unidade ou empresa responde "não encontrado"; fora de uma ronda, abre a ficha, que oferece "Inspecionar agora"; a inspeção guarda se foi aberta pelo QR ou pela lista.

**Já existe no código:** cada equipamento nasce com um código de QR sorteado, de 16 letras e números, que não muda quando ele é editado ou movido; e a inspeção já tem o campo "lista" ou "qr".

**Decisões novas:** seção 10, todas PROVISÓRIAS, com a alternativa. **Fora desta entrega:** uso sem internet.

## 1. Antes de imprimir a primeira etiqueta

**O endereço do sistema fica colado na parede.** O domínio `controlebrigada.tech` ainda não está registrado. Se ele mudar depois, toda etiqueta colada para de abrir.

- **Em produção, imprimir só com o domínio definitivo no ar.** Até lá, a tela mostra os equipamentos, e no lugar do botão vem: "A impressão começa quando o endereço definitivo do sistema estiver no ar."
- **O domínio não pode ser abandonado** enquanto houver etiqueta na parede. Se um dia mudar, o antigo precisa continuar levando ao novo.
- Em desenvolvimento a impressão funciona, com "TESTE" escrito na etiqueta.

## 2. O que o QR contém

```
https://controlebrigada.tech/q/mR3xT0kQ8vLzP2wY
```

- **Só o endereço e o código sorteado.** Nada de empresa, tipo, código EXT-014 ou lugar. Quem fotografa a etiqueta descobre que existe um equipamento e mais nada.
- **O código não é senha.** Ele não abre nada sozinho: é preciso estar com a conta aberta e ter permissão naquele prédio. Por isso pode ir no endereço.
- **Ler a etiqueta não prova presença.** Uma foto dela também funciona. As telas dizem "Aberta pelo QR Code", nunca "Presença confirmada".
- **Reimprimir usa o mesmo código.** Etiqueta rasgada se troca por outra igual.

## 3. A etiqueta

```
┌───────────────────────────────────────────┐
│ ▓▓▓▓▓▓▓   EXT-014                         │
│ ▓ QR  ▓   Extintor                        │
│ ▓▓▓▓▓▓▓   Pó ABC, 6 kg                    │
│           Aponte a câmera do celular      │
└───────────────────────────────────────────┘
```

| O que vai escrito | Por quê |
| --- | --- |
| **Código**, grande | Serve quando o QR está rasgado ou o celular não lê |
| **O que é:** "Extintor" e "Pó ABC, 6 kg" | Quem cola percebe na hora se está no equipamento errado |
| "Aponte a câmera do celular" | Diz o que fazer |

**Não vai escrito:** o lugar, que muda; os prazos, que vencem na parede; nome de pessoa; nome da empresa, a menos que se marque a caixa.

**Medidas:**

| Papel | Etiqueta | QR, com a margem branca |
| --- | --- | --- |
| **Folha A4 comum, para cortar** (inicial) | 14 por folha, 99,1 × 38,1 mm, com linha fina de corte | 34 mm |
| **Folha A4 adesiva, 14 por folha** | 99,1 × 38,1 mm, 2 colunas de 7 | 34 mm |
| **Folha A4 adesiva, 8 por folha** | 99,1 × 67,7 mm, 2 colunas de 4 | 50 mm |
| **Etiqueta avulsa** | 100 × 50 mm, uma por página, para impressora de etiquetas | 40 mm |

- **Margens da folha:** com 14, 15,15 mm em cima e 4,65 mm do lado; com 8, 13,1 mm em cima e 4,65 mm do lado. Vão de 2,5 mm entre as colunas. São medidas comuns de papel adesivo. **Não consegui confirmar o número do modelo de nenhuma marca:** a tela mostra só as medidas.
- **QR com correção de nível Q** e margem branca de 4 quadradinhos. Fica com 37 × 37, e cada quadradinho tem 0,76 mm na etiqueta de 34 mm.
- **Sempre preto no branco**, mesmo com a tela no escuro. Sem logotipo no meio do QR.
- **Letras:** código com 22 pt, ou 14 pt com mais de 10 letras, em até duas linhas. O resto com 12 pt, que é o tamanho de 16 px na tela.

## 4. Imprimir

**Por onde se chega**, sempre com `equipamentos.etiquetas` no prédio:

| De onde | Como |
| --- | --- |
| Equipamentos | **Imprimir etiquetas** (`secundario`), no cabeçalho |
| Lista do tipo, com itens selecionados | **Imprimir etiquetas**, na barra de seleção, ao lado de Mover |
| Ficha | "⋯" → **Imprimir etiqueta** |
| Depois de cadastrar | O recado ganha **Imprimir etiquetas**, com os recém-criados |

`/equipamentos/etiquetas` · ← Equipamentos · "Imprimir etiquetas" · "Uma etiqueta com QR Code para cada equipamento."

1. **O que imprimir.** Filtros Tipo, Unidade, Edificação e **Mostrar**: Só as que faltam (inicial) · Com código antigo · Todas. Embaixo, "48 etiquetas, em 4 folhas." e **Ver a lista**, com caixas para tirar alguma. Quem veio da seleção já encontra só os escolhidos: "12 escolhidos" · **Escolher outros**.
2. **O papel.** `Selecao` com os quatro da seção 3. O aparelho lembra a última escolha.
3. **Começar na etiqueta.** Só nas folhas adesivas: de 1 a 14, ou de 1 a 8. "Para aproveitar uma folha já começada."
4. **Escrever o nome da empresa.** Caixa, desmarcada. "Útil em prédio com mais de uma empresa."
5. **A prévia** da primeira etiqueta, no tamanho em que cabe na tela.
6. No pé: **Imprimir 48 etiquetas** (`primario`) · Cancelar.

**Aviso fixo, antes do botão:** "Na janela de impressão, escolha tamanho real (100%) e tire cabeçalho e rodapé. Imprima primeiro uma folha em papel comum e compare com a adesiva."

**Depois da janela de impressão:** "As etiquetas saíram certas?" · **Sim, saíram** (`primario`) · Imprimir de novo · Não imprimi. O navegador não conta ao sistema se imprimiu, por isso a pergunta. "Sim" tira as etiquetas de "Só as que faltam", escreve "Etiqueta impressa." no histórico e mostra:

> **Agora, cole cada uma no equipamento certo**
>
> Confira o código e o que está escrito embaixo dele.
> Cole em lugar limpo, seco e fácil de ver.
> Não cubra o ponteiro, o lacre, o selo nem as instruções do extintor.
> Depois de colar, leia com o celular para conferir.

- **Até 200 por vez.** "São 640 etiquetas. Imprima em partes: escolha uma edificação." Contando de novo com "Só as que faltam", a pessoa continua de onde parou.
- **Retirado de uso não tem etiqueta.** Em manutenção tem.
- **Código trocado depois de imprimir:** o QR continua abrindo o equipamento, mas o que está escrito ficou errado. Aparece em "Com código antigo", e a ficha diz: "A etiqueta foi impressa com o código EXT-014."
- **No celular** a tela funciona, com o aviso: "A folha sai melhor pelo computador." No iPhone há relatos de tamanho de página ignorado.

## 5. O que acontece ao ler

São dois caminhos: a **câmera do próprio celular**, que abre o endereço no navegador, e **Ler QR Code**, dentro do sistema.

### 5.1 Com a câmera do celular

| Situação | O que acontece |
| --- | --- |
| Conta aberta, pode ver | Abre a **ficha** do equipamento |
| Conta fechada | Vai para Entrar, com o aviso "Entre para abrir a etiqueta." Depois da senha, segue para a ficha. **O texto é igual para qualquer código**, exista ele ou não |
| Senha provisória | Troca a senha primeiro, e depois segue |
| Não existe, é de outra empresa ou está fora do alcance | **Etiqueta não encontrada**, igual nos três casos |

**Na ficha, vindo da etiqueta:** se há ronda aberta e o equipamento está pendente, **Inspecionar agora** é o botão vermelho, e "Registrar serviço" fica `secundario`. Se já foi inspecionado: "Inspecionado nesta ronda em 23/12/2026." com link para a inspeção.

**Etiqueta não encontrada:** `SearchX` · "Equipamento não encontrado" · "Esta etiqueta não é de um equipamento que você pode ver. Confira se ela é da sua empresa. Se for, avise o chefe de brigada." · **Ir para o Painel** (`primario`).

### 5.2 Com Ler QR Code

**Onde fica o botão:** no pé da ronda; em Equipamentos e em Rondas, no cabeçalho; no Painel do brigadista. Só para quem tem `equipamentos.ver` ou `rondas.inspecionar`.

**No pé da ronda**, se algum equipamento dela já teve etiqueta impressa, **Ler QR Code** é o `primario`, e "Inspecionar EXT-015" vira `secundario`, porque o dono decidiu que a lista é a reserva. Sem nenhuma etiqueta impressa, continua como está hoje, e Ler QR Code é o `secundario`.

```
┌ celular, 390 px ─────────────┐
│ ✕  Ler QR Code               │
│                              │
│        ┌──────────┐          │
│        │  câmera  │          │
│        └──────────┘          │
│ Aponte para a etiqueta do    │
│ equipamento.                 │
│──────────────────────────────│
│ [     Digitar o código     ] │
│ [     Ligar a lanterna     ] │
└──────────────────────────────┘
```

- Tela inteira no celular; no computador, diálogo.
- **A câmera só é pedida depois do toque** no botão, com a câmera de trás. Ela desliga ao ler, ao fechar e quando a tela sai da frente. Nenhuma imagem é guardada nem enviada: a leitura é no aparelho.
- **Lê sozinha**, sem botão de foto. Vibração curta, onde houver.
- **Ligar a lanterna** só aparece onde o aparelho permite.
- **Digitar o código:** campo "Código escrito na etiqueta", com "Exemplo: EXT-014" · **Abrir**. Só acha o que a pessoa pode ver. "Nenhum equipamento com este código entre os que você vê." Conta como aberto pela lista.
- **Depois de 15 segundos sem ler:** "Chegue mais perto, ou digite o código que está escrito."

### 5.3 Durante a ronda

A leitura abre a tela "Você está neste extintor?", de `rondas.md`, seção 8.1, com duas diferenças: "Etiqueta lida: EXT-014" no alto, e **Não é este equipamento** no lugar de "Não consigo inspecionar", que passa ao "⋯".

**Isto muda o que `rondas.md` dizia.** Lá, quem lê a etiqueta pularia essa tela. Com etiqueta colada no lugar errado, pular faria a pessoa responder pelo equipamento errado sem perceber. Fica um toque a mais.

| O que foi lido | O que aparece |
| --- | --- |
| Pendente nesta ronda | "Você está neste extintor?" · **Começar, 9 itens** |
| Pendente, com rascunho neste aparelho | O mesmo, com **Continuar do item 4** |
| Pavimento de outra pessoa | O aviso que já existe: "Este pavimento é de Carlos Nogueira" |
| Já inspecionado | "EXT-014 já foi inspecionado" · "Por Carlos Nogueira, em 23/12/2026, às 14:10." · **Ler outro** (`primario`) · Ver a inspeção |
| Sem acesso, esperando o chefe | "Você está neste extintor?" Inspecionar resolve a justificativa |
| É de outra ronda aberta | "Este é o HID-003, da ronda de hidrantes" · **Inspecionar na ronda de hidrantes** · Ler outro |
| Em manutenção | "EXT-014 está em manutenção no cadastro" · "Se ele já voltou, avise o chefe de brigada." · **Ler outro** · Ver ficha |
| Retirado de uso | "EXT-014 foi retirado de uso" · "Ele não deveria estar aqui. Avise o chefe de brigada." · **Ler outro** · Ver ficha |
| Não está em ronda nenhuma | "EXT-014 não está em uma ronda aberta" · **Ler outro** · Ver ficha |
| A pessoa vê, mas não inspeciona ali | "Você não faz rondas neste prédio" · **Ler outro** · Ver ficha |
| Não existe, é de outra empresa ou está fora do alcance | "Equipamento não encontrado" · "Confira se a etiqueta é da sua empresa." · **Ler outro** · Digitar o código |
| QR de outra coisa: selo, Wi-Fi, propaganda | "Este não é um QR Code do Controle de Brigada" · "Procure a etiqueta com um código como EXT-014." · **Ler outro** |

- **O sistema nunca abre o endereço de um QR de fora**, nem mostra o que está escrito nele.
- "Ver ficha" só com `equipamentos.ver`. Nome de pessoa só com `brigada.ver`.
- Depois de salvar uma inspeção aberta pelo QR, o pé da ronda volta com **Ler QR Code**, pronto para o próximo.

### 5.4 Fora da ronda

Por Equipamentos, Rondas ou Painel, a leitura abre a **ficha**, igual à câmera do celular, com **Inspecionar agora** quando ele está pendente. Retirado abre a ficha só leitura, com "Retirado em 23/12/2026".

## 6. Etiqueta no equipamento errado

**Não é este equipamento** abre "O que está errado?":

| Opção | O que acontece |
| --- | --- |
| **A etiqueta está em outro equipamento** | Foto do equipamento com a etiqueta e observação opcional. Abre a não-conformidade "Etiqueta no equipamento errado", gravidade média, no equipamento **da etiqueta**. Depois: "Avisamos o chefe de brigada. Agora procure o equipamento certo na lista." · **Ver a lista** (`primario`) · Ler outro |
| **O lugar mudou, mas é este** | "Comece a inspeção. Quem cuida do cadastro precisa corrigir o lugar." · **Começar** · Voltar |
| **Li a etiqueta errada** | Volta para a câmera |

- "Avisamos" vale como em `painel-e-alertas.md`: aparece em Não-conformidades e no resumo. Não há aviso na hora.
- Sem `nao_conformidades.abrir`, a primeira opção mostra só: "Avise o chefe de brigada: a etiqueta EXT-014 está em outro equipamento." e **Ver a lista**.
- Se já houver uma igual aberta, a foto entra nela.
- **Como o chefe resolve:** retira a etiqueta errada, imprime de novo as dos dois equipamentos e conclui. O código do QR não muda.

## 7. Estados

| Estado | O que aparece |
| --- | --- |
| Permissão da câmera negada | "O navegador não liberou a câmera" · "Libere nas configurações do site, ou digite o código da etiqueta." · **Digitar o código** (`primario`) · Tentar de novo |
| Sem câmera, ou ocupada por outro programa | "Não foi possível abrir a câmera" · "Digite o código que está escrito na etiqueta." · **Digitar o código** |
| Abrindo a câmera | Fundo escuro com "Abrindo a câmera" |
| Leu e está buscando | A moldura fecha e aparece "Procurando o equipamento" |
| Sem internet | "Sem internet" · "Para abrir a etiqueta, é preciso conexão." · **Tentar de novo** |
| Nenhum equipamento cadastrado | "Primeiro, cadastre os equipamentos" · **Cadastrar equipamento**, com `equipamentos.editar` |
| Nenhuma etiqueta faltando | `EstadoVazio`, `CircleCheck`: "Todas as etiquetas foram impressas" · **Mostrar todas** (`secundario`) |
| Mudou enquanto imprimia | Equipamento retirado sai da folha: "EXT-014 foi retirado de uso e saiu da impressão." |
| Sem a permissão | `SemAcesso` em Imprimir etiquetas. Os botões não aparecem |
| Falha ao abrir | `ErroInesperado` |

**Movimento**, do ADR-006: ao ler, a moldura fecha no código em 180 ms e a tela do equipamento sobe em 220 ms. Com "reduzir movimento", troca na hora. Sem som.

**Leitor de tela e teclado:** ao abrir, o foco vai para o título. O resultado da leitura é anunciado. "Digitar o código" é o caminho completo de quem não usa a câmera. `Esc` fecha e devolve o foco ao botão.

## 8. Quem pode

| Ação | Permissão | Onde precisa valer |
| --- | --- | --- |
| Imprimir etiqueta | `equipamentos.etiquetas` e `equipamentos.ver` | Na edificação do equipamento |
| Abrir a ficha pela etiqueta | `equipamentos.ver` | Na edificação do equipamento |
| Inspecionar pela etiqueta | `rondas.inspecionar` | Na edificação do equipamento |

Nenhuma permissão nova. Quem inspeciona mas não tem `equipamentos.ver` vai direto à inspeção, se houver pendência; senão, "Equipamento não encontrado". No cadastro de cargos, `equipamentos.etiquetas` já existe, e o Chefe de brigada nasce com ela.

## 9. Componentes e servidor

**Em `src/ui`, um componente novo:** o leitor (câmera, moldura, lanterna, erros). Ele devolve só o texto lido. O resto já existe: `Dialogo`, `Campo`, `Selecao`, `Caixa`, `Aviso`, `EstadoVazio`, `TelaDeEstado`, `Botao`, `Foto`. A tela inteira usa a moldura da inspeção. **Na pasta da tela:** a folha de etiquetas, no mesmo jeito da `folha-de-senhas`, que já imprime só o papel e sempre no claro.

**Leitura no navegador:** o leitor embutido (`BarcodeDetector`) existe no Chrome do Android, mas vem desligado no Safari, então no iPhone, e não existe no Firefox. **É preciso uma biblioteca em JavaScript puro**, carregada só ao abrir o leitor. As que usam WebAssembly pediriam afrouxar a política de segurança em `next.config.ts`. A câmera já está liberada lá.

**O servidor precisa ter:**

1. **`GET /q/<código>`**. Valida o formato (16 letras, números, `-` ou `_`), confere a sessão, procura dentro da empresa da sessão e responde com um redirecionamento. Não muda nada no equipamento, mas **pode gravar**: antes de responder, põe o mês em dia, a mesma virada que o Painel e a lista de rondas já fazem. Se a virada falhar ou demorar, a resposta sai assim mesmo.
   - *Mudou em 24/12/2026 (T-063):* dizia "Não grava nada". Sem a virada, a primeira leitura do mês procuraria o equipamento na ronda que já acabou. Os dois revisores aceitaram.
2. **Voltar depois de entrar:** um cookie de 15 minutos, `HttpOnly`, que guarda **só o código do QR** ou o nome de um destino de uma lista fixa. Nunca um endereço: senão, alguém montaria um link que leva para fora. Vale para entrar e para trocar a senha provisória. Some depois de usado.
3. **Uma resposta só** para código que não existe, de outra empresa, de outra unidade ou malformado: mesma tela, mesmo texto, mesmo tipo de resposta.
4. **"O que este código é para esta pessoa, nesta ronda"**: uma consulta que devolve uma das linhas da tabela 5.3. A tela não decide sozinha.
5. **"Aberta pelo QR" conferido no servidor:** ao salvar, a tela manda o código lido, e o servidor compara com o do equipamento. Se não bater, grava "lista". Hoje a palavra vem do navegador sem conferência.
6. **Etiqueta impressa:** no equipamento, quando e com qual código escrito. É o que permite "Só as que faltam" e "Com código antigo". Evento no histórico e auditoria, na mesma transação, para o lote inteiro.
7. **Os QRs em SVG**, feitos no servidor a partir de `BETTER_AUTH_URL`. Recusa imprimir em produção se o endereço não for `https`.
8. **Busca por código escrito**, no alcance da pessoa, sem diferença entre maiúscula e minúscula. Já existe a chave para isso.
9. **Não-conformidade de etiqueta:** a de "abrir fora da ronda" com título fixo e uma aberta por equipamento.
10. **Limites:** 200 etiquetas por vez.

**Ordem de construção:** `/q/` com a volta depois de entrar; imprimir; leitor; leitura na ronda; etiqueta errada.

## 10. Decisões PROVISÓRIAS

O dono ainda não viu nenhuma.

| # | Pergunta | PROVISÓRIO | Alternativa |
| --- | --- | --- | --- |
| 1 | Imprimir antes de ter o domínio? | Não, em produção | Imprimir com um endereço provisório e trocar todas depois |
| 2 | Ler a etiqueta pula "Você está neste extintor?" | Não pula. Muda `rondas.md` | Pular, e economizar um toque por equipamento |
| 3 | O que vai escrito? | Código, tipo e descrição | Só o código; ou também o lugar, que fica velho quando muda |
| 4 | Nome da empresa na etiqueta | Só se marcar a caixa | Sempre |
| 5 | Qual é o botão vermelho no pé da ronda? | Ler QR Code, depois da primeira etiqueta impressa; antes, Inspecionar | Sempre Inspecionar |
| 6 | Trocar o código do QR de um equipamento | Não dá | "Gerar código novo", que inutiliza a etiqueta antiga |
| 7 | Etiqueta no equipamento errado | Abre não-conformidade média, com foto | Só um recado para o chefe |
| 8 | Exigir a leitura para inspecionar | Não. A lista sempre vale | Cada empresa pode exigir |
| 9 | Quais papéis? | Quatro: A4 comum, A4 com 14, A4 com 8 e avulsa de 100 × 50 mm | Medidas livres, digitadas pela empresa |
| 10 | Marcar como impressa | A pessoa confirma depois da janela | Marcar ao abrir a janela, mesmo que ela cancele |
| 11 | Quantas por vez? | 200 | Outro número |
| 12 | Imprimir pelo navegador ou em PDF? | Navegador | PDF feito no servidor, mais fiel no iPhone. Depende da pergunta 13 do vault |

As mais caras de mudar depois: **1**, **3** e **6**, porque a etiqueta já vai estar colada.

**Dúvidas que não são só de gosto:**

- **O domínio precisa ser comprado antes da primeira etiqueta.** Sem isso, o QR Code fica pronto e parado.
- **Pode colar etiqueta no extintor?** A Portaria Inmetro 58/2022 foi procurada por "etiqueta" e "adesivo", e só achei as da empresa de manutenção. Nada sobre etiquetas da própria brigada, nem a favor nem contra. O mais seguro talvez seja colar na parede, ao lado da placa, mas aí a etiqueta fica quando o extintor troca. **Um responsável técnico precisa dizer.**
- **Extintor que vai para a recarga pode voltar trocado** por outro, com a etiqueta na parede ou no corpo antigo. É um hábito a combinar com a empresa de recarga.

## 11. O que foi conferido

**No código e no vault, por leitura:** as tabelas e consultas de equipamentos e de rondas, a tela de inspecionar, o pé da ronda, a lista e a ficha, a entrada e a sessão, `next.config.ts`, a folha de senhas, Mapa de telas, Segurança, ADR-005 e ADR-006.

**A folha:** gerada no Chrome em A4 com 14 etiquetas de 99,1 × 38,1 mm. Coube em uma página, e as 14 foram lidas por programa a partir da imagem da folha, em 96 pontos por polegada. As medidas de 8 por folha e a avulsa só foram somadas, não geradas.

**O tamanho do QR:** endereço de 47 letras. Em simulação com ruído, o nível Q leu 60 de 60 com o QR inteiro ocupando 90 pontos da imagem, e 60 de 60 com cerca de 6% da área apagada. Com cerca de 11% apagada, não leu nenhum: etiqueta rasgada precisa do código escrito.

**Telas:** Imprimir, Ler QR Code e "Você está neste extintor?" em 256, 320, 390, 768, 1280 e 1920 px: 18 casos sem rolagem lateral, menor letra 16 px, menor botão 48 px. Vistas por imagem em 390 px.

**Por busca na web, em 24/12/2026:** o suporte do leitor embutido e do tamanho de página na impressão. Os relatos sobre o iPhone são de terceiros e se contradizem.

**Não conferido:** papel de verdade, impressora, cola, câmera, lanterna, luz ruim, distância, iPhone, Android, etiqueta plastificada ou curva no cilindro, teclado e leitor de tela. **Antes de imprimir para uma empresa inteira, é preciso testar uma folha em papel com dois celulares.**
