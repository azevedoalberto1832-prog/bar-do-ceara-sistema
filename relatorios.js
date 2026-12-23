"use strict";
/* Módulo preguiçoso (lazy): só é baixado quando a proprietária
   abre "Caixa e relatórios" pela primeira vez. Funcionário nunca
   carrega este código — e mesmo se carregasse, as guardas de
   papel no app.js e o RLS no Supabase barram o acesso. */
(function () {
  const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(";")).join("\r\n");

  function buildCsv(kind) {
    const st = window.__BAR_CEARA__?.getState ? window.__BAR_CEARA__.getState() : state;
    const day = todayKey();
    if (kind === "vendas") {
      const rows = [["data_hora", "origem", "pagamento", "cliente", "itens", "total"]];
      st.sales.filter((s) => s.at.slice(0, 10) === day).forEach((s) =>
        rows.push([s.at, s.origin, PAY_LABEL[s.pay] || s.pay, s.client || "",
          s.items.map((i) => `${i.qty}x ${i.name}`).join(", "), s.total.toFixed(2).replace(".", ",")]));
      return toCsv(rows);
    }
    if (kind === "pedidos") {
      const rows = [["codigo", "data_hora", "status", "cliente", "telefone", "endereco", "pagamento", "itens", "total"]];
      st.orders.filter((o) => o.at.slice(0, 10) === day).forEach((o) =>
        rows.push([o.code, o.at, ORDER_LABEL[o.status] || o.status, o.customer, o.phone, o.address,
          PAY_LABEL[o.pay] || o.pay, o.items.map((i) => `${i.qty}x ${i.name}`).join(", "),
          o.total.toFixed(2).replace(".", ",")]));
      return toCsv(rows);
    }
    // fiado: saldo por cliente + movimentos
    const rows = [["cliente", "telefone", "limite", "saldo_devedor", "ultimo_pagamento"]];
    st.fiado.forEach((c) => rows.push([c.name, c.phone, c.limit.toFixed(2).replace(".", ","),
      Math.max(0, fiadoBalance(c)).toFixed(2).replace(".", ","), fiadoLastPay(c) || ""]));
    rows.push([]);
    rows.push(["cliente", "data_hora", "tipo", "descricao", "valor"]);
    st.fiado.forEach((c) => c.history.forEach((m) =>
      rows.push([c.name, m.at, m.type, m.desc, m.amount.toFixed(2).replace(".", ",")])));
    return toCsv(rows);
  }

  function downloadCsv(kind) {
    if (!can("exportar")) { toast("Exportar relatório é só da proprietária 🔐", true); return; }
    const blob = new Blob(["\uFEFF" + buildCsv(kind)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bar-do-ceara-${kind}-${todayKey()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Relatório exportado 📄");
  }

  function closeCashRegister() {
    if (!can("fechar-caixa")) { toast("Fechar o caixa é só da proprietária 🔐", true); return; }
    const sales = salesToday();
    const total = sales.reduce((s, x) => s + x.total, 0);
    const byPay = {};
    sales.forEach((s) => { byPay[s.pay] = (byPay[s.pay] || 0) + s.total; });
    if (!confirm(`Fechar o caixa de hoje em ${fmt(total)} (${sales.length} venda(s))?`)) return;
    state.fechamentos = state.fechamentos || [];
    state.fechamentos.push({
      id: uid(), at: new Date().toISOString(), day: todayKey(),
      total, salesCount: sales.length, byPay, by: session?.name || "",
    });
    save(); render();
    toast(`Caixa fechado em ${fmt(total)} 🔐`);
  }

  function viewRelatorios() {
    if (!can("relatorios")) return `<div class="card empty"><div class="big">🔐</div>Essa área é só da proprietária.</div>`;
    const sales = salesToday();
    const total = sales.reduce((s, x) => s + x.total, 0);
    const byPay = {};
    sales.forEach((s) => { byPay[s.pay] = (byPay[s.pay] || 0) + s.total; });
    const fiadoTotal = state.fiado.reduce((s, c) => s + Math.max(0, fiadoBalance(c)), 0);
    const closings = [...(state.fechamentos || [])].reverse();
    return `
    <div class="kpis">
      <div class="card kpi highlight"><div class="label">Caixa de hoje</div><div class="value money">${fmt(total)}</div><div class="hint">${sales.length} venda(s)</div></div>
      <div class="card kpi"><div class="label">Fiado na rua</div><div class="value money">${fmt(fiadoTotal)}</div><div class="hint">${state.fiado.filter((c) => fiadoBalance(c) > 0).length} cliente(s) devendo</div></div>
      <div class="card kpi"><div class="label">Pedidos hoje</div><div class="value">${state.orders.filter((o) => o.at.slice(0, 10) === todayKey()).length}</div><div class="hint">${openOrders().length} em andamento</div></div>
      <div class="card kpi"><div class="label">Comandas abertas</div><div class="value">${state.comandas.length}</div><div class="hint">${fmt(state.comandas.reduce((s, c) => s + itemsTotal(c.items), 0))} a receber</div></div>
    </div>
    <div class="two-col">
      <div>
        <h3 class="section-title">Por forma de pagamento</h3>
        <div class="card">${Object.keys(byPay).length ? Object.entries(byPay).map(([pay, v]) => `
          <div class="list-row"><div class="grow"><strong>${PAY_ICON[pay]} ${PAY_LABEL[pay]}</strong></div><b class="money">${fmt(v)}</b></div>`).join("") : `<div class="empty">Sem movimento hoje.</div>`}
        </div>
        <div class="action-row">
          <button class="btn amber" onclick="window.__BAR_RELATORIOS__.closeCashRegister()">🔐 Fechar o caixa de hoje</button>
        </div>
        ${closings.length ? `<h3 class="section-title">Fechamentos</h3><div class="card">${closings.slice(0, 7).map((f) => `
          <div class="list-row"><div class="grow"><strong>${esc(f.day)}</strong><div class="sub">${timeOf(f.at)} • ${f.salesCount} venda(s) • por ${esc(f.by)}</div></div>
          <b class="money">${fmt(f.total)}</b></div>`).join("")}</div>` : ""}
      </div>
      <div>
        <h3 class="section-title">Exportar (CSV, abre no Excel)</h3>
        <div class="card" style="padding:18px;display:flex;flex-direction:column;gap:10px">
          <button class="btn outline block" onclick="window.__BAR_RELATORIOS__.downloadCsv('vendas')">📄 Vendas de hoje</button>
          <button class="btn outline block" onclick="window.__BAR_RELATORIOS__.downloadCsv('pedidos')">🛵 Pedidos de hoje</button>
          <button class="btn outline block" onclick="window.__BAR_RELATORIOS__.downloadCsv('fiado')">📒 Fiado (saldos e movimentos)</button>
          <p class="muted small-text" style="margin:4px 0 0">Só a proprietária exporta. Funcionário não vê esta tela nem os totais do caixa.</p>
        </div>
        <h3 class="section-title">Vendas de hoje</h3>
        <div class="card">${sales.length ? [...sales].reverse().map((s) => `
          <div class="list-row"><div class="grow"><strong>${esc(s.items.map((i) => `${i.qty}× ${i.name}`).join(", "))}</strong>
          <div class="sub">${timeOf(s.at)} • ${PAY_LABEL[s.pay]}${s.client ? " • " + esc(s.client) : ""} • ${esc(s.origin)}</div></div>
          <b class="money">${fmt(s.total)}</b></div>`).join("") : `<div class="empty">Nenhuma venda hoje.</div>`}
        </div>
      </div>
    </div>`;
  }

  window.__BAR_RELATORIOS__ = { viewRelatorios, buildCsv, downloadCsv, closeCashRegister };
})();
