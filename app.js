"use strict";
/* Bar do Ceará — protótipo demonstrável
   PDV + delivery + comandas + fiado.
   Sem config do Supabase: dados locais (localStorage), como antes.
   Com config preenchida (config.js): pedidos de delivery sincronizam
   online entre o celular do cliente e o painel da loja. */

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const fmt = (v) => BRL.format(v || 0);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const todayKey = () => new Date().toISOString().slice(0, 10);
const timeOf = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dateOf = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const daysAgo = (iso) => Math.floor((Date.now() - new Date(iso)) / 86400000);
const PAY_LABEL = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", fiado: "Fiado" };
const PAY_ICON = { pix: "◆", dinheiro: "💵", cartao: "💳", fiado: "📒" };
const ORDER_STATUS = ["novo", "preparando", "saiu", "entregue"];
const ORDER_LABEL = { novo: "Novo", preparando: "Preparando", saiu: "Saiu pra entrega", entregue: "Entregue", cancelado: "Cancelado" };
const ORDER_BADGE = { novo: "amber", preparando: "blue", saiu: "amber", entregue: "green", cancelado: "red" };
const DELIVERY_FEE = 5;

/* ---------- Configuração da loja / sincronização online ---------- */
const APP_CONFIG = (typeof window !== "undefined" && window.BAR_CEARA_CONFIG) || {};
const LOJA_NOME = APP_CONFIG.LOJA_NOME || "Bar do Ceará";
const LOJA_WHATSAPP_OFICIAL = APP_CONFIG.LOJA_WHATSAPP_OFICIAL || "";
const PREVISAO_ENTREGA = APP_CONFIG.PREVISAO_ENTREGA || "30–45 min";
const SUPABASE_URL = String(APP_CONFIG.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = String(APP_CONFIG.SUPABASE_ANON_KEY || "");
const syncEnabled = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const SYNC_POLL_MS = 4000;
const LOJA_ID = APP_CONFIG.LOJA_ID || null;

/* ---------- Acesso, papéis e privacidade ----------
   proprietaria: tudo (caixa, fechamento, relatórios/exportação,
     fiado completo, configurações/reset).
   funcionario: operação (PDV, comandas, pedidos, lançar fiado),
     SEM total/fechamento do caixa, sem exportar, sem apagar histórico.
   cliente: só cardápio/pedido, sem conta e sem senha.
   Com Supabase configurado: login real (Supabase Auth email/senha +
   tabela perfis + RLS). Sem Supabase: PIN de DEMONSTRAÇÃO apenas
   para mostrar a diferença de acesso — PIN demo NÃO é segurança. */
const ROLE_LABEL = { proprietaria: "Proprietária", funcionario: "Funcionário" };
const DEMO_USERS = [
  { name: "Maria (dona)", role: "proprietaria", pin: String(APP_CONFIG.DEMO_PIN_PROPRIETARIA || "1234") },
  { name: "Filho/funcionário", role: "funcionario", pin: String(APP_CONFIG.DEMO_PIN_FUNCIONARIO || "1111") },
];
const SESSION_KEY = "bar-do-ceara-session-v1";
const CUSTOMER_KEY = "bar-do-ceara-cliente-v1";
let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { session = null; }
if (session && session.expiresAt && Date.now() > session.expiresAt) session = null;
const isOwner = () => session?.role === "proprietaria";
const isStaff = () => Boolean(session && ROLE_LABEL[session.role]);
function can(action) {
  if (!isStaff()) return false;
  const ownerOnly = ["caixa-total", "fechar-caixa", "relatorios", "exportar", "fiado-completo", "apagar-historico", "configuracoes"];
  if (ownerOnly.includes(action)) return isOwner();
  return true; // operação: pdv, comandas, pedidos, lancar-fiado
}
function saveSession(next) {
  session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else localStorage.removeItem(SESSION_KEY);
}
function demoLogin(role, pin) {
  if (syncEnabled()) throw new Error("Com Supabase configurado, o login é por email/senha (PIN demo desativado).");
  const user = DEMO_USERS.find((u) => u.role === role && u.pin === String(pin || "").trim());
  if (!user) throw new Error("PIN incorreto para este papel (demonstração).");
  saveSession({ name: user.name, role: user.role, mode: "demo", at: new Date().toISOString() });
  return session;
}
async function supabaseLogin(email, password) {
  if (!syncEnabled()) throw new Error("Supabase não configurado — use o PIN de demonstração.");
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: String(email || "").trim(), password: String(password || "") }),
  });
  if (!res.ok) throw new Error("Email ou senha incorretos.");
  const auth = await res.json();
  const profRes = await fetch(`${SUPABASE_URL}/rest/v1/perfis?user_id=eq.${auth.user.id}&select=nome,papel,loja_id&limit=1`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${auth.access_token}` },
  });
  const perfis = profRes.ok ? await profRes.json() : [];
  const perfil = Array.isArray(perfis) ? perfis[0] : null;
  if (!perfil || !ROLE_LABEL[perfil.papel]) throw new Error("Usuário sem perfil vinculado à loja. Peça para a proprietária liberar seu acesso.");
  saveSession({
    name: perfil.nome || auth.user.email, role: perfil.papel, mode: "supabase",
    email: auth.user.email, userId: auth.user.id, lojaId: perfil.loja_id,
    accessToken: auth.access_token, refreshToken: auth.refresh_token,
    expiresAt: Date.now() + (auth.expires_in || 3600) * 1000,
  });
  return session;
}
function logout() {
  saveSession(null);
  ui.view = "login";
  render();
  toast("Você saiu da área da loja. O cardápio do cliente continua aberto.");
}
/* Dados do cliente guardados SÓ no aparelho dele (sem conta/senha),
   para pré-preencher o próximo pedido. */
function loadCustomerData() {
  try { return JSON.parse(localStorage.getItem(CUSTOMER_KEY)) || {}; } catch { return {}; }
}
function saveCustomerData(data) {
  localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name: data.name || "", phone: data.phone || "", address: data.address || "" }));
}
function clearCustomerData() {
  localStorage.removeItem(CUSTOMER_KEY);
  ui.customerDraft = {};
  render();
  toast("Seus dados salvos neste aparelho foram apagados.");
}

/* Telefone brasileiro -> só dígitos com DDI 55 (formato do wa.me).
   Aceita "(34) 99999-9999", "34999999999" ou já com 55. Retorna null se inválido. */
function normalizePhoneBR(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  if (digits.length !== 10 && digits.length !== 11) return null;
  return "55" + digits;
}
const formatPhoneBR = (phone) => {
  const d = normalizePhoneBR(phone);
  if (!d) return String(phone || "");
  const local = d.slice(2);
  return local.length === 11
    ? `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
    : `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
};

/* Mensagens prontas de confirmação manual pelo WhatsApp da loja.
   Fase futura: este mesmo texto pode ser enviado pelo módulo de chatbot plugável. */
function orderWhatsAppMessage(order, kind = "confirmacao") {
  const first = String(order.customer || "").trim().split(" ")[0] || "cliente";
  const items = (order.items || []).map((i) => `• ${i.qty}× ${i.name}`).join("\n");
  const official = LOJA_WHATSAPP_OFICIAL
    ? `Dúvidas, reclamações ou fiado: chama no nosso número oficial ${formatPhoneBR(LOJA_WHATSAPP_OFICIAL)}.`
    : "Dúvidas, reclamações ou fiado: chama no número oficial da loja.";
  if (kind === "saiu") {
    return `Oi, ${first}! Aqui é do ${LOJA_NOME} 🛵\nSeu pedido #${order.code} saiu pra entrega!\n\n${items}\n\nTotal: ${fmt(order.total)} (${PAY_LABEL[order.pay] || order.pay} na entrega)\nEndereço: ${order.address}\n\n${official}`;
  }
  return `Oi, ${first}! Aqui é do ${LOJA_NOME} 🍻\nPedido #${order.code} confirmado e já estamos preparando!\n\n${items}\n\nTotal: ${fmt(order.total)} (${PAY_LABEL[order.pay] || order.pay} na entrega)\nPrevisão de entrega: ${PREVISAO_ENTREGA}\nEndereço: ${order.address}\n\n${official}`;
}
function orderWhatsAppLink(order, kind = "confirmacao") {
  const phone = normalizePhoneBR(order.phone);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(orderWhatsAppMessage(order, kind))}`;
}

/* ---------- Supabase (REST, sem build) ---------- */
async function supabaseFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session?.mode === "supabase" && session.accessToken ? session.accessToken : SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const orderToRow = (o) => ({
  ...(LOJA_ID || session?.lojaId ? { loja_id: LOJA_ID || session.lojaId } : {}),
  id: o.id, status: o.status, customer: o.customer, phone: o.phone,
  address: o.address, note: o.note || "", pay: o.pay, fee: o.fee,
  items: o.items, total: o.total, created_at: o.at,
});
const rowToOrder = (r) => ({
  id: r.id, code: r.code, at: r.created_at, status: r.status,
  customer: r.customer, phone: r.phone, address: r.address, note: r.note || "",
  pay: r.pay, fee: Number(r.fee), items: r.items || [], total: Number(r.total), remote: true,
});
async function syncPushOrder(order) {
  if (!syncEnabled()) return null;
  const rows = await supabaseFetch("pedidos", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(orderToRow(order)),
  });
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (row) { order.code = row.code; order.remote = true; }
  return row;
}
async function syncPullOrders() {
  if (!syncEnabled()) return [];
  const rows = await supabaseFetch("pedidos?select=*&order=created_at.desc&limit=50", { method: "GET" });
  return (rows || []).map(rowToOrder);
}
async function syncPatchStatus(order) {
  if (!syncEnabled() || !order.remote) return null;
  return supabaseFetch(`pedidos?id=eq.${encodeURIComponent(order.id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ status: order.status, updated_at: new Date().toISOString() }),
  });
}
/* Mescla pedidos remotos no estado local (remoto vence; seeds locais ficam). */
function mergeRemoteOrders(remoteOrders) {
  let changed = false;
  for (const remote of remoteOrders) {
    const idx = state.orders.findIndex((o) => o.id === remote.id);
    if (idx === -1) { state.orders.push(remote); changed = true; }
    else if (JSON.stringify(state.orders[idx]) !== JSON.stringify(remote)) { state.orders[idx] = remote; changed = true; }
    if (remote.code >= state.nextOrderCode) state.nextOrderCode = remote.code + 1;
  }
  if (changed) save();
  return changed;
}
let syncPollingStarted = false;
async function pollRemoteOrders() {
  if (!isStaff()) return; // cliente nunca baixa a lista de pedidos da loja
  try {
    const changed = mergeRemoteOrders(await syncPullOrders());
    const modalOpen = typeof document !== "undefined" && document.querySelector && document.querySelector("#modalBackdrop");
    if (changed && !modalOpen && ["pedidos", "inicio"].includes(ui.view)) render();
  } catch (err) { console.warn("Sincronização de pedidos falhou:", err); }
}
function startSyncPolling() {
  if (!syncEnabled() || syncPollingStarted || typeof setInterval === "undefined") return;
  syncPollingStarted = true;
  pollRemoteOrders();
  setInterval(pollRemoteOrders, SYNC_POLL_MS);
}

