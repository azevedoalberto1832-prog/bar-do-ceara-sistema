# Bar do Ceará — Sistema de Atendimento

Protótipo demonstrável do sistema do **Bar do Ceará** (bar + mercearia + disque bebidas + restaurante/jantinha com delivery, em Uberlândia/MG).

Feito para apresentar ao cliente funcionando no celular: frente de caixa, delivery, comandas e fiado num sistema só — sem caderneta de papel e sem perder pedido no WhatsApp.

## Módulos

### 🧾 Frente de caixa (PDV)
- Grade de produtos por categoria (jantinha, porções, bebidas, copão, mercearia, doces e salgados) com busca rápida
- Carrinho com quantidades, total em tempo real
- Pagamento em **Pix, dinheiro (com cálculo de troco), cartão ou fiado** (escolhendo o cliente da caderneta)
- Comprovante da venda na tela e histórico do caixa do dia

### 🛵 Delivery
- **Cardápio do cliente**: é a visão de quem pede pelo celular (link/QR Code no balcão e no WhatsApp) — cardápio por categoria, carrinho, nome, WhatsApp, endereço, observação e pagamento na entrega
- **Painel de pedidos**: o pedido feito no cardápio cai na hora no painel do bar, com fluxo de status **novo → preparando → saiu pra entrega → entregue**; ao entregar, entra automaticamente no caixa do dia
- **Confirmação manual no WhatsApp**: cada pedido tem botão **"💬 Confirmar no WhatsApp"** (e **"💬 Avisar que saiu"** quando sai pra entrega) — abre o WhatsApp da dona já na conversa do cliente, com a mensagem pronta (nome, itens, total, previsão e número oficial da loja pra dúvidas/fiado). Ela só aperta enviar. Sem API da Meta, sem risco de banimento. O chatbot automático é fase futura, como módulo plugável usando o mesmo texto.
- **Sincronização entre celulares (Supabase)**: com o `config.js` preenchido, o cliente pede no celular dele e o pedido aparece no painel da dona em outro aparelho em poucos segundos; mudança de status no painel volta pro banco. Sem preencher, continua tudo local num aparelho só, como antes.

### 🍽️ Comandas
- Mesas/balcão abertos com tempo de abertura, itens e total parcial
- Abrir nova comanda, lançar item com busca, ajustar quantidades
- Fechar com Pix, dinheiro, cartão ou lançando direto no fiado do cliente

### 📒 Fiado (caderneta digital)
- Lista de clientes com saldo devedor, limite e barra de uso do limite
- Alertas automáticos: **estourou o limite**, **perto do limite**, **há X dias sem pagar**
- Lançar compra, registrar pagamento parcial ou total, histórico completo por cliente
- Botão de cobrança pelo WhatsApp com mensagem pronta (valor já preenchido)

### 🏠 Início
- Vendas do dia, pedidos em andamento, comandas abertas, total de fiado na rua e caixa por forma de pagamento

## Como rodar

É um app web estático, sem build e sem dependências externas:

```bash
# opção 1: abrir direto
open index.html

# opção 2: servir localmente (recomendado para testar no celular na mesma rede)
python3 -m http.server 8000
# depois acesse http://localhost:8000
```

Os dados da demonstração (produtos, clientes de fiado, comandas abertas, pedidos) ficam salvos no navegador (`localStorage`). O botão **"Resetar demonstração"** volta tudo ao estado inicial — ideal antes de apresentar ao cliente.

O app é um **PWA**: no celular, "Adicionar à tela inicial" instala com ícone e abre em tela cheia, igual aplicativo. O service worker é *network-first* (busca a versão nova primeiro), então a demonstração nunca fica presa numa versão velha.

## Demonstração real entre dois celulares (Supabase gratuito)

Objetivo: Alberto pede pelo link no celular dele → pedido cai no painel no telefone da dona → ela toca em **"Confirmar no WhatsApp"** e a mensagem já vai pronta pro cliente.

Passo a passo (uma vez só, ~5 minutos):

