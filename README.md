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

## Estrutura

```
index.html   — estrutura da página
styles.css   — visual (responsivo: sidebar no PC, barra inferior no celular)
app.js       — regras de negócio e telas (PDV, delivery, comandas, fiado)
```

## Próximos passos (versão de produção)

1. **Banco de dados real (Supabase)** — hoje os dados vivem no navegador de um aparelho só; em produção, caixa, celular do cliente e painel do bar precisam enxergar os mesmos dados em tempo real, com login por funcionário.
2. **Domínio próprio** — ex.: `bardocera.com.br` para o cardápio e `sistema.bardocera.com.br` para o painel, hospedado fora de plataformas com marca de terceiros.
3. **Multi-loja** — a mesma base atende a **Distribuidora de Bebidas do Mexerica** (disque bebidas + copão + fiado) ligando/desligando módulos por cliente, sem reescrever o sistema.
4. **Pix com QR Code** na tela do caixa e no cardápio (confirmação automática de pagamento).
5. **Impressora térmica** para cupom da venda e via do pedido de delivery.
6. **Estoque** simples com baixa automática por venda e alerta de produto acabando.
7. **Nota fiscal (NFC-e)** quando o cliente precisar, via provedor fiscal.
8. **Logo oficial** do Bar do Ceará no lugar do placeholder textual atual.