const CATEGORIES = ["Todos", "Jantinha", "Porções", "Bebidas", "Copão", "Mercearia", "Doces e salgados"];
const PRODUCTS = [
  ["Jantinha completa", "Jantinha", 24.9, "🍛", "Arroz, feijão tropeiro, vinagrete, mandioca e espetinho"],
  ["Jantinha de frango", "Jantinha", 22.9, "🍗", "Arroz, feijão, salada e filé de frango grelhado"],
  ["Jantinha de carne", "Jantinha", 27.9, "🥩", "Arroz, feijão tropeiro, vinagrete e carne na chapa"],
  ["Espetinho de carne", "Jantinha", 9.0, "🍢", "Espetinho bovino assado na brasa"],
  ["Espetinho de frango c/ bacon", "Jantinha", 10.0, "🍢", "Frango enrolado no bacon"],
  ["Caldo de feijão", "Jantinha", 14.0, "🥣", "Caldo encorpado com torresmo e cheiro-verde"],
  ["Porção de batata frita", "Porções", 22.0, "🍟", "Batata crocante com queijo ralado"],
  ["Porção de mandioca frita", "Porções", 20.0, "🍠", "Mandioca macia por dentro, crocante por fora"],
  ["Torresmo da casa", "Porções", 18.0, "🥓", "Torresmo pururuca, feito na hora"],
  ["Frango a passarinho", "Porções", 32.0, "🍗", "Porção caprichada com alho frito"],
  ["Cerveja lata 350ml", "Bebidas", 6.0, "🍺", "Gelada, várias marcas"],
  ["Cerveja garrafa 600ml", "Bebidas", 12.0, "🍾", "Pra mesa, bem gelada"],
  ["Refrigerante lata", "Bebidas", 5.5, "🥤", "Coca, Guaraná, Fanta e outros"],
  ["Refrigerante 2L", "Bebidas", 11.0, "🥤", "Pra levar pra casa"],
  ["Suco natural 500ml", "Bebidas", 10.0, "🧃", "Laranja, maracujá ou acerola"],
  ["Água mineral 500ml", "Bebidas", 3.5, "💧", "Com ou sem gás"],
  ["Energético lata", "Bebidas", 12.0, "⚡", "Lata 473ml gelada"],
  ["Copão de whisky", "Copão", 25.0, "🥃", "Whisky, energético e gelo"],
  ["Copão de vodka", "Copão", 20.0, "🍹", "Vodka, energético e gelo de coco"],
  ["Copão de gin", "Copão", 22.0, "🍸", "Gin, tônica e especiarias"],
  ["Caipirinha", "Copão", 16.0, "🍋", "Limão, cachaça e açúcar"],
  ["Cachaça dose", "Copão", 6.0, "🥃", "Dose da boa, da região"],
  ["Arroz 5kg", "Mercearia", 27.9, "🍚", "Tipo 1, pacote 5kg"],
  ["Feijão carioca 1kg", "Mercearia", 8.9, "🫘", "Pacote 1kg"],
  ["Óleo de soja 900ml", "Mercearia", 7.5, "🫙", "Garrafa 900ml"],
  ["Leite integral 1L", "Mercearia", 5.9, "🥛", "Caixa 1 litro"],
  ["Ovos dúzia", "Mercearia", 14.0, "🥚", "Dúzia de ovos brancos"],
  ["Pão francês (un)", "Mercearia", 1.2, "🥖", "Fresquinho todo dia"],
  ["Café 500g", "Mercearia", 18.9, "☕", "Torra média, pacote 500g"],
  ["Açúcar 1kg", "Mercearia", 5.5, "🍬", "Cristal, pacote 1kg"],
  ["Gelo 5kg", "Mercearia", 12.0, "🧊", "Saco de gelo em cubos"],
  ["Carvão 3kg", "Mercearia", 16.0, "🔥", "Pro churrasco do fim de semana"],
  ["Coxinha", "Doces e salgados", 7.0, "🍗", "Coxinha de frango com catupiry"],
  ["Pastel de carne", "Doces e salgados", 9.0, "🥟", "Frito na hora"],
  ["Pão de queijo", "Doces e salgados", 5.0, "🧀", "Mineiro, quentinho"],
  ["Brigadeiro", "Doces e salgados", 4.0, "🍫", "Feito na casa"],
  ["Picolé", "Doces e salgados", 4.5, "🍦", "Vários sabores"],
].map(([name, cat, price, emoji, desc], i) => ({ id: "p" + (i + 1), name, cat, price, emoji, desc }));
const productById = (id) => PRODUCTS.find((p) => p.id === id);

function seedState() {
  const now = Date.now();
  const h = 3600000, d = 86400000;
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const item = (pid, qty) => { const p = productById(pid); return { pid, name: p.name, price: p.price, qty }; };
  return {
    sales: [
      { id: uid(), at: iso(3.2 * h), origin: "pdv", pay: "pix", total: 37.8, items: [item("p1", 1), item("p11", 2)] },
      { id: uid(), at: iso(2.4 * h), origin: "pdv", pay: "dinheiro", total: 18.4, items: [item("p33", 2), item("p14", 1)] },
      { id: uid(), at: iso(1.5 * h), origin: "comanda", pay: "cartao", total: 64.0, items: [item("p12", 3), item("p7", 1), item("p9", 1)] },
      { id: uid(), at: iso(0.6 * h), origin: "pdv", pay: "pix", total: 50.0, items: [item("p18", 2)] },
    ],
    orders: [
      { id: uid(), code: 1042, at: iso(0.35 * h), status: "novo", customer: "Juliana Mendes", phone: "(34) 99122-4471", address: "Rua das Palmeiras, 412 — Luizote", note: "Sem cebola na jantinha, por favor", pay: "pix", fee: DELIVERY_FEE, items: [item("p1", 2), item("p14", 1)], total: 24.9 * 2 + 11 + DELIVERY_FEE },
      { id: uid(), code: 1041, at: iso(0.9 * h), status: "preparando", customer: "Carlos Eduardo", phone: "(34) 98810-2033", address: "Av. Segismundo Pereira, 980 — Santa Mônica", note: "", pay: "cartao", fee: DELIVERY_FEE, items: [item("p18", 2), item("p31", 1)], total: 25 * 2 + 12 + DELIVERY_FEE },
      { id: uid(), code: 1040, at: iso(1.6 * h), status: "saiu", customer: "Fernanda Lima", phone: "(34) 99765-8810", address: "Rua do Ipê Amarelo, 77 — Jardim Europa", note: "Portão azul", pay: "dinheiro", fee: DELIVERY_FEE, items: [item("p3", 1), item("p15", 2)], total: 27.9 + 20 + DELIVERY_FEE },
      { id: uid(), code: 1039, at: iso(3 * h), status: "entregue", customer: "Roberto Alves", phone: "(34) 99200-1145", address: "Rua Tocantins, 1500 — Aparecida", note: "", pay: "pix", fee: DELIVERY_FEE, items: [item("p6", 2), item("p35", 2)], total: 28 + 10 + DELIVERY_FEE },
    ],
    nextOrderCode: 1043,
    comandas: [
      { id: uid(), label: "Mesa 3", customer: "Turma do truco", openedAt: iso(1.8 * h), items: [item("p12", 4), item("p9", 1), item("p4", 4)] },
      { id: uid(), label: "Mesa 5", customer: "Seu Zé e esposa", openedAt: iso(0.8 * h), items: [item("p2", 2), item("p15", 2)] },
      { id: uid(), label: "Balcão 1", customer: "Marcos", openedAt: iso(0.4 * h), items: [item("p11", 3)] },
      { id: uid(), label: "Mesa 8", customer: "", openedAt: iso(0.15 * h), items: [item("p19", 2), item("p7", 1)] },
    ],
    fiado: [
      { id: "f1", name: "Seu Zé do Bairro", phone: "(34) 99111-2233", limit: 300, history: [
        { id: uid(), at: iso(18 * d), type: "compra", desc: "Cerveja garrafa 600ml ×6", amount: 72 },
        { id: uid(), at: iso(12 * d), type: "compra", desc: "Jantinha completa ×2", amount: 49.8 },
        { id: uid(), at: iso(5 * d), type: "pagamento", desc: "Pagamento parcial (Pix)", amount: 80 },
        { id: uid(), at: iso(1 * d), type: "compra", desc: "Espetinho de carne ×4", amount: 36 },
      ]},
      { id: "f2", name: "Dona Maria Aparecida", phone: "(34) 98822-3344", limit: 200, history: [
        { id: uid(), at: iso(9 * d), type: "compra", desc: "Arroz 5kg + óleo de soja", amount: 35.4 },
        { id: uid(), at: iso(4 * d), type: "compra", desc: "Leite integral ×4 + ovos dúzia", amount: 37.6 },
        { id: uid(), at: iso(2 * d), type: "pagamento", desc: "Pagamento total (dinheiro)", amount: 73 },
      ]},
      { id: "f3", name: "Wellington (Ton)", phone: "(34) 99733-4455", limit: 150, history: [
        { id: uid(), at: iso(32 * d), type: "compra", desc: "Copão de whisky ×3", amount: 75 },
        { id: uid(), at: iso(26 * d), type: "compra", desc: "Cerveja lata ×12", amount: 72 },
        { id: uid(), at: iso(20 * d), type: "compra", desc: "Copão de vodka ×2", amount: 40 },
      ]},
      { id: "f4", name: "Paulo Henrique", phone: "(34) 99144-5566", limit: 250, history: [
        { id: uid(), at: iso(6 * d), type: "compra", desc: "Carvão 3kg + gelo 5kg + cerveja 600ml ×2", amount: 52 },
        { id: uid(), at: iso(3 * d), type: "pagamento", desc: "Pagamento parcial (Pix)", amount: 30 },
      ]},
      { id: "f5", name: "Cleusa Ferreira", phone: "(34) 98855-6677", limit: 180, history: [
        { id: uid(), at: iso(7 * d), type: "compra", desc: "Café 500g + açúcar 1kg", amount: 24.4 },
      ]},
    ],
  };
}

