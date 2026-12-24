# Letra, botões, largura e as telas Cargos, Pessoas e Painel

Tarefa T-010, 23/12/2026. Para o Esguicho implementar. Vale nos dois temas, celular primeiro. As medidas gerais ficam em `layout.md`, já atualizado.

O dono reprovou o visual por três motivos: muito texto pequeno, falta de botão e a tela Cargos e permissões. Depois pediu que o conteúdo ocupe a largura toda.

| Pedido | Decisão |
| --- | --- |
| Texto pequeno | Tudo que se lê tem 16 px ou mais. A etiqueta de situação tem 14. O tamanho de 12 px sai |
| Sem botão | Toda tela de gestão tem um botão vermelho de 48 px no cabeçalho, e cada item tem um botão com nome |
| Coluna no meio | A página usa a largura toda, à esquerda. Telas largas ganham colunas, não linhas esticadas |
| Cargos | Cartões curtos com "Editar cargo". As permissões saem da lista e viram caixas de marcar na edição |
| Pessoas | Tela nova em `/pessoas` |
| Painel | Os passos viram cartões; o que tem tela pronta ganha botão |
| Aceitar convite | Tela de acesso `/convite`, na seção 11 (T-014) |

**Decisões:** a seção 8 traz as já tomadas e a que ainda falta.

## 1. Letra

| Classe | Hoje | Novo (360 → 1280 px) | Linha | Peso | Uso |
| --- | --- | --- | --- | --- | --- |
| `text-legenda` | 12 | **14** | 20 px | 500 | Só etiqueta de situação, iniciais do avatar, código de erro e a futura barra inferior |
| `text-apoio` | 14 | **sai** | | | Vira `text-corpo` |
| `text-corpo` | 16 | 16 | 24 px | 400 | Tudo que se lê: descrição, ajuda, erro, aviso, rótulo, menu, tabela, botão |
| `text-subtitulo` | 16 | **18** | 26 px | 600 | Título de cartão, de área e de diálogo |
| `text-secao` | 18 → 20 | **20 → 22** | 1,4 | 600 | `h2` |
| `text-titulo` | 24 → 28 | **28 → 32** | 1,3 | 600 | `h1` |
| `text-numero` | 28 → 32 | **32 → 40** | 1,25 | 600 | Número do painel |

**Regra:** se a pessoa precisa ler para entender ou agir, é `text-corpo`. O que é secundário muda de cor (`text-texto-suave`), nunca de tamanho. Rótulo de campo e cabeçalho de tabela são `text-corpo font-medium`.

Valores em `src/app/globals.css`, dentro de `@theme`. Os pesos e o `letter-spacing` atuais ficam.

```css
--text-xs: initial;
--text-sm: initial;

--text-legenda: 0.875rem;
--text-legenda--line-height: 1.4286;
--text-corpo: 1rem;
--text-corpo--line-height: 1.5;
--text-subtitulo: 1.125rem;
--text-subtitulo--line-height: 1.4444;
--text-secao: clamp(1.25rem, 1.201rem + 0.217vw, 1.375rem);
--text-titulo: clamp(1.75rem, 1.652rem + 0.435vw, 2rem);
--text-numero: clamp(2rem, 1.804rem + 0.87vw, 2.5rem);
```

Ordem: trocar `text-apoio`, `text-sm` e `text-xs` por `text-corpo` em `src/` e só depois apagar os tokens. As linhas `initial` fazem `text-sm` deixar de existir, para ninguém voltar a usar por hábito.

Ajustes que vêm junto:
- `src/app/(app)/layout.tsx`: "Controle de Brigada" e os cargos no pé do menu passam a `text-corpo`.
- `menu-da-conta.tsx`: avatar de 32 para 36 px (`size-9`), com iniciais em `text-legenda`.
- `aviso.tsx` e itens de menu: ícone de 20 px (`size-5`), para acompanhar a letra.

## 2. Botões

### Tamanhos

| Tamanho | Altura | Letra | Recuo | Uso |
| --- | --- | --- | --- | --- |
| `grande` | 48 px | 16, peso 600 no primário e 500 nos outros | `px-5` | Ação da página, formulário, diálogo, estado vazio |
| `medio` | **44 px em toda tela** | 16, peso 500 | `px-4` | Ação dentro de item |

`--altura-controle` fica em `2.75rem` sempre: sai a regra que baixava para 40 px com mouse.

### Variantes em `classes-botao.ts`

| Variante | Aparência | Uso |
| --- | --- | --- |
| `primario` | Vermelho cheio | **Um por tela** e um por diálogo |
| `secundario` | Borda e fundo de painel | Ação de item, segunda ação, Cancelar |
| `discreto` | Só texto | Pouco usado: "Marcar tudo", "Limpar busca" |
| `perigo` (nova) | `border border-critico bg-painel text-critico hover:bg-critico-suave`, com ícone de lixeira | Excluir e cancelar convite |

`perigo` não é cheio porque o vermelho cheio já quer dizer "ação principal". O ícone e o verbo fazem a diferença, não a cor.

### Cabeçalho de página: `src/ui/cabecalho-da-pagina.tsx` (novo)

Propriedades: `titulo`, `texto`, `voltar` (opcional) e `acoes`.

```
Celular                              Computador
┌──────────────────────────────┐    ┌────────────────────────────────────────────┐
│ Pessoas                      │    │ Pessoas        [Adicionar várias] [+ Adicionar pessoa]
│ Quem usa o sistema na sua…   │    │ Quem usa o sistema na sua empresa…         │
│ [      + Adicionar pessoa   ]│    └────────────────────────────────────────────┘
│ [      Adicionar várias     ]│
└──────────────────────────────┘
```

- **Celular (até 767 px):** botões embaixo do texto, largura toda, o primário primeiro.
- **A partir de `md`:** botões à direita, alinhados ao alto do título, o primário na ponta direita.
- O primário tem `+` de 20 px quando cria algo. Não fica preso ao rolar.
- `voltar`: link "← Cargos e permissões", com 44 px de altura, acima do título. Só em telas de criar e editar.
- Ordem no HTML: primário antes do secundário; `md:flex-row-reverse` troca só o visual.

```html
<header class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6">
```

### Ação por item

- **Um botão com nome por item** (`secundario`, `medio`) e o resto no menu "⋯".
- "⋯" é um `BotaoIcone` de 44 px, na cor `text-texto`, com `aria-label="Mais ações de Carlos Nogueira"`. `BotaoIcone` hoje encolhe em tela larga por `lg:size-controle`; com o token em 44, isso se resolve sozinho.
- No celular o botão ocupa a largura que sobra. No computador, a largura do texto, alinhado à direita da linha.
- Botão sem permissão **não aparece**. Botão desabilitado só enquanto envia.

### Pé de formulário

