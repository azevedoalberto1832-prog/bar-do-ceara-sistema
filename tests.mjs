// Testes do Bar do Ceará (Node, DOM stub + fetch mockado).
// Rodar: node tests.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert";

const dir = new URL(".", import.meta.url).pathname;
const read = (f) => fs.readFileSync(dir + f, "utf8");

function makeEl() {
  return {
    innerHTML: "", textContent: "", value: "", style: {},
    addEventListener() {}, focus() {}, setSelectionRange() {}, select() {},
    appendChild() {}, remove() {}, click() {},
    querySelector: () => null,
  };
}
function makeWorld(config = {}) {
  const store = new Map();
  const els = new Map();
  const elFor = (sel) => { if (!els.has(sel)) els.set(sel, makeEl()); return els.get(sel); };
  const document = {
    querySelector: (sel) => elFor(sel),
    querySelectorAll: () => [],
    getElementById: (id) => elFor("#" + id),
    createElement: () => makeEl(),
    head: makeEl(), body: makeEl(),
  };
  const sandbox = {
    console, setTimeout, setInterval: () => 0, clearInterval() {},
    Intl, Date, Math, JSON, Promise, URL, Blob: class {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    document,
    location: { protocol: "http:", hash: "", search: "" },
    navigator: {},
    confirm: () => true,
    fetch: async () => { throw new Error("fetch não mockado"); },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.BAR_CEARA_CONFIG = { LOJA_NOME: "Bar do Ceará", ...config };
  vm.createContext(sandbox);
  vm.runInContext(read("app.js"), sandbox, { filename: "app.js" });
  return { sandbox, store, els, api: sandbox.__BAR_CEARA__ };
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; console.log("✓", msg); };

// ---------- Modo local / demonstração ----------
{
  const { sandbox, els, api } = makeWorld();
  const view = () => els.get("#view").innerHTML;

  ok(view().includes("Área da loja") && view().includes("PIN de demonstração"), "sem login, abre na tela de login da loja");
  ok(api.viewCardapio().includes("Seu pedido"), "cardápio público acessível sem login");
  api.go("pdv");
  ok(view().includes("Área da loja"), "sem login, PDV redireciona para login");

  // Funcionário
  api.demoLogin("funcionario", "1111");
  ok(api.getSession().role === "funcionario" && !api.can("caixa-total") && !api.can("exportar"), "funcionário sem caixa/exportação");
  ok(api.can("pdv") && api.can("lancar-fiado"), "funcionário com operação liberada");
  const inicioFunc = api.viewInicio();
  ok(!inicioFunc.includes("Vendas de hoje") && inicioFunc.includes("só da proprietária"), "início do funcionário esconde vendas do dia");
  ok(!api.viewPdv().includes("Caixa de hoje •") && api.viewPdv().includes("Caixa privado"), "PDV do funcionário esconde total/histórico do caixa");
  api.go("relatorios");
  ok(api.getUi().view === "inicio", "funcionário não acessa relatórios nem por navegação direta");
  const fiadoFunc = api.viewFiado();
  ok(!fiadoFunc.includes("Total na rua") && !fiadoFunc.includes("Receber pagamento") && fiadoFunc.includes("Lançar compra"), "fiado do funcionário: lança, sem total/recebimento/histórico");

  // Proprietária
  api.logout();
  api.demoLogin("proprietaria", "1234");
  ok(api.can("caixa-total") && api.can("exportar") && api.can("fechar-caixa"), "proprietária com tudo liberado");
  ok(api.viewInicio().includes("Vendas de hoje"), "início da proprietária mostra vendas do dia");
  ok(api.viewPdv().includes("Caixa de hoje •"), "PDV da proprietária mostra caixa de hoje");
  ok(api.viewFiado().includes("Total na rua") && api.viewFiado().includes("Receber pagamento"), "fiado completo da proprietária");

  // Módulo preguiçoso de relatórios
  vm.runInContext(read("relatorios.js"), sandbox, { filename: "relatorios.js" });
  const rel = sandbox.__BAR_RELATORIOS__;
  ok(rel.viewRelatorios().includes("Fechar o caixa") && rel.viewRelatorios().includes("Exportar"), "relatórios: fechamento + exportação para proprietária");
  ok(rel.buildCsv("vendas").includes("data_hora") && rel.buildCsv("pedidos").includes("codigo") && rel.buildCsv("fiado").includes("saldo_devedor"), "CSV de vendas, pedidos e fiado gerados");

  // Fluxos anteriores: venda PDV + pedido delivery + status
  const before = api.getState().sales.length;
  api.getUi().cart = { p11: 2 }; api.getUi().pay = "pix";
  api.finishSale();
  ok(api.getState().sales.length === before + 1, "venda no PDV continua funcionando");

  // Autofill local do cliente
  api.saveCustomerData({ name: "Juliana Mendes", phone: "(34) 99122-4471", address: "Rua X, 10" });
  ok(api.loadCustomerData().name === "Juliana Mendes", "dados do cliente salvos no aparelho");
  api.getUi().customerDraft = api.loadCustomerData();
  const menu = api.viewCardapio();
  ok(menu.includes('autocomplete="name"') && menu.includes('autocomplete="tel"') && menu.includes('autocomplete="street-address"'), "atributos autocomplete corretos (Google/autofill)");
  ok(menu.includes("Juliana Mendes") && menu.includes("Apagar meus dados salvos"), "cardápio pré-preenche e oferece limpar dados");
  api.clearCustomerData();
  ok(!api.loadCustomerData().name, "limpar dados do cliente funciona");

  // Pedido pelo cardápio salva dados e cai no painel
  api.logout();
  api.go("cardapio");
  sandbox.document.querySelector("#custName").value = "Carlos Teste";
  sandbox.document.querySelector("#custPhone").value = "(34) 98810-2033";
  sandbox.document.querySelector("#custAddress").value = "Av. Y, 20";
  sandbox.document.querySelector("#custNote").value = "";
  sandbox.document.querySelector("#custPay").value = "pix";
  api.getUi().deliveryCart = { p1: 1 };
  const ordersBefore = api.getState().orders.length;
  await api.sendOrder();
  ok(api.getState().orders.length === ordersBefore + 1, "pedido do cardápio (sem login) registrado");
  ok(api.loadCustomerData().name === "Carlos Teste", "pedido salva dados para o próximo (sem conta/senha)");
}

// ---------- Supabase Auth mockado ----------
{
  const calls = [];
  const { sandbox, api } = makeWorld({ SUPABASE_URL: "https://demo.supabase.co", SUPABASE_ANON_KEY: "anon-key" });
  sandbox.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.includes("/auth/v1/token")) return { ok: true, json: async () => ({ access_token: "tok", refresh_token: "ref", expires_in: 3600, user: { id: "u1", email: "maria@bar.com" } }) };
    if (url.includes("/rest/v1/perfis")) return { ok: true, json: async () => [{ nome: "Maria", papel: "proprietaria", loja_id: "loja-1" }] };
    throw new Error("URL inesperada " + url);
  };
  assert.throws(() => api.demoLogin("proprietaria", "1234"), /PIN demo desativado/);
  passed++; console.log("✓ com Supabase configurado, PIN demo é desativado");
  const s = await api.supabaseLogin("maria@bar.com", "segredo");
  ok(s.role === "proprietaria" && s.lojaId === "loja-1" && s.mode === "supabase", "login Supabase Auth + perfil/papel carregados");
  ok(calls[0].opts.headers.apikey === "anon-key", "Auth chamado com apikey pública");
}

console.log(`\n${passed} asserções passando ✅`);