const LS_KEY = "bar-do-ceara-demo-v1";
let state;
try { state = JSON.parse(localStorage.getItem(LS_KEY)) || seedState(); }
catch { state = seedState(); }
const save = () => localStorage.setItem(LS_KEY, JSON.stringify(state));

const ui = {
  view: "inicio",
  pdvCat: "Todos", pdvSearch: "", cart: {}, pay: "pix", cashGiven: "", fiadoClient: "",
  menuCat: "Todos", menuSearch: "", deliveryCart: {},
  selectedFiado: null, fiadoSearch: "",
  customerDraft: loadCustomerData(),
};

const NAV = [
  ["inicio", "🏠", "Início", "Visão geral do movimento de hoje"],
  ["pdv", "🧾", "Frente de caixa", "Venda rápida no balcão"],
  ["pedidos", "🛵", "Pedidos delivery", "Pedidos recebidos pelo cardápio digital"],
  ["cardapio", "📱", "Cardápio do cliente", "É assim que o cliente pede pelo celular"],
  ["comandas", "🍽️", "Comandas", "Mesas e balcão abertos"],
  ["fiado", "📒", "Fiado", "Caderneta digital dos clientes"],
  ["relatorios", "🔐", "Caixa e relatórios", "Fechamento e exportação — só proprietária"],
];
const OWNER_VIEWS = ["relatorios"];
const PUBLIC_VIEWS = ["cardapio", "login"];
function visibleNav() {
  if (!isStaff()) return [["cardapio", "📱", "Cardápio", "Peça pelo celular"], ["login", "🔑", "Área da loja", "Login da equipe"]];
  return NAV.filter(([v]) => !OWNER_VIEWS.includes(v) || isOwner());
}

const fiadoBalance = (c) => c.history.reduce((s, m) => s + (m.type === "compra" ? m.amount : -m.amount), 0);
const fiadoLastPay = (c) => { const p = [...c.history].reverse().find((m) => m.type === "pagamento"); return p ? p.at : null; };
const cartTotal = (cart) => Object.entries(cart).reduce((s, [pid, q]) => s + productById(pid).price * q, 0);
const cartCount = (cart) => Object.values(cart).reduce((s, q) => s + q, 0);
const cartItems = (cart) => Object.entries(cart).map(([pid, qty]) => { const p = productById(pid); return { pid, name: p.name, price: p.price, qty }; });
const itemsTotal = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);
const salesToday = () => state.sales.filter((s) => s.at.slice(0, 10) === todayKey());
const openOrders = () => state.orders.filter((o) => !["entregue", "cancelado"].includes(o.status));