Barra presa embaixo (`sticky bottom-0`), só quando o formulário passa de uma tela: primário e Cancelar. No celular o primário estica. Em diálogo e formulário curto, os botões ficam no fim, sem barra.

- `border-t border-linha bg-fundo`, `-mx-pagina px-pagina py-3`, mais `env(safe-area-inset-bottom)`.
- Campos e caixas levam `scroll-mb-24`, para o que está em foco nunca ficar embaixo da barra.

### Estado vazio: `src/ui/estado-vazio.tsx` (novo)

Ícone de 24 px em quadro de 48, `text-subtitulo`, uma frase em `text-corpo` e botão `grande`. Centralizado dentro do painel da lista, com `py-16`. Quando existe estado vazio com o mesmo botão do cabeçalho, o do cabeçalho some, para haver um primário só.

## 3. Largura total

- O conteúdo começa ao lado do menu e vai até a margem direita. Saem `mx-auto` e `max-w-lista` das páginas de `(app)` e do `loading.tsx`. A margem continua `px-pagina`: 16, 24 e 32 px.
- As telas de acesso não mudam. "Sem acesso" e "Algo deu errado" continuam centralizadas, com `max-w-acesso`.

| Conteúdo | Em tela larga |
| --- | --- |
| Cartões | Mais colunas: `grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]` |
| Lista com vários dados | Tabela na largura toda. As colunas dividem a sobra em proporção (`3fr 2fr 2fr`); só a de ações tem largura fixa. Nunca um nome na esquerda e um botão na direita sem nada no meio |
| Item com um dado só | Vira cartão, não linha |
| Formulário | Cada campo tem no máximo 35 rem. Em tela larga entram dois por linha: `md:grid-cols-[repeat(2,minmax(0,var(--container-formulario)))]` |
| Caixas de marcar | Blocos por área em colunas: `columns-[21rem]` |
| Texto corrido | `max-w-leitura` (36 rem), sempre |

## 4. Cargos e permissões

**Objetivo:** definir o que cada cargo pode fazer. **Quem usa:** quem tem `empresa.cargos` na empresa inteira. **Endereços:** `/empresa/cargos`, `/empresa/cargos/novo` e `/empresa/cargos/[id]`.

### 4.1 Lista

Cabeçalho: "Cargos e permissões" · "O cargo define o que cada pessoa pode fazer no sistema." · botão **Criar cargo**.

Cartões em grade. Uma coluna no celular, duas em 1280 px, quatro em 1920.

```
┌──────────────────────────────────┐
│ Chefe de brigada                 │  text-subtitulo
│ Conduz a brigada: distribui a…   │  text-corpo suave
│                                  │
│ Acessa                           │
│ Equipamentos, Rondas,            │
│ Não-conformidades e mais 3 áreas │
│ Quem tem                         │
│ 2 pessoas                        │
│                                  │
│ [      Editar cargo      ]   ⋯   │
└──────────────────────────────────┘
```

- **Acessa:** até quatro áreas, todas pelo nome; de cinco em diante, três e "e mais N áreas". Nenhuma permissão: "Nada ainda".
- **Quem tem:** "1 pessoa", "34 pessoas" ou "Ninguém ainda". Com alguém e com permissão `brigada.ver`, é link para `/pessoas?cargo=<id>`.
- **⋯:** "Duplicar cargo" e "Excluir cargo".
- **Master:** primeiro cartão, "Acessa: Todas as áreas", sem ⋯. No lugar do botão, cadeado e "Não pode ser alterado".
- Rodapé do cartão com `mt-auto`, para os botões de uma mesma linha ficarem alinhados.

Não há estado vazio: o Master sempre existe. Só com ele, aparece abaixo: "Crie um cargo para dizer o que os outros podem fazer."

### 4.2 Criar e editar

Página própria, não diálogo: são 30 permissões.

| | Criar | Duplicar | Editar |
| --- | --- | --- | --- |
| Título | Criar cargo | Criar cargo | Editar cargo |
| Texto | Dê um nome e marque o que a pessoa vai poder fazer. | Começamos com as permissões de "Auditor". Mude o que precisar. | 2 pessoas têm este cargo. O que mudar aqui vale para elas na hora. |
| Endereço | `/novo` | `/novo?de=<id>` | `/[id]` |
| Nome | vazio | "Auditor (cópia)" | atual |
| Botão | Criar cargo | Criar cargo | Salvar cargo |

Em "Editar" com uma pessoa: "1 pessoa tem este cargo. O que mudar aqui vale para ela na hora." Com ninguém: "Ninguém tem este cargo ainda."

Campos: **Nome do cargo** (2 a 60 letras) e **Descrição (opcional)** (até 200, ajuda: "Aparece na lista de cargos.").

Depois, `h2` **O que este cargo pode fazer** e um bloco por área:

```
┌──────────────────────────────────┐
│ Equipamentos               3 de 4│
├──────────────────────────────────┤
│ [✓] Ver equipamentos             │
│ [✓] Cadastrar e editar           │
│ [ ] Excluir equipamentos         │
│     Apaga também o histórico…    │
│ [✓] Imprimir etiquetas           │
│ Marcar tudo                      │
└──────────────────────────────────┘
```

- **Celular:** blocos fechados, com nome, "3 de 4" e seta; toque no cabeçalho (56 px) abre. O primeiro já vem aberto. Podem ficar vários abertos.
- **A partir de `md`:** todos abertos, em colunas, sem seta. Fazer só com CSS (`max-md:hidden` no conteúdo fechado), para o servidor e o navegador desenharem igual. O cabeçalho é botão no celular e título no computador.
- **Linha:** 48 px, caixa de 24 px, a linha inteira marca.
- **Caixa marcada é neutra** (`bg-texto text-fundo`), não vermelha: trinta quadrados vermelhos pareceriam trinta erros. Vazia: borda de 2 px em `texto-suave`, porque `linha-forte` tem contraste de só 1,5.
- **Marcar tudo / Desmarcar tudo:** botão `discreto` no fim do bloco. Aparece com três permissões ou mais e só mexe no que a pessoa pode dar.
- **Ver vem junto.** Ao marcar qualquer item de uma área que tem "Ver…", ela é marcada também. Enquanto houver outro marcado, "Ver…" fica presa, com "Necessária para as outras desta área."
- **Pé preso:** Salvar cargo, Cancelar e, a partir de `md`, "17 permissões marcadas".
- **Excluir cargo** (`perigo`, `medio`) fica no fim da edição, antes do pé, depois de uma linha. Não aparece ao criar.

**Travas na tela** (o servidor confere todas de novo):

