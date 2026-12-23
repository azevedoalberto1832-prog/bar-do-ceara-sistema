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
app.js               — regras de negócio e telas (PDV, delivery, comandas, fiado)
supabase-schema.sql  — tabela de pedidos + políticas (demonstração)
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