function toast(msg, isError = false) {
  const t = document.createElement("div");
  t.className = "toast" + (isError ? " error" : "");
  t.textContent = msg;
  $("#toastRoot").appendChild(t);
  setTimeout(() => t.remove(), 3800);
}
function openModal(html) {
  $("#modalRoot").innerHTML = `<div class="modal-backdrop" id="modalBackdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $("#modalBackdrop").addEventListener("click", (e) => { if (e.target.id === "modalBackdrop") closeModal(); });
}
const closeModal = () => { $("#modalRoot").innerHTML = ""; };
const modalHead = (title, sub = "") => `<div class="close-row"><div><h2>${title}</h2>${sub ? `<p class="muted" style="margin:0">${sub}</p>` : ""}</div><button class="close-x" onclick="closeModal()" aria-label="Fechar">✕</button></div>`;

function renderNav() {
  const counts = { pedidos: openOrders().length, comandas: state.comandas.length };
  const nav = visibleNav();
  $("#mainNav").innerHTML = nav.map(([v, ico, label]) =>
    `<button class="nav-btn ${ui.view === v ? "active" : ""}" onclick="go('${v}')"><span class="ico">${ico}</span>${label}${counts[v] && isStaff() ? `<span class="count">${counts[v]}</span>` : ""}</button>`).join("");
  $("#bottomNav").innerHTML = nav.map(([v, ico, label]) =>
    `<button class="${ui.view === v ? "active" : ""}" onclick="go('${v}')"><span class="ico">${ico}</span>${label.split(" ")[0]}${counts[v] && isStaff() ? `<span class="count">${counts[v]}</span>` : ""}</button>`).join("");
  const cur = [...NAV, ["login", "🔑", "Área da loja", "Login da equipe"]].find((n) => n[0] === ui.view) || NAV[0];
  $("#pageTitle").textContent = cur[2];
  $("#pageSubtitle").textContent = cur[3];
  const chip = $("#userChip");
  if (chip) chip.innerHTML = isStaff()
    ? `<span class="badge ${isOwner() ? "amber" : "blue"}">${esc(session.name)} • ${ROLE_LABEL[session.role]}${session.mode === "demo" ? " (demo)" : ""}</span>
       <button class="btn outline small" onclick="logout()">Sair</button>`
    : `<button class="btn outline small" onclick="go('login')">🔑 Área da loja</button>`;
  const resetBtns = [$("#resetDemo"), $("#resetDemoMobile")];
  resetBtns.forEach((b) => { if (b) b.style.display = can("apagar-historico") ? "" : "none"; });
}
function go(view) {
  if (!PUBLIC_VIEWS.includes(view) && !isStaff()) { ui.view = "login"; render(); toast("Entre na área da loja para acessar o sistema.", true); return; }
  if (OWNER_VIEWS.includes(view) && !isOwner()) { ui.view = "inicio"; render(); toast("Essa área é só da proprietária 🔐", true); return; }
  ui.view = view; render(); window.scrollTo({ top: 0 });
}
/* Lazy loading sem build: o módulo de relatórios/exportação só é
   baixado quando a proprietária abre a tela pela primeira vez. */
const lazyLoaded = {};
function loadLazyModule(src) {
  if (lazyLoaded[src]) return lazyLoaded[src];
  lazyLoaded[src] = new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.async = true;
    el.onload = () => resolve(true);
    el.onerror = () => reject(new Error("Falha ao carregar " + src));
    document.head.appendChild(el);
  });
  return lazyLoaded[src];
}
function viewRelatoriosLazy() {
  if (typeof window !== "undefined" && window.__BAR_RELATORIOS__) return window.__BAR_RELATORIOS__.viewRelatorios();
  loadLazyModule("relatorios.js").then(() => { if (ui.view === "relatorios") render(); })
    .catch(() => toast("Não consegui carregar os relatórios. Confira a conexão.", true));
  return `<div class="card empty"><div class="big">🔐</div>Carregando caixa e relatórios…</div>`;
}
function render() {
  if (!PUBLIC_VIEWS.includes(ui.view) && !isStaff()) ui.view = "login";
  if (OWNER_VIEWS.includes(ui.view) && !isOwner()) ui.view = isStaff() ? "inicio" : "login";
  renderNav();
  const views = { inicio: viewInicio, pdv: viewPdv, pedidos: viewPedidos, cardapio: viewCardapio, comandas: viewComandas, fiado: viewFiado, relatorios: viewRelatoriosLazy, login: viewLogin };
  $("#view").innerHTML = views[ui.view]();
  const after = { pdv: afterPdv, cardapio: afterCardapio, fiado: afterFiado }[ui.view];
  if (after) after();
}

/* ---------- Login da loja (cardápio continua público) ---------- */
function viewLogin() {
  if (isStaff()) return `<div class="card empty"><div class="big">👋</div>
    <p>Você já está dentro como <b>${esc(session.name)}</b> (${ROLE_LABEL[session.role]}).</p>
    <div class="action-row" style="justify-content:center"><button class="btn" onclick="go('inicio')">Ir para o sistema</button>
    <button class="btn outline" onclick="logout()">Sair</button></div></div>`;
  const demo = !syncEnabled();
  return `
  <div class="hero"><h2>Área da loja 🔑</h2>
    <p>O caixa é privado: só a equipe entra aqui. O cliente não precisa de conta — ele pede direto pelo cardápio.</p>
    <div class="meta"><span>👑 Proprietária: tudo</span><span>🧑‍🍳 Funcionário: operação</span><span>📱 Cliente: só cardápio</span></div></div>
  ${demo ? `
  <div class="two-col">
    <div class="card" style="padding:20px">
      <h3 style="margin-top:0">👑 Proprietária (demonstração)</h3>
      <p class="muted small-text">Vê caixa, fechamento, relatórios e fiado completo.</p>
      <label class="field">PIN de demonstração<input id="pinOwner" inputmode="numeric" autocomplete="one-time-code" placeholder="PIN da dona"></label>
      <button class="btn amber block" onclick="submitDemoLogin('proprietaria','pinOwner')">Entrar como proprietária</button>
    </div>
    <div class="card" style="padding:20px">
      <h3 style="margin-top:0">🧑‍🍳 Funcionário (demonstração)</h3>
      <p class="muted small-text">Vende, abre comanda, atende pedido e lança fiado — sem ver o fechamento do caixa.</p>
      <label class="field">PIN de demonstração<input id="pinStaff" inputmode="numeric" autocomplete="one-time-code" placeholder="PIN do funcionário"></label>
      <button class="btn block" onclick="submitDemoLogin('funcionario','pinStaff')">Entrar como funcionário</button>
    </div>
  </div>
  <p class="muted small-text" style="text-align:center;margin-top:14px">⚠️ PIN de demonstração (proprietária <b>${esc(DEMO_USERS[0].pin)}</b> • funcionário <b>${esc(DEMO_USERS[1].pin)}</b>) serve só para mostrar a diferença de acesso na visita. Segurança de verdade é o login com email/senha do Supabase + regras no banco.</p>`
  : `
  <div class="card" style="padding:20px;max-width:460px;margin:0 auto">
    <h3 style="margin-top:0">Entrar com email e senha</h3>
    <p class="muted small-text">Cada pessoa da equipe tem o próprio login. A proprietária libera o acesso de cada um.</p>
    <form autocomplete="on" onsubmit="event.preventDefault();submitSupabaseLogin()">
      <label class="field">Email<input id="loginEmail" type="email" name="email" autocomplete="username" placeholder="voce@email.com" required></label>
      <label class="field">Senha<input id="loginPassword" type="password" name="password" autocomplete="current-password" placeholder="Sua senha" required></label>
      <button class="btn amber block" type="submit">Entrar</button>
    </form>
  </div>`}
  <div style="text-align:center;margin-top:18px"><button class="btn outline" onclick="go('cardapio')">📱 Sou cliente — ver o cardápio sem login</button></div>`;
}
function submitDemoLogin(role, inputId) {
  try {
    demoLogin(role, document.getElementById(inputId)?.value);
    toast(`Bem-vinda(o), ${session.name}!`);
    go("inicio"); startSyncPolling();
  } catch (err) { toast(err.message, true); }
}
async function submitSupabaseLogin() {
  try {
    await supabaseLogin($("#loginEmail")?.value, $("#loginPassword")?.value);
    toast(`Bem-vinda(o), ${session.name}!`);
    go("inicio"); startSyncPolling();
  } catch (err) { toast(err.message, true); }
}

/* ---------- Início ---------- */
function viewInicio() {
  const sales = salesToday();
  const total = sales.reduce((s, x) => s + x.total, 0);
  const fiadoTotal = state.fiado.reduce((s, c) => s + Math.max(0, fiadoBalance(c)), 0);
  const comandasTotal = state.comandas.reduce((s, c) => s + itemsTotal(c.items), 0);
  const byPay = {};
  sales.forEach((s) => { byPay[s.pay] = (byPay[s.pay] || 0) + s.total; });
  return `
  <div class="hero">
    <h2>Boa noite, Bar do Ceará 🍻</h2>
    <p>Caixa, delivery, comandas e fiado num sistema só — sem caderneta de papel e sem perder pedido no WhatsApp.</p>
    <div class="meta"><span>🟢 Aberto agora</span><span>🛵 Delivery ${fmt(DELIVERY_FEE)}</span><span>📒 Fiado controlado</span></div>
  </div>
  <div class="kpis">
    ${can("caixa-total")
      ? `<div class="card kpi highlight"><div class="label">Vendas de hoje</div><div class="value money">${fmt(total)}</div><div class="hint">${sales.length} venda(s) no caixa</div></div>`
      : `<div class="card kpi highlight"><div class="label">Seu turno</div><div class="value" style="font-size:22px">${esc(session?.name || "")}</div><div class="hint">Caixa e fechamento são só da proprietária 🔐</div></div>`}
    <div class="card kpi"><div class="label">Pedidos delivery</div><div class="value">${openOrders().length}</div><div class="hint">em andamento agora</div></div>
    <div class="card kpi"><div class="label">Comandas abertas</div><div class="value">${state.comandas.length}</div><div class="hint">${fmt(comandasTotal)} a receber</div></div>
    ${can("fiado-completo")
      ? `<div class="card kpi"><div class="label">Fiado na rua</div><div class="value money">${fmt(fiadoTotal)}</div><div class="hint">${state.fiado.filter((c) => fiadoBalance(c) > 0).length} cliente(s) devendo</div></div>`
      : `<div class="card kpi"><div class="label">Caderneta</div><div class="value">${state.fiado.filter((c) => fiadoBalance(c) > 0).length}</div><div class="hint">cliente(s) com fiado aberto</div></div>`}
  </div>
  <h3 class="section-title">Atalhos</h3>
  <div class="quick-grid">
    <button class="quick" onclick="go('pdv')"><span class="ico">🧾</span><strong>Nova venda</strong><span>Frente de caixa rápida, com Pix, cartão, dinheiro ou fiado</span></button>
    <button class="quick" onclick="go('pedidos')"><span class="ico">🛵</span><strong>Pedidos</strong><span>Acompanhe o delivery do preparo até a entrega</span></button>
    <button class="quick" onclick="go('comandas')"><span class="ico">🍽️</span><strong>Comandas</strong><span>Abra mesa, lance item e feche a conta</span></button>
    <button class="quick" onclick="go('fiado')"><span class="ico">📒</span><strong>Caderneta</strong><span>Quem deve, quanto deve e há quanto tempo</span></button>
  </div>
  ${can("caixa-total") ? `<div class="two-col">
    <div>
      <h3 class="section-title">Últimas vendas</h3>
      <div class="card">${sales.length ? [...sales].reverse().slice(0, 5).map((s) => `
        <div class="list-row"><div class="grow"><strong>${esc(s.items.map((i) => `${i.qty}× ${i.name}`).join(", "))}</strong>
        <div class="sub">${timeOf(s.at)} • ${PAY_LABEL[s.pay]}${s.origin === "comanda" ? " • comanda" : ""}</div></div>
        <b class="money">${fmt(s.total)}</b></div>`).join("") : `<div class="empty">Nenhuma venda hoje ainda.</div>`}
      </div>
    </div>
    <div>
      <h3 class="section-title">Caixa por forma de pagamento</h3>
      <div class="card">${Object.keys(byPay).length ? Object.entries(byPay).map(([pay, v]) => `
        <div class="list-row"><div class="grow"><strong>${PAY_ICON[pay]} ${PAY_LABEL[pay]}</strong></div><b class="money">${fmt(v)}</b></div>`).join("") : `<div class="empty">Sem movimento hoje.</div>`}
      </div>
    </div>
  </div>` : `<div class="card empty" style="margin-top:16px"><div class="big">🧑‍🍳</div>Operação liberada: venda no caixa, atenda os pedidos, abra comandas e lance fiado.<br>Totais, fechamento e relatórios ficam só com a proprietária.</div>`}`;
}

/* ---------- Componentes compartilhados ---------- */
function productGrid(cat, search, cart, onAdd) {
  const list = PRODUCTS.filter((p) => (cat === "Todos" || p.cat === cat) && norm(p.name).includes(norm(search)));
  if (!list.length) return `<div class="card empty"><div class="big">🔍</div>Nenhum produto encontrado.</div>`;
  return `<div class="product-grid">${list.map((p) => `
    <button class="product" onclick="${onAdd}('${p.id}')">
      ${cart[p.id] ? `<span class="in-cart">${cart[p.id]}</span>` : ""}
      <span class="emoji">${p.emoji}</span><strong>${esc(p.name)}</strong>
      <span class="desc">${esc(p.desc)}</span><span class="price money">${fmt(p.price)}</span>
    </button>`).join("")}</div>`;
}
function cartList(cart, changeFn) {
  const items = cartItems(cart);
  if (!items.length) return `<div class="empty" style="padding:26px 10px"><div class="big">🛒</div>Carrinho vazio.<br>Toque num produto pra adicionar.</div>`;
  return items.map((i) => `
    <div class="cart-item"><div class="grow"><strong>${esc(i.name)}</strong><span class="unit">${fmt(i.price)} cada</span></div>
    <div class="qty"><button onclick="${changeFn}('${i.pid}',-1)" aria-label="Diminuir">−</button><b>${i.qty}</b><button onclick="${changeFn}('${i.pid}',1)" aria-label="Aumentar">+</button></div>
    <b class="money" style="min-width:74px;text-align:right">${fmt(i.price * i.qty)}</b></div>`).join("");
}
function changeCart(cart, pid, delta) {
  cart[pid] = (cart[pid] || 0) + delta;
  if (cart[pid] <= 0) delete cart[pid];
}
const catChips = (active, fn) => `<div class="chips">${CATEGORIES.map((c) => `<button class="chip ${active === c ? "active" : ""}" onclick="${fn}('${c}')">${c}</button>`).join("")}</div>`;

/* ---------- PDV ---------- */
function viewPdv() {
  const total = cartTotal(ui.cart);
  const sales = salesToday();
  const cashTotal = sales.reduce((s, x) => s + x.total, 0);
  const given = parseFloat(String(ui.cashGiven).replace(",", ".")) || 0;
  return `
  <div class="pos-layout">
    <div>
      <input class="search" id="pdvSearch" placeholder="🔍 Buscar produto… (ex.: cerveja, jantinha, gelo)" value="${esc(ui.pdvSearch)}" autocomplete="off">
      <div style="height:10px"></div>
      ${catChips(ui.pdvCat, "setPdvCat")}
      ${productGrid(ui.pdvCat, ui.pdvSearch, ui.cart, "addToCart")}
    </div>
    <div>
      <div class="card cart">
        <h2>🧾 Venda no balcão</h2>
        <span class="muted small-text">${cartCount(ui.cart)} item(ns)</span>
        <div class="cart-items">${cartList(ui.cart, "changePdvCart")}</div>
        <div class="totals">
          <div class="total-row grand"><span>Total</span><span class="money">${fmt(total)}</span></div>
        </div>
        <div class="pay-grid">${Object.keys(PAY_LABEL).map((p) => `
          <button class="pay-btn ${ui.pay === p ? "active" : ""}" onclick="setPay('${p}')"><span class="ico">${PAY_ICON[p]}</span>${PAY_LABEL[p]}</button>`).join("")}
        </div>
        ${ui.pay === "dinheiro" ? `
          <label class="field">Valor recebido (R$)<input id="cashGiven" inputmode="decimal" placeholder="Ex.: 50" value="${esc(ui.cashGiven)}"></label>
          ${given > 0 ? `<div class="change-box">${given >= total ? `Troco: <span class="money">${fmt(given - total)}</span>` : `Faltam <span class="money">${fmt(total - given)}</span>`}</div>` : ""}` : ""}
        ${ui.pay === "fiado" ? `
          <label class="field">Cliente do fiado
            <select id="fiadoClientSelect">
              <option value="">Selecione o cliente…</option>
              ${state.fiado.map((c) => `<option value="${c.id}" ${ui.fiadoClient === c.id ? "selected" : ""}>${esc(c.name)} — deve ${fmt(Math.max(0, fiadoBalance(c)))} de ${fmt(c.limit)}</option>`).join("")}
            </select></label>` : ""}
        <button class="btn amber block" style="padding:15px;font-size:16px" ${!total ? "disabled" : ""} onclick="finishSale()">Finalizar venda • ${fmt(total)}</button>
        ${total ? `<button class="btn outline block" style="margin-top:9px" onclick="clearCart()">Limpar carrinho</button>` : ""}
      </div>
      ${can("caixa-total") ? `<div class="card history">
        <h3>Caixa de hoje • <span class="money">${fmt(cashTotal)}</span></h3>
        ${sales.length ? [...sales].reverse().slice(0, 6).map((s) => `
          <div class="list-row"><div class="grow"><strong>${esc(s.items.map((i) => `${i.qty}× ${i.name}`).join(", "))}</strong>
          <div class="sub">${timeOf(s.at)} • ${PAY_LABEL[s.pay]}${s.client ? " • " + esc(s.client) : ""}${s.origin === "comanda" ? " • comanda" : ""}</div></div>
          <b class="money">${fmt(s.total)}</b></div>`).join("") : `<div class="empty">Nenhuma venda hoje.</div>`}
      </div>` : `<div class="card history"><h3>🔐 Caixa privado</h3><p class="muted small-text" style="padding:0 18px 14px">Você registra as vendas normalmente. O total e o histórico do caixa só a proprietária vê.</p></div>`}
    </div>
  </div>`;
}
function afterPdv() {
  const s = $("#pdvSearch");
  s.addEventListener("input", (e) => { ui.pdvSearch = e.target.value; render(); const n = $("#pdvSearch"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  const cash = $("#cashGiven");
  if (cash) cash.addEventListener("input", (e) => { ui.cashGiven = e.target.value; render(); const n = $("#cashGiven"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  const sel = $("#fiadoClientSelect");
  if (sel) sel.addEventListener("change", (e) => { ui.fiadoClient = e.target.value; });
}
const setPdvCat = (c) => { ui.pdvCat = c; render(); };
const addToCart = (pid) => { changeCart(ui.cart, pid, 1); render(); };
const changePdvCart = (pid, d) => { changeCart(ui.cart, pid, d); render(); };
const setPay = (p) => { ui.pay = p; render(); };
const clearCart = () => { ui.cart = {}; ui.cashGiven = ""; render(); };

function finishSale() {
  const total = cartTotal(ui.cart);
  if (!total) return;
  const items = cartItems(ui.cart);
  let clientName = "";
  if (ui.pay === "fiado") {
    const client = state.fiado.find((c) => c.id === ui.fiadoClient);
    if (!client) { toast("Escolha o cliente do fiado pra continuar.", true); return; }
    clientName = client.name;
    client.history.push({ id: uid(), at: new Date().toISOString(), type: "compra", desc: items.map((i) => `${i.name} ×${i.qty}`).join(", "), amount: total });
  }
  if (ui.pay === "dinheiro") {
    const given = parseFloat(String(ui.cashGiven).replace(",", ".")) || 0;
    if (given && given < total) { toast("Valor recebido menor que o total da venda.", true); return; }
  }
  state.sales.push({ id: uid(), at: new Date().toISOString(), origin: "pdv", pay: ui.pay, total, items, client: clientName });
  save();
  const given = parseFloat(String(ui.cashGiven).replace(",", ".")) || 0;
  openModal(`${modalHead("✅ Venda registrada!", PAY_LABEL[ui.pay] + (clientName ? " • " + esc(clientName) : ""))}
    <div class="receipt">
      <strong>Bar do Ceará</strong><br>${new Date().toLocaleString("pt-BR")}<br>— — — — — — — — —<br>
      ${items.map((i) => `${i.qty}× ${esc(i.name)} <span style="float:right">${fmt(i.price * i.qty)}</span>`).join("<br>")}<br>— — — — — — — — —<br>
      <strong>Total <span style="float:right">${fmt(total)}</span></strong>
      ${ui.pay === "dinheiro" && given ? `<br>Recebido <span style="float:right">${fmt(given)}</span><br>Troco <span style="float:right">${fmt(given - total)}</span>` : ""}
      ${ui.pay === "fiado" ? `<br><em>Lançado na caderneta de ${esc(clientName)}</em>` : ""}
    </div>
    <button class="btn block" onclick="closeModal()">Nova venda</button>`);
  ui.cart = {}; ui.cashGiven = ""; ui.fiadoClient = "";
  render();
}

/* ---------- Delivery: painel de pedidos ---------- */
function viewPedidos() {
  const orders = [...state.orders].sort((a, b) => new Date(b.at) - new Date(a.at));
  const syncBadge = syncEnabled()
    ? `<div class="toolbar"><span class="badge green">🟢 Sincronização online ativa — pedidos de outro celular caem aqui</span></div>`
    : `<div class="toolbar"><span class="badge amber">Modo local — preencha o config.js (Supabase) pra receber pedido de outro celular</span></div>`;
  if (!orders.length) return `${syncBadge}<div class="card empty"><div class="big">🛵</div>Nenhum pedido ainda.<br>Faça um pedido na aba <b>Cardápio do cliente</b> pra ver ele cair aqui.</div>`;
  return `${syncBadge}<div class="orders">${orders.map((o) => {
    const step = ORDER_STATUS.indexOf(o.status);
    const next = ORDER_STATUS[step + 1];
    return `<div class="card order">
      <div class="order-head"><div class="grow" style="flex:1">
        <strong>#${o.code} • ${esc(o.customer)}</strong>
        <div class="muted small-text">${timeOf(o.at)} • ${esc(o.phone)}</div>
        <div class="muted small-text">📍 ${esc(o.address)}</div>
        ${o.note ? `<div class="small-text" style="margin-top:4px">📝 ${esc(o.note)}</div>` : ""}
      </div><span class="badge ${ORDER_BADGE[o.status]}">${ORDER_LABEL[o.status]}</span></div>
      <div class="status-flow">${ORDER_STATUS.map((_, i) => `<i class="${i <= step ? "on" : ""}"></i>`).join("")}</div>
      <div class="order-items">${o.items.map((i) => `${i.qty}× ${esc(i.name)} <span style="float:right">${fmt(i.price * i.qty)}</span>`).join("<br>")}
        <br><span class="muted">Entrega</span> <span style="float:right">${fmt(o.fee)}</span></div>
      <div class="order-foot"><div><div class="muted small-text">${PAY_LABEL[o.pay]} na entrega</div><b class="money" style="font-size:19px">${fmt(o.total)}</b></div>
      <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
        ${["novo", "preparando"].includes(o.status) && orderWhatsAppLink(o, "confirmacao") ? `<a class="btn outline small" target="_blank" rel="noopener" href="${orderWhatsAppLink(o, "confirmacao")}">💬 Confirmar no WhatsApp</a>` : ""}
        ${o.status === "saiu" && orderWhatsAppLink(o, "saiu") ? `<a class="btn outline small" target="_blank" rel="noopener" href="${orderWhatsAppLink(o, "saiu")}">💬 Avisar que saiu</a>` : ""}
        ${o.status === "novo" ? `<button class="btn outline small" onclick="cancelOrder('${o.id}')">Cancelar</button>` : ""}
        ${next ? `<button class="btn small" onclick="advanceOrder('${o.id}')">${{ preparando: "Aceitar e preparar", saiu: "Saiu pra entrega", entregue: "Marcar entregue" }[next]} →</button>` : ""}
      </div></div>
    </div>`;
  }).join("")}</div>`;
}
async function advanceOrder(id) {
  const o = state.orders.find((x) => x.id === id);
  const next = ORDER_STATUS[ORDER_STATUS.indexOf(o.status) + 1];
  if (!next) return;
  o.status = next;
  if (next === "entregue") state.sales.push({ id: uid(), at: new Date().toISOString(), origin: "delivery", pay: o.pay, total: o.total, items: o.items, client: o.customer });
  save(); render();
  toast(next === "entregue" ? `Pedido #${o.code} entregue e lançado no caixa ✅` : `Pedido #${o.code}: ${ORDER_LABEL[next]}`);
  try { await syncPatchStatus(o); } catch (err) { console.warn(err); toast("Status mudou aqui, mas falhou ao sincronizar online.", true); }
}
async function cancelOrder(id) {
  const o = state.orders.find((x) => x.id === id);
  o.status = "cancelado"; save(); render(); toast(`Pedido #${o.code} cancelado.`);
  try { await syncPatchStatus(o); } catch (err) { console.warn(err); toast("Cancelou aqui, mas falhou ao sincronizar online.", true); }
}