| Situação | O que aparece |
| --- | --- |
| Permissão que quem edita não tem | Caixa desabilitada, no estado em que estava, com "Você não tem esta permissão, por isso não pode mudar aqui." |
| Abrir o Master pelo endereço | Página com todas as caixas marcadas e presas, sem pé, e o texto "O Master tem sempre todas as permissões e não pode ser alterado." |
| Tirar do próprio cargo "Criar e editar cargos" | Diálogo: "Você vai perder este acesso" · "Depois de salvar, você não consegue mais abrir esta tela. Outra pessoa vai precisar devolver a permissão." · **Salvar mesmo assim** · Cancelar |
| Cancelar com mudanças | Diálogo: "Sair sem salvar?" · "O que você mudou neste cargo vai se perder." · **Continuar editando** · Sair sem salvar |

### 4.3 Nomes das permissões

Fora do contexto, "Ver" repetido oito vezes não diz nada. Trocar os rótulos em `permissoes.ts` (os códigos não mudam):

| Código | Rótulo |
| --- | --- |
| `equipamentos.ver` | Ver equipamentos |
| `equipamentos.editar` | Cadastrar e editar equipamentos |
| `equipamentos.excluir` | Excluir equipamentos |
| `equipamentos.etiquetas` | Imprimir etiquetas com QR Code |
| `rondas.ver` | Ver rondas |
| `rondas.inspecionar` | Inspecionar equipamentos |
| `rondas.distribuir` | Distribuir os pavimentos |
| `rondas.aceitar_justificativa` | Aceitar justificativa de equipamento inacessível |
| `rondas.editar_checklists` | Editar os checklists |
| `nao_conformidades.ver` | Ver não-conformidades |
| `nao_conformidades.abrir` | Abrir não-conformidade |
| `nao_conformidades.tratar` | Tratar e concluir não-conformidade |
| `nao_conformidades.reabrir` | Reabrir não-conformidade |
| `brigada.ver` | Ver as pessoas da brigada |
| `brigada.cadastrar` | Cadastrar brigadista e gerar senha provisória |
| `brigada.organograma` | Montar o organograma |
| `brigada.treinamentos` | Cuidar dos treinamentos |
| `brigada.atas` | Cuidar das atas |
| `brigada.mural` | Publicar no mural |
| `regularizacao.ver` | Ver processos |
| `regularizacao.gerir` | Cuidar de processos e documentos |
| `relatorios.gerar` | Gerar relatório |
| `relatorios.exportar` | Exportar em PDF e CSV |
| `fornecedores.pedir_orcamento` | Pedir orçamento |
| `empresa.estrutura` | Cuidar de unidades, edificações e locais |
| `empresa.convidar` | Convidar pessoas por e-mail |
| `empresa.atribuir` | Dar e tirar cargos |
| `empresa.remover` | Suspender e reativar pessoas |
| `empresa.cargos` | Criar e editar cargos |
| `empresa.auditoria` | Ver a auditoria |
| `empresa.dados` | Editar os dados da empresa |

Quatro têm aviso, sempre visível embaixo do rótulo, com ícone de atenção e `text-atencao` (trava 6 da nota Autorização):

| Código | Aviso |
| --- | --- |
| `equipamentos.excluir` | Quem tem esta permissão pode apagar equipamentos da empresa. |
| `empresa.atribuir` | Quem tem esta permissão decide o acesso das outras pessoas, dentro do que ela mesma pode fazer. |
| `empresa.remover` | Quem tem esta permissão pode tirar o acesso de outras pessoas a esta empresa. |
| `empresa.dados` | Quem tem esta permissão pode mudar o nome e os dados da empresa. |

### 4.4 Excluir

Ninguém tem o cargo: "Excluir o cargo Auditor?" · "Esta ação não pode ser desfeita." · **Excluir cargo** (`perigo`) · Cancelar.

Alguém tem: "O cargo Auditor está em uso" · "2 pessoas têm este cargo. Dê outro cargo a elas antes de excluir." · **Ver as pessoas** (primário, `/pessoas?cargo=<id>`) · Fechar. Sem `brigada.ver`, fica só Fechar.

### 4.5 Estados e textos

| Estado | O que aparece |
| --- | --- |
| Carregando a lista | Cabeçalho real e três cartões em esqueleto |
| Salvando | Botão com ícone girando e o mesmo texto; as caixas travam |
| Sucesso | Volta à lista com o recado "Cargo criado.", "Cargo salvo." ou "Cargo excluído." |
| Nome vazio | "Informe o nome do cargo." |
| Nome repetido | "Já existe um cargo com este nome." |
| Nada marcado | Aviso no alto: "Marque pelo menos uma permissão." |
| Outra pessoa salvou antes | "Este cargo mudou enquanto você editava. Recarregue a página para ver como ficou." Nada é gravado |
| Cargo excluído por outra pessoa | "Este cargo não existe mais." · **Voltar aos cargos** |
| Sem rede ou falha | Os textos de `sem-rede.ts`; o que foi marcado permanece |

Com erro, o foco vai ao primeiro campo com problema.

## 5. Pessoas

**Objetivo:** saber quem usa o sistema, dar acesso e cargo. **Endereço:** `/pessoas`. No menu: "Pessoas", ícone `Users`, entre Painel e Cargos.

O Mapa de telas separa "Brigada" e "Configurações: pessoas e convites". Aqui é uma tela só, porque todo brigadista é membro com login. "Brigada" fica livre para organograma, treinamentos e atas, na fase 2.

| Permissão | O que libera |
| --- | --- |
| `brigada.ver` | Abrir a lista: nome, cargo e situação |
| `brigada.cadastrar` | Criar acesso com CPF e gerar senha provisória |
| `empresa.convidar` | Convidar, reenviar e cancelar convite |
| `empresa.atribuir` | Mudar cargo |
| `empresa.remover` | Suspender e reativar. Sozinha, abre a lista sem contatos e sem convites |

CPF mascarado e e-mail só aparecem para quem tem `brigada.cadastrar`, `empresa.convidar` ou `empresa.atribuir`. O cargo Brigadista tem `brigada.ver`, e um colega não precisa do contato do outro.

### 5.1 Lista

Cabeçalho: "Pessoas" · "Quem usa o sistema na sua empresa e o cargo de cada um." · **Adicionar pessoa** · Adicionar várias.

- **Busca** "Buscar por nome", a partir de 10 pessoas. Ignora acento e filtra no navegador, sem pôr o nome no endereço. Não busca por CPF.
- **Filtro por cargo:** `Selecao` "Cargo", com "Todos os cargos" e "Sem cargo". Usa `?cargo=<id>`, porque a tela de Cargos aponta para cá.
- Ordem: quem precisa de algo primeiro (sem cargo, convite vencido), depois por nome.

**Computador** (contêiner de 56 rem ou mais), tabela com linha de 68 px no mínimo:

