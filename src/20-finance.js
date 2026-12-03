// 20-finance.js -- minimal money core: cash, spend/earn, categories and a
// per-month ledger. Loans, graphs, park value and the finance window are
// layered on top by the economy module. Money is integer cents.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var MAX_MONTHS = 48;

  // state.finance = {
  //   cash: cents,
  //   noMoney: bool,                 money is not tracked at all
  //   months: [{y, m, v: {categoryId: signedCents}}]   oldest first, last = current
  // }
  var F = G.finance = {
    /** Category registry: id -> {id, key, kind: 'income' | 'expense'}. */
    categories: {},
    /** Display order of category ids. */
    categoryOrder: [],
    /** Register (or replace) a ledger category. */
    registerCategory: function (id, def) {
      def = def || {};
      def.id = id;
      if (!def.key) def.key = 'fin.cat.' + id;
      if (!def.kind) def.kind = 'expense';
      if (!F.categories[id]) F.categoryOrder.push(id);
      F.categories[id] = def;
      return def;
    },
    cash: function () { return G.state.finance.cash; },
    noMoney: function () { return !!G.state.finance.noMoney; },
    /** Can the park pay `amount` cents right now? Always true without money. */
    canAfford: function (amount) {
      var f = G.state.finance;
      return f.noMoney || amount <= 0 || f.cash >= amount;
    },
    /**
     * Pay `amount` cents. Never refuses (running costs may push cash below
     * zero); callers that need a guard use canAfford or G.defineAction.
     * @param {number} amount    positive cents
     * @param {string} category  category id (see F.CAT)
     * @param {{x,y,z}} [where]  world position for the floating cost text
     */
    spend: function (amount, category, where) { post(-Math.round(amount), category, where); },
    /** Receive `amount` cents. */
    earn: function (amount, category, where) { post(Math.round(amount), category, where); },
    /** Directly set cash (scenario setup, cheats). */
    setCash: function (cents) {
      G.state.finance.cash = Math.round(cents);
      G.events.emit('money', 0, null, null);
    },
    /** Ledger record of the current month: {y, m, v}. */
    current: function () {
      var ms = G.state.finance.months;
      return ms[ms.length - 1];
    },
    /** All ledger records, oldest first. */
    months: function () { return G.state.finance.months; },
    /** Net total of one ledger record. */
    monthTotal: function (rec) {
      var t = 0;
      for (var k in rec.v) t += rec.v[k];
      return t;
    },
    /** Sum of a category over the last n months (including the current one). */
    recent: function (category, n) {
      var ms = G.state.finance.months, t = 0;
      for (var i = Math.max(0, ms.length - n); i < ms.length; i++) t += ms[i].v[category] || 0;
      return t;
    },
  };

  function post(signed, category, where) {
    if (!signed) return;
    var f = G.state.finance;
    if (f.noMoney) return;
    f.cash += signed;
    var rec = f.months[f.months.length - 1];
    var cat = F.categories[category] ? category : 'misc';
    rec.v[cat] = (rec.v[cat] || 0) + signed;
    G.events.emit('money', signed, cat, where || null);
  }

  /** Category ids (extend with registerCategory). */
  F.CAT = {
    CONSTRUCTION: 'construction',   // building rides, paths, shops
    LANDSCAPING: 'landscaping',     // terrain and scenery
    LAND: 'land',                   // land purchase
    RUNNING: 'running',             // ride and shop running costs
    WAGES: 'wages',
    STOCK: 'stock',                 // cost of goods sold in shops
    MARKETING: 'marketing',
    RESEARCH: 'research',
    INTEREST: 'interest',
    ADMISSION: 'admission',         // park entrance tickets
    RIDES: 'rides',                 // ride tickets
    SHOPS: 'shops',                 // shop and stall sales
    MISC: 'misc',
  };
  var EXP = ['construction', 'landscaping', 'land', 'running', 'wages', 'stock', 'marketing', 'research', 'interest'];
  var INC = ['admission', 'rides', 'shops'];
  var i;
  for (i = 0; i < INC.length; i++) F.registerCategory(INC[i], { kind: 'income' });
  for (i = 0; i < EXP.length; i++) F.registerCategory(EXP[i], { kind: 'expense' });
  F.registerCategory('misc', { kind: 'expense' });

  G.registerModule({
    name: 'finance',
    init: function (state, scenario) {
      var c = state.clock || { year: 1, month: G.C.START_MONTH };
      state.finance = {
        cash: scenario && scenario.cash !== undefined ? scenario.cash : 1000000,
        noMoney: !!(scenario && scenario.noMoney),
        months: [{ y: c.year, m: c.month, v: {} }],
      };
    },
    load: function (state) {
      if (!state.finance) this.init(state, null);
    },
    monthly: function () {
      var f = G.state.finance, c = G.state.clock;
      f.months.push({ y: c.year, m: c.month, v: {} });
      if (f.months.length > MAX_MONTHS) f.months.splice(0, f.months.length - MAX_MONTHS);
    },
  });

  G.i18n.add({
    en: {
      'fin.cat.construction': 'Construction', 'fin.cat.landscaping': 'Landscaping', 'fin.cat.land': 'Land purchase',
      'fin.cat.running': 'Running costs', 'fin.cat.wages': 'Staff wages', 'fin.cat.stock': 'Shop stock',
      'fin.cat.marketing': 'Marketing', 'fin.cat.research': 'Research', 'fin.cat.interest': 'Loan interest',
      'fin.cat.admission': 'Park admission', 'fin.cat.rides': 'Ride tickets', 'fin.cat.shops': 'Shop sales',
      'fin.cat.misc': 'Other',
    },
    zh: {
      'fin.cat.construction': '建造', 'fin.cat.landscaping': '地形与景观', 'fin.cat.land': '购买土地',
      'fin.cat.running': '运营成本', 'fin.cat.wages': '员工工资', 'fin.cat.stock': '商店进货',
      'fin.cat.marketing': '市场营销', 'fin.cat.research': '研发', 'fin.cat.interest': '贷款利息',
      'fin.cat.admission': '大门门票', 'fin.cat.rides': '设施门票', 'fin.cat.shops': '商店销售',
      'fin.cat.misc': '其他',
    },
  });
})();