/* ---------- Delivery: cardápio do cliente ---------- */
function viewCardapio() {
  const subtotal = cartTotal(ui.deliveryCart);
  return `
  <div class="hero">
    <h2>Bar do Ceará 🍻</h2>
    <p>Jantinha, porções, cerveja gelada, copão e mercearia — pede aí que a gente entrega.</p>
    <div class="meta"><span>🟢 Aberto agora</span><span>🛵 Entrega ${fmt(DELIVERY_FEE)}</span><span>⏱️ ${PREVISAO_ENTREGA}</span><span>◆ Pix • 💵 Dinheiro • 💳 Cartão</span></div>
  </div>
  <div class="pos-layout">
    <div>
      <input class="search" id="menuSearch" placeholder="🔍 O que você procura?" value="${esc(ui.menuSearch)}" autocomplete="off">
      <div style="height:10px"></div>
      ${catChips(ui.menuCat, "setMenuCat")}
      ${productGrid(ui.menuCat, ui.menuSearch, ui.deliveryCart, "addToDelivery")}
    </div>
    <div class="card cart">
      <h2>🛵 Seu pedido</h2>
      <span class="muted small-text">${cartCount(ui.deliveryCart)} item(ns)</span>
      <div class="cart-items">${cartList(ui.deliveryCart, "changeDeliveryCart")}</div>
      <div class="totals">
        <div class="total-row"><span>Subtotal</span><span class="money">${fmt(subtotal)}</span></div>
        <div class="total-row"><span>Entrega</span><span class="money">${subtotal ? fmt(DELIVERY_FEE) : fmt(0)}</span></div>
        <div class="total-row grand"><span>Total</span><span class="money">${fmt(subtotal ? subtotal + DELIVERY_FEE : 0)}</span></div>
      </div>
      <div style="height:14px"></div>
      <form autocomplete="on" onsubmit="event.preventDefault();sendOrder()">
      <label class="field">Seu nome<input id="custName" name="name" placeholder="Ex.: Juliana Mendes" autocomplete="name" value="${esc(ui.customerDraft.name || "")}"></label>
      <label class="field">WhatsApp<input id="custPhone" name="tel" placeholder="(34) 99999-9999" inputmode="tel" autocomplete="tel" value="${esc(ui.customerDraft.phone || "")}"></label>
      <label class="field">Endereço de entrega<input id="custAddress" name="street-address" placeholder="Rua, número, bairro" autocomplete="street-address" value="${esc(ui.customerDraft.address || "")}"></label>
      <label class="field">Observação (opcional)<input id="custNote" name="note" placeholder="Ex.: sem cebola, portão azul…" autocomplete="off"></label>
      <label class="field">Pagamento na entrega
        <select id="custPay"><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option></select></label>
      <button class="btn amber block" type="submit" style="padding:15px;font-size:16px" ${!subtotal ? "disabled" : ""}>Enviar pedido • ${fmt(subtotal ? subtotal + DELIVERY_FEE : 0)}</button>
      </form>
      <p class="muted small-text" style="text-align:center;margin:12px 0 0">Sem cadastro e sem senha: seus dados ficam salvos só neste aparelho para o próximo pedido ser mais rápido.</p>
      ${ui.customerDraft.name || ui.customerDraft.phone ? `<div style="text-align:center;margin-top:8px"><button class="btn outline small" onclick="clearCustomerData()">Apagar meus dados salvos</button></div>` : ""}
    </div>
  </div>`;
}
function afterCardapio() {
  const s = $("#menuSearch");
  s.addEventListener("input", (e) => {
    const keep = { name: $("#custName")?.value, phone: $("#custPhone")?.value, address: $("#custAddress")?.value, note: $("#custNote")?.value };
    ui.menuSearch = e.target.value; render();
    if (keep.name) $("#custName").value = keep.name;
    if (keep.phone) $("#custPhone").value = keep.phone;
    if (keep.address) $("#custAddress").value = keep.address;
    if (keep.note) $("#custNote").value = keep.note;
    const n = $("#menuSearch"); n.focus(); n.setSelectionRange(n.value.length, n.value.length);
  });
}
function captureCustomerDraft() {
  const n = $("#custName"), p = $("#custPhone"), a = $("#custAddress");
  if (n || p || a) ui.customerDraft = { name: n?.value || "", phone: p?.value || "", address: a?.value || "" };
}
const setMenuCat = (c) => { captureCustomerDraft(); ui.menuCat = c; render(); };
const addToDelivery = (pid) => { captureCustomerDraft(); changeCart(ui.deliveryCart, pid, 1); render(); };
const changeDeliveryCart = (pid, d) => { captureCustomerDraft(); changeCart(ui.deliveryCart, pid, d); render(); };
async function sendOrder() {
  const name = $("#custName").value.trim(), phone = $("#custPhone").value.trim(), address = $("#custAddress").value.trim();
  if (!name || !phone || !address) { toast("Preencha nome, WhatsApp e endereço pra enviar o pedido.", true); return; }
  const items = cartItems(ui.deliveryCart);
  const total = itemsTotal(items) + DELIVERY_FEE;
  const order = { id: uid(), code: state.nextOrderCode++, at: new Date().toISOString(), status: "novo", customer: name, phone, address, note: $("#custNote").value.trim(), pay: $("#custPay").value, fee: DELIVERY_FEE, items, total };
  state.orders.push(order); save();
  saveCustomerData({ name, phone, address });
  ui.customerDraft = { name, phone, address };
  ui.deliveryCart = {};
  let syncNote = "";
  if (syncEnabled()) {
    try { await syncPushOrder(order); save(); }
    catch (err) { console.warn(err); syncNote = "<br><b>Atenção:</b> o pedido ficou salvo neste aparelho, mas falhou ao enviar online. Confira a conexão e avise a loja pelo WhatsApp."; }
  }
  openModal(`${modalHead("🎉 Pedido enviado!", `Pedido #${order.code} • ${fmt(total)}`)}
    <p style="line-height:1.6">Valeu, ${esc(name.split(" ")[0])}! O Bar do Ceará já recebeu seu pedido e vai começar a preparar. Tempo estimado: <b>${PREVISAO_ENTREGA}</b>.${syncNote}</p>
    <div class="receipt">${items.map((i) => `${i.qty}× ${esc(i.name)} <span style="float:right">${fmt(i.price * i.qty)}</span>`).join("<br>")}
    <br>Entrega <span style="float:right">${fmt(DELIVERY_FEE)}</span><br><strong>Total <span style="float:right">${fmt(total)}</span></strong><br>
    <em>${PAY_LABEL[order.pay]} na entrega • ${esc(address)}</em></div>
    ${isStaff() ? `<button class="btn block" onclick="closeModal();go('pedidos')">Ver o pedido no painel do bar →</button>` : `<button class="btn block" onclick="closeModal()">Entendi, obrigado!</button>`}`);
  render();
}

/* ---------- Comandas ---------- */
function viewComandas() {
  return `
  <div class="toolbar">
    <span class="muted">${state.comandas.length} comanda(s) aberta(s) • <b class="money">${fmt(state.comandas.reduce((s, c) => s + itemsTotal(c.items), 0))}</b> a receber</span>
    <span class="spacer"></span>
    <button class="btn" onclick="newComandaModal()">+ Abrir comanda</button>
  </div>
  ${state.comandas.length ? `<div class="comanda-grid">${state.comandas.map((c) => `
    <button class="card comanda" onclick="openComanda('${c.id}')">
      <div style="display:flex;align-items:center;gap:8px"><span class="num">${esc(c.label)}</span>
      <span class="badge amber" style="margin-left:auto">aberta há ${Math.max(1, Math.round((Date.now() - new Date(c.openedAt)) / 60000))} min</span></div>
      <div class="muted small-text" style="margin-top:4px">${esc(c.customer || "Sem nome")} • ${c.items.reduce((s, i) => s + i.qty, 0)} item(ns)</div>
      <div class="muted small-text" style="margin-top:8px;line-height:1.55">${c.items.slice(0, 3).map((i) => `${i.qty}× ${esc(i.name)}`).join("<br>")}${c.items.length > 3 ? "<br>…" : ""}</div>
      <div class="total money">${fmt(itemsTotal(c.items))}</div>
    </button>`).join("")}</div>`
  : `<div class="card empty"><div class="big">🍽️</div>Nenhuma comanda aberta.<br>Abra a primeira mesa pra começar.</div>`}`;
}
function newComandaModal() {
  const used = state.comandas.map((c) => c.label);
  let n = 1; while (used.includes("Mesa " + n)) n++;
  openModal(`${modalHead("Abrir comanda")}
    <label class="field">Mesa / identificação<input id="comandaLabel" value="Mesa ${n}"></label>
    <label class="field">Nome do cliente (opcional)<input id="comandaCustomer" placeholder="Ex.: Turma do truco"></label>
    <button class="btn block" onclick="createComanda()">Abrir comanda</button>`);
  setTimeout(() => $("#comandaCustomer").focus(), 60);
}
function createComanda() {
  const label = $("#comandaLabel").value.trim() || "Comanda";
  const c = { id: uid(), label, customer: $("#comandaCustomer").value.trim(), openedAt: new Date().toISOString(), items: [] };
  state.comandas.push(c); save(); closeModal(); render();
  toast(`Comanda ${label} aberta 🍽️`);
  openComanda(c.id);
}
function openComanda(id) {
  const c = state.comandas.find((x) => x.id === id);
  if (!c) return;
  const total = itemsTotal(c.items);
  openModal(`${modalHead(`🍽️ ${esc(c.label)}`, `${esc(c.customer || "Sem nome")} • aberta às ${timeOf(c.openedAt)}`)}
    ${c.items.length ? c.items.map((i) => `
      <div class="cart-item"><div class="grow"><strong>${esc(i.name)}</strong><span class="unit">${fmt(i.price)} cada</span></div>
      <div class="qty"><button onclick="changeComandaItem('${c.id}','${i.pid}',-1)">−</button><b>${i.qty}</b><button onclick="changeComandaItem('${c.id}','${i.pid}',1)">+</button></div>
      <b class="money" style="min-width:74px;text-align:right">${fmt(i.price * i.qty)}</b></div>`).join("")
    : `<div class="empty" style="padding:22px"><div class="big">🍽️</div>Comanda vazia. Lance o primeiro item abaixo.</div>`}
    <div class="totals"><div class="total-row grand"><span>Total parcial</span><span class="money">${fmt(total)}</span></div></div>
    <h3 style="margin:20px 0 8px;font-size:15px">Lançar item</h3>
    <input class="search" id="comandaSearch" placeholder="🔍 Buscar produto…" autocomplete="off">
    <div id="comandaProducts" style="margin-top:10px"></div>
    <h3 style="margin:22px 0 8px;font-size:15px">Fechar comanda</h3>
    <div class="pay-grid" style="grid-template-columns:repeat(4,1fr)">${Object.keys(PAY_LABEL).map((p) => `
      <button class="pay-btn" onclick="closeComanda('${c.id}','${p}')"><span class="ico">${PAY_ICON[p]}</span>${PAY_LABEL[p]}</button>`).join("")}</div>
    <button class="btn outline block" onclick="closeModal()">Voltar sem fechar</button>`);
  const draw = (q = "") => {
    const list = PRODUCTS.filter((p) => norm(p.name).includes(norm(q))).slice(0, 8);
    $("#comandaProducts").innerHTML = list.map((p) => `
      <div class="list-row" style="padding:9px 4px"><span style="font-size:20px">${p.emoji}</span>
      <div class="grow"><strong style="font-size:14px">${esc(p.name)}</strong><div class="sub">${fmt(p.price)}</div></div>
      <button class="btn small" onclick="addComandaItem('${c.id}','${p.id}')">+ Lançar</button></div>`).join("") || `<p class="muted">Nada encontrado.</p>`;
  };
  draw();
  $("#comandaSearch").addEventListener("input", (e) => draw(e.target.value));
}
function addComandaItem(cid, pid) {
  const c = state.comandas.find((x) => x.id === cid);
  const p = productById(pid);
  const found = c.items.find((i) => i.pid === pid);
  if (found) found.qty++; else c.items.push({ pid, name: p.name, price: p.price, qty: 1 });
  save(); render(); openComanda(cid);
}
function changeComandaItem(cid, pid, delta) {
  const c = state.comandas.find((x) => x.id === cid);
  const found = c.items.find((i) => i.pid === pid);
  if (!found) return;
  found.qty += delta;
  if (found.qty <= 0) c.items = c.items.filter((i) => i.pid !== pid);
  save(); render(); openComanda(cid);
}
function closeComanda(cid, pay) {
  const c = state.comandas.find((x) => x.id === cid);
  const total = itemsTotal(c.items);
  if (!total) { toast("Comanda vazia — lance algum item ou volte sem fechar.", true); return; }
  if (pay === "fiado") {
    openModal(`${modalHead("Fechar no fiado", `${esc(c.label)} • ${fmt(total)}`)}
      <label class="field">Cliente do fiado<select id="comandaFiadoClient">
        <option value="">Selecione o cliente…</option>
        ${state.fiado.map((x) => `<option value="${x.id}">${esc(x.name)} — deve ${fmt(Math.max(0, fiadoBalance(x)))} de ${fmt(x.limit)}</option>`).join("")}
      </select></label>
      <button class="btn block" onclick="confirmCloseComandaFiado('${cid}')">Lançar na caderneta e fechar</button>
      <button class="btn outline block" style="margin-top:9px" onclick="openComanda('${cid}')">Voltar</button>`);
    return;
  }
  state.sales.push({ id: uid(), at: new Date().toISOString(), origin: "comanda", pay, total, items: c.items, client: c.customer || c.label });
  state.comandas = state.comandas.filter((x) => x.id !== cid);
  save(); closeModal(); render();
  toast(`${c.label} fechada em ${fmt(total)} (${PAY_LABEL[pay]}) ✅`);
}
function confirmCloseComandaFiado(cid) {
  const clientId = $("#comandaFiadoClient").value;
  const client = state.fiado.find((x) => x.id === clientId);
  if (!client) { toast("Escolha o cliente do fiado.", true); return; }
  const c = state.comandas.find((x) => x.id === cid);
  const total = itemsTotal(c.items);
  client.history.push({ id: uid(), at: new Date().toISOString(), type: "compra", desc: `Comanda ${c.label}: ` + c.items.map((i) => `${i.name} ×${i.qty}`).join(", "), amount: total });
  state.sales.push({ id: uid(), at: new Date().toISOString(), origin: "comanda", pay: "fiado", total, items: c.items, client: client.name });
  state.comandas = state.comandas.filter((x) => x.id !== cid);
  save(); closeModal(); render();
  toast(`${c.label} lançada no fiado de ${client.name} 📒`);
}

/* ---------- Fiado ---------- */
function fiadoAlerts(c) {
  const bal = fiadoBalance(c);
  const alerts = [];
  if (bal > c.limit) alerts.push(`<span class="badge red">⚠️ estourou o limite</span>`);
  else if (bal > c.limit * 0.8 && bal > 0) alerts.push(`<span class="badge amber">perto do limite</span>`);
  const lastPay = fiadoLastPay(c);
  const oldest = c.history.find((m) => m.type === "compra");
  const ref = lastPay || (oldest && oldest.at);
  if (bal > 0 && ref && daysAgo(ref) >= 15) alerts.push(`<span class="badge red">⏰ ${daysAgo(ref)} dias sem pagar</span>`);
  return alerts.join(" ");
}
function viewFiado() {
  const clients = state.fiado.filter((c) => norm(c.name).includes(norm(ui.fiadoSearch)))
    .sort((a, b) => fiadoBalance(b) - fiadoBalance(a));
  const selected = state.fiado.find((c) => c.id === ui.selectedFiado) || clients[0];
  if (selected) ui.selectedFiado = selected.id;
  const totalDebt = state.fiado.reduce((s, c) => s + Math.max(0, fiadoBalance(c)), 0);
  return `
  <div class="toolbar">
    <span class="muted">${can("fiado-completo") ? `Total na rua: <b class="money">${fmt(totalDebt)}</b> • ` : ""}${state.fiado.filter((c) => fiadoBalance(c) > 0).length} devendo</span>
    <span class="spacer"></span>
    <button class="btn" onclick="newFiadoModal()">+ Novo cliente</button>
  </div>
  <div class="fiado-layout">
    <div>
      <input class="search" id="fiadoSearch" placeholder="🔍 Buscar cliente da caderneta…" value="${esc(ui.fiadoSearch)}" autocomplete="off">
      <div style="height:12px"></div>
      ${clients.length ? clients.map((c) => {
        const bal = fiadoBalance(c);
        const pct = Math.min(100, c.limit ? (bal / c.limit) * 100 : 0);
        return `<button class="client-row ${selected && selected.id === c.id ? "selected" : ""}" onclick="selectFiado('${c.id}')">
          <span class="avatar">${esc(c.name.split(" ").map((w) => w[0]).slice(0, 2).join(""))}</span>
          <span class="grow"><strong>${esc(c.name)}</strong> ${fiadoAlerts(c)}
            <span class="muted small-text" style="display:block;margin-top:2px">${esc(c.phone)} • limite ${fmt(c.limit)}</span>
            <span class="bar"><i class="${bal > c.limit ? "over" : pct > 80 ? "warn" : ""}" style="width:${pct}%"></i></span>
          </span>
          <span class="debt money" style="color:${bal > 0 ? "var(--red)" : "var(--green-700)"}">${bal > 0 ? fmt(bal) : "em dia ✓"}</span>
        </button>`;
      }).join("") : `<div class="card empty"><div class="big">📒</div>Nenhum cliente encontrado.</div>`}
    </div>
    <div>${selected ? fiadoDetail(selected) : ""}</div>
  </div>`;
}
function fiadoDetail(c) {
  const bal = fiadoBalance(c);
  const lastPay = fiadoLastPay(c);
  return `<div class="card detail">
    <div style="display:flex;gap:14px;align-items:center">
      <span class="avatar" style="width:56px;height:56px;flex-basis:56px;font-size:20px">${esc(c.name.split(" ").map((w) => w[0]).slice(0, 2).join(""))}</span>
      <div><h2>${esc(c.name)}</h2><div class="muted small-text">${esc(c.phone)}</div></div>
    </div>
    <div style="margin-top:12px">${fiadoAlerts(c) || `<span class="badge green">cliente em dia</span>`}</div>
    <div class="totals" style="margin-top:14px">
      <div class="total-row"><span>Saldo devedor</span><b class="money" style="color:${bal > 0 ? "var(--red)" : "var(--green-700)"}">${fmt(Math.max(0, bal))}</b></div>
      <div class="total-row"><span>Limite</span><span class="money">${fmt(c.limit)}</span></div>
      <div class="total-row"><span>Disponível</span><span class="money">${fmt(Math.max(0, c.limit - bal))}</span></div>
      <div class="total-row"><span>Último pagamento</span><span>${lastPay ? `${dateOf(lastPay)} (${daysAgo(lastPay)}d atrás)` : "nunca pagou"}</span></div>
    </div>
    <div class="action-row">
      <button class="btn amber" onclick="fiadoLaunchModal('${c.id}')">+ Lançar compra</button>
      ${can("fiado-completo") ? `<button class="btn" ${bal <= 0 ? "disabled" : ""} onclick="fiadoPayModal('${c.id}')">💰 Receber pagamento</button>` : ""}
    </div>
    ${can("fiado-completo") ? `<a class="btn outline block" target="_blank" rel="noopener" href="https://wa.me/${normalizePhoneBR(c.phone) || c.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Oi, ${c.name.split(" ")[0]}! Aqui é do Bar do Ceará 🍻 Passando pra lembrar da caderneta: saldo de ${fmt(Math.max(0, bal))}. Quando puder passar pra acertar, a gente agradece!`)}">💬 Cobrar pelo WhatsApp</a>
    <h3 style="margin:22px 0 6px;font-size:15px">Histórico</h3>` : `<p class="muted small-text">Histórico completo, cobrança e recebimento são só da proprietária. Você pode lançar compras normalmente.</p>`}
    ${can("fiado-completo") ? [...c.history].reverse().map((m) => `
      <div class="mov"><span>${m.type === "compra" ? "🛒" : "💰"}</span>
      <div class="grow">${esc(m.desc)}<div class="sub">${dateOf(m.at)} às ${timeOf(m.at)} • ${m.type === "compra" ? "compra no fiado" : "pagamento"}</div></div>
      <span class="amt money ${m.type === "compra" ? "plus" : "minus"}">${m.type === "compra" ? "+" : "−"} ${fmt(m.amount)}</span></div>`).join("") : ""}
  </div>`;
}
function afterFiado() {
  const s = $("#fiadoSearch");
  if (!s) return;
  s.addEventListener("input", (e) => { ui.fiadoSearch = e.target.value; render(); const n = $("#fiadoSearch"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
}
const selectFiado = (id) => { ui.selectedFiado = id; render(); };
function newFiadoModal() {
  openModal(`${modalHead("Novo cliente do fiado")}
    <label class="field">Nome<input id="newFiadoName" placeholder="Ex.: Seu Zé do Bairro"></label>
    <label class="field">WhatsApp<input id="newFiadoPhone" placeholder="(34) 99999-9999" inputmode="tel"></label>
    <label class="field">Limite de fiado (R$)<input id="newFiadoLimit" inputmode="decimal" value="200"></label>
    <button class="btn block" onclick="createFiado()">Cadastrar cliente</button>`);
  setTimeout(() => $("#newFiadoName").focus(), 60);
}
function createFiado() {
  const name = $("#newFiadoName").value.trim();
  if (!name) { toast("Informe o nome do cliente.", true); return; }
  const c = { id: uid(), name, phone: $("#newFiadoPhone").value.trim() || "—", limit: parseFloat(String($("#newFiadoLimit").value).replace(",", ".")) || 200, history: [] };
  state.fiado.push(c); save(); ui.selectedFiado = c.id; closeModal(); render();
  toast(`${name} entrou pra caderneta 📒`);
}
function fiadoLaunchModal(id) {
  const c = state.fiado.find((x) => x.id === id);
  openModal(`${modalHead("Lançar compra no fiado", `${esc(c.name)} • deve ${fmt(Math.max(0, fiadoBalance(c)))} de ${fmt(c.limit)}`)}
    <label class="field">O que ele pegou?<input id="launchDesc" placeholder="Ex.: Cerveja lata ×6"></label>
    <label class="field">Valor (R$)<input id="launchAmount" inputmode="decimal" placeholder="Ex.: 36,00"></label>
    <button class="btn amber block" onclick="confirmFiadoLaunch('${id}')">Lançar na caderneta</button>`);
  setTimeout(() => $("#launchDesc").focus(), 60);
}
function confirmFiadoLaunch(id) {
  const c = state.fiado.find((x) => x.id === id);
  const amount = parseFloat(String($("#launchAmount").value).replace(/\./g, "").replace(",", "."));
  const desc = $("#launchDesc").value.trim() || "Compra no fiado";
  if (!amount || amount <= 0) { toast("Informe um valor válido.", true); return; }
  c.history.push({ id: uid(), at: new Date().toISOString(), type: "compra", desc, amount });
  save(); closeModal(); render();
  toast(fiadoBalance(c) > c.limit ? `⚠️ Lançado — ${c.name} estourou o limite!` : `Lançado no fiado de ${c.name} 📒`);
}
function fiadoPayModal(id) {
  if (!can("fiado-completo")) { toast("Receber pagamento do fiado é só da proprietária 🔐", true); return; }
  const c = state.fiado.find((x) => x.id === id);
  const bal = fiadoBalance(c);
  openModal(`${modalHead("Receber pagamento", `${esc(c.name)} • saldo ${fmt(bal)}`)}
    <label class="field">Valor recebido (R$)<input id="payAmount" inputmode="decimal" value="${bal.toFixed(2).replace(".", ",")}"></label>
    <label class="field">Forma<select id="payMethod"><option>Pix</option><option>Dinheiro</option><option>Cartão</option></select></label>
    <button class="btn block" onclick="confirmFiadoPay('${id}')">Registrar pagamento</button>
    <p class="muted small-text" style="text-align:center">Pagamento parcial também vale — o saldo atualiza na hora.</p>`);
  setTimeout(() => $("#payAmount").select(), 60);
}
function confirmFiadoPay(id) {
  const c = state.fiado.find((x) => x.id === id);
  const amount = parseFloat(String($("#payAmount").value).replace(/\./g, "").replace(",", "."));
  if (!amount || amount <= 0) { toast("Informe um valor válido.", true); return; }
  c.history.push({ id: uid(), at: new Date().toISOString(), type: "pagamento", desc: `Pagamento (${$("#payMethod").value})`, amount });
  save(); closeModal(); render();
  const bal = fiadoBalance(c);
  toast(bal <= 0 ? `🎉 ${c.name} quitou a caderneta!` : `Pagamento registrado. Restam ${fmt(bal)}.`);
}

/* ---------- Init ---------- */
function resetDemo() {
  if (!can("apagar-historico")) { toast("Resetar/apagar histórico é só da proprietária 🔐", true); return; }
  if (!confirm("Resetar a demonstração? Vendas, pedidos, comandas e fiado voltam ao estado inicial.")) return;
  state = seedState(); save();
  ui.cart = {}; ui.deliveryCart = {}; ui.selectedFiado = null;
  go("inicio");
  toast("Demonstração resetada ↺");
}
$("#resetDemo").addEventListener("click", resetDemo);
$("#resetDemoMobile").addEventListener("click", resetDemo);
$("#todayChip").textContent = new Date().toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
save();
if (typeof location !== "undefined" && /cardapio/.test(location.hash || location.search || "")) ui.view = "cardapio";
else if (!isStaff()) ui.view = "login";
render();
startSyncPolling();
if (typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof location !== "undefined" && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
/* Ganchos para testes automatizados (não afetam o uso normal). */
if (typeof globalThis !== "undefined") {
  globalThis.__BAR_CEARA__ = { normalizePhoneBR, formatPhoneBR, orderWhatsAppMessage, orderWhatsAppLink, syncEnabled, syncPushOrder, syncPullOrders, syncPatchStatus, mergeRemoteOrders, getState: () => state,
    demoLogin, supabaseLogin, logout, can, isOwner, isStaff, getSession: () => session, go, render, viewInicio, viewPdv, viewCardapio, viewFiado, viewLogin,
    loadCustomerData, saveCustomerData, clearCustomerData, sendOrder, finishSale, advanceOrder, getUi: () => ui };
}