| Pessoa (3fr) | Cargo (2fr) | Situação (2fr) | Ações (15,5 rem) |
| --- | --- | --- | --- |
| **Carlos Eduardo Nogueira** / CPF \*\*\*.456.789-\*\* | Brigadista | Falta o primeiro acesso | [Mudar cargo] ⋯ |
| **João Pires** / joao@exemplo.test | Brigadista | Convite vencido | [Reenviar convite] ⋯ |
| **Rita Lemos** / CPF \*\*\*.111.222-\*\* | Sem cargo | Ativo | [Dar cargo] ⋯ |

**Celular:** um painel, cada pessoa em bloco: nome, contato, cargo, etiqueta e a linha de botões. Nome nunca é cortado, porque não há página de detalhe.

Usar `<table>` de verdade a partir de 56 rem, ou `role` equivalente, para o leitor de tela anunciar as colunas. Com mais de um cargo: "Chefe de brigada, Auditor". Com alcance: "Brigadista (Matriz)".

| Situação | Aparência | Botão da linha |
| --- | --- | --- |
| Ativo | Texto suave; no celular não aparece | Mudar cargo |
| Falta o primeiro acesso | Etiqueta de atenção, relógio | Mudar cargo |
| Convite enviado | Etiqueta neutra (`bg-fundo-recuo`), envelope | Mudar cargo |
| Convite vencido | Etiqueta de atenção, relógio | Reenviar convite |
| Suspenso | Etiqueta neutra, alerta | Mudar cargo |
| Sem cargo | Etiqueta de atenção na coluna Cargo, alerta | Dar cargo |

Vencido vale mais que sem cargo na escolha do botão; o outro vai para o "⋯". O "⋯" traz o que a situação permite: "Mudar cargo", "Gerar nova senha provisória" (só acesso por CPF), "Reativar acesso", "Suspender acesso", "Reenviar convite", "Cancelar convite". Sem nenhum item, ele não aparece.

### 5.2 Adicionar pessoa

Página `/pessoas/adicionar`, em uma etapa. Título "Adicionar pessoa" · "Escolha como ela vai entrar no sistema."

**Como a pessoa vai entrar?** Dois cartões de escolha, empilhados no celular e lado a lado a partir de `md`:

| Cartão | Texto |
| --- | --- |
| **Com e-mail** | Enviamos um convite e a pessoa cria a própria senha. |
| **Com CPF** | Para quem não tem e-mail. Você entrega uma senha provisória, e ela troca no primeiro acesso. |

- Nenhum vem marcado; os campos surgem depois da escolha. Marcado: borda de 2 px `texto` e bolinha cheia.
- Quem só tem uma das permissões não vê a pergunta: o formulário já abre no caminho dela.
- Trocar de caminho mantém nome e cargo.

| Campo | Regra e ajuda | Erros |
| --- | --- | --- |
| Nome completo | 2 a 120 letras | "Informe o nome da pessoa." |
| E-mail | "O convite vai para este endereço. Se a pessoa já entra com CPF, não envie convite." | "Informe um e-mail válido." |
| CPF | Máscara ao digitar, `inputMode="numeric"`, `autoComplete="off"`. "A pessoa vai entrar com este número." | "Confira o CPF: algum número está errado." |
| Cargo | `Selecao`, sem valor inicial. Cargo que a pessoa não pode dar fica desabilitado, com "(tem permissões que você não tem)" | "Escolha um cargo." |
| Onde vale | Só com mais de uma unidade. "Empresa inteira" ou "Só em algumas unidades", com as caixas das unidades | "Escolha pelo menos uma unidade." |

Botões: **Enviar convite** ou **Criar acesso**, e Cancelar.

**Pronto, por e-mail:** volta à lista com "Convite enviado para João Pires." A resposta é a mesma se o e-mail já tiver conta no sistema.

**Pronto, por CPF:** a página é trocada, sem mudar de endereço, por:

```
✓  O acesso de Carlos está pronto
   Entregue esta senha à própria pessoa, em particular.

   ┌────────────────────────────────┐
   │ Senha provisória               │
   │ xxxx-xxxx-xxxx                 │  font-mono text-secao, selecionável
   │ [ Copiar senha ]               │
   └────────────────────────────────┘

   1. Abrir <endereço do sistema>
   2. Entrar com o CPF e esta senha
   3. Criar a própria senha

   ⚠ Ela só aparece agora. Se perder, gere outra na lista de pessoas.

   [ Já anotei a senha ]   [ Adicionar outra pessoa ]
```

- A senha é **gerada pelo sistema**, não digitada pelo chefe: ninguém cria "brigada123". Sem letras que se confundem (0 e O, 1 e l), em grupos de quatro, para ditar.
- Ela nunca vai para endereço, log, auditoria ou armazenamento do navegador. Recarregar a página a perde, e isso é o esperado.
- "Copiar senha" vira "Copiada" por 2 s. Se a cópia falhar: "Não deu para copiar. Selecione a senha e copie."

| Erro do envio | Texto |
| --- | --- |
| CPF ou e-mail já está nesta empresa | "Esta pessoa já está na lista da empresa." |
| CPF que não pode receber senha provisória (ver 8.2) | "Não dá para criar uma senha para este CPF. Convide a pessoa por e-mail." |
| Limite de envio atingido | "Muitos convites agora. Tente de novo mais tarde." Nada é criado |
| Sem rede ou falha | Os textos de `sem-rede.ts`; os campos permanecem |

### 5.3 Adicionar várias

Página `/pessoas/adicionar-varias`, em três etapas na mesma página. Título "Adicionar várias pessoas".

**1. Colar.** Texto: "Cole a lista de uma planilha ou escreva uma pessoa por linha: nome e, depois, CPF ou e-mail."
- `AreaDeTexto` "Lista de pessoas", 8 linhas, letra de 16 px. Exemplo na ajuda: "Carlos Nogueira; carlos@exemplo.com".
- Aceita tabulação (o que o Excel e o Google Planilhas copiam), ponto e vírgula ou vírgula. Ignora linha vazia e a linha de título. Até 100 pessoas por vez.
- **Cargo de todas** e, se for o caso, **Onde vale**. O cargo se ajusta por pessoa depois, na lista.
- Botão **Conferir lista**.

**2. Conferir.** "38 prontas, 2 com problema". Problemas primeiro, já em campos editáveis, com o erro embaixo; depois as prontas, em tabela: nome, CPF mascarado ou e-mail, "Vai receber convite" ou "Vai ter senha provisória".

| Problema da linha | Texto |
| --- | --- |
| Falta CPF e e-mail | "Falta o CPF ou o e-mail." |
| CPF inválido | "Confira o CPF: algum número está errado." |
| Repetida na lista | "Esta pessoa aparece duas vezes na lista." |
| Já está na empresa | "Esta pessoa já está na lista da empresa." |
| Sem permissão para o caminho | "Você não pode convidar por e-mail." ou "Você não pode criar acesso com CPF." |