1. Crie uma conta e um projeto gratuito em [supabase.com](https://supabase.com) (plano Free serve).
2. No painel do projeto, abra **SQL Editor**, cole todo o conteúdo de [`supabase-schema.sql`](supabase-schema.sql) e clique em **Run**. Isso cria a tabela `pedidos`.
3. Vá em **Project Settings → API** e copie dois valores: **Project URL** e a chave **anon public**.
4. Abra o arquivo [`config.js`](config.js) e cole os dois valores em `SUPABASE_URL` e `SUPABASE_ANON_KEY`. Aproveite e preencha `LOJA_WHATSAPP_OFICIAL` com o número oficial da loja (entra na mensagem de confirmação).
5. Publique de novo (push pro GitHub / deploy na Vercel) e abra o link nos dois celulares.
6. No painel de pedidos deve aparecer o selo **"🟢 Sincronização online ativa"**. Faça um pedido pelo cardápio num celular e veja cair no outro (atualiza a cada ~4 segundos).

> ⚠️ As políticas do `supabase-schema.sql` são **permissivas de propósito, só para demonstração** (sem login, qualquer pessoa com o link lê/cria pedidos). Produção exige login da loja (Supabase Auth) e políticas restritas por loja. A chave `anon` é pública por natureza; quem protege os dados são as políticas do banco.

## Estrutura

```
index.html           — estrutura da página (+ metas de PWA)
styles.css           — visual (responsivo: sidebar no PC, barra inferior no celular)
config.js            — Supabase (URL + anon key), nome/número oficial da loja, previsão
app.js               — regras, telas, login/papéis e guardas de acesso
relatorios.js        — caixa/fechamento/exportação CSV (lazy, só proprietária)
tests.mjs            — testes Node (papéis, autofill, CSV, Auth mockado)
supabase-schema.sql  — lojas, perfis/papéis, pedidos, vendas, fechamentos, fiado + RLS
manifest.json        — PWA (instalar na tela inicial, tela cheia)
icon.svg             — ícone placeholder (trocar pela logo oficial)
sw.js                — service worker network-first (offline sem servir versão velha)
```

## Próximos passos (versão de produção)

1. **Banco de dados real completo (Supabase)** — os pedidos de delivery já sincronizam entre celulares (ver acima); em produção, caixa, comandas, fiado e estoque também vão pro banco, com login por funcionário e políticas restritas por loja.
2. **Domínio próprio** — ex.: `bardocera.com.br` para o cardápio e `sistema.bardocera.com.br` para o painel, hospedado fora de plataformas com marca de terceiros.
3. **Multi-loja** — a mesma base atende a **Distribuidora de Bebidas do Mexerica** (disque bebidas + copão + fiado) ligando/desligando módulos por cliente, sem reescrever o sistema.
4. **Pix com QR Code** na tela do caixa e no cardápio (confirmação automática de pagamento).
5. **Impressora térmica** para cupom da venda e via do pedido de delivery.
6. **Estoque** simples com baixa automática por venda e alerta de produto acabando.
7. **Nota fiscal (NFC-e)** quando o cliente precisar, via provedor fiscal.
8. **Logo oficial** do Bar do Ceará no lugar do placeholder textual atual.

## Acesso, papéis e privacidade

O sistema tem três níveis, porque a dona vai começar no telefone dela e os filhos/funcionários também vão acessar dos telefones deles — mas o caixa é privado:

| Papel | Pode | Não pode |
|---|---|---|
| 👑 **Proprietária** (Maria) | tudo: caixa, fechamento, relatórios/exportação CSV, fiado completo, reset/configurações | — |
| 🧑‍🍳 **Funcionário** (filhos/equipe) | PDV, comandas, pedidos/delivery, lançar fiado | ver total/fechamento do caixa, exportar relatório, apagar histórico, receber/cobrar fiado, ver histórico completo da caderneta |
| 📱 **Cliente** | cardápio e pedido pelo link/QR, **sem conta e sem senha** | qualquer tela da loja |

- **Cardápio público**: abre pelo link/QR (ou `#cardapio` no fim do endereço) sem login. A **área da loja** pede login; nome e papel ficam visíveis no topo, com botão **Sair**. Sessão fica salva no aparelho.
- **Demonstração local (sem Supabase)**: login por PIN só para mostrar a diferença de acesso na visita — proprietária `1234`, funcionário `1111` (configuráveis no `config.js`). ⚠️ **PIN demo não é segurança real**: qualquer pessoa com o aparelho/link entra. Serve para apresentar, não para operar.
- **Produção (Supabase configurado)**: o PIN demo é **desativado automaticamente** e o login passa a ser **email/senha (Supabase Auth)**. O papel vem da tabela `perfis` e quem barra de verdade é o **RLS no banco** (funcionário não lê vendas/fechamentos nem chamando a API direto; cliente anônimo só insere pedido).
- **Cliente sem conta, pedido rápido**: campos com `autocomplete` correto (`name`, `tel`, `street-address`) para o preenchimento automático do Google/navegador funcionar, e nome/telefone/endereço salvos **só no aparelho do cliente** após o primeiro pedido, pré-preenchidos no próximo, com botão "Apagar meus dados salvos".

### Roteiro de demonstração de acesso (2 minutos)

1. Abra o link → cai na **Área da loja**. Toque em "Sou cliente" → cardápio aberto, sem login.
2. Volte e entre como **funcionário** (PIN `1111`): venda no PDV e abra uma comanda; mostre que **não existe** total do caixa nem tela de relatórios.
3. Saia e entre como **proprietária** (PIN `1234`): aparece **Caixa e relatórios** com total do dia, fechamento e exportação CSV.

### Criar usuários de verdade (dona e filhos) no Supabase

1. Crie o projeto e rode o [`supabase-schema.sql`](supabase-schema.sql) (Parte 1 = produção; a Parte 2, comentada, é só para o teste rápido entre dois celulares antes de ter usuários — remova depois).
2. Em **Authentication → Users → Add user**, crie um usuário por pessoa (email + senha): Maria e cada filho/funcionário. Cada um com o próprio login — nada de senha compartilhada.
3. No **SQL Editor**, rode o bloco de bootstrap do fim do schema: cria a loja (copie o `id` retornado para `LOJA_ID` no `config.js`) e vincula cada usuário em `perfis` com o papel (`proprietaria` ou `funcionario`).
4. Preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `LOJA_ID` no `config.js` e publique de novo. A partir daí o login é email/senha e o PIN demo some.

## Lazy loading (o que carrega sob demanda)

- **Relatórios/exportação** (`relatorios.js`): código separado, baixado só quando a proprietária abre "Caixa e relatórios" pela primeira vez. Funcionário e cliente nunca baixam esse módulo.
- **Telas**: cada módulo só é renderizado quando aberto (nada de montar PDV + fiado + comandas de uma vez); grade de produtos é emoji/texto, sem imagens pesadas — quando entrarem fotos de produto, usar `loading="lazy"`.
- **Service worker** network-first mantém o núcleo em cache para offline, sem servir versão velha na demonstração.
- Fica para a migração futura (quando houver build, ex.: Vite/React): code-splitting automático por rota, imagens otimizadas e cache de API. Não vale reescrever agora; a divisão atual já evita baixar o que cada papel não usa.

## Testes

```bash
node tests.mjs   # 25 asserções: papéis, guardas, cardápio público,
                 # autofill do cliente, CSV, login Supabase mockado
```