- Com CPF **e** e-mail na linha, vale o e-mail, e o CPF é descartado: "Vai receber convite. O CPF não será guardado."
- Cada linha com problema tem o botão "Tirar da lista". Botões: **Adicionar 38 pessoas** e Voltar.

**3. Resultado.** "38 pessoas adicionadas" · "20 convites enviados e 18 acessos com senha provisória."
- As senhas aparecem uma vez só, em tabela com nome e senha, e o botão primário **Imprimir senhas**. A folha sai com uma tira por pessoa, para recortar: nome, endereço do sistema, "Entre com o seu CPF" e a senha. **O CPF não é impresso.** Impressão sempre em cores claras.
- Aviso: "As senhas só aparecem agora. Imprima antes de sair." Botão secundário: "Já guardei as senhas". Sair antes disso abre o aviso do navegador.
- Se parte falhar: "35 pessoas adicionadas, 3 não entraram", com as três de volta à etapa 2. Enviar de novo nunca repete quem já entrou.
- Convite que ficou na fila por limite de envio: "12 convites ainda vão sair. Acompanhe na lista de pessoas."

### 5.4 Mudar cargo

Diálogo "Cargos de Carlos Nogueira" · "Marque um ou mais. A mudança vale na hora."
- Uma linha por cargo: caixa, nome e descrição. Marcado e com mais de uma unidade, abre embaixo "Onde vale".
- Cargo que quem edita não pode dar fica preso no estado atual: "Tem permissões que você não tem."
- Atribuição por edificação, que esta tela ainda não edita, aparece como texto ("Brigadista em Galpão 2") e é preservada ao salvar.
- Botões: **Salvar cargos** e Cancelar. Recado: "Cargos de Carlos salvos."

| Situação | Texto |
| --- | --- |
| Único Master ativo com conta de e-mail | "A empresa precisa de pelo menos um Master que entre com e-mail." A caixa fica presa, mesmo que haja outro Master com conta de CPF. O servidor também recusa |
| Dar o Master | Aviso ao marcar: "O Master pode tudo na empresa, inclusive tirar o seu acesso." |
| Tirar todos | Aviso: "Toda pessoa precisa de pelo menos um cargo. Escolha um." **Salvar cargos** fica desabilitado, e o servidor também recusa |
| Tirar o próprio "Dar e tirar cargos" | A mesma confirmação da seção 4.2 |

### 5.5 Outras ações

| Ação | Diálogo |
| --- | --- |
| Gerar nova senha provisória | "Gerar nova senha para Carlos?" · "A senha atual para de funcionar e a pessoa sai de todos os aparelhos." · **Gerar senha** · Cancelar. Depois, a senha aparece no próprio diálogo, igual à 5.2 |
| Reenviar convite | Sem diálogo. O link anterior deixa de valer. Recado: "Convite reenviado para João Pires." |
| Cancelar convite | "Cancelar o convite de João?" · "O link enviado deixa de funcionar e a pessoa sai da lista." · **Cancelar convite** (`perigo`) · Voltar |
| Suspender acesso | "Suspender o acesso de Carlos?" · "A pessoa sai de todos os aparelhos e não entra mais nesta empresa até ser reativada. O histórico dela continua. Os convites que ela enviou e ainda não foram aceitos deixam de valer." · **Suspender acesso** (`perigo`) · Cancelar. Recado: "Acesso suspenso." |
| Reativar acesso | "Reativar o acesso de Carlos?" · "A pessoa volta a entrar nesta empresa com a mesma senha e os mesmos cargos." · **Reativar acesso** (primário) · Cancelar. Recado: "Acesso reativado." |

**Suspender e reativar:**
- Ficam no "⋯", e só um dos dois aparece por vez. "Suspender acesso" vai em `text-critico`.
- Pedem `empresa.remover` e ter tudo o que a outra pessoa pode fazer. Só Master suspende Master. Ninguém suspende a si mesmo. Em quem não dá para mexer, o item não aparece.
- O único Master ativo com conta de e-mail não pode ser suspenso, nem por um Master com conta de CPF. A recusa aparece dentro do diálogo, que continua aberto: "A empresa precisa de pelo menos um Master que entre com e-mail."
- A pessoa suspensa continua na lista, com a etiqueta "Suspenso" e os cargos guardados. "Gerar nova senha provisória" some até reativar.
- Suspender também cancela os convites pendentes que a pessoa enviou. O diálogo avisa disso.
- A suspensão vale só nesta empresa (ADR-010). Reativar é recusado se a pessoa já está ativa em outra; a recusa aparece dentro do diálogo, em texto neutro, sem citar a outra empresa: "Não dá para reativar o acesso desta pessoa agora. Fale com ela."

### 5.6 Estados da lista

| Estado | O que aparece |
| --- | --- |
| Só você na empresa | A sua linha e, embaixo, estado vazio: "Sua brigada começa aqui" · "Convide por e-mail ou crie o acesso com CPF." · **Adicionar pessoa** · Adicionar várias |
| O mesmo, sem permissão para adicionar | "Ainda não há outras pessoas" · "Quem administra a empresa pode adicionar." Sem botão |
| Busca sem resultado | "Nenhuma pessoa encontrada" · "Confira o nome ou limpe a busca." · Limpar busca |
| Filtro sem resultado | "Ninguém tem este cargo" · Ver todas as pessoas |
| Carregando | Cabeçalho real e cinco linhas em esqueleto, na altura final |
| Falha ao abrir | `ErroInesperado`, que já existe |
| Falha em uma ação | Aviso de erro dentro do diálogo, que continua aberto |

## 6. Painel

Cabeçalho: "Olá, Admin" com a empresa **embaixo**. Depois, `h2` "Para colocar a brigada no ar" e "1 de 5 prontos".

Cartões em grade (`minmax(min(100%,17rem),1fr)`): um por linha no celular, três em 1280 px. Continua sendo `<ol>`. Cada um tem número em círculo de 32 px, título (`text-subtitulo`), texto e rodapé.

| Passo | Texto | Botão | Permissão | Pronto quando |
| --- | --- | --- | --- | --- |
| Criar a empresa | Conta, primeira unidade e cargos prontos. | | | Sempre |
| Montar a estrutura | Unidades, edificações, pavimentos e locais onde ficam os equipamentos. | Montar estrutura | `empresa.estrutura` | Existe uma edificação com local |
| Cadastrar os equipamentos | Extintores, hidrantes, alarmes e os demais, cada um com a sua etiqueta. | Cadastrar equipamento | `equipamentos.editar` | Existe um equipamento |
| Trazer a brigada | Convide por e-mail ou crie o acesso com CPF e senha provisória. | Adicionar pessoas | `brigada.cadastrar` ou `empresa.convidar` | Há mais alguém além de quem criou a empresa |
| Fazer a primeira ronda | Distribuir os pavimentos e inspecionar pelo celular. | Abrir rondas | `rondas.distribuir` | Existe uma inspeção salva |

| Rodapé do cartão | Quando |
| --- | --- |
| Botão `primario`, `grande` | O **primeiro** passo não feito que tem tela e permissão. Só um |
| Botão `secundario`, `grande` | Os outros não feitos, com tela e permissão |
| "Em breve", texto suave | A tela ainda não existe. Nunca um botão desabilitado |
| "Quem administra a empresa cuida desta parte." | A tela existe, mas falta permissão |
| "Pronto", em `text-ok` com ✓ | Feito. O título não é mais riscado |

Hoje: "Adicionar pessoas" é o botão vermelho e leva a `/pessoas/adicionar`; estrutura, equipamentos e ronda mostram "Em breve". A lista de telas prontas fica em um lugar só no código. A frase "Os próximos passos abrem aqui…" sai.

- Passo 4 pronto troca o rodapé para "Pronto" e um botão `secundario` "Ver pessoas".
- Com os cinco prontos, a seção some e o painel passa a mostrar os indicadores.
- Quem não tem nenhuma das permissões da tabela, como o Brigadista, não vê os passos: "Seu acesso está pronto" · "As rondas da sua unidade vão aparecer aqui." É a exceção à regra do botão, porque ainda não há o que fazer.

## 7. Componentes e movimento

| Em `src/ui` | O que é |
| --- | --- |
| Já existem | `Botao`, `BotaoEnviar`, `BotaoIcone`, `Campo`, `Menu`, `ItemDoMenu`, `AvisoDeErro`, `EntradaSuave`, `TelaDeEstado`, `ErroInesperado` |
| Mudam | `classes-botao.ts` (letra, peso, `perigo`); `Campo`, `Aviso`, `Menu`, `LinkIsolado` (letra de 16) |
| `cabecalho-da-pagina.tsx` | Seção 2 |
| `estado-vazio.tsx` | Seção 2. Difere de `TelaDeEstado`, que substitui a página inteira e usa `h1` |
| `dialogo.tsx` | Radix Dialog; AlertDialog nas confirmações. Computador: centro, 28 rem. Celular: folha presa embaixo, cantos de 12 px só em cima, no máximo `85dvh` com rolagem interna. Botões na largura toda, primário em cima. Foco volta ao botão que abriu |
| `caixa.tsx` | Radix Checkbox com rótulo, ajuda e motivo da trava, ligados por `aria-describedby` |
| `escolha.tsx` | Radix RadioGroup em cartões |
| `selecao.tsx` | `<select>` nativo com a aparência do `Campo`. Nativo porque no celular abre a lista do aparelho |
| `area-de-texto.tsx` | `<textarea>` com a aparência do `Campo` |
| `etiqueta.tsx` | Situação: `neutra`, `atencao`, `critica`, `ok`. Sempre ícone e texto |
| `recado.tsx` | Confirmação curta, no pé da tela, centralizada no celular e à esquerda do conteúdo no computador. Some em 6 s, para com o cursor em cima, tem "Fechar". Região `role="status"` no layout, para sobreviver à troca de página. Só confirma: erro e senha nunca vão nele |

| Momento | Efeito (com "reduzir movimento", troca na hora) |
| --- | --- |
| Marcar uma caixa | O ✓ se desenha em 120 ms; o contador "3 de 4" troca sem animar |
| "Ver…" marcada junto | O fundo da linha acende em `fundo-recuo` e apaga em 250 ms, para a pessoa notar |
| Abrir bloco no celular | Altura e opacidade em 220 ms; a seta gira |
| Diálogo | Computador: opacidade e 8 px. Celular: sobe da borda. 220 ms na entrada, 160 na saída |
| Escolher e-mail ou CPF | Os campos entram com 8 px, em 180 ms |
| Copiar senha | Ícone vira ✓ e o texto vira "Copiada" |
| Pessoa ou cargo novo na lista | O item acende em `ok-suave` e apaga em 1 s |
| Item removido | Sai com opacidade; os outros sobem em 220 ms |
| Cadastro concluído (um ou vários) | O ✓ se desenha uma vez, em 250 ms. É o único momento expressivo |

## 8. Decisões

| # | Pergunta | Resposta | Vale para |
| --- | --- | --- | --- |
| 1 | O Chefe de brigada de fábrica cadastra brigadista, mas não tem `empresa.atribuir`. A pessoa nasce sem cargo? | **Decidido em 23/12/2026 (ADR-009):** não. Quem cadastra ou convida dá o cargo **ao criar**, só entre os que ele pode conceder (`podeConceder`). Mudar depois pede `empresa.atribuir`. Um chefe pode criar outro chefe; só Master dá o Master | Campo Cargo em 5.2 e 5.3 |
| 2 | CPF que já tem conta, por outra empresa | **Decidido em 23/12/2026 (ADR-010):** a conta de CPF é uma só no sistema inteiro. O chefe **nunca** gera senha para conta de outra empresa, nem em "Gerar nova senha" para quem está em mais de uma. CPF travado é liberado só pelo super admin, com auditoria: por comando no servidor até existir a área dele. A recusa ainda deixa supor que o CPF existe; os limites diários seguram o volume | Caminho por CPF |
| 3 | Conta só com CPF precisa da coluna de tipo de conta, já listada como pendência em 23/12/2026 | Mangote faz antes | Caminho por CPF |
| 4 | Validade do convite e da senha provisória | **Decidido em 23/12/2026:** 7 dias para os dois. Vencida, a pessoa pede outra ao chefe | Textos do e-mail |
| 5 | Suspender uma pessoa | **Decidido em 23/12/2026 (ADR-010):** entrou, com a permissão `empresa.remover`, "Suspender e reativar pessoas" (5.5). Vale só na empresa que suspendeu: a pessoa ainda entra no sistema. Com conta de e-mail, pode criar empresa e aceitar convite de outra. Com conta de CPF, não cria empresa: `/comecar` mostra a explicação e o botão Sair, no lugar do formulário e do aviso de 11.3. Remover de vez continua fora | Lista e ações em 5.1 e 5.5 |
| 6 | Quem tem `brigada.ver` só em uma unidade vê quem? | **Falta decidir.** Sugestão: quem tem cargo nela ou na empresa inteira | Consulta da lista |
| 7 | Quem pode ser o único Master da empresa? | **Decidido em 23/12/2026 (ADR-010, segundo acréscimo):** toda empresa tem sempre pelo menos um Master ativo com conta de e-mail. Conta de CPF pode ser Master, mas nunca o único | Mudar cargo (5.4) e suspender (5.5) |

O caminho por e-mail também depende da tela **Aceitar convite**, da área de acesso, especificada na seção 11.

**Para o servidor:** guardar a situação do convite (hoje `membro` só tem `ativo`); devolver a senha provisória só na resposta da ação; auditar quem gerou, para quem e quando, sem a senha nem o CPF; conferir `podeConceder` por permissão ao salvar cargo e ao atribuir.

## 9. Ordem de construção

1. Letra, botões e largura total (seções 1 a 3). Já muda todas as telas.
2. Painel com cartões, ainda com "Trazer a brigada" em "Em breve".
3. Cargos: lista, depois criar, editar e excluir.
4. Pessoas: lista e mudar cargo; convite; CPF; várias. O botão do painel liga quando `/pessoas/adicionar` existir.

"Adicionar pessoa" e "Adicionar várias" só aparecem quando a página de cada um funcionar.

## 10. O que foi conferido

**Telas atuais:** Painel e Cargos abertas no servidor local, tema claro, em 390 e 1280 px.

**Bancada:** HTML com as classes deste documento, compilado com o `globals.css` do projeto mais os tokens novos. Lista de Cargos, edição de cargo, lista de Pessoas e Painel, no Chrome, em 256, 320, 390, 768, 1024, 1280, 1440, 1920 e 2560 px:
- sem rolagem lateral e sem botão vazando em nenhuma;
- menor letra 16 px, ou 14 nas etiquetas; menor botão 44 px;
- os dois temas vistos por imagem, em parte das larguras.

**Contraste calculado** (mínimo de 4,5 para texto): texto suave 5,4 ou mais; botão vermelho 5,9; etiqueta de atenção 5,8 no claro e 8,0 no escuro; crítico 7,8 ou mais. O fundo do botão vermelho sobre o painel escuro dá 2,8, abaixo dos 3 pedidos para contorno; passa porque o texto do botão, sozinho, já o identifica.

**Não conferido:** diálogos, adicionar uma e várias pessoas, impressão, zoom de 200%, letra de 32 px, leitor de tela e aparelho de verdade. As quatro provas de `layout.md`, seção 6, continuam valendo na entrega.

## 11. Aceitar convite

Tarefa T-014, 23/12/2026. **Endereço:** `/convite#<token>`, na área de acesso. **Quem usa:** quem recebeu o e-mail "Convite para o Controle de Brigada". **Objetivo:** entrar na equipe com um botão, sem cair em outra tela no caminho.

Mesma moldura das telas de acesso: coluna de 25 rem, `Cabecalho`, campos de 48 px e um botão `primario grande` na largura toda. Vale igual no celular e no computador.

**Regras:**
- **Abrir o link não aceita nada.** Só o botão aceita. Assim um filtro de e-mail que abre links não aceita no lugar da pessoa.
- **O token fica só na memória da tela** (`useTokenDoFragmento`). Não vai para endereço, `sessionStorage`, cookie nem HTML. Por isso a pessoa entra e sai da conta **sem deixar esta tela**.
- O título é sempre "Aceitar convite", também na espera. O nome da empresa aparece como dado, embaixo.

```
┌──────────────────────────────┐
│ Aceitar convite              │  h1, text-titulo
│ Crie a sua senha para entrar │  text-corpo suave
│ na equipe.                   │
│ ┌──────────────────────────┐ │
│ │ Empresa                  │ │  rótulo suave
│ │ Metalúrgica Souza        │ │  text-corpo font-semibold
│ │ E-mail convidado         │ │
│ │ joao@exemplo.test        │ │
│ └──────────────────────────┘ │
│ Seu nome                     │
│ [ João Pires               ] │
│ Senha                        │
│ [                          ] │
│ [   Criar conta e aceitar  ] │
│ Não esperava este convite?   │
│ Feche esta página. Nada      │
│ acontece até você aceitar.   │
└──────────────────────────────┘
```

O quadro é um `<dl>` com `rounded-cartao border border-linha bg-fundo-recuo p-4`. Nome e e-mail quebram com `wrap-anywhere`, nunca cortam. A frase final aparece em `criar-conta`, `entrar` e `aceitar`.

### 11.1 Os quatro modos

| `modo` | Texto do cabeçalho | Campos | Botão primário | Segunda ação |
| --- | --- | --- | --- | --- |
| `criar-conta` | Crie a sua senha para entrar na equipe. | Seu nome (já preenchido, pode corrigir) e Senha | **Criar conta e aceitar** | |
| `entrar` | Este e-mail já tem conta. Entre com a sua senha para aceitar. | Senha | **Entrar e aceitar** | Link "Esqueci minha senha" |
| `aceitar` | Falta só um toque para entrar na equipe. | | **Aceitar convite** | |
| `outra-conta` | Este convite é para outro e-mail. | | **Sair e continuar** | Link "Voltar ao painel" |

- **`criar-conta`:** ajuda da senha: "Pelo menos 10 caracteres. Uma frase curta funciona bem." Sem repetir a senha, como em Criar conta. O e-mail não é campo, porque não pode mudar; vai em um `input` escondido com `autoComplete="username"`, para o gerenciador de senhas guardar certo. O foco começa em Senha se o nome já veio preenchido.
- **`entrar`:** um botão faz as duas coisas. Se a senha está certa mas o aceite falha pela rede, a pessoa já está na conta: a tela passa para `aceitar`, com o erro no alto e o texto "Você já entrou. Falta aceitar o convite."
- **"Esqueci minha senha"** leva a `/esqueci-a-senha`. Embaixo do link, em texto suave: "Depois de criar a senha nova, abra o link do convite outra vez."
- **`outra-conta`:** o quadro ganha a linha "Você está usando", com o e-mail da sessão, ou "uma conta com CPF". O endereço interno da conta de CPF nunca aparece. "Sair e continuar" encerra a sessão, pergunta de novo com `verConvite` e mostra `criar-conta` ou `entrar`.

Saber que o e-mail já tem conta não quebra a regra da entrada: quem tem o token já provou que recebe aquele e-mail. Senha errada continua com a frase de sempre.

**Sucesso:** vai para `/painel`, sem tela de parabéns. O nome da empresa no topo confirma. Se a sessão não abrir depois do aceite, vai para `/entrar?aviso=convite-aceito`: "Convite aceito. Entre com seu e-mail e a sua senha."

### 11.2 Quem já está em outra empresa

Só dá para saber depois de a pessoa entrar. A tela troca, sem repetir o formulário:

- Título: "Você já faz parte de uma empresa"
- Texto: "Por enquanto, cada conta participa de uma empresa só. O convite não foi aceito, e nada mudou na sua conta."
- Segundo parágrafo: "Para participar também desta, peça a quem convidou você que envie o convite para outro e-mail seu."
- Botão: **Ir para o painel**

Com `modo: "aceitar"`, o ideal é o servidor já responder isso ao abrir. Oferecer "Aceitar convite" para depois recusar é uma promessa quebrada.

### 11.3 Entrou, mas ainda não tem empresa

Hoje quem entra pela tela comum cai em `/comecar` e lê "Você será o master". Se criar uma empresa ali, **não consegue mais aceitar o convite**. São duas proteções:

1. **Não sair do convite.** Entrar e sair da conta acontecem em `/convite` (11.1), então o caminho normal nunca passa por `/comecar`.
2. **Aviso em `/comecar`**, para quem chegou por fora: esqueceu a senha, recarregou a página ou abriu o sistema direto. Fica entre o cabeçalho e o formulário, em um quadro neutro (`bg-fundo-recuo`, ícone de envelope de 20 px), para todos:

> **Recebeu um convite?**
> Não crie uma empresa. Abra o link que chegou no seu e-mail para entrar na equipe.

O texto do cabeçalho passa a: "Crie a empresa que você vai administrar. Você será o Master: decide o que cada pessoa pode fazer." O botão "Continuar" passa a **Criar empresa**, para dizer o que faz.

O campo "Nome da empresa" perde o `autoFocus`: no celular, o teclado abriria por cima do aviso. É a única exceção entre as telas de acesso.

### 11.4 Link que não abre

| Caso | Título | Texto | Botão |
| --- | --- | --- | --- |
| Inválido, vencido, cancelado, já usado ou trocado por outro mais novo (`link-invalido`) | Este convite não vale mais | Ele pode ter vencido, sido cancelado ou já ter sido usado. Se recebeu mais de um, abra o mais recente. Senão, peça outro a quem convidou você. | **Ir para a entrada** |
| Sem token no endereço | Link incompleto | Abra de novo o link do convite que chegou no seu e-mail. | **Ir para a entrada** |
| Sem JavaScript | Aceitar convite | O texto que já existe em `SemJavaScript` | |

- O servidor responde igual nos cinco primeiros casos, e a tela também: não diz qual foi. O texto é da tela, escolhido pelo `motivo`; a frase genérica "Peça um novo" não serve, porque aqui a pessoa não consegue pedir sozinha.
- Para quem está logado, o botão é **Ir para o painel**.
- Sem token, mas logado e já com empresa (é o "voltar" depois de aceitar): vai direto para `/painel`. Logado **sem** empresa, não redireciona: iria parar em `/comecar`.
- O convite pode deixar de valer com a tela aberta. O envio devolve `link-invalido`, e a tela troca pela mesma mensagem.

### 11.5 Estados

| Estado | O que aparece |
| --- | --- |
| Abrindo | `Carregando` com "Aceitar convite" e "Abrindo o convite…" |
| Falha ao abrir | "O convite ainda não foi aberto.", o erro de `sem-rede.ts` e **Tentar de novo**. O token continua na memória |
| Enviando | Ícone girando no botão, com o mesmo texto; campos presos |
| Nome vazio | "Informe seu nome." |
| Senha curta | A mensagem que o servidor já usa em Criar conta |
| Senha errada | A frase que `entrar` já usa, no aviso do alto. O campo esvazia e recebe o foco |
| Muitas tentativas | A frase que o servidor já devolve. O convite continua valendo |
| Sem rede ao enviar | O texto de `sem-rede.ts`. O nome fica; a senha, não |
| A situação mudou com a tela aberta (a conta foi criada ou trocada em outra aba) | A tela pergunta de novo com `verConvite` e mostra o modo certo, com "Sua situação mudou. Confira e continue." |

**Movimento:** a troca de modo é só opacidade, em 180 ms. **Foco:** vai para o `h1` do novo modo ou para o aviso de erro, com `AvisoFocado`. Nada mais se move.

**Componentes:** todos já existem em `src/ui` e em `(acesso)`. O quadro de dados fica dentro da própria tela.

### 11.6 O que falta no servidor

| # | O que | Por quê | Sem isso |
| --- | --- | --- | --- |
| 1 | Entrar e aceitar sem redirecionar no meio. Sugestão: uma ação que recebe token e senha e tira o e-mail do convite, com os mesmos limites de `entrar`, em `identidade/acoes.ts` | `entrar` termina em `redirect("/painel")`, e o token se perde | O modo `entrar` não funciona como descrito |
| 2 | Sair sem redirecionar | `sair` vai para `/entrar`, e o token se perde | Provisório: botão "Sair desta conta" e o texto "Depois de sair, abra o link do convite outra vez." |
| 3 | `motivo` próprio em `aceitarConvite` para `outra-empresa`, `entrar` e `outra-conta` | Hoje volta só o texto do erro, e a tela não deve decidir comparando frases | 11.2 vira um aviso de erro comum |
| 4 | `verConvite` avisar `outra-empresa` quando a pessoa já está logada na conta convidada | Não oferecer um botão que vai falhar | A recusa só aparece depois do toque |
| 5 | `redirect("/entrar?aviso=convite-aceito")` quando a sessão não abre | Hoje vai para `/entrar` sem explicar | A pessoa não sabe que deu certo |

### 11.7 Decisões

| # | Pergunta | Decidido pelo coordenador em 23/12/2026; o dono ainda pode rever |
| --- | --- | --- |
| 1 | `/comecar` deve reconhecer sozinho que existe convite para o e-mail confirmado da pessoa? | Agora não: basta o aviso de 11.3. Seria mais seguro contra engano, mas pede uma consulta que cruza empresas, e a Sentinela teria de avaliar |
| 2 | Quem tem conta com CPF e recebe convite por e-mail acaba com duas contas, até na mesma empresa | Aceitar por enquanto e avisar em Adicionar pessoa (5.2). Juntar as contas fica para depois |
| 3 | Quem criou uma empresa por engano não consegue sair dela para aceitar o convite | Depende da remoção de pessoa ou de empresa, fora desta entrega. Suspender não resolve: ninguém suspende a si mesmo (5.5). O aviso de 11.3 reduz os casos |

### 11.8 O que foi conferido

**No código:** `verConvite`, `aceitarConvite`, `entrar`, `sair` e as telas de acesso, por leitura.

**Bancada:** os quatro modos, "outra empresa", "não vale mais" e `/comecar` com o aviso, em 256, 320, 390, 768 e 1280 px, com o `globals.css` atual. Sem rolagem lateral, também com empresa de 120 letras e e-mail longo; menor letra 16 px, botões de 48 px. Os dois temas vistos por imagem em 390 px, cada desenho em um deles.

**Não conferido:** a tela funcionando com o servidor, porque ainda não existe; leitor de tela, gerenciador de senhas e aparelho de verdade.
